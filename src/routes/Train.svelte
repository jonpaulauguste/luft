<script lang="ts">
  import { makeFen } from 'chessops/fen';
  import { parseSan } from 'chessops/san';
  import { parseSquare, parseUci } from 'chessops/util';
  import { onDestroy } from 'svelte';
  import { DEEP_NODES } from '../lib/analysis/analyze';
  import type { Mistake } from '../lib/analysis/insights';
  import { THRESHOLDS, winChance } from '../lib/analysis/judge';
  import { lineToText, moveToSan, positionFrom, standardUci } from '../lib/analysis/position';
  import { nextCard, trainingQueue } from '../lib/coach/training';
  import { Engine } from '../lib/engine/engine';
  import { app } from '../lib/state/app.svelte';
  import Board from '../lib/ui/Board.svelte';
  import { capitalize, count, formatDate } from '../lib/ui/format';

  type Outcome = 'best' | 'good' | 'wrong' | 'shown';

  let engine: Engine | null = null;
  onDestroy(() => engine?.stop());

  const nextUp = () => trainingQueue([...app.reports.values()], app.cards, Date.now())[0] ?? null;
  let current = $state.raw<Mistake | null>(nextUp());
  let outcome = $state<Outcome | null>(null);
  let attempt = $state<string | null>(null);
  let checking = $state(false);
  let failed = $state(false);
  /** Only the first try counts towards your progress. */
  let recorded = false;
  let typed = $state('');
  let typedError = $state<string | null>(null);

  // Positions can arrive while analysis is still running.
  $effect(() => {
    if (!current && app.reports.size > 0) current = nextUp();
  });

  const report = $derived(current ? app.reports.get(current.gameId) : undefined);
  const evaluation = $derived(
    current ? app.analyses.get(current.gameId)?.positions[current.move.ply] : undefined,
  );
  const fen = $derived(current && report ? report.replay.fens[current.move.ply]! : null);
  const color = $derived(current?.move.color ?? 'white');
  const bestSan = $derived(fen ? moveToSan(fen, evaluation?.line[0]) : null);
  const solved = $derived(outcome === 'best' || outcome === 'good');
  const revealed = $derived(solved || outcome === 'shown');

  function after(from: string, uci: string) {
    const next = positionFrom(from);
    next.play(parseUci(uci)!);
    return { fen: makeFen(next.toSetup()), over: next.isEnd(), mate: next.isCheckmate() };
  }
  const shownFen = $derived(fen && attempt && !checking && solved ? after(fen, attempt).fen : fen);

  function record(success: boolean) {
    if (recorded || !current) return;
    recorded = true;
    void app.saveCard(nextCard(current.id, app.cards.get(current.id), success, Date.now()));
  }

  async function judge(uci: string) {
    if (!current || !fen || !evaluation || checking || revealed) return;
    const asked = current;
    attempt = uci;
    outcome = null;
    failed = false;
    if (uci === evaluation.line[0]) {
      outcome = 'best';
      record(true);
      return;
    }
    checking = true;
    try {
      const reached = after(fen, uci);
      let chance = reached.mate ? 100 : 50;
      if (!reached.over) {
        engine ??= new Engine();
        chance = winChance((await engine.evaluate(reached.fen, DEEP_NODES)).score, color);
      }
      if (current !== asked) return;
      const good = winChance(evaluation.score, color) - chance < THRESHOLDS.inaccuracy;
      outcome = good ? 'good' : 'wrong';
      record(good);
    } catch {
      engine = null;
      failed = true;
    } finally {
      checking = false;
    }
  }

  function fromBoard(from: string, to: string) {
    const board = positionFrom(fen!);
    const isPawn = board.board.getRole(parseSquare(from)!) === 'pawn';
    // Dragging a pawn home always makes a queen. Other pieces can be typed.
    const move = parseUci(from + to + (isPawn && /[18]$/.test(to) ? 'q' : ''))!;
    void judge(standardUci(board, move));
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!fen) return;
    const board = positionFrom(fen);
    const text = typed.trim();
    const move = parseSan(board, text) ?? parseUci(text);
    if (!move || !board.isLegal(move)) {
      typedError = 'That isn’t a legal move here. Write it like Nf3, exd5 or O-O.';
      return;
    }
    typedError = null;
    typed = '';
    void judge(standardUci(board, move));
  }

  function show() {
    record(false);
    outcome = 'shown';
  }
  function next() {
    current = nextUp();
    outcome = attempt = typedError = null;
    typed = '';
    recorded = failed = false;
  }
  const remaining = $derived(
    trainingQueue([...app.reports.values()], app.cards, Date.now()).length,
  );
</script>

<div class="page-head">
  <h1>Practice your own positions</h1>
  {#if current}<p class="soft">{count(remaining, 'position')} ready</p>{/if}
</div>

{#if !current || !report || !fen || !evaluation}
  <div class="empty stack">
    {#if app.cards.size > 0}
      <h2>You’re done for now</h2>
      <p>Positions come back after longer and longer breaks as you solve them.</p>
    {:else}
      <h2>No positions yet</h2>
      <p>Mistakes from your analyzed games turn into exercises here.</p>
    {/if}
    <a class="button" href="#/games">See your games</a>
  </div>
{:else}
  <div class="layout">
    <div class="board">
      {#key `${current.id} ${outcome}`}
        <Board
          fen={shownFen!}
          orientation={color}
          lastMove={solved
            ? attempt
            : current.move.ply > 0
              ? report.game.moves[current.move.ply - 1]
              : null}
          arrows={outcome === 'shown' ? [{ uci: evaluation.line[0]!, brush: 'green' }] : []}
          onmove={revealed || checking ? undefined : fromBoard}
          label="{capitalize(color)} to move. FEN {fen}"
        />
      {/key}
    </div>
    <div class="stack">
      <div class="stack prompt" aria-live="polite">
        {#if checking}
          <h2>Checking {moveToSan(fen, attempt ?? '')}…</h2>
        {:else if failed}
          <h2>Couldn’t check that move</h2>
          <p>The chess engine stopped. Try the move again.</p>
        {:else if outcome === 'best'}
          <h2 class="good">{moveToSan(fen, attempt!)} is the strongest move</h2>
        {:else if outcome === 'good'}
          <h2 class="good">{moveToSan(fen, attempt!)} works too</h2>
          <p>The engine’s first choice is {bestSan}.</p>
        {:else if outcome === 'wrong'}
          <h2 class="mistake">{moveToSan(fen, attempt!)} isn’t it</h2>
          <p>Look again, or see the answer.</p>
        {:else if outcome === 'shown'}
          <h2>The move is {bestSan}</h2>
        {:else}
          <h2>Find a better move for {capitalize(color)}</h2>
        {/if}
        <p>
          In your game against {report.game.opponent} on {formatDate(report.game.endTime)}, you
          played
          {current.move.san}{revealed
            ? ` and lost ${Math.round(current.move.loss)} points of win chance.`
            : '.'}
        </p>
        {#if revealed}<p><strong>Best line:</strong> {lineToText(fen, evaluation.line)}</p>{/if}
      </div>
      {#if revealed}
        <div class="row">
          <button class="button primary" onclick={next}>Next position</button>
          <a class="button" href="#/games/{current.gameId}/{current.move.ply + 1}">See the game</a>
        </div>
      {:else}
        <form class="stack" onsubmit={submit}>
          <label for="move">Move it on the board, or type it</label>
          <div class="row">
            <input
              id="move"
              class="field"
              bind:value={typed}
              required
              autocomplete="off"
              autocapitalize="none"
              spellcheck="false"
              aria-invalid={typedError ? 'true' : undefined}
              aria-describedby={typedError ? 'move-error' : undefined}
            />
            <button class="button primary" disabled={checking}>Check move</button>
          </div>
          {#if typedError}<p id="move-error" class="error" role="alert">{typedError}</p>{/if}
        </form>
        <button class="button" onclick={show} disabled={checking}>Show the answer</button>
      {/if}
    </div>
  </div>
{/if}

<style>
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    gap: 2.5rem;
  }
  .prompt {
    align-content: start;
    min-height: 11rem;
  }
  .good {
    color: var(--good);
  }
  form {
    gap: 0.4rem;
  }
  label {
    font-weight: 600;
  }
  .field {
    width: 9rem;
  }
  @media (max-width: 1000px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
      gap: 1.5rem;
    }
    .board {
      max-width: 36rem;
    }
    .prompt {
      min-height: 0;
    }
  }
</style>
