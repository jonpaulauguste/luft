<script lang="ts">
  import { summarizeOpenings } from '../lib/analysis/insights';
  import { app } from '../lib/state/app.svelte';
  import { openingsSide } from '../lib/state/side.svelte';
  import { LESSONS, type LessonEntry } from '../lib/theory/lessons';
  import { lineCard } from '../lib/theory/practice';
  import { choiceId } from '../lib/theory/repertoire';
  import { gamesByLesson } from '../lib/theory/yours';
  import Board from '../lib/ui/Board.svelte';
  import { capitalize, count } from '../lib/ui/format';
  import SpeedFilter from '../lib/ui/SpeedFilter.svelte';

  /** Enough games to call it an opening of yours. */
  const OFTEN = 3;
  const color = $derived(openingsSide.color);

  const reports = $derived(app.chosenReports.filter((report) => report.game.color === color));
  const played = $derived(gamesByLesson(reports));
  const openings = $derived(summarizeOpenings(reports));
  const mine = $derived(
    LESSONS.filter((lesson) => app.repertoire.includes(choiceId(lesson.id, color))),
  );
  const lessons = $derived(
    LESSONS.filter((lesson) => lesson.side === color || mine.includes(lesson))
      .map((lesson) => ({
        lesson,
        games: played.get(lesson.id)?.length ?? 0,
        learned: learned(lesson),
      }))
      .sort((a, b) => b.games - a.games),
  );
  const chosen = $derived(lessons.filter(({ lesson }) => mine.includes(lesson)));
  const rest = $derived(lessons.filter(({ lesson }) => !mine.includes(lesson)));
  /** Openings you already play a lot are the natural place to start. */
  const suggested = $derived(rest.filter(({ games }) => games >= OFTEN).slice(0, 3));

  function learned({ id, lines }: LessonEntry) {
    return lines.filter((line) => (app.cards.get(lineCard(id, line, color))?.streak ?? 0) > 0)
      .length;
  }
</script>

{#snippet list(entries: typeof lessons)}
  <ul class="lessons">
    {#each entries as { lesson, games, learned } (lesson.id)}
      <li>
        <a href="#/openings/{lesson.id}">
          <div class="board">
            <Board
              fen={lesson.fen}
              orientation={lesson.side}
              coordinates={false}
              label="{lesson.name}, starting position"
            />
          </div>
          <div>
            <h3 class="display">{lesson.name}</h3>
            <p>{lesson.tagline}</p>
            <p class="soft">
              {games > 0 ? `In ${count(games, 'game')} of yours. ` : ''}{learned > 0
                ? `You know ${learned} of ${count(lesson.lines.length, 'line')}.`
                : count(lesson.lines.length, 'line')}
            </p>
          </div>
        </a>
      </li>
    {/each}
  </ul>
{/snippet}

<header class="page-head">
  <h1>Learn an opening</h1>
  <div class="head-row">
    <fieldset class="chips">
      <legend class="visually-hidden">Your colour</legend>
      {#each ['white', 'black'] as const as option (option)}
        <label class="chip">
          <input type="radio" bind:group={openingsSide.color} value={option} /> With {capitalize(
            option,
          )}
        </label>
      {/each}
    </fieldset>
    <SpeedFilter />
  </div>
</header>

<div class="sheet">
  <section class="mine">
    <h2>My repertoire with {capitalize(color)}</h2>
    {#if chosen.length > 0}
      {@render list(chosen)}
      <a class="button primary" href="#/train/openings">Review your openings</a>
    {:else}
      <p>
        Choose the openings you want to play, and their lines come up in your daily review.
        {suggested.length > 0
          ? 'You already play these:'
          : 'Open one and tick the colour you play it with.'}
      </p>
    {/if}
    {#if suggested.length > 0}
      {#if chosen.length > 0}<p>You also play these a lot:</p>{/if}
      <ul class="suggested">
        {#each suggested as { lesson, games } (lesson.id)}
          <li>
            <button class="button" onclick={() => void app.choose(lesson.id, color, true)}>
              Add {lesson.name}
            </button>
            <span class="soft">{count(games, 'game')}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <section class="stack">
    <h2>Play whatever you like</h2>
    <p>Luft names the opening as you go and answers any move, with either colour.</p>
    <div><a class="button" href="#/train/free">Practise any opening</a></div>
  </section>

  <section>
    <h2>{chosen.length > 0 ? 'More openings' : 'All openings'}</h2>
    {@render list(rest)}
  </section>

  {#if openings.length > 0}
    <section>
      <h2>How your openings score with {capitalize(color)}</h2>
      <table>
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
  .lessons {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 25rem), 1fr));
    gap: 1.25rem;
  }
  .lessons a {
    display: grid;
    grid-template-columns: 8.5rem minmax(0, 1fr);
    gap: 1.25rem;
    height: 100%;
    padding: 1rem;
    border-radius: 1.25rem;
    background: var(--surface);
    text-decoration: none;
  }
  .lessons a:hover {
    background: var(--sunken);
  }
  /* The global link colour is for text links. This whole card is one. */
  .lessons a:not(.button) {
    color: var(--ink);
  }
  .board {
    pointer-events: none;
  }
  .lessons h3 {
    margin-bottom: 0.4rem;
    font-size: 1.4rem;
  }
  .lessons p {
    font-size: 0.9375rem;
    line-height: 1.4;
  }
  .lessons p + p {
    margin-top: 0.4rem;
  }
  section + section {
    margin-top: 3.5rem;
  }
  .lessons {
    margin-top: 1.25rem;
  }
  .mine {
    display: grid;
    gap: 1rem;
    justify-items: start;
  }
  .mine .lessons {
    width: 100%;
    margin-top: 0;
  }
  .suggested {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 1.5rem;
  }
  .suggested li {
    display: flex;
    gap: 0.6rem;
    align-items: center;
  }
  table {
    width: 100%;
    max-width: 46rem;
    margin-top: 1rem;
    border-collapse: collapse;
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
  @media (max-width: 500px) {
    .lessons a {
      grid-template-columns: 6.5rem minmax(0, 1fr);
      gap: 1rem;
    }
    th,
    td {
      padding-right: 0.6rem;
      font-size: 0.875rem;
    }
  }
</style>
