interface Player {
  id: string;
  name: string;
  fide: number;
  country: string;
  aliases?: readonly string[];
}

/**
 * The players on the Masters page. FIDE's ids tell apart people who share a name. Older
 * recordings lack them, so `aliases` lists other spellings, words in alphabetical order.
 */
export const PLAYERS = [
  { id: 'carlsen', name: 'Magnus Carlsen', fide: 1503014, country: 'Norway' },
  { id: 'nakamura', name: 'Hikaru Nakamura', fide: 2016192, country: 'United States' },
  { id: 'firouzja', name: 'Alireza Firouzja', fide: 12573981, country: 'France' },
  { id: 'sindarov', name: 'Javokhir Sindarov', fide: 14205483, country: 'Uzbekistan' },
  {
    id: 'gukesh',
    name: 'Gukesh Dommaraju',
    fide: 46616543,
    country: 'India',
    aliases: ['d gukesh'],
  },
  {
    id: 'praggnanandhaa',
    name: 'Praggnanandhaa R.',
    fide: 25059530,
    country: 'India',
    aliases: ['praggnanandhaa'],
  },
  { id: 'caruana', name: 'Fabiano Caruana', fide: 2020009, country: 'United States' },
  {
    id: 'erigaisi',
    name: 'Arjun Erigaisi',
    fide: 35009192,
    country: 'India',
    aliases: ['arjun erigaisi kumar'],
  },
  { id: 'ding', name: 'Ding Liren', fide: 8603677, country: 'China' },
  { id: 'abdusattorov', name: 'Nodirbek Abdusattorov', fide: 14204118, country: 'Uzbekistan' },
  { id: 'keymer', name: 'Vincent Keymer', fide: 12940690, country: 'Germany' },
  { id: 'giri', name: 'Anish Giri', fide: 24116068, country: 'Netherlands' },
] as const satisfies readonly Player[];

export type PlayerId = (typeof PLAYERS)[number]['id'];
