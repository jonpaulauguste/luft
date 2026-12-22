import { onDestroy } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { judgeMoves } from '../analysis/judge';
import { finalEvaluation, replay } from '../analysis/position';
import { append, EMPTY, extend, step, type Variation } from '../analysis/variation';
import { explainMove, type MoveAdvice } from '../coach/review';
import { LiveEngine, STEADY_NODES, type LiveResult } from '../engine/live';
import type { Color, Evaluation } from '../types';

const KEY = 'luft-engine';
const PLAY_OUT_MS = 650;

/** Whether the evaluation bar and engine lines are shown. */
class EngineView {
  #shown = $state(localStorage.getItem(KEY) !== 'hidden');
  get shown() {
    return this.#shown;
  }
  set shown(shown: boolean) {
    this.#shown = shown;
    localStorage.setItem(KEY, shown ? 'shown' : 'hidden');
  }
}
export const engineView = new EngineView();

export interface Origin {
  fen: string;
  /** From the saved analysis, shown until the live engine has looked deeper. */
  saved?: Evaluation;
  /** Who you are in this game. */
  you: Color;
  /** False while an evaluation would give the answer away. */
  open: boolean;
}

export interface Verdict extends MoveAdvice {
  severity: 'inaccuracy' | 'mistake' | 'blunder' | null;
  best: boolean;
  /** The engine's choice, if you played something else. */
  better: string | null;
}

/** Lets you try moves from any position, with an engine that follows along. */
export class Explorer {
  #origin: () => Origin;
  #state = $state.raw<{ fen: string; line: Variation }>({ fen: '', line: EMPTY });
  #live = new SvelteMap<string, LiveResult>();
  #engine = new LiveEngine(
    (fen, result) => {
      if (!this.#live.has(fen) && this.#live.size > 300) this.#live.clear();
      this.#live.set(fen, result);
    },
    () => (this.failed = true),
  );
  #timer: ReturnType<typeof setTimeout> | undefined;
  failed = $state(false);

  // A side line belongs to the position it started from. Moving elsewhere drops it.
  line = $derived.by(() => (this.#state.fen === this.#origin().fen ? this.#state.line : EMPTY));
  played = $derived.by(() => replay(this.line.moves, this.#origin().fen)!);
  exploring = $derived(this.line.moves.length > 0);
  fen = $derived(this.played.fens[this.line.at]!);
  lastMove = $derived(this.line.moves[this.line.at - 1] ?? null);
  open = $derived.by(() => this.#origin().open);
  evaluation = $derived(this.#evaluate(this.fen));
  /** The engine's best lines here, best first. */
  lines = $derived.by(() => {
    const live = this.#live.get(this.fen);
    if (live) return live.lines;
    return this.evaluation?.line.length ? [this.evaluation] : [];
  });
  thinking = $derived(this.#wanted().length > 0 && !this.failed);

  constructor(origin: () => Origin) {
    this.#origin = origin;
    $effect(() => {
      const wanted = this.#wanted();
      if (!this.failed) this.#engine.watch(wanted);
    });
    onDestroy(() => {
      this.#halt();
      this.#engine.close();
    });
  }

  /** How the move that led here compares with the best one. Null until the engine is sure. */
  verdict = $derived.by((): Verdict | null => {
    const { at } = this.line;
    if (at === 0) return null;
    const [fenBefore, fenAfter] = [this.played.fens[at - 1]!, this.played.fens[at]!];
    const [before, after] = [this.#evaluate(fenBefore), this.#evaluate(fenAfter)];
    if (!before || !after || !this.#steady(fenBefore) || !this.#steady(fenAfter)) return null;
    const move = judgeMoves([this.played.moves[at - 1]!], [before, after])[0]!;
    const yours = move.color === this.#origin().you;
    const choice = before.line[0] ?? null;
    return {
      ...explainMove({ move, fenBefore, fenAfter, before, after, yours }),
      severity: move.severity,
      best: choice === move.uci,
      better: choice === move.uci ? null : choice,
    };
  });

  #evaluate(fen: string): Evaluation | null {
    const live = this.#live.get(fen);
    const { fen: start, saved } = this.#origin();
    const known = fen === start ? saved : undefined;
    if (live?.lines[0] && live.nodes >= (known?.nodes ?? 0)) return live.lines[0];
    return known ?? live?.lines[0] ?? finalEvaluation(fen);
  }

  #steady(fen: string): boolean {
    const live = this.#live.get(fen);
    return !!live?.done || (this.#evaluate(fen)?.nodes ?? 0) >= STEADY_NODES;
  }

  /** The position on the board first, then the one before it if the comparison needs it. */
  #wanted(): string[] {
    const { open } = this.#origin();
    if (!open || (!engineView.shown && !this.exploring)) return [];
    const before = this.line.at > 0 ? this.played.fens[this.line.at - 1]! : null;
    const wanted = this.#live.get(this.fen)?.done || finalEvaluation(this.fen) ? [] : [this.fen];
    if (before && !this.#steady(before)) wanted.push(before);
    return wanted;
  }

  #set(line: Variation) {
    this.#state = { fen: this.#origin().fen, line };
  }
  play(uci: string) {
    this.#halt();
    this.#set(extend(this.line, uci));
  }
  /** Plays a whole line, a move at a time, until you do something else. */
  playOut(ucis: string[]) {
    this.#halt();
    this.#set(append(this.line, ucis));
    const next = () => {
      this.#set(step(this.line, 1));
      if (this.line.at < this.line.moves.length) this.#timer = setTimeout(next, PLAY_OUT_MS);
    };
    next();
  }
  #halt() {
    clearTimeout(this.#timer);
  }
  step(by: number) {
    this.#halt();
    this.#set(step(this.line, by));
  }
  /** Shows the position after the given number of moves. */
  show(at: number) {
    this.#halt();
    this.#set({ ...this.line, at });
  }
  leave() {
    this.#halt();
    this.#set(EMPTY);
  }
  retry() {
    this.failed = false;
  }
}
