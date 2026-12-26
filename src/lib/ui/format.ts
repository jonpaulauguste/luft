import type { Evaluation, Game } from '../types';

const DATE = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
export const formatDate = (unixSeconds: number) => DATE.format(unixSeconds * 1000);
const DATE_TIME = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
export const formatDateTime = (unixSeconds: number) => DATE_TIME.format(unixSeconds * 1000);

export const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;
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

/** "+1.4" when White is better by that many pawns, "M3" for mate in three, minus for Black. */
export function formatScore({ score: { type, value }, line }: Evaluation): string {
  if (type === 'cp') {
    const pawns = (Math.abs(value) / 100).toFixed(1);
    return pawns === '0.0' ? pawns : `${value > 0 ? '+' : '−'}${pawns}`;
  }
  if (line.length === 0) return value > 0 ? '1–0' : '0–1';
  return `${value < 0 ? '−' : ''}M${Math.abs(value)}`;
}

/** The same for screen readers, in words. */
export function describeScore({ score: { type, value }, line }: Evaluation): string {
  const side = value > 0 ? 'White' : 'Black';
  if (type === 'mate') {
    return line.length === 0 ? `${side} has won` : `${side} mates in ${Math.abs(value)}`;
  }
  if (Math.abs(value) < 30) return 'About equal';
  return `${side} is better by ${(Math.abs(value) / 100).toFixed(1)} pawns`;
}

/** Time on a chess clock: 1:02:03, 9:41, or 0:07.4 once every tenth counts. */
export function formatClock(seconds: number): string {
  if (seconds < 10) return `0:0${(Math.floor(seconds * 10) / 10).toFixed(1)}`;
  const whole = Math.floor(seconds);
  const [hours, minutes] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60];
  const rest = String(whole % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

/** Time spent on a move, in words. */
export function describeSpent(seconds: number): string {
  if (seconds < 1) return 'under a second';
  return seconds < 60 ? count(Math.round(seconds), 'second') : formatClock(seconds);
}

const DAY = new Intl.DateTimeFormat(undefined, {
  ...{ day: 'numeric', month: 'short', year: 'numeric' },
  timeZone: 'UTC',
});
const MONTH = new Intl.DateTimeFormat(undefined, {
  ...{ month: 'short', year: 'numeric' },
  timeZone: 'UTC',
});
/** A calendar date such as 2024-04-21, or 2024-04 or 2024 if that's all there is. */
export function formatDay(date: string): string {
  if (date.length === 4) return date;
  return (date.length === 7 ? MONTH : DAY).format(Date.parse(date));
}

/** A move with its number, such as "3… Nf6". Plies count from 0. */
export const plyLabel = (ply: number, san: string) =>
  `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'} ${san}`;
