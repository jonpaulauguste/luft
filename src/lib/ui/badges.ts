import type { Severity } from '../analysis/judge';

export type Badge = 'best' | 'good' | Severity;

export const SYMBOLS: Record<Badge, string> = {
  best: '★',
  good: '✓',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
};

const FILLS: Record<Badge, [fill: string, text: string]> = {
  best: ['#25c96f', '#1b1033'],
  good: ['#25c96f', '#1b1033'],
  inaccuracy: ['#5cc4ff', '#1b1033'],
  mistake: ['#ff8f2b', '#1b1033'],
  blunder: ['#d41a37', '#ffffff'],
};

/** A small square in the corner of a board square, drawn in a 100 by 100 box. */
export function badgeSvg(kind: Badge): string {
  const [fill, text] = FILLS[kind];
  return `<g class="badge"><rect x="58" y="2" width="40" height="40" rx="9" fill="${fill}" stroke="#fff" stroke-width="3"/><text x="78" y="32" font-size="28" text-anchor="middle" fill="${text}">${SYMBOLS[kind]}</text></g>`;
}
