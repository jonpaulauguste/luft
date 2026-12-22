import { explainMove, type MoveAdvice } from '../coach/review';
import type { Analysis, Color, Evaluation } from '../types';
import { judgeMoves, THRESHOLDS, type JudgedMove, type Severity } from './judge';
import { replay, type Replay } from './position';

/** A move after which the evaluation jumped, for or against you. */
export interface Swing {
  ply: number;
  uci: string;
  san: string;
  yours: boolean;
  /** You tried it in practice, but it isn't in the moves on the board. */
  tried: boolean;
  severity: Severity;
  /** Your win chance before and after. */
  from: number;
  to: number;
  /** What it lost, and what was better. */
  why: string;
  better: string | null;
}

interface Moment {
  move: JudgedMove;
  ply: number;
  fens: [before: string, after: string];
  looks: [before: Evaluation, after: Evaluation];
  you: Color;
  tried: boolean;
}

function describe({ move, ply, fens, looks, you, tried }: Moment): Swing {
  const yours = move.color === you;
  const [before, after] = looks;
  // Only a move that did give something away gets here, even if the engine is in two minds.
  const severity = move.severity ?? 'inaccuracy';
  const [fenBefore, fenAfter] = fens;
  const context = { move: { ...move, severity }, fenBefore, fenAfter, before, after, yours };
  const chance = (theirs: number) => (yours ? theirs : 100 - theirs);
  return {
    ...{ ply, uci: move.uci, san: move.san, yours, tried, severity },
    from: chance(move.before),
    to: chance(move.after),
    why: explainMove(context).reason,
    better: before.line[0] && before.line[0] !== move.uci ? before.line[0] : null,
  };
}

/** Every big jump from the given move on, by either side, in the order they came. */
export function swingsIn(played: Replay, analysis: Analysis, you: Color, start = 0): Swing[] {
  const { positions } = analysis;
  return judgeMoves(played.moves, positions)
    .filter(({ ply, loss }) => ply >= start && loss >= THRESHOLDS.mistake)
    .map((move) => {
      const { ply } = move;
      const fens: Moment['fens'] = [played.fens[ply]!, played.fens[ply + 1]!];
      const looks: Moment['looks'] = [positions[ply]!, positions[ply + 1]!];
      return describe({ move, ply, fens, looks, you, tried: false });
    });
}

/** What to say about any move that was looked back at. */
export function adviceOn(
  played: Replay,
  { positions }: Analysis,
  you: Color,
  ply: number,
): MoveAdvice & { severity: Severity | null; best: boolean } {
  const [before, after] = [positions[ply]!, positions[ply + 1]!];
  const [fenBefore, fenAfter] = [played.fens[ply]!, played.fens[ply + 1]!];
  const move = judgeMoves([played.moves[ply]!], [before, after])[0]!;
  const yours = move.color === you;
  return {
    ...explainMove({ move, fenBefore, fenAfter, before, after, yours }),
    severity: move.severity,
    best: before.line[0] === move.uci,
  };
}

/** A move you tried in practice that had to be taken back. */
export function triedMove(ply: number, fen: string, uci: string, looks: Moment['looks']): Swing {
  const { moves, fens } = replay([uci], fen)!;
  const move = judgeMoves(moves, looks)[0]!;
  return describe({ move, ply, fens: [fen, fens[1]!], looks, you: move.color, tried: true });
}
