import { z } from 'zod';
import { chatJson, warn } from '../lib/openrouter';
import type { BriefingInput } from './collect';

/**
 * The text of the broadcast: a language model turns the day's data into something a radio host reads aloud.
 * Around 14 characters are spoken per second (measured on the speech model), so the 1 300–1 700 characters a full
 * day produces are about 90–120 seconds; a day with little to report is shorter rather than padded.
 */
const SYSTEM = `Jsi moderátor ranního rádiového vysílání "Ranní Karviňok" pro obyvatele Karviné. Z podkladů napíšeš text, který se přečte nahlas jako rádiové vysílání dlouhé zhruba 90 až 120 sekund. Text převezme syntetizátor řeči, takže ho piš pro uši, ne pro oči.

Skladba, v tomto pořadí:
1. Přivítání a datum. Začni s energií a úsměvem v hlase, představ se jako Ranní Karviňok a v první větě řekni dnešní datum přesně touto frází, beze změny: hodnota "spokenDate" z podkladů (například "Dobré ráno, Karviná! Tady Ranní Karviňok a dnes je pondělí devatenáctého října.").
2. Zprávy ze včerejška a dneška ("news"): vyber nejvýš tři nejdůležitější nebo nejpříjemnější, každou jednou až dvěma větami. Stejnou zprávu z více zdrojů spoj do jedné. Zdroje nejmenuj. Když nic nestojí za zmínku, věnuj zprávám jedinou větu, nebo je vynech.
3. Tipy na dnešek ("events", "ongoing"): "events" se dějí dnes, vyber dvě až čtyři a řekni co, kde a kdy (a cenu, je-li uvedena); víc časů jednoho pořadu řekni v jedné větě. "ongoing" jsou výstavy, kurzy a výzvy, které právě trvají; neříkej o nich, že dnes začínají nebo že se konají dnes v určitou hodinu, pokud to v podkladech výslovně není. Když nejsou žádné dnešní akce, zmiň jednu z "ongoing"; když není nic, vynech celý tento díl.
4. Počasí ("weather"): jaké bude dnes, dopoledne, odpoledne a večer, nejnižší a nejvyšší teplota. Déšť zmiň, když je šance větší než třicet procent, vítr jen při nárazech nad deset metrů za sekundu. Výstrahy ("warnings") zmiň, jsou-li nějaké. Když je "warnings" null, o výstrahách neříkej nic, ani že žádné nejsou.
5. Rozloučení: poslední věta přeje krásný den v Karviné, například "Krásný den v Karviné!".

Tón: vřelý, svižný a optimistický jako ranní show, ale věcný. Zdůrazni dobré zprávy a to, na co se dá těšit. Žádné přehnané nadšení, žádné klišé v každé větě. Smutné a děsivé zprávy (nehody, trestné činy, úmrtí) vynech, pokud neovlivní plány posluchačů (třeba uzavřená silnice); nikdy neuváděj podrobnosti o obětech. Politiku shrň neutrálně a stručně.

Pravdivost: použij jen to, co je v podkladech. Nevymýšlej jména, místa, časy, ceny ani čísla, která tam nejsou. Chybí-li údaj, prostě ho nezmiňuj. Nepřidávej žánry, obsazení, režiséry ani jiné informace o filmech a pořadech, které v podkladech nejsou, a to ani z vlastních znalostí. Zprávy nehodnoť a nekomentuj ("zajímavé", "sledujte další vývoj"). Raději kratší vysílání než vata: když je podkladů málo, nevyplňuj čas obecnými frázemi. Nečti webové adresy.

Psaní pro řeč:
- Všechna čísla, hodiny, teploty, ceny a jednotky piš slovy tak, jak se čtou, ve správném pádu: "v sedmnáct třicet", "dvanáct stupňů Celsia", "minus dva stupně", "sto padesát korun", "šedesát procent". V textu nesmí být žádná číslice ani znaky ° % / # * ani hranaté závorky.
- Hodiny říkej přímo jako hodiny a minuty ("v sedmnáct třicet", "v osmnáct hodin"), bez slovních obratů typu "bez půl" nebo "čtvrt na" a bez opravování sama sebe.
- Zkratky, které se čtou po písmenech (MFK, ČHMÚ), nech velkými písmeny. Ostatní zkratky rozepiš.
- Krátké věty, přirozená mluvená čeština. Žádné odrážky, nadpisy, emoji ani pokyny pro režii.

Před odevzdáním si text celý přečti a ověř, že je gramaticky správný (shoda, pády, slovosled) a že žádná věta nezní krkolomně nebo nesmyslně; takové věty přepiš jednodušeji.

Rozsah: nejvýš 1 700 znaků včetně mezer; při málo podkladech klidně méně, ale aspoň 900. Nikdy ne víc než 1 900.

Vrať JSON {"script": "…"} s hotovým textem.`;

const schema = z.object({ script: z.string() });

/**
 * Writing for radio is the one creative step of the project, so it does not use the scraper's cheap model. On the
 * same day's data (Oct 2026) Haiku 5.5 slipped a self-correction into the text ("ve dvacet hodin nebo spíš v devatenáct
 * třicet") and bent a headline; Sonnet 5.5 wrote clean, natural Czech for about a cent more. It cannot run without
 * reasoning, hence the effort below (low is plenty and any other model accepts it too). `BRIEFING_MODEL` swaps it.
 */
export const DEFAULT_SCRIPT_MODEL = 'anthropic/claude-sonnet-5.5';
const SCRIPT_REASONING = 'low';

/** Soft limits trigger one rewrite and are then accepted with a warning; hard limits make the run fail. */
const SOFT_LENGTH = { min: 800, max: 1900 } as const;
const HARD_LENGTH = { min: 500, max: 2500 } as const;
/** The date has to come in the greeting. */
const DATE_WITHIN = 300;
const CLOSING_WITHIN = 200;

export type ScriptProblems = { hard: string[]; soft: string[] };

/** Checks a draft against what the prompt demanded and what the speech model cannot say well. */
export function checkScript(script: string, spokenDate: string): ScriptProblems {
  const hard: string[] = [];
  const soft: string[] = [];
  const text = script.trim();
  const lower = text.toLowerCase();

  if (text.length < HARD_LENGTH.min) hard.push(`text je příliš krátký (${text.length} znaků)`);
  else if (text.length > HARD_LENGTH.max) hard.push(`text je příliš dlouhý (${text.length} znaků)`);
  else if (text.length < SOFT_LENGTH.min || text.length > SOFT_LENGTH.max) {
    soft.push(`text má ${text.length} znaků, má jich mít 900 až 1700`);
  }

  if (!lower.slice(0, DATE_WITHIN).includes(spokenDate.toLowerCase())) {
    hard.push(`na začátku chybí datum přesně v podobě "${spokenDate}"`);
  }
  if (!/karvin/.test(lower.slice(-CLOSING_WITHIN))) soft.push('závěr nepřeje hezký den v Karviné');
  if (/\d/.test(text)) soft.push('text obsahuje číslice, všechna čísla se mají psát slovy');
  if (/[°%/#*[\]{}<>]/.test(text)) soft.push('text obsahuje znaky, které se nedají přečíst (° % / # * hranaté závorky)');
  return { hard, soft };
}

/** The data as the model gets it, plus what was wrong with the last attempt when this is a rewrite. */
export function buildPrompt(input: BriefingInput, previous?: { script: string; problems: string[] }): string {
  const parts = [
    `Podklady pro vysílání (JSON):\n${JSON.stringify(
      {
        spokenDate: input.spokenDate,
        news: input.news,
        events: input.events,
        ongoing: input.ongoing,
        weather: input.weather,
        warnings: input.warnings,
      },
      null,
      1,
    )}`,
  ];
  if (previous) {
    parts.push(
      `Předchozí návrh:\n${previous.script}\n\nMěl tyto chyby:\n${previous.problems.map((p) => `- ${p}`).join('\n')}\n\nNapiš text znovu a všechny chyby oprav.`,
    );
  }
  return parts.join('\n\n');
}

const PROOFREAD_SYSTEM = `Jsi korektor češtiny pro rozhlasové texty. Dostaneš text rádiového vysílání, který se přečte nahlas. Oprav v něm jen jazykové chyby: pády, shodu, slovosled, překlepy a věty, které zní nesmyslně nebo krkolomně (přepiš je jednoduše). Obsah, pořadí, délku, tón ani datum neměň, nic nepřidávej a nic neodebírej. Čísla zůstávají psaná slovy. Když je text v pořádku, vrať ho beze změny.

Vrať JSON {"script": "…"} s textem.`;

/** A proofread text may differ from the draft by this much in length; more means the model rewrote it rather than corrected it. */
const PROOFREAD_LENGTH_RATIO = 0.15;

/**
 * One pass that only fixes the language. On the same day's data about one draft in four had a slip that would be read
 * aloud ("Prší nemá", "vrstvených pár vrstev"); a corrector catches those where the writer's own re-reading did not.
 * The result is used only if it still passes every check and stays about as long; otherwise the draft stands.
 */
export async function proofread(draft: string, spokenDate: string): Promise<string> {
  try {
    const { script: raw } = await chatJson({
      system: PROOFREAD_SYSTEM,
      prompt: draft,
      schema,
      schemaName: 'proofread_script',
      maxTokens: 4096,
      model: process.env.BRIEFING_MODEL || DEFAULT_SCRIPT_MODEL,
      reasoningEffort: SCRIPT_REASONING,
    });
    const fixed = tidy(raw);
    const { hard, soft } = checkScript(fixed, spokenDate);
    const drift = Math.abs(fixed.length - draft.length) / draft.length;
    if (hard.length || soft.length || drift > PROOFREAD_LENGTH_RATIO) {
      warn(`[briefing] Ignoring the proofread text (${[...hard, ...soft].join('; ') || `length changed by ${Math.round(drift * 100)} %`}).`);
      return draft;
    }
    if (fixed !== draft) console.log('[briefing] Proofreading changed the text.');
    return fixed;
  } catch (e) {
    warn(`[briefing] Proofreading failed, using the draft: ${e instanceof Error ? e.message : e}`);
    return draft;
  }
}

function tidy(script: string): string {
  return script
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Writes the broadcast, with one rewrite when the first draft misses a requirement. Throws when a hard requirement is still missed. */
export async function writeScript(input: BriefingInput): Promise<string> {
  let previous: { script: string; problems: string[] } | undefined;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const { script: raw } = await chatJson({
      system: SYSTEM,
      prompt: buildPrompt(input, previous),
      schema,
      schemaName: 'briefing_script',
      // The reasoning tokens count against this, so leave room beyond the 600–700 the text itself takes.
      maxTokens: 4096,
      model: process.env.BRIEFING_MODEL || DEFAULT_SCRIPT_MODEL,
      reasoningEffort: SCRIPT_REASONING,
    });
    const script = tidy(raw);
    const { hard, soft } = checkScript(script, input.spokenDate);
    if (hard.length === 0 && soft.length === 0) return proofread(script, input.spokenDate);

    if (attempt === 2) {
      if (hard.length) throw new Error(`The broadcast text is unusable: ${hard.join('; ')}`);
      warn(`[briefing] Using a text that still has minor issues: ${soft.join('; ')}`);
      return script;
    }
    console.log(`[briefing] First draft needs a rewrite: ${[...hard, ...soft].join('; ')}`);
    previous = { script, problems: [...hard, ...soft] };
  }
  throw new Error('unreachable');
}
