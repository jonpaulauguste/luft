export interface Option {
  uci: string;
  /** Hundredths of a pawn, from the side of whoever moves. */
  score: number;
}

/**
 * How widely to choose at each strength. Found by playing this against the engine at 1320, its own
 * lowest setting. It lost too often to measure exactly below about 600, so those are estimates.
 */
const SPREADS = [
  [400, 240],
  [600, 185],
  [800, 145],
  [1000, 105],
  [1200, 80],
  [1320, 68],
] as const;

export function spreadFor(strength: number): number {
  const next = SPREADS.findIndex(([level]) => level >= strength);
  if (next === 0) return SPREADS[0][1];
  if (next < 0) return SPREADS.at(-1)![1];
  const [[low, wide], [high, narrow]] = [SPREADS[next - 1]!, SPREADS[next]!];
  return wide + ((strength - low) / (high - low)) * (narrow - wide);
}

/** Beyond this, a position is won or lost and the exact number says little. */
const DECIDED = 1_000;
const capped = (score: number) => Math.max(-DECIDED, Math.min(DECIDED, score));

/**
 * Picks a move the way a casual player might: good ones most often, and worse ones now and then.
 * The wider the spread, in hundredths of a pawn, the more it lets slip.
 */
export function pickCasually(
  options: Option[],
  spread: number,
  random: () => number = Math.random,
): string {
  const best = Math.max(...options.map(({ score }) => capped(score)));
  const weights = options.map(({ score }) => Math.exp((capped(score) - best) / spread));
  let left = random() * weights.reduce((sum, weight) => sum + weight, 0);
  for (const [i, { uci }] of options.entries()) {
    left -= weights[i]!;
    if (left < 0) return uci;
  }
  return options[0]!.uci;
}
