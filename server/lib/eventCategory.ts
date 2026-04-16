import type { EventCategory } from '../types';

export function inferEventCategory(combinedText: string): EventCategory {
  const x = combinedText.toLowerCase();
  if (x.includes('koncert')) {
    return 'koncerty';
  }
  if (x.includes('divadlo') || x.includes('divadelní') || x.includes('divadelni')) {
    return 'divadlo';
  }
  if (
    x.includes('představení') ||
    x.includes('predstaveni') ||
    x.includes('show') ||
    x.includes('kabare') ||
    x.includes('varieté') ||
    x.includes('variete') ||
    x.includes('one man') ||
    x.includes('one-man') ||
    x.includes('stand-up') ||
    x.includes('stand up') ||
    x.includes('cirkus') ||
    x.includes('iluzionist')
  ) {
    return 'predstaveni-show';
  }
  if (x.includes('film') || x.includes('kino')) {
    return 'kino';
  }
  if (x.includes('sport')) {
    return 'sport';
  }
  if (
    x.includes('výstava') ||
    x.includes('vystava') ||
    x.includes('výstavy') ||
    x.includes('vystavy') ||
    x.includes('výstavní') ||
    x.includes('vystavni') ||
    x.includes('expozic') ||
    x.includes('vernisá') ||
    x.includes('vernisaz')
  ) {
    return 'vystavy';
  }
  if (
    x.includes('workshop') ||
    x.includes('kurz') ||
    x.includes('kroužek') ||
    x.includes('krouzek') ||
    x.includes('dílna') ||
    x.includes('dilna') ||
    x.includes('tvořivá') ||
    x.includes('tvoriva') ||
    x.includes('lekce') ||
    x.includes('seminář') ||
    x.includes('seminar')
  ) {
    return 'kurzy-workshopy';
  }
  if (
    x.includes('přednáš') ||
    x.includes('prednás') ||
    x.includes('prednas') ||
    x.includes('besed') ||
    x.includes('diskuz') ||
    x.includes('diskus') ||
    x.includes('debata') ||
    x.includes('talk show') ||
    x.includes('talkshow') ||
    x.includes('talk-show') ||
    x.includes('autorské čtení') ||
    x.includes('autorske cteni') ||
    x.includes('vu3v') ||
    (x.includes('virtuální') && x.includes('univerzita')) ||
    (x.includes('virtualni') && x.includes('univerzita')) ||
    (x.includes('univerzita') && x.includes('třetího')) ||
    (x.includes('univerzita') && x.includes('tretiho'))
  ) {
    return 'prednasky-besedy';
  }
  return 'ostatni';
}
