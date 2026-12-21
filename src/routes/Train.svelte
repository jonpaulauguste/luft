<script lang="ts">
  import { INITIAL_FEN } from 'chessops/fen';
  import { onDestroy, untrack } from 'svelte';
  import { DEEP_NODES } from '../lib/analysis/analyze';
  import type { Mistake } from '../lib/analysis/insights';
  import { THRESHOLDS, winChance } from '../lib/analysis/judge';
  import { finalEvaluation, lineToText, moveToSan, replay } from '../lib/analysis/position';
  import { nextCard, trainingQueue } from '../lib/coach/training';
  import { Engine } from '../lib/engine/engine';
  import { app } from '../lib/state/app.svelte';
  import { Explorer } from '../lib/state/explorer.svelte';
  import { speeds } from '../lib/state/speeds.svelte';
  import AnalysisBoard from '../lib/ui/AnalysisBoard.svelte';
  import EngineLines from '../lib/ui/EngineLines.svelte';
  import { capitalize, count, formatDate } from '../lib/ui/format';
  import MoveInput from '../lib/ui/MoveInput.svelte';
  import NoneChosen from '../lib/ui/NoneChosen.svelte';
  import Progress from '../lib/ui/Progress.svelte';
  import SideLine from '../lib/ui/SideLine.svelte';
  import SpeedFilter from '../lib/ui/SpeedFilter.svelte';
  import Verdict from '../lib/ui/Verdict.svelte';

  type Outcome = 'best' | 'good' | 'wrong' | 'shown';
  /** One rank of the board. */
  const ROUND = 8;

  let engine: Engine | null = null;
  onDestroy(() => engine?.stop());

  const queue = () => trainingQueue(app.chosenReports, app.cards, Date.now());
  let current = $state.raw<Mistake | null>(queue()[0] ?? null);
  let outcome = $state<Outcome | null>(null);
  let attempt = $state<string | null>(null);
  let checking = $state(false);
  let failed = $state(false);
  /** Whether you solved each position of this round on the first try. */
  let round = $state.raw<boolean[]>([]);
  let roundOver = $state(false);
  /** Only the first try counts towards your progress. */
  let recorded = $state(false);

  // Positions can arrive while analysis is still running, and leave when you change speeds.
  $effect(() => {
    void app.chosenReports;
    untrack(() => {
      const report = current && app.reports.get(current.gameId);
      const dropped = current && !outcome && !(report && speeds.includes(report.game));
      if (!current || dropped) next();
    });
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

  const explorer = new Explorer(() => ({
    fen: fen ?? INITIAL_FEN,
    saved: evaluation,
    you: color,
    open: revealed,
  }));
  /** You've gone on from the answer to try something else. */
  const away = $derived(
    revealed &&
      explorer.exploring &&
      !(solved && explorer.line.at === 1 && explorer.line.moves.join() === attempt),
  );
  const lastMove = $derived.by(() => {
    if (explorer.lastMove) return explorer.lastMove;
    return current && report && current.move.ply > 0
      ? report.game.moves[current.move.ply - 1]!
      : null;
  });
  const remaining = $derived(queue().length);
  const roundSize = $derived(Math.max(1, Math.min(ROUND, round.length + remaining)));
  const squares = $derived(Array.from({ length: roundSize }, (_, i) => i));
  const streak = $derived(round.length - 1 - round.lastIndexOf(false));

  function record(success: boolean) {
    if (recorded || !current) return;
    recorded = true;
    round = [...round, success];
    void app.saveCard(nextCard(current.id, app.cards.get(current.id), success, Date.now()));
  }

  async function judge(uci: string) {
    if (!current || !fen || !evaluation || checking || revealed) return;
    const asked = current;
    attempt = uci;
    outcome = null;
    failed = false;
    explorer.play(uci);
    if (uci === evaluation.line[0]) {
      outcome = 'best';
      record(true);
      return;
    }
    checking = true;
    try {
      const reached = replay([uci], fen)!.fens[1]!;
      let result = finalEvaluation(reached);
      if (!result) {
        engine ??= new Engine();
        result = await engine.evaluate(reached, DEEP_NODES);
      }
      if (current !== asked) return;
      const lost = winChance(evaluation.score, color) - winChance(result.score, color);
      const good = lost < THRESHOLDS.inaccuracy;
      outcome = good ? 'good' : 'wrong';
      if (!good) explorer.leave();
      record(good);
    } catch {
      engine = null;
      failed = true;
      explorer.leave();
    } finally {
      checking = false;
    }
  }

  function show() {
    record(false);
    outcome = 'shown';
  }
  function backToAnswer() {
    explorer.leave();
    if (solved && attempt) explorer.play(attempt);
  }
  function playBest() {
    explorer.leave();
    explorer.playOut(evaluation!.line);
  }
  function next() {
    explorer.leave();
    const upcoming = queue()[0] ?? null;
    roundOver = round.length >= ROUND || (!upcoming && round.length > 0);
    current = roundOver ? null : upcoming;
    outcome = attempt = null;
    recorded = failed = false;
  }
  function newRound() {
    round = [];
    next();
  }

  function onkeydown(event: KeyboardEvent) {
    if (!revealed || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof HTMLInputElement || document.querySelector('dialog[open]')) return;
    const act = {
      ArrowLeft: () => explorer.step(-1),
      ArrowRight: () => explorer.step(1),
      Escape: backToAnswer,
    }[event.key];
    if (!act) return;
    event.preventDefault();
    act();
  }
</script>

<svelte:window {onkeydown} />

<header class="page-head">
  <div class="head-row">
    <h1>Practice your own positions</h1>
    <SpeedFilter />
  </div>
  {#if current || roundOver}
    <div class="head-row">
      <ol
        class="rank"
        aria-label="This round: {round.filter(Boolean).length} of {round.length} solved first try"
      >
        {#each squares as i (i)}
          <li
            class={{
              solved: round[i] === true,
              missed: round[i] === false,
              now: !roundOver && i === round.length - (recorded ? 1 : 0),
            }}
          >
            {round[i] === undefined ? '' : round[i] ? '✓' : '×'}
          </li>
        {/each}
      </ol>
      <p>
        {#if current && !revealed}<strong>{capitalize(color)} to move.</strong>{/if}
        {#if streak > 1}<strong>{streak} in a row.</strong>{/if}
        {count(remaining, 'position')} ready
      </p>
    </div>
  {/if}
</header>

<div class="sheet">
  <Progress />
  {#if roundOver}
    <div class="empty stack">
      <h2>You solved {round.filter(Boolean).length} of {round.length} on the first try</h2>
      <p>
        {remaining > 0
          ? 'The ones you missed come back in ten minutes, the others in a few days.'
          : 'That’s everything for now. Positions come back after longer and longer breaks.'}
      </p>
      {#if remaining > 0}
        <button class="button primary" onclick={newRound}>Start another round</button>
      {:else}
        <a class="button" href="#/games">See your games</a>
      {/if}
    </div>
  {:else if app.games.length > 0 && app.chosenGames.length === 0}
    <NoneChosen />
  {:else if !current || !report || !fen || !evaluation}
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
        <AnalysisBoard
          {explorer}
          orientation={color}
          {lastMove}
          arrows={outcome === 'shown' && !explorer.exploring
            ? [{ uci: evaluation.line[0]!, brush: 'green' }]
            : []}
          badge={solved && !away && attempt
            ? { square: attempt.slice(2, 4), kind: outcome === 'best' ? 'best' : 'good' }
            : null}
          onmove={checking ? undefined : revealed ? (uci) => explorer.play(uci) : judge}
          label="{capitalize(
            explorer.fen.split(' ')[1] === 'b' ? 'black' : 'white',
          )} to move. FEN {explorer.fen}"
        />
      </div>
      <div class="side">
        {#if away}
          <SideLine {explorer} home="the answer" onleave={backToAnswer} />
        {:else}
          {#key `${current.id} ${outcome}`}
            <Verdict
              kind={outcome === 'best' || outcome === 'good'
                ? outcome
                : outcome === 'wrong'
                  ? 'mistake'
                  : null}
              celebrate={solved}
              title={checking
                ? `Checking ${moveToSan(fen, attempt ?? '')}…`
                : failed
                  ? 'Couldn’t check that move'
                  : outcome === 'best'
                    ? `${moveToSan(fen, attempt!)} is the strongest move`
                    : outcome === 'good'
                      ? `${moveToSan(fen, attempt!)} works too`
                      : outcome === 'wrong'
                        ? `${moveToSan(fen, attempt!)} isn’t it`
                        : outcome === 'shown'
                          ? `The move is ${bestSan}`
                          : `Find a better move for ${capitalize(color)}`}
            >
              {#if failed}<p>The chess engine stopped. Try the move again.</p>{/if}
              {#if outcome === 'good'}<p>The engine’s first choice is {bestSan}.</p>{/if}
              {#if outcome === 'wrong'}<p>Look again, or see the answer.</p>{/if}
              <p>
                In your {report.game.timeClass} game against {report.game.opponent} on
                {formatDate(report.game.endTime)}, you played
                {current.move.san}{revealed
                  ? ` and lost ${Math.round(current.move.loss)} points of win chance.`
                  : '.'}
              </p>
              {#if revealed}
                <p><strong>Best line:</strong> {lineToText(fen, evaluation.line)}</p>
              {/if}
            </Verdict>
          {/key}
        {/if}
        {#if revealed}
          <div class="row">
            <button class="button primary" onclick={next}>Next position</button>
            <button class="button" onclick={playBest}>Play the best line</button>
            <a class="button" href="#/games/{current.gameId}/{current.move.ply + 1}">
              See the game
            </a>
          </div>
          <EngineLines {explorer} />
          <MoveInput
            fen={explorer.fen}
            label="Keep playing on the board, or type a move"
            button="Try move"
            onmove={(uci) => explorer.play(uci)}
          />
        {:else}
          <MoveInput
            {fen}
            label="Move it on the board, or type it"
            button="Check move"
            primary
            disabled={checking}
            onmove={judge}
          />
          <button class="button show" onclick={show} disabled={checking}>Show the answer</button>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .rank {
    display: flex;
    overflow: hidden;
    border: 2px solid var(--on-page);
    border-radius: 0.6rem;
  }
  .rank li {
    display: grid;
    place-items: center;
    width: clamp(1.9rem, 9vw, 2.75rem);
    aspect-ratio: 1;
    font-family: var(--display);
    font-size: 1.4rem;
    font-weight: 700;
    line-height: 1;
  }
  .rank li:nth-child(odd) {
    background: color-mix(in srgb, var(--on-page) 22%, var(--page));
  }
  .rank .solved.solved {
    background: #ffffff;
    color: #08713b;
    animation: pop 350ms cubic-bezier(0.3, 1.6, 0.5, 1);
  }
  .rank .missed.missed {
    background: #1b1033;
    color: #ffffff;
  }
  .rank .now {
    box-shadow: inset 0 0 0 0.3rem var(--luft);
  }
  .rank .now:not(.solved, .missed) {
    background: var(--luft);
  }
  @keyframes pop {
    from {
      transform: scale(0.4) rotate(-20deg);
    }
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1.55fr) minmax(20rem, 1fr);
    gap: 2.5rem;
    align-items: start;
  }
  .board {
    width: 100%;
    max-width: max(24rem, calc(100dvh - 4rem));
    margin-inline: auto;
  }
  .side {
    display: grid;
    gap: 1.25rem;
    min-width: 0;
  }
  .show {
    justify-self: start;
  }
  @media (max-width: 1000px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
      gap: 1.25rem;
    }
    .board {
      max-width: 40rem;
    }
  }
</style>
