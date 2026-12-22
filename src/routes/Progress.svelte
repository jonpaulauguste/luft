<script lang="ts">
  import {
    givenAway,
    openingProgress,
    openingsToFollow,
    ratings,
    spanFor,
    type Span,
  } from '../lib/analysis/progress';
  import { app } from '../lib/state/app.svelte';
  import { capitalize, count } from '../lib/ui/format';
  import NoneChosen from '../lib/ui/NoneChosen.svelte';
  import SpeedFilter from '../lib/ui/SpeedFilter.svelte';
  import TrendChart from '../lib/ui/TrendChart.svelte';

  /** Null until you choose, so it can follow how far back your games go. */
  let picked = $state<Span | null>(null);
  const span = $derived(picked ?? spanFor(app.chosenGames));

  const bySpeed = $derived(ratings(app.chosenGames, span));
  const reports = $derived(app.chosenReports);
  const given = $derived(givenAway(reports, span));
  const openings = $derived(openingsToFollow(reports));
  let wanted = $state('');
  /** Filtering by speed can take away the opening you were looking at. */
  const opening = $derived(openings.find(({ id }) => id === wanted) ?? openings[0]);
  const followed = $derived(opening && openingProgress(reports, opening.id, span));

  const whole = (value: number) => String(Math.round(value));
  const tenths = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));
  const percent = (value: number) => `${Math.round(value)}%`;
</script>

<header class="page-head">
  <div class="name">
    <h1>Your progress</h1>
    <a href="#/coach">Back to Coach</a>
  </div>
  <div class="head-row">
    <fieldset class="chips">
      <legend class="visually-hidden">Group games by</legend>
      {#each ['week', 'month'] as const as option (option)}
        <label class="chip">
          <input
            type="radio"
            name="span"
            checked={span === option}
            onchange={() => (picked = option)}
          />
          By {option}
        </label>
      {/each}
    </fieldset>
    <SpeedFilter />
  </div>
</header>

<div class="sheet">
  {#if app.games.length > 0 && app.chosenGames.length === 0}
    <NoneChosen />
  {:else if app.games.length === 0}
    <p class="empty">Your progress appears here once you’ve played some games.</p>
  {:else}
    <section>
      <h2>Rating</h2>
      <p class="soft">Your chess.com rating at the end of each {span}.</p>
      <div class="charts">
        {#each bySpeed as { speed, points } (speed)}
          <TrendChart title={capitalize(speed)} {points} {span} format={whole} step={10} />
        {/each}
      </div>
    </section>

    {#if reports.length > 0}
      <section>
        <h2>What you give away</h2>
        <p class="soft">
          Averages per game, from {count(reports.length, 'analyzed game')}. Lower is better.
        </p>
        <div class="charts">
          <TrendChart
            title="Points of win chance lost"
            points={given.loss}
            {span}
            format={whole}
            range={[0, Math.max(10, ...given.loss.map(({ value }) => value))]}
            step={5}
          />
          <TrendChart
            title="Mistakes and blunders"
            points={given.mistakes}
            {span}
            format={tenths}
            range={[0, Math.max(2, ...given.mistakes.map(({ value }) => value))]}
          />
        </div>
      </section>
    {/if}

    <section>
      <h2>Your openings</h2>
      {#if opening && followed}
        <label class="pick">
          Opening
          <select
            class="field"
            value={opening.id}
            onchange={(event) => (wanted = event.currentTarget.value)}
          >
            {#each openings as { id, name, color, games } (id)}
              <option value={id}>{name}, {capitalize(color)} ({games})</option>
            {/each}
          </select>
        </label>
        <div class="charts">
          <TrendChart
            title="Win chance after move 10"
            points={followed.after}
            {span}
            format={percent}
            range={[0, 100]}
            step={25}
          />
          <TrendChart
            title="Points scored"
            points={followed.score}
            {span}
            format={percent}
            range={[0, 100]}
            step={25}
          />
        </div>
      {:else}
        <p class="soft">An opening appears here after five analyzed games.</p>
      {/if}
    </section>
  {/if}
</div>

<style>
  .name {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1.5rem;
    align-items: baseline;
  }
  section {
    display: grid;
    gap: 0.5rem;
  }
  section + section {
    margin-top: 3.5rem;
  }
  .charts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 24rem), 1fr));
    gap: 2rem 3rem;
    align-items: start;
    margin-top: 1rem;
  }
  .pick {
    display: grid;
    gap: 0.35rem;
    justify-items: start;
    font-weight: 700;
  }
  .pick select {
    max-width: 100%;
    font-weight: 400;
  }
</style>
