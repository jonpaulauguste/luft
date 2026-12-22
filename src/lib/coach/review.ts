import { lineToText, moveToSan } from '../analysis/position';
import type { JudgedMove } from '../analysis/judge';
import { exchangeOf, isMaterialSwing, type Exchange } from '../analysis/tags';
import type { Evaluation } from '../types';

export interface MoveAdvice {
  headline: string;
  detail: string;
  /** The same without the win chance. */
  reason: string;
  /** The engine's line from before the move, or null if there isn't one to show. */
  betterLine: string | null;
}

export interface MoveContext {
  move: JudgedMove;
  fenBefore: string;
  fenAfter: string;
  before: Evaluation;
  after: Evaluation;
  /** Whether you played it, so the text can say "your queen" or "the queen". */
  yours: boolean;
}

/** Explains a move. An AI-written version can implement this same signature later. */
export type MoveCoach = (context: MoveContext) => MoveAdvice;

const NAMES = { inaccuracy: 'an inaccuracy', mistake: 'a mistake', blunder: 'a blunder' };
const percent = (value: number) => `${Math.round(value)}%`;

function mateFor(evaluation: Evaluation, color: 'white' | 'black'): number {
  if (evaluation.score.type !== 'mate') return 0;
  return color === 'white' ? evaluation.score.value : -evaluation.score.value;
}

const ROLES = ['queen', 'rook', 'bishop', 'knight', 'pawn'] as const;
const AMOUNTS = ['', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];

function listPieces(pieces: Partial<Record<(typeof ROLES)[number], number>>, queen: string) {
  const parts = ROLES.flatMap((role) => {
    const n = pieces[role] ?? 0;
    if (n <= 0) return [];
    if (role === 'queen' && n === 1) return [`${queen} queen`];
    return [`${AMOUNTS[n]} ${role}${n > 1 ? 's' : ''}`];
  });
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
}

/** What an exchange comes down to, such as "your queen for a rook". Null if it isn't a clean swap. */
export function describeLoss({ lost, won }: Exchange, queen: string): string | null {
  const roles = [...ROLES];
  // A promotion makes the count hard to put into a few words, so say nothing.
  if (roles.some((role) => lost[role] < 0 || won[role] < 0)) return null;
  const [mine, theirs] = [{ ...lost }, { ...won }];
  const cancel = (a: (typeof ROLES)[number], b: (typeof ROLES)[number]) => {
    const equal = Math.min(mine[a], theirs[b]);
    mine[a] -= equal;
    theirs[b] -= equal;
  };
  roles.forEach((role) => cancel(role, role));
  cancel('bishop', 'knight');
  cancel('knight', 'bishop');
  const what = listPieces(mine, queen);
  if (!what) return null;
  const back = listPieces(theirs, 'a');
  return back ? `${what} for ${back}` : what;
}

/** Only states what the engine measured, so it can't invent chess facts. */
export const explainMove: MoveCoach = ({ move, fenBefore, fenAfter, before, after, yours }) => {
  const best = moveToSan(fenBefore, before.line[0]);
  if (!move.severity || !best) {
    const isBest = before.line[0] === move.uci;
    const reason = isBest || !best ? '' : `The best move was ${best}.`;
    return {
      headline: isBest ? `${move.san} is the engine’s first choice` : `${move.san} is fine`,
      detail: reason,
      reason,
      betterLine: isBest || !best ? null : lineToText(fenBefore, before.line),
    };
  }

  const hadMate = mateFor(before, move.color);
  const facesMate = -mateFor(after, move.color);
  const reply = moveToSan(fenAfter, after.line[0]);
  const offered = exchangeOf(fenBefore, before.line, move.color);
  // Count from before the move, so an exchange the move itself started is included.
  const played = exchangeOf(fenBefore, [move.uci, ...after.line], move.color);
  const swing = isMaterialSwing(offered.gain - played.gain);
  const loss =
    swing && isMaterialSwing(-played.gain) ? describeLoss(played, yours ? 'your' : 'the') : null;
  const prize =
    swing && isMaterialSwing(offered.gain)
      ? describeLoss({ gain: -offered.gain, lost: offered.won, won: offered.lost }, 'the')
      : null;

  const sentences: string[] = [];
  if (facesMate > 0) sentences.push(`This allows mate in ${facesMate}, starting with ${reply}.`);
  else if (loss) sentences.push(`Loses ${loss}${reply ? `, starting with ${reply}` : ''}.`);
  if (hadMate > 0) sentences.push(`${best} forced mate in ${hadMate}.`);
  else if (prize) sentences.push(`${best} wins ${prize}.`);
  else sentences.push(`${best} was stronger.`);
  if (facesMate <= 0 && !loss && reply) sentences.push(`The strongest reply is ${reply}.`);
  const reason = sentences.join(' ');

  return {
    headline: `${move.san} is ${NAMES[move.severity]}`,
    detail: `${reason} Win chance fell from ${percent(move.before)} to ${percent(move.after)}.`,
    reason,
    betterLine: lineToText(fenBefore, before.line),
  };
};
