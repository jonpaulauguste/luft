<script lang="ts">
  import { TIME_CLASSES } from '../lib/analysis/insights';
  import { app } from '../lib/state/app.svelte';
  import type { Game, Result, TimeClass } from '../lib/types';
  import { capitalize, count, formatDate, RESULT_TEXT } from '../lib/ui/format';
  import Progress from '../lib/ui/Progress.svelte';

  let speed = $state<TimeClass | 'all'>('all');
  let result = $state<Result | 'all'>('all');
  const STEP = 100;
  let limit = $state(STEP);
  const matching = $derived(
    app.games.filter(
      (game) =>
        (speed === 'all' || game.timeClass === speed) &&
        (result === 'all' || game.result === result),
    ),
  );
  const shown = $derived(matching.slice(0, limit));

  function verdict(game: Game): string {
    const report = app.reports.get(game.id);
    if (!report) return app.analyzingId === game.id ? 'Analyzing…' : 'Waiting';
    const number = (severity: string) =>
      report.yours.filter((mistake) => mistake.move.severity === severity).length;
    const parts = [
      number('blunder') && count(number('blunder'), 'blunder'),
      number('mistake') && count(number('mistake'), 'mistake'),
    ].filter(Boolean);
    return parts.join(', ') || 'No big mistakes';
  }
  async function more() {
    limit += STEP;
    if (matching.length < limit && !app.reachedStart) await app.loadOlder();
  }
</script>

<div class="page-head">
  <h1>Your games</h1>
  <button class="button" disabled={app.syncing} onclick={() => app.refresh()}>
    {app.syncing ? 'Checking chess.com…' : 'Check for new games'}
  </button>
</div>

{#if app.syncError}<p class="error" role="alert">{app.syncError}</p>{/if}
<Progress />

{#if app.games.length === 0}
  <div class="empty stack">
    <h2>No standard games found for {app.username}</h2>
    <p>Luft reads finished games with normal chess rules. New ones can take 12 hours to show up.</p>
  </div>
{:else}
  <div class="row filters">
    <label class="row">
      Speed
      <select class="field" bind:value={speed}>
        <option value="all">All</option>
        {#each TIME_CLASSES as kind (kind)}<option value={kind}>{capitalize(kind)}</option>{/each}
      </select>
    </label>
    <label class="row">
      Result
      <select class="field" bind:value={result}>
        <option value="all">All</option>
        <option value="win">Won</option>
        <option value="loss">Lost</option>
        <option value="draw">Drew</option>
      </select>
    </label>
    <span class="soft" role="status">{count(matching.length, 'game')}</span>
  </div>
  <ul class="games">
    {#each shown as game (game.id)}
      <li>
        <a href="#/games/{game.id}">
          <span class="result {game.result}">{RESULT_TEXT[game.result]}</span>
          <span class="who">
            <strong>{game.opponent}</strong> <span class="soft">({game.opponentRating})</span>
            <span class="opening soft">{game.opening}, as {capitalize(game.color)}</span>
          </span>
          <span class="verdict">{verdict(game)}</span>
          <span class="soft when">{capitalize(game.timeClass)}, {formatDate(game.endTime)}</span>
        </a>
      </li>
    {/each}
  </ul>
  {#if limit < matching.length || !app.reachedStart}
    <button class="button" disabled={app.syncing} onclick={more}>
      {app.syncing ? 'Getting games…' : 'Load older games'}
    </button>
  {/if}
{/if}

<style>
  .filters {
    gap: 1.5rem;
    margin-bottom: 1rem;
  }
  .games {
    margin-bottom: 1.5rem;
    border-bottom: 1px solid var(--line);
  }
  a {
    display: grid;
    grid-template-columns: 3.5rem minmax(0, 1fr) 13rem 12rem;
    gap: 1rem;
    align-items: center;
    padding: 0.75rem 0.5rem;
    border-top: 1px solid var(--line);
    color: inherit;
    text-decoration: none;
  }
  a:hover {
    background: var(--surface);
  }
  .result {
    font-weight: 700;
  }
  .win {
    color: var(--good);
  }
  .loss {
    color: var(--blunder);
  }
  .opening {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .when {
    text-align: right;
  }
  @media (max-width: 1000px) {
    a {
      grid-template-columns: 3.5rem minmax(0, 1fr);
      gap: 0.15rem 1rem;
    }
    .verdict,
    .when {
      grid-column: 2;
      text-align: left;
    }
  }
</style>
