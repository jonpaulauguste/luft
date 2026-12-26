<script module lang="ts">
  /** Moves you've judged since opening Luft, so a new round brings new ones. */
  const seen = new Set<string>();
</script>

<script lang="ts">
  import { INITIAL_FEN } from 'chessops/fen';
  import { tick, untrack } from 'svelte';
  import { clockBefore, secondsSpent } from '../lib/analysis/clock';
  import { explainMove } from '../lib/coach/review';
  import { habitOf, momentsToJudge, tally, type Judged, type Moment } from '../lib/coach/stop';
  import { app } from '../lib/state/app.svelte';
  import { Explorer } from '../lib/state/explorer.svelte';
  import AnalysisBoard from '../lib/ui/AnalysisBoard.svelte';
  import EngineLines from '../lib/ui/EngineLines.svelte';
  import { capitalize, describeSpent, formatClock, formatDate } from '../lib/ui/format';
  import { onKeys } from '../lib/ui/keys';
  import NoneChosen from '../lib/ui/NoneChosen.svelte';
  import Progress from '../lib/ui/Progress.svelte';
  import RoundStrip from '../lib/ui/RoundStrip.svelte';
  import SideLine from '../lib/ui/SideLine.svelte';
  import SpeedFilter from '../lib/ui/SpeedFilter.svelte';
  import Steps from '../lib/ui/Steps.svelte';
  import TrainTabs from '../lib/ui/TrainTabs.svelte';
  import Verdict from '../lib/ui/Verdict.svelte';

  /** How much of the punishment to play out after a bad move. */
  const REPLY_PLIES = 3;

  let moments = $state.raw<Moment[]>([]);
  let judged = $state.raw<Judged[]>([]);
  let at = $state(0);
  const moment = $derived(moments[at]);
  const answer = $derived(judged[at]);
  const over = $derived(moments.length > 0 && at >= moments.length);

  // A round starts once there are enough games for one, and again when you change speeds.
  $effect(() => {
    const reports = app.chosenReports;
    untrack(() => {
      const ids = new Set(reports.map(({ game }) => game.id));
      const dropped = moments.some(({ gameId }) => !ids.has(gameId));
      if (moments.length === 0 || dropped) start();
    });
  });

  const report = $derived(moment && app.reports.get(moment.gameId));
  const positions = $derived(moment && app.analyses.get(moment.gameId)?.positions);
  const ply = $derived(moment?.move.ply ?? 0);
  const color = $derived(moment?.move.color ?? 'white');
  const explorer = new Explorer(() => ({
    fen: report?.replay.fens[ply] ?? INITIAL_FEN,
    saved: positions?.[ply],
    you: color,
    open: !!answer,
  }));
  /** The move and what follows it, as first shown after your answer. */
  const shown = $derived(
    moment && positions
      ? [moment.move.uci, ...(moment.bad ? positions[ply + 1]!.line.slice(0, REPLY_PLIES) : [])]
      : [],
  );
  const away = $derived(
    !!answer && explorer.exploring && explorer.line.moves.join() !== shown.join(),
  );
  const right = $derived(!!answer && answer.bad === answer.stopped);
  const advice = $derived(
    answer && report && positions
      ? explainMove({
          move: moment!.move,
          fenBefore: report.replay.fens[ply]!,
          fenAfter: report.replay.fens[ply + 1]!,
          before: positions[ply]!,
          after: positions[ply + 1]!,
          yours: true,
        })
      : null,
  );
  const clock = $derived(report ? clockBefore(report.game, ply) : null);
  const spent = $derived(report ? secondsSpent(report.game, ply) : null);
  const results = $derived(judged.map(({ bad, stopped }) => bad === stopped));
  const score = $derived(tally(judged));

  function start() {
    explorer.leave();
    let next = momentsToJudge(app.chosenReports, seen);
    if (next.length === 0 && seen.size > 0) {
      seen.clear();
      next = momentsToJudge(app.chosenReports, seen);
    }
    moments = next;
    judged = [];
    at = 0;
  }

  let onward = $state<HTMLButtonElement>();
  async function decide(stopped: boolean) {
    if (!moment || answer) return;
    seen.add(moment.id);
    judged = [...judged, { bad: moment.bad, stopped }];
    explorer.playOut(shown);
    // The button you pressed is gone. This way Enter moves on.
    await tick();
    onward?.focus({ preventScroll: true });
  }
  function next() {
    explorer.leave();
    at += 1;
  }
  function backToMove() {
    explorer.leave();
    explorer.playOut(shown);
  }

  const back = () => explorer.exploring && explorer.step(-1);
  const forward = () => explorer.exploring && explorer.step(1);
  const onkeydown = onKeys({
    p: () => void decide(false),
    s: () => void decide(true),
    ArrowLeft: back,
    ArrowRight: forward,
  });
</script>

<svelte:window {onkeydown} />

<header class="page-head">
  <div class="head-row">
    <h1>Would you play this?</h1>
    <div class="filter"><SpeedFilter /></div>
  </div>
  <div class="head-row">
    <TrainTabs current="stop" />
    {#if moments.length > 0}
      <RoundStrip
        {results}
        size={moments.length}
        now={over ? null : at}
        label="This round: {results.filter(Boolean).length} of {results.length} right"
      />
    {/if}
  </div>
</header>

<div class="sheet">
  {#if over}
    <div class="empty stack">
      <h2>You were right about {results.filter(Boolean).length} of {results.length}</h2>
      <dl>
        <div>
          <dt>Bad moves you stopped</dt>
          <dd class="display">{score.caught} of {score.bad}</dd>
        </div>
        <div>
          <dt>Good moves you trusted</dt>
          <dd class="display">{score.good - score.doubted} of {score.good}</dd>
        </div>
      </dl>
      <p>{habitOf(score)}</p>
      <button class="button primary" onclick={start}>Start another round</button>
    </div>
  {:else if app.games.length > 0 && app.chosenGames.length === 0}
    <NoneChosen />
  {:else if !moment || !report}
    <div class="empty stack">
      <h2>Not enough moves yet</h2>
      <p>
        This mixes good and bad moves from your own games, and you say which is which. It starts
        once a few games have been analyzed.
      </p>
      <a class="button" href="#/games">See your games</a>
    </div>
  {:else}
    <div class="layout">
      <div class="board">
        <AnalysisBoard
          {explorer}
          orientation={color}
          lastMove={explorer.lastMove ?? (ply > 0 ? report.game.moves[ply - 1]! : null)}
          arrows={answer ? [] : [{ uci: moment.move.uci, brush: 'ink' }]}
          badge={answer && !away && explorer.line.at === 1
            ? { square: moment.move.uci.slice(2, 4), kind: moment.move.severity ?? 'good' }
            : null}
          onmove={answer ? (uci) => explorer.play(uci) : undefined}
          label="{capitalize(
            explorer.fen.split(' ')[1] === 'b' ? 'black' : 'white',
          )} to move. FEN {explorer.fen}"
        />
        {#if answer}
          <Steps
            onback={back}
            onforward={forward}
            canBack={explorer.line.at > 0}
            canForward={explorer.line.at < explorer.line.moves.length}
          />
        {/if}
      </div>
      <div class="side">
        {#if away}
          <SideLine {explorer} home="the answer" onleave={backToMove} />
        {:else}
          {#key `${moment.id} ${!!answer}`}
            <Verdict
              kind={answer ? (right ? 'good' : moment.move.severity) : null}
              celebrate={right}
              title={!answer
                ? `${moment.move.san}: play it or stop?`
                : moment.bad
                  ? right
                    ? `Good stop. ${advice?.headline}`
                    : advice!.headline
                  : right
                    ? `Yes, ${moment.move.san} is good`
                    : `${moment.move.san} was fine`}
            >
              {#if answer}
                {#if moment.bad}
                  <p>{advice!.detail}</p>
                {:else}
                  <p>
                    {right ? '' : 'Nothing goes wrong here. '}{advice!.detail ||
                      'It’s the engine’s first choice.'}
                  </p>
                {/if}
                {#if spent !== null}
                  <p>
                    In the game you spent {describeSpent(spent)} on it.
                  </p>
                {/if}
              {:else}
                <p>
                  You’re {capitalize(color)} against {report.game.opponent} ({report.game
                    .opponentRating}){clock === null ? '' : `, with ${formatClock(clock)} left`}.
                  The arrow shows the move you’re about to play.
                </p>
              {/if}
            </Verdict>
          {/key}
        {/if}
        {#if answer}
          <div class="row">
            <button class="button primary" bind:this={onward} onclick={next}>
              {at + 1 < moments.length ? 'Next move' : 'See how you did'}
            </button>
            <a class="button" href="#/games/{moment.gameId}/{ply + 1}">See the game</a>
          </div>
          <p class="soft">{formatDate(report.game.endTime)}, {report.game.opening}</p>
          <EngineLines {explorer} />
        {:else}
          <div class="choice">
            <button class="button go" aria-keyshortcuts="p" onclick={() => decide(false)}>
              Play it <kbd aria-hidden="true">P</kbd>
            </button>
            <button class="button halt" aria-keyshortcuts="s" onclick={() => decide(true)}>
              Stop <kbd aria-hidden="true">S</kbd>
            </button>
          </div>
        {/if}
      </div>
    </div>
  {/if}
  <!-- Down here it can't push the board off the screen. -->
  <div class="progress"><Progress /></div>
</div>

<style>
  /* You need the whole board and both buttons in view to answer. */
  .page-head {
    gap: 0.6rem;
    padding-block: 1rem 0.9rem;
  }
  h1 {
    font-size: 1.75rem;
  }
  .sheet {
    padding-top: 1.25rem;
  }
  .progress {
    margin-top: 2rem;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1.55fr) minmax(20rem, 1fr);
    gap: 2.5rem;
    align-items: start;
  }
  .board {
    width: 100%;
    max-width: max(20rem, calc(100dvh - 11.5rem));
    margin-inline: auto;
  }
  .side {
    display: grid;
    gap: 1.25rem;
    min-width: 0;
  }
  .choice {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.75rem;
  }
  .choice .button {
    gap: 0.75rem;
    min-height: 4.5rem;
    border-radius: 1.25rem;
    font-family: var(--display);
    font-size: 1.6rem;
  }
  .go {
    --edge: color-mix(in srgb, var(--good-fill) 65%, #000000);
    background: var(--good-fill);
    color: var(--on-fill);
  }
  .go:hover:not(:disabled) {
    background: color-mix(in srgb, var(--good-fill) 85%, #ffffff);
  }
  .halt {
    --edge: color-mix(in srgb, var(--blunder-fill) 65%, #000000);
    background: var(--blunder-fill);
    color: #ffffff;
  }
  .halt:hover:not(:disabled) {
    background: color-mix(in srgb, var(--blunder-fill) 88%, #000000);
  }
  kbd {
    padding: 0 0.45rem;
    border: 2px solid currentColor;
    border-radius: 0.4rem;
    font-family: inherit;
    font-size: 0.95rem;
  }
  dl {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem 2.5rem;
  }
  dl div {
    display: flex;
    flex-direction: column-reverse;
  }
  dd {
    font-size: 2.5rem;
  }
  @media (hover: none) {
    kbd {
      display: none;
    }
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
  @media (max-width: 640px) {
    /* The filter is on every other page, and the buttons matter more here. */
    .filter {
      display: none;
    }
    .choice {
      order: -1;
    }
    .choice .button {
      min-height: 3.75rem;
    }
  }
</style>
