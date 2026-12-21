import { lineToText, moveToSan } from '../analysis/position';
import type { JudgedMove } from '../analysis/judge';
import type { Evaluation } from '../types';

export interface MoveAdvice {
  headline: string;
  detail: string;
  /** The engine's line from before the move, or null if there isn't one to show. */
  betterLine: string | null;
}

export interface MoveContext {
  move: JudgedMove;
  fenBefore: string;
  fenAfter: string;
  before: Evaluation;
  after: Evaluation;
}

/** Explains a move. An AI-written version can implement this same signature later. */
export type MoveCoach = (context: MoveContext) => MoveAdvice;

const NAMES = { inaccuracy: 'an inaccuracy', mistake: 'a mistake', blunder: 'a blunder' };
const percent = (value: number) => `${Math.round(value)}%`;

function mateFor(evaluation: Evaluation, color: 'white' | 'black'): number {
  if (evaluation.score.type !== 'mate') return 0;
  return color === 'white' ? evaluation.score.value : -evaluation.score.value;
}

/** Only states what the engine measured, so it can't invent chess facts. */
export const explainMove: MoveCoach = ({ move, fenBefore, fenAfter, before, after }) => {
  const best = moveToSan(fenBefore, before.line[0]);
  if (!move.severity || !best) {
    const isBest = before.line[0] === move.uci;
    return {
      headline: isBest ? `${move.san} is the engine’s first choice` : `${move.san} is fine`,
      detail: isBest || !best ? '' : `The engine slightly prefers ${best}.`,
      betterLine: null,
    };
  }

  const hadMate = mateFor(before, move.color);
  const facesMate = -mateFor(after, move.color);
  const reply = moveToSan(fenAfter, after.line[0]);
  const sentences: string[] = [];
  if (hadMate > 0) sentences.push(`${best} forced mate in ${hadMate}.`);
  else sentences.push(`${best} was stronger.`);
  if (facesMate > 0) sentences.push(`This allows mate in ${facesMate}, starting with ${reply}.`);
  else if (reply) sentences.push(`The strongest reply is ${reply}.`);
  sentences.push(`Win chance fell from ${percent(move.before)} to ${percent(move.after)}.`);

  return {
    headline: `${move.san} is ${NAMES[move.severity]}`,
    detail: sentences.join(' '),
    betterLine: lineToText(fenBefore, before.line),
  };
};
