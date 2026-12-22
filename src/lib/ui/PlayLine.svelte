<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { THRESHOLDS } from '../analysis/judge';
  import { moveToSan, replay } from '../analysis/position';
  import { nextCard } from '../coach/training';
  import { Scales } from '../engine/weigh';
  import { app } from '../state/app.svelte';
  import { Explorer } from '../state/explorer.svelte';
  import { openingsAfter, type Lesson, type LessonEntry, type LessonLine } from '../theory/lessons';
  import { judgeAnswer, lineCard, nextLine, upTo, type Depth } from '../theory/practice';
  import type { Color } from '../types';
  import AnalysisBoard from './AnalysisBoard.svelte';
  import EngineLines from './EngineLines.svelte';
  import { capitalize, count } from './format';
  import SideLine from './SideLine.svelte';
  import Verdict from './Verdict.svelte';

  interface Props {
    lesson: Lesson;
    depth: Depth;
    /** Asks for this line only. Otherwise the lesson decides what comes next. */
    only?: { line: LessonLine; side: Color };
    /** What to do after the line, instead of going on to another one. */
    onnext?: () => void;
    /** Starts a game against the engine from the end of the line. */
    onplayon?: (moves: string[], side: Color) => void;
  }
  const { lesson, depth, only, onnext, onplayon }: Props = $props();
  const REPLY_MS = 500;
  /** Longer after a move of your own, to see what the line plays instead. */
  const DETOUR_MS = 1600;

  let side = $state<Color>(untrack(() => only?.side ?? lesson.side));
  const cardFor = (candidate: LessonLine) => app.cards.get(lineCard(lesson.id, candidate.id, side));

  let line = $state.raw(untrack(() => only?.line ?? nextLine(lesson.lines, cardFor, Date.now())));
  const isNew = untrack(() => !cardFor(line));
  let at = $state(0);
  /** A move that gives too much away. */
  let wrong = $state<string | null>(null);
  /** Moves of yours that were fine, though the line plays something else. */
  let own = $state.raw<{ ply: number; san: string; why: string }[]>([]);
  /** The answer is on the board, after a miss or because you asked. */
  let shown = $state(false);
  let missed = $state.raw<number[]>([]);
  /** Your move belongs to other openings, so you choose which one to play. */
  let fork = $state.raw<{ san: string; to: LessonEntry[] } | null>(null);
  /** Your move belongs to another line of the lesson, which the board follows from there. */
  let joined = $state.raw<{ ply: number; san: string } | null>(null);
  /** The move the engine is looking at. */
  let checking = $state<string | null>(null);
  let failed = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const scales = new Scales();
  onDestroy(() => {
    clearTimeout(timer);
    scales.stop();
  });

  const moves = $derived(upTo(line, depth));
  const played = $derived(replay(moves.map((move) => move.uci))!);
  const practisable = $derived(lesson.lines.filter(({ trap }) => !trap));
  const done = $derived(at === moves.length);
  const yourTurn = $derived(!done && (at % 2 === 0) === (side === 'white'));
  const expected = $derived(moves[at]);
  /** Past the shared theory, where the moves come from one game. */
  const inGame = $derived(at >= line.shared && !done);
  /** Your last move, whose idea is worth reading while the board replies. */
  const lastYours = $derived.by(() => {
    const ply = yourTurn || done ? at - 1 : at;
    const yours = (ply % 2 === 0) === (side === 'white') ? ply : ply - 1;
    return yours >= 0 && yours < at ? yours : null;
  });
  const reply = $derived(yourTurn && at > 0 ? moves[at - 1]! : null);

  const explorer = new Explorer(() => ({ fen: played.fens[at]!, you: side, open: done }));

  /** What just happened, while the board replies and until you move again. */
  const justPlayed = $derived(at - (yourTurn ? 2 : 1));
  const detour = $derived(own.find(({ ply }) => ply === justPlayed));
  const switched = $derived(joined?.ply === justPlayed ? joined : null);

  function answerBack(pause = REPLY_MS) {
    clearTimeout(timer);
    if (yourTurn || done) return;
    timer = setTimeout(() => {
      at += 1;
      finishIfDone();
    }, pause);
  }
  function begin(next: LessonLine) {
    explorer.leave();
    line = next;
    at = 0;
    wrong = fork = joined = null;
    own = [];
    shown = failed = false;
    checking = null;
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
  /** Puts the line's own move on the board and goes on. */
  function advance(pause?: number) {
    wrong = fork = null;
    shown = false;
    at += 1;
    finishIfDone();
    answerBack(pause);
  }
  function accept(san: string, why: string) {
    own = [...own, { ply: at, san, why }];
    advance(DETOUR_MS);
  }
  function answer(uci: string) {
    if (done) return explorer.play(uci);
    if (!yourTurn || checking) return;
    failed = false;
    fork = null;
    const san = moveToSan(played.fens[at]!, uci)!;
    const soFar = moves.slice(0, at).map((move) => move.uci);
    const elsewhere = openingsAfter([...soFar, uci], side, lesson.id);
    const verdict = judgeAnswer(lesson.lines, line, at, { uci, san });
    if (verdict.kind === 'right') advance();
    else if (verdict.kind === 'other-line') {
      joined = { ply: at, san };
      line = verdict.line;
      advance();
    } else if (elsewhere.length > 0) {
      wrong = null;
      fork = { san, to: elsewhere };
    } else if (verdict.kind === 'playable')
      accept(san, `Strong players chose it in ${count(verdict.games, 'game')}.`);
    else void compare(uci, san);
  }
  /** The line's move is rarely the only good one, so let the engine compare yours with it. */
  async function compare(uci: string, san: string) {
    const [asked, ply, fen] = [line, at, played.fens[at]!];
    checking = san;
    wrong = null;
    try {
      const theirs = await scales.chanceAfter(fen, moves[ply]!.uci);
      const yours = await scales.chanceAfter(fen, uci);
      if (line !== asked || at !== ply) return;
      if (theirs - yours < THRESHOLDS.inaccuracy) {
        accept(san, '');
      } else {
        wrong = san;
        miss();
      }
    } catch {
      failed = line === asked && at === ply;
    } finally {
      checking = null;
    }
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
      onmove={(yourTurn && !checking) || done ? answer : undefined}
      label="{yourTurn ? 'Your move' : done ? 'End of the line' : 'The board is replying'}. FEN
      {explorer.fen}"
    />
  </div>

  <div class="side">
    <div class="row between">
      <p>
        <label>
          <span class="visually-hidden">Line</span>
          <select
            value={line.id}
            onchange={(event) =>
              begin(practisable.find(({ id }) => id === event.currentTarget.value)!)}
          >
            {#each practisable as { id, name } (id)}<option value={id}>{name}</option>{/each}
          </select>
        </label>
        <span class="soft numeric">
          Move {Math.min(Math.floor(at / 2) + 1, Math.ceil(moves.length / 2))} of
          {Math.ceil(moves.length / 2)}
        </span>
      </p>
      {#if !only}
        <button
          class="button"
          onclick={() => {
            side = side === 'white' ? 'black' : 'white';
            begin(nextLine(lesson.lines, cardFor, Date.now()));
          }}
        >
          Play {side === 'white' ? 'Black' : 'White'} instead
        </button>
      {/if}
    </div>

    {#if done && explorer.exploring}
      <SideLine {explorer} home="the end of the line" onleave={() => explorer.leave()} />
    {:else if done}
      <Verdict
        kind={missed.length === 0 ? 'best' : null}
        celebrate={missed.length === 0}
        title={missed.length === 0
          ? own.length > 0
            ? 'You got through this line'
            : 'You know this line'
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
        {#if own.length > 0}
          <p>Your own moves here were fine. The line plays:</p>
          <ul>
            {#each own as { ply, san } (ply)}
              <li><strong>{label(ply)}</strong> where you played {san}</li>
            {/each}
          </ul>
        {/if}
      </Verdict>
      <div class="row">
        <button class="button primary" onclick={onnext ?? another}>
          {onnext ? 'Next' : 'Next line'}
        </button>
        <button class="button" onclick={() => begin(line)}>Play it again</button>
        {#if onplayon}
          <button
            class="button"
            onclick={() =>
              onplayon(
                moves.map((move) => move.uci),
                side,
              )}
          >
            Play on from here
          </button>
        {/if}
        <a class="button" href="#/openings/{lesson.id}">
          {onnext ? 'Open the lesson' : 'Back to the lesson'}
        </a>
      </div>
      <EngineLines {explorer} />
    {:else}
      {#key `${detour ? `after ${detour.ply}` : at} ${line.id} ${wrong} ${fork?.san} ${shown} ${checking} ${failed}`}
        <Verdict
          kind={checking || failed || fork
            ? null
            : wrong
              ? 'mistake'
              : (detour || switched) && !shown
                ? 'good'
                : null}
          title={checking
            ? `Checking ${checking}…`
            : failed
              ? 'Couldn’t check that move'
              : fork
                ? fork.to.length === 1
                  ? `${fork.san} heads for the ${fork.to[0]!.name}`
                  : `${fork.san} heads for another opening`
                : shown && expected
                  ? wrong
                    ? `Not ${wrong}. The move is ${expected.san}`
                    : `The move is ${expected.san}`
                  : detour
                    ? `${detour.san} is fine too`
                    : switched
                      ? `${switched.san} is another line`
                      : yourTurn
                        ? `Your move as ${capitalize(side)}`
                        : 'The board replies…'}
        >
          {#if failed}
            <p>The chess engine stopped. Try the move again.</p>
          {:else if checking}
            <p>Comparing it with the line’s move.</p>
          {:else if fork}
            <p>
              You’re practising the {lesson.name}, where this line plays another move. Which one do
              you want to play?
            </p>
            <div class="row">
              {#each fork.to as { id, name } (id)}
                <a class="button primary" href="#/openings/{id}/play">{name}</a>
              {/each}
              <button class="button other" onclick={() => accept(fork!.san, 'It leads elsewhere.')}>
                Stay in this line
              </button>
            </div>
          {:else if shown && expected}
            {#if wrong}<p>{wrong} gives too much away here.</p>{/if}
            {#if expected.note}<p>{expected.note}</p>{/if}
            <p>Play {expected.san} on the board to go on.</p>
          {:else if detour}
            <p>
              {detour.why} This line plays <strong>{moves[detour.ply]!.san}</strong>, so that’s on
              the board now.
            </p>
            <p>{yourTurn ? `Your move as ${capitalize(side)}.` : 'The board replies…'}</p>
          {:else if switched}
            <p>
              It belongs to <strong>{line.name}</strong>, so that’s the line you’re on now.
            </p>
            <p>{yourTurn ? `Your move as ${capitalize(side)}.` : 'The board replies…'}</p>
          {:else if at === 0}
            <p>
              Play your side from memory. The board plays the other side. Another good move won’t
              count as a miss.
            </p>
            {#if only && isNew}
              <p>
                This line is new to you.
                <a href="#/openings/{lesson.id}">Read through it first</a> if you like.
              </p>
            {/if}
          {:else if inGame && line.model}
            <p>Theory has split, so this follows {line.model.title}.</p>
          {/if}
        </Verdict>
      {/key}
      <div class="row">
        {#if yourTurn && !shown && !checking}
          <button class="button" onclick={() => ((wrong = fork = null), miss())}>
            Show the move
          </button>
        {/if}
        <button class="button" onclick={onnext ?? another}>Skip this line</button>
      </div>
      {#if !shown && (reply || lastYours !== null)}
        <dl>
          {#if lastYours !== null && moves[lastYours]!.note}
            <dt>{detour ? 'The line played' : 'You played'} {label(lastYours)}</dt>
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
  .between p {
    display: grid;
    gap: 0.35rem;
    min-width: 0;
  }
  select {
    width: 100%;
    min-height: 2.75rem;
    padding: 0.4rem 0.7rem;
    border: 2px solid var(--raised);
    border-radius: var(--radius);
    background: var(--raised);
    font-weight: 700;
  }
  .other {
    --edge: color-mix(in srgb, var(--sheet) 78%, var(--ink));
    background: var(--sheet);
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
