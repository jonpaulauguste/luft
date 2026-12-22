import type { Evaluation } from '../types';
import { LINE_LENGTH, startWorker, type EngineWorker } from './engine';
import { parseInfo, parseProgress } from './uci';

/** Enough to be steady, small enough not to drain a battery. A few seconds on a laptop. */
export const LIVE_NODES = 2_000_000;
/** From here on, results change little enough to put into words. */
export const STEADY_NODES = 400_000;
const LINES = 3;

export interface LiveResult {
  /** Best first. */
  lines: Evaluation[];
  nodes: number;
  done: boolean;
}

export type LiveListener = (fen: string, result: LiveResult) => void;

/** One engine that follows you around the board and reports as it thinks. */
export class LiveEngine {
  #worker: EngineWorker | null = null;
  #searching: string | null = null;
  #stopping = false;
  #queue: string[] = [];
  #latest: LiveResult = { lines: [], nodes: 0, done: false };

  constructor(
    private readonly onresult: LiveListener,
    private readonly onfail: () => void,
    private readonly start: () => EngineWorker = startWorker,
    private readonly nodes = LIVE_NODES,
  ) {}

  /** Looks at these positions in order. Drops whatever isn't among them. */
  watch(fens: string[]) {
    if (this.#searching !== null && this.#searching === fens[0] && !this.#stopping) {
      this.#queue = fens.slice(1);
      return;
    }
    this.#queue = [...fens];
    if (this.#searching === null) this.#next();
    else if (!this.#stopping) {
      this.#stopping = true;
      this.#worker?.postMessage('stop');
    }
  }

  close() {
    this.#worker?.terminate();
    this.#worker = this.#searching = null;
    this.#stopping = false;
    this.#queue = [];
  }

  #open(): EngineWorker {
    const worker = this.start();
    worker.onmessage = (event: MessageEvent) => this.#read(String(event.data));
    worker.onerror = () => {
      this.close();
      this.onfail();
    };
    worker.postMessage('uci');
    worker.postMessage('setoption name Hash value 32');
    worker.postMessage(`setoption name MultiPV value ${LINES}`);
    return worker;
  }

  #next() {
    const fen = this.#queue.shift();
    if (!fen) return;
    this.#worker ??= this.#open();
    this.#searching = fen;
    this.#latest = { lines: [], nodes: 0, done: false };
    this.#worker.postMessage(`position fen ${fen}`);
    this.#worker.postMessage(`go nodes ${this.nodes}`);
  }

  #read(text: string) {
    const fen = this.#searching;
    if (fen === null) return;
    if (text.startsWith('bestmove')) {
      // A stopped search belongs to a position you've already left.
      if (!this.#stopping && this.#latest.lines.length > 0) {
        this.onresult(fen, { ...this.#latest, done: true });
      }
      this.#searching = null;
      this.#stopping = false;
      this.#next();
      return;
    }
    if (this.#stopping) return;
    const info = parseInfo(text, fen.split(' ')[1] === 'b' ? 'black' : 'white');
    if (!info) return;
    const { rank, nodes } = parseProgress(text);
    const line = { score: info.score, line: info.line.slice(0, LINE_LENGTH), nodes };
    const { lines } = this.#latest;
    // Lines arrive one at a time, so the older ones below may still hold this move.
    const below = lines.slice(rank).filter((other) => other.line[0] !== line.line[0]);
    this.#latest = { lines: [...lines.slice(0, rank - 1), line, ...below], nodes, done: false };
    this.onresult(fen, this.#latest);
  }
}
