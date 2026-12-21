<script lang="ts">
  import {
    EARLY_READ_GAMES,
    findPriorities,
    lossByPhase,
    TIME_CLASSES,
    trend,
  } from '../lib/analysis/insights';
  import type { TimeClass } from '../lib/types';
  import { THEME_ADVICE } from '../lib/coach/priorities';
  import { app } from '../lib/state/app.svelte';
  import { capitalize, count } from '../lib/ui/format';
  import Progress from '../lib/ui/Progress.svelte';

  let filter = $state<TimeClass | 'all'>('all');
  const all = $derived([...app.reports.values()]);
  const available = $derived(
    TIME_CLASSES.filter((kind) => all.some((report) => report.game.timeClass === kind)),
  );
  const reports = $derived(
    filter === 'all' ? all : all.filter((report) => report.game.timeClass === filter),
  );
  const priorities = $derived(findPriorities(reports));
  const phases = $derived(lossByPhase(reports));
  const scale = $derived(Math.max(1, ...phases.flatMap((p) => [p.yourLoss, p.theirLoss])));
  const change = $derived(trend(reports));

  const points = (value: number) => value.toFixed(value < 10 ? 1 : 0);
  function trendText({ older, newer }: { older: number; newer: number }) {
    if (newer < older * 0.9) return 'You’re giving away less than you used to.';
    if (newer > older * 1.1) return 'You’re giving away more than you used to.';
    return 'Holding steady.';
  }
</script>

<div class="page-head">
  <h1>What to work on</h1>
  {#if available.length > 1}
    <label class="row">
      Games to include
      <select class="field" bind:value={filter}>
        <option value="all">All speeds</option>
        {#each available as kind (kind)}<option value={kind}>{capitalize(kind)}</option>{/each}
      </select>
    </label>
  {/if}
</div>

<Progress />

{#if reports.length === 0}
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
  <p class="basis">
    Based on {count(reports.length, 'analyzed game')}.
    {#if reports.length < EARLY_READ_GAMES}
      <strong>This is an early read.</strong> It gets more reliable from about {EARLY_READ_GAMES} games.
    {/if}
  </p>

  {#if priorities.length === 0}
    <p class="empty">No mistake has repeated often enough to call it a pattern.</p>
  {:else}
    <ol class="priorities">
      {#each priorities as priority (priority.theme)}
        {const advice = $derived(THEME_ADVICE[priority.theme])}
        <li>
          <div class="what">
            <h2>{advice.title}</h2>
            <p>{advice.meaning}</p>
            <p><strong>Try this:</strong> {advice.habit}</p>
          </div>
          <div class="cost">
            <p>
              <strong class="big numeric">{points(priority.yourLoss)}</strong>
              points of win chance lost per game
            </p>
            <p class="soft">
              Your opponents lose {points(priority.theirLoss)}. Seen {count(
                priority.mistakes.length,
                'time',
              )} in {count(priority.games, 'game')}.
            </p>
            <h3>Costliest examples</h3>
            <ul>
              {#each priority.mistakes.slice(0, 3) as mistake (mistake.id)}
                {const game = $derived(app.reports.get(mistake.gameId)!.game)}
                <li>
                  <a href="#/games/{mistake.gameId}/{mistake.move.ply + 1}">
                    {mistake.move.number}{mistake.move.color === 'white' ? '.' : '…'}
                    {mistake.move.san} against {game.opponent}
                  </a>
                </li>
              {/each}
            </ul>
          </div>
        </li>
      {/each}
    </ol>
    <p><a class="button primary" href="#/train">Practice these positions</a></p>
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
              <span class="numeric">{points(phase.yourLoss)}</span>
              <meter class="you" min="0" max={scale} value={phase.yourLoss} aria-hidden="true"
              ></meter>
            </td>
            <td>
              <span class="numeric">{points(phase.theirLoss)}</span>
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
  </section>
{/if}

<style>
  .basis {
    margin-bottom: 1.5rem;
  }
  .priorities {
    display: grid;
    margin-bottom: 1.5rem;
  }
  .priorities > li {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
    gap: 1rem 3rem;
    padding: 1.75rem 0;
    border-top: 1px solid var(--line);
  }
  .priorities > li:first-child h2 {
    font-size: 1.75rem;
    line-height: 1.2;
  }
  .what,
  .cost {
    display: grid;
    gap: 0.5rem;
    align-content: start;
  }
  .what p {
    max-width: 60ch;
  }
  .big {
    font-size: 1.5rem;
  }
  h3 {
    margin-top: 0.5rem;
  }
  .cost li a {
    display: inline-block;
    padding: 0.2rem 0;
  }
  section {
    margin-top: 3.5rem;
  }
  table {
    width: 100%;
    max-width: 46rem;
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
  }
  td span {
    display: inline-block;
    width: 2.75rem;
  }
  meter {
    width: calc(100% - 3.5rem);
    height: 0.75rem;
    border: 0;
    background: var(--sunken);
    appearance: none;
  }
  meter::-webkit-meter-bar {
    height: 0.75rem;
    border: 0;
    border-radius: 0;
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
  .trend {
    margin-top: 1rem;
  }
  @media (max-width: 800px) {
    .priorities > li {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
