import { positionKey } from '../book/key';
import type { Color } from '../types';
import { positionFrom, type Replay } from './position';

export interface Ending {
  winner: Color | null;
  /** For example "by checkmate". */
  how: string;
}

/** Whether the rules end the game here, including the draws that depend on earlier positions. */
export function endingOf({ fens, moves, end }: Replay): Ending | null {
  if (end === 'checkmate') return { winner: moves.at(-1)!.color, how: 'by checkmate' };
  const last = fens.at(-1)!;
  if (end) {
    const stuck = positionFrom(last).isStalemate();
    return { winner: null, how: stuck ? 'by stalemate' : 'by insufficient material' };
  }
  const key = positionKey(last);
  if (fens.filter((fen) => positionKey(fen) === key).length >= 3) {
    return { winner: null, how: 'by repetition' };
  }
  if (Number(last.split(' ')[4]) >= 100) return { winner: null, how: 'by the 50-move rule' };
  return null;
}
