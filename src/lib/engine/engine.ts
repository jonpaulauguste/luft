import type { Evaluation } from '../types';
import { parseInfo, type EngineInfo } from './uci';

/** The part of Worker we use, so tests can stand in for it. */
export type EngineWorker = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>;

export const startWorker = (): EngineWorker =>
  new Worker(new URL(`engine/${__ENGINE_VERSION__}/stockfish-19-lite-single.js`, document.baseURI));

/** The longest saved line. Longer ones only take up storage. */
export const LINE_LENGTH = 10;

/** One Stockfish worker. Handles one position at a time. */
export class Engine {
  #worker: EngineWorker;
  #finish: ((result: Evaluation) => void) | null = null;
  #fail: ((error: Error) => void) | null = null;
  #latest: EngineInfo | null = null;
  #turn: 'white' | 'black' = 'white';
  #nodes = 0;

  constructor(start: () => EngineWorker = startWorker) {
    this.#worker = start();
    this.#worker.onmessage = (event: MessageEvent) => this.#read(String(event.data));
    this.#worker.onerror = () => this.#fail?.(new Error('The engine stopped unexpectedly'));
    this.#worker.postMessage('uci');
    this.#worker.postMessage('setoption name Hash value 16');
  }

  /**
   * A fresh look forgets what the engine saw before, so the result depends on this position alone.
   * Without it, the engine builds on the position it just looked at.
   */
  evaluate(fen: string, nodes: number, fresh = true): Promise<Evaluation> {
    return new Promise((resolve, reject) => {
      this.#finish = resolve;
      this.#fail = reject;
      this.#latest = null;
      this.#turn = fen.split(' ')[1] === 'b' ? 'black' : 'white';
      this.#nodes = nodes;
      if (fresh) this.#worker.postMessage('ucinewgame');
      this.#worker.postMessage(`position fen ${fen}`);
      this.#worker.postMessage(`go nodes ${nodes}`);
    });
  }

  stop() {
    this.#worker.terminate();
    this.#fail?.(new DOMException('Engine stopped', 'AbortError'));
  }

  #read(text: string) {
    this.#latest = parseInfo(text, this.#turn) ?? this.#latest;
    if (!text.startsWith('bestmove')) return;
    if (this.#latest) {
      const { score, line } = this.#latest;
      this.#finish?.({ score, line: line.slice(0, LINE_LENGTH), nodes: this.#nodes });
    } else {
      this.#fail?.(new Error('The engine returned no evaluation'));
    }
    this.#finish = this.#fail = null;
  }
}
