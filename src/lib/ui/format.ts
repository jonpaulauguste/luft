import type { Game } from '../types';

const DATE = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
export const formatDate = (unixSeconds: number) => DATE.format(unixSeconds * 1000);

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const RESULT_TEXT = { win: 'Won', loss: 'Lost', draw: 'Drew' } as const;

const ENDINGS: Record<string, string> = {
  checkmated: 'by checkmate',
  resigned: 'by resignation',
  timeout: 'on time',
  abandoned: 'by abandonment',
  agreed: 'by agreement',
  repetition: 'by repetition',
  stalemate: 'by stalemate',
  insufficient: 'by insufficient material',
  '50move': 'by the 50-move rule',
  timevsinsufficient: 'on time against insufficient material',
};
export const describeResult = (game: Game) =>
  [RESULT_TEXT[game.result], ENDINGS[game.ending]].filter(Boolean).join(' ');
