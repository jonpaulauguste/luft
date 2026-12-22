<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { moveToSan, replay } from '../analysis/position';
  import { nextCard } from '../coach/training';
  import { app } from '../state/app.svelte';
  import { Explorer } from '../state/explorer.svelte';
  import type { Lesson, LessonLine } from '../theory/lessons';
  import {
    judgeAnswer,
    lineCard,
    nextLine,
    upTo,
    type Answer,
    type Depth,
  } from '../theory/practice';
  import type { Color } from '../types';
  import AnalysisBoard from './AnalysisBoard.svelte';
  import EngineLines from './EngineLines.svelte';
  import { capitalize, count } from './format';
  import SideLine from './SideLine.svelte';
  import Verdict from './Verdict.svelte';

  const { lesson, depth }: { lesson: Lesson; depth: Depth } = $props();
  const REPLY_MS = 500;

  let side = $state<Color>(untrack(() => lesson.side));
  const cardFor = (candidate: LessonLine) => app.cards.get(lineCard(lesson.id, candidate.id, side));

  let line = $state.raw(untrack(() => nextLine(lesson.lines, cardFor, Date.now())));
  let at = $state(0);
  let tried = $state.raw<{ san: string; answer: Answer } | null>(null);
  /** The answer is on the board, after a miss or because you asked. */
  let shown = $state(false);
  let missed = $state.raw<number[]>([]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(timer));

  const moves = $derived(upTo(line, depth));
  const played = $derived(replay(moves.map((move) => move.uci))!);
  const done = $derived(at === moves.length);
  const yourTurn = $derived(!done && (at % 2 === 0) === (side === 'white'));
  const expected = $derived(moves[at]);
  /** Your last move, whose idea is worth reading while the board replies. */
  const lastYours = $derived.by(() => {
    const ply = yourTurn || done ? at - 1 : at;
    const yours = (ply % 2 === 0) === (side === 'white') ? ply : ply - 1;
    return yours >= 0 && yours < at ? yours : null;
  });
  const reply = $derived(yourTurn && at > 0 ? moves[at - 1]! : null);

  const explorer = new Explorer(() => ({ fen: played.fens[at]!, you: side, open: done }));

  function answerBack() {
    clearTimeout(timer);
    if (yourTurn || done) return;
    timer = setTimeout(() => {
      at += 1;
      finishIfDone();
    }, REPLY_MS);
  }
  function begin(next: LessonLine) {
    explorer.leave();
    line = next;
    at = 0;
    tried = null;
    shown = false;
    missed = [];
    answerBack();
  }
  untrack(answerBack);

  function finishIfDone() {
    if (!done) return;
    const id = lineCard(lesson.id, line.id, side);
    void app.saveCard(nextCard(id, app.cards.get(id), missed.length === 0, Date.now()));
  }
  function miss() {
    if (!missed.includes(at)) missed = [...missed, at];
    shown = true;
  }
  function answer(uci: string) {
    if (done) return explorer.play(uci);
    if (!yourTurn) return;
    const san = moveToSan(played.fens[at]!, uci)!;
    const verdict = judgeAnswer(lesson.lines, line, at, { uci, san });
    if (verdict.kind === 'right') {
      tried = null;
      shown = false;
      at += 1;
      finishIfDone();
      answerBack();
      return;
    }
    tried = { san, answer: verdict };
    if (verdict.kind === 'wrong') miss();
  }
  const another = () => begin(nextLine(lesson.lines, cardFor, Date.now(), line.id));

  function onkeydown(event: KeyboardEvent) {
    if (!done || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof HTMLInputElement || document.querySelector('dialog[open]')) return;
    const act = {
      ArrowLeft: () => explorer.step(-1),
      ArrowRight: () => explorer.step(1),
      Escape: () => explorer.leave(),
    }[event.key];
    if (!act) return;
    event.preventDefault();
    act();
  }
  const label = (ply: number) =>
    `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'} ${moves[ply]!.san}`;
</script>

<svelte:window {onkeydown} />

<div class="layout">
  <div class="board">
    <AnalysisBoard
      {explorer}
      orientation={side}
      lastMove={explorer.lastMove ?? moves[at - 1]?.uci ?? null}
      arrows={shown && expected ? [{ uci: expected.uci, brush: 'green' }] : []}
      onmove={yourTurn || done ? answer : undefined}
      label="{yourTurn ? 'Your move' : done ? 'End of the line' : 'The board is replying'}. FEN
      {explorer.fen}"
    />
  </div>

  <div class="side">
    <div class="row between">
      <p>
        <strong>{line.name}</strong><br />
        <span class="soft numeric">
          Move {Math.min(Math.floor(at / 2) + 1, Math.ceil(moves.length / 2))} of
          {Math.ceil(moves.length / 2)}
        </span>
      </p>
      <button
        class="button"
        onclick={() => {
          side = side === 'white' ? 'black' : 'white';
          begin(nextLine(lesson.lines, cardFor, Date.now()));
        }}
      >
        Play {side === 'white' ? 'Black' : 'White'} instead
      </button>
    </div>

    {#if done && explorer.exploring}
      <SideLine {explorer} home="the end of the line" onleave={() => explorer.leave()} />
    {:else if done}
      <Verdict
        kind={missed.length === 0 ? 'best' : null}
        celebrate={missed.length === 0}
        title={missed.length === 0
          ? 'You know this line'
          : `${count(missed.length, 'move')} to look at again`}
      >
        {#if missed.length === 0}
          <p>It comes back in a while, to check it stuck.</p>
        {:else}
          <p>This line comes back in ten minutes.</p>
          <ul>
            {#each missed as ply (ply)}
              <li><strong>{label(ply)}</strong> {moves[ply]!.note ?? ''}</li>
            {/each}
          </ul>
        {/if}
      </Verdict>
      <div class="row">
        <button class="button primary" onclick={another}>Next line</button>
        <button class="button" onclick={() => begin(line)}>Play it again</button>
        <a class="button" href="#/openings/{lesson.id}">Back to the lesson</a>
      </div>
      <EngineLines {explorer} />
    {:else}
      {#key `${at} ${tried?.san} ${shown}`}
        <Verdict
          kind={tried?.answer.kind === 'wrong' ? 'mistake' : null}
          title={shown && expected
            ? tried
              ? `Not ${tried.san}. The move is ${expected.san}`
              : `The move is ${expected.san}`
            : tried?.answer.kind === 'other-line'
              ? `${tried.san} is good too`
              : tried?.answer.kind === 'playable'
                ? `${tried.san} is a real move here`
                : yourTurn
                  ? `Your move as ${capitalize(side)}`
                  : 'The board replies…'}
        >
          {#if shown && expected}
            {#if expected.note}<p>{expected.note}</p>{/if}
            <p>Play it on the board to go on.</p>
          {:else if tried?.answer.kind === 'other-line'}
            <p>It belongs to “{tried.answer.name}”. This line goes another way, so try again.</p>
          {:else if tried?.answer.kind === 'playable'}
            <p>
              Strong players chose it in {count(tried.answer.games, 'game')}. This line goes another
              way, so try again.
            </p>
          {:else if at === 0}
            <p>Play your side from memory. The board plays the other side.</p>
          {/if}
        </Verdict>
      {/key}
      {#if yourTurn && !shown}
        <button class="button show" onclick={() => ((tried = null), miss())}>Show the move</button>
      {/if}
      {#if !shown && (reply || lastYours !== null)}
        <dl>
          {#if lastYours !== null && moves[lastYours]!.note}
            <dt>You played {label(lastYours)}</dt>
            <dd>{moves[lastYours]!.note}</dd>
          {/if}
          {#if reply}
            <dt>{capitalize(side === 'white' ? 'black' : 'white')} played {label(at - 1)}</dt>
            {#if reply.note}<dd>{reply.note}</dd>{/if}
          {/if}
        </dl>
      {/if}
    {/if}
  </div>
</div>

<style>
  .layout {
    display: grid;
    /* As large as the window's height allows, while the text keeps a readable width. */
    grid-template-columns: minmax(0, max(24rem, calc(100dvh - 8.5rem))) minmax(20rem, 1fr);
    gap: 2.5rem;
    align-items: start;
  }
  .side {
    display: grid;
    gap: 1.25rem;
    min-width: 0;
  }
  .between {
    justify-content: space-between;
  }
  .show {
    justify-self: start;
  }
  li + li {
    margin-top: 0.5rem;
  }
  dt {
    font-weight: 700;
  }
  dd + dt {
    margin-top: 0.9rem;
  }
  @media (max-width: 1000px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
      gap: 1.25rem;
    }
    .board {
      width: 100%;
      max-width: 40rem;
      margin-inline: auto;
    }
  }
</style>
