import type { Color, Score } from '../types';

export interface EngineInfo {
  score: Score;
  line: string[];
}

/**
 * Reads one "info" line. The engine scores from the side to move; we return White's
 * view. Bounds are skipped because they aren't a real score yet.
 */
export function parseInfo(text: string, turn: Color): EngineInfo | null {
  if (!text.startsWith('info ') || /\b(lower|upper)bound\b/.test(text)) return null;
  const score = /\bscore (cp|mate) (-?\d+)/.exec(text);
  const line = / pv (.+)$/.exec(text);
  if (!score || !line) return null;
  const value = Number(score[2]) * (turn === 'white' ? 1 : -1);
  return {
    score: { type: score[1] as 'cp' | 'mate', value: value || 0 },
    line: line[1]!.trim().split(/\s+/),
  };
}

/** Which of several lines this is, counting from 1, and how much work went into it. */
export function parseProgress(text: string): { rank: number; nodes: number } {
  const number = (name: string) => Number(new RegExp(` ${name} (\\d+)`).exec(text)?.[1] ?? 0);
  return { rank: number('multipv') || 1, nodes: number('nodes') };
}
