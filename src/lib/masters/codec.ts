/** Packs moves and evaluations into short strings, so a player's games load quickly. */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const PROMOTIONS: Record<string, string> = { q: '!', r: '*', b: '+', n: '~' };
const PIECES = Object.fromEntries(Object.entries(PROMOTIONS).map(([piece, mark]) => [mark, piece]));

const squareIndex = (square: string) => square.charCodeAt(0) - 97 + 8 * (square.charCodeAt(1) - 49);
const squareName = (index: number) => 'abcdefgh'[index % 8]! + String(Math.floor(index / 8) + 1);

/** Two characters a move, and a third for a promotion. */
export const packMoves = (ucis: string[]) =>
  ucis
    .map(
      (uci) =>
        ALPHABET[squareIndex(uci.slice(0, 2))]! +
        ALPHABET[squareIndex(uci.slice(2, 4))]! +
        (PROMOTIONS[uci.slice(4)] ?? ''),
    )
    .join('');

export function unpackMoves(text: string): string[] {
  return (text.match(/[\w-]{2}[!*+~]?/g) ?? []).map(
    (part) =>
      squareName(ALPHABET.indexOf(part[0]!)) +
      squareName(ALPHABET.indexOf(part[1]!)) +
      (PIECES[part[2] ?? ''] ?? ''),
  );
}

/** Win chances from 0 to 100, one character each, to the nearest 1.6. */
export const packChances = (chances: number[]) =>
  chances.map((chance) => ALPHABET[Math.round((chance / 100) * 63)]!).join('');

export const unpackChances = (text: string) =>
  [...text].map((char) => (ALPHABET.indexOf(char) / 63) * 100);
