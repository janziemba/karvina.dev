/**
 * Classifies events by category and target audience with Jev (see ./jev.ts).
 *
 * Two independent choice questions are asked per distinct event (the same film screened 20 times
 * is classified once). Sources that only ever produce one kind of event keep their category.
 */
import {
  isEventCategory,
  isTargetAudience,
  type AggregatedEvent,
  type EventCategory,
  type TargetAudience,
} from '../../lib/types';
import { mapWithConcurrency } from './concurrency';
import { askChoices, type ChoiceQuestion } from './jev';
import { OpenRouterError, hasOpenRouterKey, warn } from './openrouter';

const CONCURRENCY = 8;
const DEFAULT_AUDIENCE: TargetAudience = 'dospeli';
/** Below this confidence the scraper's keyword heuristic wins over Jev's category. */
const MIN_CATEGORY_CONFIDENCE = 0.5;

/** Sources whose events are always of one category (a cinema shows films, LiveSport lists matches). */
const FIXED_CATEGORY: Record<string, EventCategory> = {
  'kino-centrum': 'kino',
  livesport: 'sport',
};

// The option names are the values stored in the database; Jev sees names and descriptions.
const CATEGORY_QUESTION: ChoiceQuestion = {
  instructions: 'Do jaké kategorie nejlépe patří tato kulturní nebo sportovní akce?',
  options: {
    koncerty: 'Koncert, hudební vystoupení, hudební festival, DJ party nebo klubový hudební večer.',
    divadlo: 'Divadelní představení, muzikál, opera, loutkové divadlo, činohra.',
    'predstaveni-show':
      'Show, kabaret, varieté, stand-up, one-man show, cirkus, iluzionista, taneční vystoupení (ne divadlo).',
    kino: 'Filmové promítání v kině, filmový klub, filmový festival.',
    sport: 'Sportovní utkání, zápas, závod, turnaj, běh, sportovní akce.',
    vystavy: 'Výstava, expozice, vernisáž, prohlídka sbírky.',
    'prednasky-besedy':
      'Přednáška, beseda, diskuze, autorské čtení, talk show, cestopisná přednáška, univerzita třetího věku.',
    'kurzy-workshopy': 'Kurz, workshop, kroužek, tvořivá dílna, seminář, lekce, cvičení.',
    ostatni:
      'Cokoli jiného, co nepatří do žádné jiné kategorie: slavnosti, trhy, charita, soutěže, setkání, městské akce.',
  } satisfies Record<EventCategory, string>,
};

const AUDIENCE_QUESTION: ChoiceQuestion = {
  instructions: 'Pro jakou věkovou skupinu je akce primárně určena?',
  options: {
    deti: 'Akce primárně pro děti do 15 let: pohádky, dětské dílny, rodinné akce výslovně pro děti.',
    mladistvi: 'Akce cílené na mládež 15–26 let: studentské akce, teenagerské koncerty, e-sport.',
    dospeli:
      'Obecné nebo dospělé publikum: koncerty, divadlo, kino, sport, přednášky a vše, co není zaměřeno na konkrétní věkovou skupinu.',
    seniori: 'Akce primárně pro seniory: univerzita třetího věku, seniorské aktivity a kluby.',
  } satisfies Record<TargetAudience, string>,
};

type Classification = { category: EventCategory; audience: TargetAudience };

type Unit = { sample: AggregatedEvent; members: number[] };

function unitKey(e: AggregatedEvent): string {
  return JSON.stringify([e.source, e.title, (e.description ?? '').slice(0, 400), e.venue ?? '']);
}

function stateFor(e: AggregatedEvent) {
  return {
    event: {
      title: e.title,
      description: (e.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 400),
      venue: e.venue ?? '',
      organizer: e.sourceLabel,
    },
  };
}

function fallback(e: AggregatedEvent): Classification {
  return {
    category: FIXED_CATEGORY[e.source] ?? e.category,
    audience: e.targetAudience ?? DEFAULT_AUDIENCE,
  };
}

/** Set once the API rejects us for good (bad key, no credit) so we stop hammering it. */
let apiUnavailable = false;

async function classifyUnit(unit: Unit): Promise<Classification> {
  const e = unit.sample;
  const base = fallback(e);
  if (apiUnavailable) return base;

  const fixed = FIXED_CATEGORY[e.source];
  const questions: Record<string, ChoiceQuestion> = { audience: AUDIENCE_QUESTION };
  if (!fixed) questions.category = CATEGORY_QUESTION;

  try {
    const answers = await askChoices(stateFor(e), questions);

    let category = base.category;
    let note = '';
    if (!fixed) {
      const a = answers.category;
      if (isEventCategory(a.choice)) {
        if (a.confidence >= MIN_CATEGORY_CONFIDENCE || category === 'ostatni') {
          category = a.choice;
        } else {
          note = ` (nízká jistota ${a.confidence.toFixed(2)} → heuristika)`;
        }
      }
    }
    const audience = isTargetAudience(answers.audience.choice) ? answers.audience.choice : base.audience;

    const conf = fixed ? '' : ` ${answers.category.confidence.toFixed(2)}`;
    console.log(
      `[classify]   ${e.title.slice(0, 60)} → ${category}${conf}${note} · ${audience} ${answers.audience.confidence.toFixed(2)}`,
    );
    return { category, audience };
  } catch (err) {
    if (err instanceof OpenRouterError && err.status !== undefined && [401, 402, 403].includes(err.status)) {
      apiUnavailable = true;
      warn(`[classify] Jev unavailable (${err.message}); using heuristics for the rest.`);
    } else {
      console.warn(`[classify]   ⚠ "${e.title.slice(0, 60)}" — ${err instanceof Error ? err.message : err}`);
    }
    return base;
  }
}

export async function classifyEvents(events: AggregatedEvent[]): Promise<AggregatedEvent[]> {
  if (events.length === 0) return events;

  if (!hasOpenRouterKey()) {
    warn('[classify] OPENROUTER_API_KEY not set, skipping Jev classification');
    return events.map((e) => ({ ...e, ...fallbackFields(e) }));
  }

  const units = new Map<string, Unit>();
  events.forEach((e, i) => {
    const key = unitKey(e);
    const unit = units.get(key);
    if (unit) unit.members.push(i);
    else units.set(key, { sample: e, members: [i] });
  });

  console.log(`[classify] Classifying ${units.size} distinct events (of ${events.length}) with Jev…`);
  apiUnavailable = false;
  const list = [...units.values()];
  const results = await mapWithConcurrency(list, CONCURRENCY, classifyUnit);

  const out = [...events];
  list.forEach((unit, u) => {
    for (const i of unit.members) {
      out[i] = { ...events[i], category: results[u].category, targetAudience: results[u].audience };
    }
  });
  return out;
}

function fallbackFields(e: AggregatedEvent): { category: EventCategory; targetAudience: TargetAudience } {
  const f = fallback(e);
  return { category: f.category, targetAudience: f.audience };
}
