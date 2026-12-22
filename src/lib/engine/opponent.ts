import { startWorker, type EngineWorker } from './engine';

/** The range the engine can play in. Its scale isn't the same as chess.com's. */
export const STRENGTH = { min: 1320, max: 3190, step: 10 } as const;
/** Enough for its full strength, and still answered within a second or so. */
const NODES = 400_000;

/** A place to start from, given a chess.com rating. */
export const strengthFor = (rating: number | undefined) =>
  Math.min(STRENGTH.max, Math.max(STRENGTH.min, Math.round((rating ?? 0) / 10) * 10));

/** Stockfish, holding back to a chosen strength. */
export class Opponent {
  #worker: EngineWorker;
  /** Can change between moves. */
  strength: number;
  #set: number;
  #answer: { resolve: (uci: string) => void; reject: (error: Error) => void } | null = null;

  constructor(strength: number, start: () => EngineWorker = startWorker) {
    this.strength = this.#set = strength;
    this.#worker = start();
    this.#worker.onmessage = (event: MessageEvent) => {
      const uci = /^bestmove (\S+)/.exec(String(event.data))?.[1];
      if (!uci) return;
      this.#answer?.resolve(uci);
      this.#answer = null;
    };
    this.#worker.onerror = () => {
      this.#answer?.reject(new Error('The engine stopped unexpectedly'));
      this.#answer = null;
    };
    for (const line of [
      'uci',
      'setoption name Hash value 16',
      'setoption name UCI_LimitStrength value true',
      `setoption name UCI_Elo value ${strength}`,
      'ucinewgame',
    ]) {
      this.#worker.postMessage(line);
    }
  }

  /** Its reply after these moves from the starting position. Ask for one at a time. */
  reply(moves: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      this.#answer = { resolve, reject };
      if (this.strength !== this.#set) {
        this.#set = this.strength;
        this.#worker.postMessage(`setoption name UCI_Elo value ${this.strength}`);
      }
      this.#worker.postMessage(`position startpos moves ${moves.join(' ')}`);
      this.#worker.postMessage(`go nodes ${NODES}`);
    });
  }

  stop() {
    this.#answer = null;
    this.#worker.terminate();
  }
}
