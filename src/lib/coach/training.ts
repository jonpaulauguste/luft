import type { GameReport, Mistake } from '../analysis/insights';

/** Your progress on one position from your own games. */
export interface Card {
  /** Same as the mistake's id. */
  id: string;
  /** How many times in a row you've solved it. */
  streak: number;
  /** Unix milliseconds. */
  due: number;
}

const DAY = 86_400_000;
const INTERVALS = [1, 3, 7, 21, 60];
const RETRY_MS = 10 * 60_000;

export function nextCard(
  id: string,
  previous: Card | undefined,
  solved: boolean,
  now: number,
): Card {
  if (!solved) return { id, streak: 0, due: now + RETRY_MS };
  const streak = (previous?.streak ?? 0) + 1;
  return { id, streak, due: now + INTERVALS[Math.min(streak, INTERVALS.length) - 1]! * DAY };
}

/** When you last practised a card, worked out from when it's due. */
export function practisedAt({ streak, due }: Card): number {
  return due - (streak === 0 ? RETRY_MS : INTERVALS[Math.min(streak, INTERVALS.length) - 1]! * DAY);
}

/** Reviews that are due come first, then new positions, costliest first. */
export function trainingQueue(
  reports: GameReport[],
  cards: Map<string, Card>,
  now: number,
): Mistake[] {
  const usable = reports
    .flatMap((report) => report.yours)
    .filter((mistake) => mistake.move.severity !== 'inaccuracy');
  const due = usable
    .filter((mistake) => (cards.get(mistake.id)?.due ?? Infinity) <= now)
    .sort((a, b) => cards.get(a.id)!.due - cards.get(b.id)!.due);
  const fresh = usable
    .filter((mistake) => !cards.has(mistake.id))
    .sort((a, b) => b.move.loss - a.move.loss);
  return [...due, ...fresh];
}
