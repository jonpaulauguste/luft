import { pickCasually, spreadFor, type Option } from './casual';
import { startWorker, type EngineWorker } from './engine';
import { parseInfo, parseProgress } from './uci';

/** How strong the board can play. The scale isn't the same as chess.com's. */
export const STRENGTH = { min: 400, max: 3190, step: 10 } as const;
/** As far down as the engine can hold itself back. Below this, Luft picks its weaker moves. */
const ENGINE_MIN = 1320;
/** Enough for its full strength, and still answered within a second or so. */
const FULL_SEARCH = 'go nodes 400000';
/** The spreads were measured with this search, so change them together. */
const CASUAL_SEARCH = 'go depth 5 nodes 60000';
const CASUAL_CHOICES = 60;
/** Where to start without a rating. */
const UNRATED = 1000;

/** A place to start from, given a chess.com rating. */
export const strengthFor = (rating: number | undefined) =>
  Math.min(STRENGTH.max, Math.max(STRENGTH.min, Math.round((rating ?? UNRATED) / 10) * 10));

/** Stockfish, holding back to a chosen strength. */
export class Opponent {
  #worker: EngineWorker;
  /** Can change between moves. */
  strength: number;
  #set: number | null = null;
  #options: Option[] = [];
  #answer: { resolve: (uci: string) => void; reject: (error: Error) => void } | null = null;

  constructor(strength: number, start: () => EngineWorker = startWorker) {
    this.strength = strength;
    this.#worker = start();
    this.#worker.onmessage = (event: MessageEvent) => {
      const text = String(event.data);
      const best = /^bestmove (\S+)/.exec(text)?.[1];
      if (!best) return this.#consider(text);
      const casual = this.#set! < ENGINE_MIN && this.#options.length > 0;
      this.#answer?.resolve(casual ? pickCasually(this.#options, spreadFor(this.#set!)) : best);
      this.#answer = null;
    };
    this.#worker.onerror = () => {
      this.#answer?.reject(new Error('The engine stopped unexpectedly'));
      this.#answer = null;
    };
    for (const line of ['uci', 'setoption name Hash value 16', 'ucinewgame']) {
      this.#worker.postMessage(line);
    }
  }

  /** Its reply after these moves from the starting position. Ask for one at a time. */
  reply(moves: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      this.#answer = { resolve, reject };
      this.#adjust();
      this.#options = [];
      this.#worker.postMessage(`position startpos moves ${moves.join(' ')}`);
      this.#worker.postMessage(this.#set! < ENGINE_MIN ? CASUAL_SEARCH : FULL_SEARCH);
    });
  }

  /** Keeps what the deepest look so far thinks of each move. */
  #consider(text: string) {
    // Read as White's, the score stays with whoever moves.
    const info = parseInfo(text, 'white');
    if (!info) return;
    if (parseProgress(text).rank === 1) this.#options = [];
    const { type, value } = info.score;
    const score = type === 'cp' ? value : value > 0 ? Infinity : -Infinity;
    this.#options.push({ uci: info.line[0]!, score });
  }

  #adjust() {
    if (this.strength === this.#set) return;
    this.#set = this.strength;
    const casual = this.strength < ENGINE_MIN;
    this.#worker.postMessage(`setoption name MultiPV value ${casual ? CASUAL_CHOICES : 1}`);
    this.#worker.postMessage(`setoption name UCI_LimitStrength value ${!casual}`);
    if (!casual) this.#worker.postMessage(`setoption name UCI_Elo value ${this.strength}`);
  }

  stop() {
    this.#answer = null;
    this.#worker.terminate();
  }
}
