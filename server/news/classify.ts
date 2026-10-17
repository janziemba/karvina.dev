/**
 * Assigns a topic (`lib/newsCategory.ts`) to news articles: Jev (see ../lib/jev.ts) when an OpenRouter
 * key is set, a keyword heuristic otherwise and whenever Jev is unsure or unavailable. Only articles
 * that have no topic yet are classified, so a stored article keeps its topic.
 */
import { isNewsCategory, type NewsCategory } from '../../lib/newsCategory';
import { mapWithConcurrency } from '../lib/concurrency';
import { askChoices, type ChoiceQuestion } from '../lib/jev';
import { OpenRouterError, hasOpenRouterKey, warn } from '../lib/openrouter';

const CONCURRENCY = 8;
/** Below this confidence the keyword heuristic wins over Jev, unless the heuristic found nothing. */
const MIN_CONFIDENCE = 0.5;

export type Classifiable = { title: string; summary: string | null; source_label: string };

const QUESTION: ChoiceQuestion = {
  instructions: 'Do jaké tematické rubriky nejlépe patří tento zpravodajský článek z Karviné a okolí?',
  options: {
    politika: 'Politika, volby, zastupitelstvo, rada města, starosta, senát, strany a hnutí, hlasování.',
    mesto:
      'Správa a rozvoj města: radnice, investice, stavby a rekonstrukce, úpravy veřejného prostoru, bydlení, životní prostředí, parky a zeleň, odpady, služby obyvatelům (včetně ztrát a nálezů), městské akce.',
    doprava: 'Doprava: silnice, uzavírky a objížďky, MHD a autobusy, vlaky, parkování, cyklostezky, opravy komunikací.',
    krimi: 'Policie, hasiči, nehody, požáry, krádeže, podvody, soudy a tresty, vraždy, zásahy záchranářů.',
    ekonomika: 'Ekonomika a práce: firmy, podnikání, zaměstnanost, doly a těžba, průmysl, ceny a energie, dotace.',
    skolstvi: 'Školy, školky, univerzity, žáci a studenti, soutěže škol, kroužky a volnočasová zařízení pro děti.',
    zdravi: 'Zdraví a sociální péče: nemocnice, lékaři, léčba, lázně, prevence, sociální služby, senioři, pečující.',
    kultura:
      'Kultura a volný čas: koncerty, divadlo, kino, výstavy, festivaly, knihovny, tradice, spolky, zájmové aktivity, tipy na víkend.',
    sport: 'Sport: zápasy, kluby, závody, běhy, turnaje, sportovci, sportoviště.',
    ostatni: 'Cokoli, co nepatří do žádné jiné rubriky: počasí, drobné zajímavosti, rozhovory bez jasného tématu.',
  } satisfies Record<NewsCategory, string>,
};

function plain(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Keyword rules in priority order: the first topic with a hit wins. The stems are matched on text without
 * diacritics, at the start of a word; "volb" would also hit "volba", so it is kept to election vocabulary.
 */
const RULES: [NewsCategory, RegExp][] = [
  ['krimi', /\b(policie|policist|hasic|vrah|vrazd|znasilni|podvod|kradez|zlodej|obvinen|odsouzen|nehod|pozar|zadrz|loupez|zatcen)/],
  ['politika', /\b(senat|volb|voleb|volit|zastupitel|starost|primator|hnuti|koalic|opozic|kandidat|radni|poslan|politik|referend)/],
  ['sport', /\b(fotbal|hokej|zapas|turnaj|liga|ligov|zavod|beh|bezec|desitk|sportovc|florbal|volejbal|basketbal|plavan|atlet)/],
  ['doprava', /\b(doprav|uzavirk|objizdk|autobus|mhd|vlak|silnic|parkov|cyklostezk|krizovatk|vyluk|chodnik|komunikac)/],
  ['skolstvi', /\b(skol|zak[yu]\b|zaci\b|studen|univerzit|gymnazi|ucitel|maturit|krouzk)/],
  ['zdravi', /\b(nemocnic|lekar|poliklinik|pacient|lecb|zdravot|socialni sluzb|senior|pecujic|lazne|ockov|prevenc)/],
  ['ekonomika', /\b(firma|firem|podnik|zamestnan|nezamestnan|dul|dolu|tezb|prumysl|investor|ceny|energi|elektrin|dotac)/],
  ['kultura', /\b(koncert|divadl|kino|vystav|festival|knihovn|galeri|vernisaz|muzeum|tradic|kam o vikendu|filmov|hudb|pribeh)/],
  ['mesto', /\b(radnic|magistrat|rekonstrukc|stavb|stavim|svetl|zelen|odpad|strom|bydleni|investic|namesti|nalez)/],
];

/** Topic by keywords; `ostatni` when nothing matches. */
export function heuristicCategory(a: Classifiable): NewsCategory {
  const text = plain(`${a.title} ${a.summary ?? ''}`);
  for (const [category, re] of RULES) if (re.test(text)) return category;
  return 'ostatni';
}

let apiUnavailable = false;

async function classifyOne(a: Classifiable): Promise<NewsCategory> {
  const base = heuristicCategory(a);
  if (apiUnavailable) return base;
  try {
    const { category } = await askChoices(
      { article: { title: a.title, perex: (a.summary ?? '').slice(0, 400), source: a.source_label } },
      { category: QUESTION },
    );
    if (!isNewsCategory(category.choice)) return base;
    if (category.confidence >= MIN_CONFIDENCE || base === 'ostatni') return category.choice;
    console.log(`[news] "${a.title.slice(0, 50)}": Jev ${category.choice} ${category.confidence.toFixed(2)} → keywords: ${base}`);
    return base;
  } catch (err) {
    if (err instanceof OpenRouterError && err.status !== undefined && [401, 402, 403].includes(err.status)) {
      apiUnavailable = true;
      warn(`[news] Jev unavailable (${err.message}); using keywords for the rest.`);
    } else {
      console.warn(`[news]   ⚠ "${a.title.slice(0, 50)}" — ${err instanceof Error ? err.message : err}`);
    }
    return base;
  }
}

/** One topic per article, in input order. */
export async function classifyNews(articles: Classifiable[]): Promise<NewsCategory[]> {
  if (articles.length === 0) return [];
  if (!hasOpenRouterKey()) {
    warn('[news] OPENROUTER_API_KEY not set, classifying by keywords only');
    return articles.map(heuristicCategory);
  }
  apiUnavailable = false;
  return mapWithConcurrency(articles, CONCURRENCY, classifyOne);
}
