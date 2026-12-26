<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import type { Game, Result } from '../lib/types';
  import { capitalize, count, formatDate, formatDateTime, RESULT_TEXT } from '../lib/ui/format';
  import NoneChosen from '../lib/ui/NoneChosen.svelte';
  import Progress from '../lib/ui/Progress.svelte';
  import { speeds } from '../lib/state/speeds.svelte';
  import SpeedFilter from '../lib/ui/SpeedFilter.svelte';

  let result = $state<Result | 'all'>('all');
  /** Whether you asked for the last check, rather than Luft making it on opening. */
  let asked = $state(false);
  const hidden = $derived(app.found?.filter((game) => !speeds.includes(game)).length ?? 0);
  const STEP = 100;
  let limit = $state(STEP);
  const matching = $derived(
    app.chosenGames.filter((game) => result === 'all' || game.result === result),
  );
  const shown = $derived(matching.slice(0, limit));

  function verdict(game: Game): string {
    const report = app.reports.get(game.id);
    if (!report) return app.analyzing.includes(game.id) ? 'Analyzing…' : 'Waiting';
    const number = (severity: string) =>
      report.yours.filter((mistake) => mistake.move.severity === severity).length;
    const parts = [
      number('blunder') && count(number('blunder'), 'blunder'),
      number('mistake') && count(number('mistake'), 'mistake'),
    ].filter(Boolean);
    return parts.join(', ') || 'No big mistakes';
  }
  async function check() {
    asked = true;
    await app.refresh();
  }
  async function more() {
    asked = false;
    limit += STEP;
    if (matching.length < limit && !app.reachedStart) await app.loadOlder();
  }
</script>

<header class="page-head">
  <div class="head-row">
    <h1>Your games</h1>
    <button class="button" disabled={app.syncing} onclick={check}>
      {app.syncing ? 'Checking chess.com…' : 'Check for new games'}
    </button>
  </div>
  <SpeedFilter />
</header>

<div class="sheet">
  {#if app.syncError}<p class="error" role="alert">{app.syncError}</p>{/if}
  <div role="status">
    {#if asked && app.found && app.games.length > 0}
      <p class="checked">
        {#if app.found.length > 0}
          <strong>{count(app.found.length, 'new game')} added.</strong>
          {#if hidden > 0}{hidden} hidden by the speeds chosen above.{/if}
        {:else}
          <strong>No new games yet.</strong> The latest one from chess.com ended {formatDateTime(
            app.games[0]!.endTime,
          )}. chess.com can take 12 hours or more to share a finished game.
        {/if}
      </p>
    {/if}
  </div>
  <Progress />

  {#if app.games.length === 0}
    <div class="empty stack">
      <h2>No standard games found for {app.username}</h2>
      <p>
        Luft reads finished games with normal chess rules. New ones can take 12 hours or more to
        show up.
      </p>
    </div>
  {:else if app.chosenGames.length === 0}
    <NoneChosen />
  {:else}
    <div class="row filters">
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
          <a href="#/games/{game.id}" class={{ analyzing: app.analyzing.includes(game.id) }}>
            <span class="result {game.result}">{RESULT_TEXT[game.result]}</span>
            <span class="who">
              <strong>{game.opponent}</strong> <span class="soft">({game.opponentRating})</span>
              <span class="opening soft">
                You ({game.rating}) as {capitalize(game.color)}, {game.opening}
              </span>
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
</div>

<style>
  .checked {
    max-width: 65ch;
    margin-bottom: 1.25rem;
  }
  .filters {
    gap: 1.5rem;
    margin-bottom: 1rem;
  }
  .games {
    margin-bottom: 1.5rem;
  }
  /* Rows off screen aren't laid out until you scroll to them. */
  .games li {
    content-visibility: auto;
    contain-intrinsic-size: auto 4.5rem;
  }
  .sheet a {
    display: grid;
    grid-template-columns: 4.5rem minmax(0, 1fr) 13rem 12rem;
    gap: 1rem;
    align-items: center;
    padding: 0.7rem;
    border-radius: 1rem;
    color: inherit;
    text-decoration: none;
  }
  .games li:nth-child(odd) a {
    background: var(--surface);
  }
  .sheet .games a:hover {
    background: var(--sunken);
  }
  /* Rows that can be skipped also cut off anything outside them. */
  .games a:focus-visible {
    outline-offset: -3px;
  }
  .analyzing {
    box-shadow: inset 0 0 0 2px var(--luft);
  }
  .analyzing .verdict {
    justify-self: start;
    padding-inline: 0.6rem;
    border-radius: 0.5rem;
    background: var(--luft);
    color: var(--on-luft);
    font-weight: 700;
  }
  .result {
    padding: 0.55rem 0;
    border-radius: 0.6rem;
    background: var(--line);
    font-family: var(--display);
    font-weight: 600;
    text-align: center;
  }
  .win {
    background: var(--good-fill);
    color: var(--on-fill);
  }
  .loss {
    background: var(--blunder-fill);
    color: #ffffff;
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
    .games li {
      contain-intrinsic-size: auto 7.75rem;
    }
    .sheet a {
      grid-template-columns: 4.5rem minmax(0, 1fr);
      gap: 0.15rem 1rem;
    }
    .result {
      grid-row: span 3;
    }
    .verdict,
    .when {
      grid-column: 2;
      text-align: left;
    }
  }
</style>
