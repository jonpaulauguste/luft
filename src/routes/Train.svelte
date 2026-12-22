<script lang="ts">
  import { INITIAL_FEN } from 'chessops/fen';
  import { onDestroy, untrack } from 'svelte';
  import type { Mistake } from '../lib/analysis/insights';
  import { THRESHOLDS, winChance } from '../lib/analysis/judge';
  import { lineToText, moveToSan } from '../lib/analysis/position';
  import { nextCard, trainingQueue } from '../lib/coach/training';
  import { Scales } from '../lib/engine/weigh';
  import { app } from '../lib/state/app.svelte';
  import { Explorer } from '../lib/state/explorer.svelte';
  import { speeds } from '../lib/state/speeds.svelte';
  import { Walk } from '../lib/state/walk.svelte';
  import AnalysisBoard from '../lib/ui/AnalysisBoard.svelte';
  import EngineLines from '../lib/ui/EngineLines.svelte';
  import { capitalize, count, formatDate, plyLabel } from '../lib/ui/format';
  import { onKeys } from '../lib/ui/keys';
  import LookingBack from '../lib/ui/LookingBack.svelte';
  import NoneChosen from '../lib/ui/NoneChosen.svelte';
  import Progress from '../lib/ui/Progress.svelte';
  import SideLine from '../lib/ui/SideLine.svelte';
  import SpeedFilter from '../lib/ui/SpeedFilter.svelte';
  import Steps from '../lib/ui/Steps.svelte';
  import TrainTabs from '../lib/ui/TrainTabs.svelte';
  import Verdict from '../lib/ui/Verdict.svelte';

  type Outcome = 'best' | 'good' | 'wrong' | 'shown';
  /** One rank of the board. */
  const ROUND = 8;

  const scales = new Scales();
  onDestroy(() => scales.stop());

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

  const walk: Walk = new Walk(
    () => current?.move.ply ?? 0,
    () => explorer,
  );
  const explorer = new Explorer(() => ({
    fen: report?.replay.fens[walk.ply] ?? INITIAL_FEN,
    saved: current ? app.analyses.get(current.gameId)?.positions[walk.ply] : undefined,
    you: color,
    open: revealed,
  }));
  /** You've gone on from the answer to try something else. */
  const away = $derived(
    revealed &&
      explorer.exploring &&
      (walk.back || !solved || explorer.line.moves.join() !== attempt),
  );
  const lastMove = $derived.by(() => {
    if (explorer.lastMove) return explorer.lastMove;
    return report && walk.ply > 0 ? report.game.moves[walk.ply - 1]! : null;
  });
  /** The answer, unless it's the very move on the board. */
  const answer = $derived(
    revealed && !walk.back && !away && explorer.lastMove !== evaluation?.line[0]
      ? evaluation?.line[0]
      : undefined,
  );
  const previous = $derived(walk.ply > 0 ? report?.replay.moves[walk.ply - 1] : undefined);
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
      const before = winChance(evaluation.score, color);
      const after = await scales.chanceAfter(fen, uci);
      if (current !== asked) return;
      const good = before - after < THRESHOLDS.inaccuracy;
      outcome = good ? 'good' : 'wrong';
      if (!good) explorer.leave();
      record(good);
    } catch {
      failed = true;
      explorer.leave();
    } finally {
      checking = false;
    }
  }

  function show() {
    walk.toLatest();
    record(false);
    outcome = 'shown';
  }
  function backToAnswer() {
    walk.toLatest();
    explorer.leave();
    if (solved && attempt) explorer.play(attempt);
  }
  function playBest() {
    walk.toLatest();
    explorer.leave();
    explorer.playOut(evaluation!.line);
  }
  function next() {
    walk.toLatest();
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

  const onkeydown = onKeys({
    ArrowLeft: walk.stepBack,
    ArrowRight: walk.stepForward,
    Escape: backToAnswer,
  });
</script>

<svelte:window {onkeydown} />

<header class="page-head">
  <div class="head-row">
    <h1>Practice your own positions</h1>
    <SpeedFilter />
  </div>
  <div class="head-row">
    <TrainTabs current="mistakes" />
    {#if current || roundOver}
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
    {/if}
  </div>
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
      {#if [...app.cards.keys()].some((id) => app.reports.has(id.split(':')[0]!))}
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
          arrows={answer ? [{ uci: answer, brush: 'green' }] : []}
          badge={solved && !away && attempt && explorer.lastMove
            ? { square: attempt.slice(2, 4), kind: outcome === 'best' ? 'best' : 'good' }
            : null}
          onmove={checking || (walk.back && !revealed)
            ? undefined
            : revealed
              ? (uci) => explorer.play(uci)
              : judge}
          label="{capitalize(
            explorer.fen.split(' ')[1] === 'b' ? 'black' : 'white',
          )} to move. FEN {explorer.fen}"
        />
        <Steps
          onback={walk.stepBack}
          onforward={walk.stepForward}
          canBack={walk.canStepBack && !checking}
          canForward={walk.canStepForward && !checking}
        />
      </div>
      <div class="side">
        {#if away}
          <SideLine {explorer} home="the answer" onleave={backToAnswer} />
        {:else if walk.back}
          <LookingBack
            after={previous && plyLabel(walk.ply - 1, previous.san)}
            home={revealed ? 'the answer' : 'your move'}
            onleave={backToAnswer}
          />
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
              {#if outcome === 'good'}<p>The best move was {bestSan}.</p>{/if}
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
        {:else}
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
