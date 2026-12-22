<script lang="ts">
  import { untrack } from 'svelte';
  import { family, filter, opponentOf, resultFor } from '../lib/masters/filter.svelte';
  import { loadGames, type MasterGame } from '../lib/masters/games';
  import { PLAYERS, type PlayerId } from '../lib/masters/players';
  import { capitalize, count, formatDay, RESULT_TEXT } from '../lib/ui/format';

  const { player }: { player: PlayerId } = $props();

  let games = $state.raw<MasterGame[] | null>(null);
  let failed = $state(false);
  async function load(id: PlayerId) {
    games = null;
    failed = false;
    try {
      const loaded = await loadGames(id);
      if (id === player) games = loaded;
    } catch {
      if (id === player) failed = true;
    }
  }
  $effect(() => {
    const id = player;
    untrack(() => {
      filter.open(id);
      void load(id);
    });
  });

  const name = $derived(PLAYERS.find(({ id }) => id === player)!.name);
  const tally = <T extends string>(values: T[]) => {
    const totals = new Map<T, number>();
    for (const value of values) totals.set(value, (totals.get(value) ?? 0) + 1);
    return [...totals].sort((a, b) => b[1] - a[1]);
  };
  const openings = $derived(
    tally((games ?? []).map((game) => family(game.opening)).filter(Boolean)),
  );
  const opponents = $derived(tally((games ?? []).map(opponentOf)));
  const years = $derived(
    [...new Set((games ?? []).map((game) => game.date.slice(0, 4)))].filter(Boolean),
  );
  const matching = $derived((games ?? []).filter(filter.matches));
</script>

<header class="page-head">
  <h1>{name}</h1>
  <nav aria-label="Players">
    <ul class="chips">
      {#each PLAYERS as { id, name } (id)}
        <li>
          <a class="chip" href="#/masters/{id}" aria-current={id === player ? 'page' : undefined}>
            {name}
          </a>
        </li>
      {/each}
    </ul>
  </nav>
</header>

<div class="sheet">
  {#if failed}
    <div class="empty stack">
      <p class="error" role="alert">Couldn’t load these games.</p>
      <button class="button" onclick={() => load(player)}>Try again</button>
    </div>
  {:else if !games}
    <p class="soft" role="status">Loading games…</p>
  {:else}
    <form class="filters" onsubmit={(event) => event.preventDefault()}>
      <label>
        Opponent
        <input
          class="field"
          list="opponents"
          bind:value={filter.values.opponent}
          autocomplete="off"
          spellcheck="false"
        />
        <datalist id="opponents">
          {#each opponents as [opponent] (opponent)}<option value={opponent}></option>{/each}
        </datalist>
      </label>
      <label>
        Opening
        <select class="field" bind:value={filter.values.opening}>
          <option value="">Any</option>
          {#each openings as [opening, number] (opening)}
            <option value={opening}>{opening} ({number})</option>
          {/each}
        </select>
      </label>
      <label>
        Colour
        <select class="field" bind:value={filter.values.color}>
          <option value="">Either</option>
          <option value="white">White</option>
          <option value="black">Black</option>
        </select>
      </label>
      <label>
        Result
        <select class="field" bind:value={filter.values.result}>
          <option value="">Any</option>
          <option value="win">Won</option>
          <option value="draw">Drew</option>
          <option value="loss">Lost</option>
        </select>
      </label>
      <label>
        Year
        <select class="field" bind:value={filter.values.year}>
          <option value="">Any</option>
          {#each years as year (year)}<option>{year}</option>{/each}
        </select>
      </label>
    </form>
    <div class="row summary">
      <span class="soft" role="status">{count(matching.length, 'game')}</span>
      {#if filter.active}
        <button class="button" onclick={() => filter.clear()}>Clear filters</button>
      {/if}
    </div>
    <ul class="games">
      {#each matching.slice(0, filter.limit) as game (game.id)}
        <li>
          <a href="#/masters/{player}/{game.id}">
            <span class="result {resultFor(game)}">{RESULT_TEXT[resultFor(game)]}</span>
            <span class="who">
              <strong>{opponentOf(game)}</strong>
              <span class="soft">
                ({game.color === 'white' ? game.blackElo : game.whiteElo})
              </span>
              <span class="opening soft">{game.opening}, as {capitalize(game.color)}</span>
            </span>
            <span class="event">{game.event}</span>
            <span class="soft when">{game.rapid ? 'Rapid, ' : ''}{formatDay(game.date)}</span>
          </a>
        </li>
      {:else}
        <li class="empty">No games match. Clear a filter to see more.</li>
      {/each}
    </ul>
    {#if filter.limit < matching.length}
      <button class="button" onclick={() => (filter.limit += 100)}>Show more games</button>
    {/if}
  {/if}
</div>

<style>
  nav {
    min-width: 0;
  }
  .chip {
    text-decoration: none;
  }
  .chip[aria-current] {
    background: var(--on-page);
    color: var(--page);
  }
  .filters {
    display: grid;
    grid-template-columns: 1.4fr 1.6fr repeat(3, 1fr);
    gap: 0.75rem;
  }
  .filters label {
    display: grid;
    gap: 0.25rem;
    min-width: 0;
    font-weight: 600;
  }
  .filters .field {
    width: 100%;
    min-width: 0;
    font-weight: 400;
  }
  .summary {
    min-height: 2.75rem;
    margin: 1rem 0;
  }
  .games {
    margin-bottom: 1.5rem;
  }
  .games a {
    display: grid;
    grid-template-columns: 4.5rem minmax(0, 1.4fr) minmax(0, 1fr) 11rem;
    gap: 1rem;
    align-items: center;
    padding: 0.7rem;
    border-radius: 1rem;
    text-decoration: none;
  }
  .sheet .games a {
    color: inherit;
  }
  .games li:nth-child(odd) a {
    background: var(--surface);
  }
  .sheet .games a:hover {
    background: var(--sunken);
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
  .opening,
  .event {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .when {
    text-align: right;
  }
  @media (max-width: 1000px) {
    .filters {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .games a {
      grid-template-columns: 4.5rem minmax(0, 1fr);
      gap: 0.15rem 1rem;
    }
    .result {
      grid-row: span 3;
    }
    .event,
    .when {
      grid-column: 2;
      text-align: left;
    }
  }
  /* One row that scrolls, so the games start near the top. */
  @media (max-width: 800px) {
    .chips {
      flex-wrap: nowrap;
      overflow-x: auto;
      margin-inline: calc(-1 * var(--gutter));
      padding: 0.25rem var(--gutter);
      scrollbar-width: none;
    }
    .chip {
      white-space: nowrap;
    }
  }
</style>
