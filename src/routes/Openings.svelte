<script lang="ts">
  import { findDepartures, summarizeOpenings } from '../lib/analysis/insights';
  import { loadBook, type MasterBook } from '../lib/book/book';
  import { app } from '../lib/state/app.svelte';
  import type { Color } from '../lib/types';
  import Board from '../lib/ui/Board.svelte';
  import { capitalize, count } from '../lib/ui/format';
  import NoneChosen from '../lib/ui/NoneChosen.svelte';
  import Progress from '../lib/ui/Progress.svelte';
  import SpeedFilter from '../lib/ui/SpeedFilter.svelte';

  let color = $state<Color>('white');
  let book = $state.raw<MasterBook | null>(null);
  let failed = $state(false);

  function load() {
    failed = false;
    loadBook().then(
      (loaded) => (book = loaded),
      () => (failed = true),
    );
  }
  load();

  const reports = $derived(app.chosenReports.filter((report) => report.game.color === color));
  const openings = $derived(summarizeOpenings(reports));
  const departures = $derived(book ? findDepartures(reports, book) : []);
  let limit = $state(5);

  const share = (part: number, whole: number) => `${Math.round((100 * part) / whole)}%`;
  function cost(loss: number) {
    if (loss < 2) return 'The engine sees no real harm in it.';
    return `It gives away about ${Math.round(loss)} points of win chance.`;
  }
</script>

<header class="page-head">
  <h1>Your openings</h1>
  <div class="head-row">
    <fieldset class="chips">
      <legend class="visually-hidden">Colour you played</legend>
      {#each ['white', 'black'] as const as option (option)}
        <label class="chip">
          <input type="radio" bind:group={color} value={option} /> As {capitalize(option)}
        </label>
      {/each}
    </fieldset>
    <SpeedFilter />
  </div>
</header>

<div class="sheet">
  <Progress />

  {#if app.games.length > 0 && app.chosenGames.length === 0}
    <NoneChosen />
  {:else if reports.length === 0}
    <p class="empty">No analyzed games as {capitalize(color)} yet.</p>
  {:else}
    <section>
      <h2>Where you leave master play</h2>
      {#if failed}
        <div class="stack">
          <p class="error" role="alert">Couldn’t load the master games.</p>
          <button class="button" onclick={load}>Try again</button>
        </div>
      {:else if !book}
        <p class="soft" role="status">Loading master games…</p>
      {:else}
        <p class="soft intro">
          Your first move that masters rarely or never play, compared with
          {book.meta.games.toLocaleString()} tournament games between players rated 2400 or higher,
          {book.meta.from} to {book.meta.to}. Leaving book isn’t a mistake by itself, so check the
          cost.
        </p>
        {#if departures.length === 0}
          <p>Your opponents left master play before you did in every game.</p>
        {/if}
        <ul class="departures">
          {#each departures.slice(0, limit) as spot (spot.fen + spot.playedUci)}
            <li>
              <div class="board">
                <Board
                  fen={spot.fen}
                  orientation={color}
                  coordinates={false}
                  arrows={[
                    { uci: spot.playedUci, brush: 'red' },
                    ...spot.masters
                      .slice(0, 1)
                      .map((m) => ({ uci: m.uci, brush: 'green' as const })),
                  ]}
                  label="Position after {spot.path || 'no moves'}"
                />
              </div>
              <div class="stack">
                <h3>You play {spot.played}. Masters prefer {spot.masters[0]!.san}.</h3>
                <p class="soft">{spot.path || 'Starting position'}</p>
                <p>{cost(spot.loss)} Seen in {count(spot.games.length, 'game')}.</p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Master move</th>
                      <th scope="col">Games</th>
                      <th scope="col">{capitalize(color)} wins</th>
                      <th scope="col">Draws</th>
                    </tr>
                  </thead>
                  <tbody>
                    {#each spot.masters as option (option.uci)}
                      <tr class="numeric">
                        <th scope="row">{option.san}</th>
                        <td>{option.games.toLocaleString()}</td>
                        <td>{share(option[color], option.games)}</td>
                        <td>{share(option.draws, option.games)}</td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
                <p class="soft">
                  Strongest pairing to choose {spot.masters[0]!.san}: {spot.masters[0]!.example}
                </p>
                <div class="row">
                  <a href="#/games/{spot.games[0]!.id}/{spot.games[0]!.ply + 1}">
                    See it in your game
                  </a>
                  <a
                    href="https://lichess.org/analysis/standard/{spot.fen.replaceAll(' ', '_')}"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Explore on Lichess
                  </a>
                </div>
              </div>
            </li>
          {/each}
        </ul>
        {#if limit < departures.length}
          <button class="button" onclick={() => (limit += 10)}>Show more positions</button>
        {/if}
      {/if}
    </section>

    <section>
      <h2>What you play as {capitalize(color)}</h2>
      <table class="summary">
        <thead>
          <tr>
            <th scope="col">Opening</th>
            <th scope="col">Games</th>
            <th scope="col">Points scored</th>
            <th scope="col">Win chance after move 10</th>
          </tr>
        </thead>
        <tbody>
          {#each openings as opening (opening.name)}
            <tr class="numeric">
              <th scope="row">{opening.name}</th>
              <td>{opening.games}</td>
              <td>{Math.round(opening.score)}%</td>
              <td>{Math.round(opening.afterOpening)}%</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </section>
  {/if}
</div>

<style>
  section + section {
    margin-top: 3.5rem;
  }
  .intro {
    max-width: 65ch;
    margin: 0.5rem 0 1rem;
  }
  .departures {
    margin-bottom: 1.5rem;
  }
  .departures > li {
    display: grid;
    grid-template-columns: 20rem minmax(0, 1fr);
    gap: 2rem;
    padding: 1.75rem 0;
  }
  .departures .stack {
    gap: 0.6rem;
    align-content: start;
    min-width: 0;
  }
  .departures h3 {
    font-family: var(--display);
    font-size: 1.5rem;
    font-stretch: 88%;
    font-weight: 600;
    line-height: 1.15;
  }
  table {
    border-collapse: collapse;
  }
  .summary {
    width: 100%;
    max-width: 46rem;
    margin-top: 1rem;
  }
  th,
  td {
    padding: 0.4rem 1.25rem 0.4rem 0;
    border-bottom: 2px solid var(--line);
    text-align: left;
    vertical-align: top;
  }
  thead th {
    color: var(--ink-soft);
    font-weight: 600;
  }
  @media (max-width: 800px) {
    .departures > li {
      grid-template-columns: minmax(0, 1fr);
      gap: 1rem;
    }
    .board {
      max-width: 20rem;
    }
    th,
    td {
      padding-right: 0.6rem;
      font-size: 0.875rem;
    }
  }
</style>
