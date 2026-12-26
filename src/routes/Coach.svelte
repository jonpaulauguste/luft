<script lang="ts">
  import {
    EARLY_READ_GAMES,
    findPriorities,
    lossByPhase,
    trend,
    type Mistake,
  } from '../lib/analysis/insights';
  import { hasteOf, secondsSpent } from '../lib/analysis/clock';
  import { THEME_ADVICE } from '../lib/coach/priorities';
  import { app } from '../lib/state/app.svelte';
  import Board from '../lib/ui/Board.svelte';
  import { capitalize, count, describeSpent } from '../lib/ui/format';
  import NoneChosen from '../lib/ui/NoneChosen.svelte';
  import Progress from '../lib/ui/Progress.svelte';
  import SpeedFilter from '../lib/ui/SpeedFilter.svelte';

  const reports = $derived(app.chosenReports);
  const priorities = $derived(findPriorities(reports));
  const top = $derived(priorities[0]);
  /** The next costliest mistakes. One can fit several themes, so repeats are dropped. */
  const more = $derived.by(() => {
    const shown = new Set(priorities.map((priority) => priority.mistakes[0]!.id));
    const rest = priorities.flatMap((p) => p.mistakes).filter((m) => !shown.has(m.id));
    return [...new Set(rest)].sort((a, b) => b.move.loss - a.move.loss).slice(0, 6);
  });
  const phases = $derived(lossByPhase(reports));
  const scale = $derived(Math.max(1, ...phases.flatMap((p) => [p.yourLoss, p.theirLoss])));
  const change = $derived(trend(reports));
  const haste = $derived(hasteOf(reports));

  const points = (value: number) => value.toFixed(value < 10 ? 1 : 0);
  function trendText({ older, newer }: { older: number; newer: number }) {
    if (newer < older * 0.9) return 'You’re giving away less than you used to.';
    if (newer > older * 1.1) return 'You’re giving away more than you used to.';
    return 'Holding steady.';
  }
  const moveName = ({ move }: Mistake) =>
    `${move.number}${move.color === 'white' ? '.' : '…'} ${move.san}`;
</script>

{#snippet example(mistake: Mistake)}
  {const report = $derived(app.reports.get(mistake.gameId)!)}
  <figure>
    <Board
      fen={report.replay.fens[mistake.move.ply]!}
      orientation={report.game.color}
      coordinates={false}
      arrows={[{ uci: mistake.move.uci, brush: 'red' }]}
      label="The position before {moveName(mistake)}"
    />
    <figcaption>
      <a href="#/games/{mistake.gameId}/{mistake.move.ply + 1}">
        {moveName(mistake)} against {report.game.opponent}
      </a>
    </figcaption>
  </figure>
{/snippet}

<header class="page-head">
  <div class="head-row">
    <h1>What to work on</h1>
    <SpeedFilter />
  </div>
  {#if top}
    {const advice = $derived(THEME_ADVICE[top.theme])}
    <div class="top">
      <div class="pitch">
        <h2>{advice.title}</h2>
        <p>{advice.meaning} {advice.habit}</p>
        <p>
          It costs you <strong>{points(top.yourLoss)} points of win chance per game</strong>. Your
          opponents lose {points(top.theirLoss)}. Seen {count(top.mistakes.length, 'time')} in {count(
            top.games,
            'game',
          )}.
        </p>
        <a class="button" href="#/train">Practice your mistakes</a>
      </div>
      {@render example(top.mistakes[0]!)}
    </div>
  {/if}
</header>

<div class="sheet">
  <Progress />

  {#if app.games.length > 0 && app.chosenGames.length === 0}
    <NoneChosen />
  {:else if reports.length === 0}
    <div class="empty stack">
      <h2>
        {app.games.length === 0 ? 'No games to learn from yet' : 'Your first results are coming'}
      </h2>
      <p>
        {app.games.length === 0
          ? 'Play a standard game on chess.com, then check for new games from the Games page.'
          : 'Advice appears here once a few games have been analyzed.'}
      </p>
    </div>
  {:else}
    <p>
      Based on {count(reports.length, 'analyzed game')}.
      {#if reports.length < EARLY_READ_GAMES}
        <strong>This is an early read.</strong> It gets more reliable from about {EARLY_READ_GAMES}
        games.
      {/if}
    </p>

    {#if !top}
      <p class="empty">No mistake has repeated often enough to call it a pattern.</p>
    {:else}
      {#if priorities.length > 1}
        <section>
          <h2>After that</h2>
          <ol class="others">
            {#each priorities.slice(1) as priority (priority.theme)}
              {const advice = $derived(THEME_ADVICE[priority.theme])}
              <li>
                {@render example(priority.mistakes[0]!)}
                <div>
                  <h3 class="display">{advice.title}</h3>
                  <p>{advice.habit}</p>
                  <p class="soft">
                    {points(priority.yourLoss)} points per game, your opponents
                    {points(priority.theirLoss)}. Seen {count(priority.mistakes.length, 'time')}.
                  </p>
                </div>
              </li>
            {/each}
          </ol>
        </section>
      {/if}
      <section>
        <h2>Other costly moves</h2>
        <ul class="examples">
          {#each more as mistake (mistake.id)}
            <li>
              <a href="#/games/{mistake.gameId}/{mistake.move.ply + 1}">
                {moveName(mistake)} against {app.reports.get(mistake.gameId)!.game.opponent}
              </a>
              <span class="soft numeric">−{Math.round(mistake.move.loss)} points</span>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if haste && haste.hasty.length > 0}
      <section class="haste">
        <div>
          <h2>Mistakes you had time to avoid</h2>
          <p>
            You played <strong>{haste.hasty.length} of your {haste.known}</strong> mistakes and
            blunders almost at once, with more than half your clock left. They cost you
            {points(haste.lossPerGame)} points of win chance per game, and a few seconds’ look is all
            they ask.
          </p>
          <a class="button" href="#/train/stop">Practice stopping in time</a>
        </div>
        <ul class="examples">
          {#each haste.hasty.slice(0, 5) as mistake (mistake.id)}
            {const { game } = $derived(app.reports.get(mistake.gameId)!)}
            <li>
              <a href="#/games/{mistake.gameId}/{mistake.move.ply + 1}">
                {moveName(mistake)} against {game.opponent}
              </a>
              <span class="soft numeric">
                {describeSpent(secondsSpent(game, mistake.move.ply) ?? 0)}
              </span>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <section>
      <h2>Where you lose ground</h2>
      <p class="soft">Points of win chance lost per game, you against your opponents.</p>
      <table>
        <thead>
          <tr><th scope="col">Phase</th><th scope="col">You</th><th scope="col">Opponents</th></tr>
        </thead>
        <tbody>
          {#each phases as phase (phase.phase)}
            <tr>
              <th scope="row">{capitalize(phase.phase)}</th>
              <td>
                <span>{points(phase.yourLoss)}</span>
                <meter class="you" min="0" max={scale} value={phase.yourLoss} aria-hidden="true"
                ></meter>
              </td>
              <td>
                <span>{points(phase.theirLoss)}</span>
                <meter min="0" max={scale} value={phase.theirLoss} aria-hidden="true"></meter>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
      {#if change}
        <p class="trend">
          <strong>{trendText(change)}</strong>
          {points(change.newer)} points per game in your newer half of games, {points(change.older)} in
          the older half.
        </p>
      {/if}
      <a class="button progress" href="#/progress">See your progress over time</a>
    </section>
  {/if}
</div>

<style>
  .top {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 24rem);
    gap: 1.5rem 4rem;
    align-items: center;
    justify-content: space-between;
    margin-top: 0.75rem;
  }
  .pitch {
    display: grid;
    gap: 1rem;
    justify-items: start;
    max-width: 38rem;
    font-size: 1.125rem;
  }
  .top h2 {
    font-size: clamp(3rem, 7.5vw, 6rem);
    line-height: 0.92;
    text-wrap: balance;
  }
  figcaption {
    margin-top: 0.5rem;
  }
  section {
    margin-top: 3rem;
  }
  .others {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 26rem), 1fr));
    gap: 2rem 3rem;
    margin-top: 1.25rem;
  }
  .others > li {
    display: grid;
    grid-template-columns: 11rem minmax(0, 1fr);
    gap: 1.25rem;
  }
  .others li > div {
    display: grid;
    gap: 0.5rem;
    align-content: start;
  }
  .others h3 {
    font-size: 1.5rem;
  }
  .examples {
    margin-top: 0.75rem;
    columns: 24rem auto;
    column-gap: 3rem;
  }
  .examples li {
    display: flex;
    gap: 1rem;
    justify-content: space-between;
    padding: 0.35rem 0;
    break-inside: avoid;
  }
  .haste {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 26rem), 1fr));
    gap: 1rem 3rem;
  }
  .haste > div {
    display: grid;
    gap: 0.75rem;
    justify-items: start;
  }
  table {
    width: 100%;
    max-width: 52rem;
    margin-top: 1rem;
    border-collapse: collapse;
  }
  th {
    padding: 0.6rem 1rem 0.6rem 0;
    text-align: left;
  }
  td {
    width: 38%;
    padding: 0.6rem 1rem 0.6rem 0;
    white-space: nowrap;
  }
  td span {
    display: inline-block;
    width: 2.75rem;
    font-weight: 700;
  }
  meter {
    width: calc(100% - 3.5rem);
    height: 1.4rem;
    overflow: hidden;
    border: 0;
    border-radius: 0.45rem;
    background: var(--sunken);
    vertical-align: middle;
    appearance: none;
  }
  meter::-webkit-meter-bar {
    height: 1.4rem;
    border: 0;
    border-radius: 0.45rem;
    background: var(--sunken);
  }
  meter::-webkit-meter-optimum-value {
    background: var(--ink-soft);
  }
  meter.you::-webkit-meter-optimum-value {
    background: var(--accent);
  }
  meter::-moz-meter-bar {
    background: var(--ink-soft);
  }
  meter.you::-moz-meter-bar {
    background: var(--accent);
  }
  .progress {
    margin-top: 1.25rem;
  }
  .trend {
    margin-top: 1rem;
  }
  @media (max-width: 1000px) {
    .top {
      grid-template-columns: minmax(0, 1fr);
    }
    .top figure {
      max-width: 24rem;
    }
  }
  @media (max-width: 500px) {
    .others > li {
      grid-template-columns: 8rem minmax(0, 1fr);
    }
  }
</style>
