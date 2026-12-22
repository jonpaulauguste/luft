<script lang="ts">
  import { untrack } from 'svelte';
  import { app } from '../lib/state/app.svelte';
  import { lessonDepth } from '../lib/state/depth.svelte';
  import { loadLesson, type Lesson } from '../lib/theory/lessons';
  import { DEPTHS } from '../lib/theory/practice';
  import { choiceId } from '../lib/theory/repertoire';
  import { gamesByLesson, yourRecord } from '../lib/theory/yours';
  import { surnameOf } from '../lib/masters/filter.svelte';
  import { capitalize, count } from '../lib/ui/format';
  import LearnLine from '../lib/ui/LearnLine.svelte';
  import PlayLine from '../lib/ui/PlayLine.svelte';
  import type { Color } from '../lib/types';

  const { id, mode }: { id: string; mode: 'learn' | 'play' } = $props();

  let lesson = $state.raw<Lesson | null>(null);
  let failed = $state(false);
  async function load() {
    failed = false;
    try {
      lesson = await loadLesson(id);
    } catch {
      failed = true;
    }
  }
  untrack(load);

  let start = $state.raw({ line: 0, at: 0 });
  let learning = $state<HTMLElement>();
  /** Opens a line at the given move, from a link further down the page. */
  function open(line: number, at: number) {
    start = { line, at };
    learning?.scrollIntoView({ block: 'start' });
  }

  const reports = $derived(gamesByLesson(app.chosenReports).get(id) ?? []);
  const yours = $derived(lesson && reports.length > 0 ? yourRecord(lesson, reports) : null);
  let limit = $state(5);

  function cost(loss: number) {
    if (loss < 2) return 'The engine sees no real harm in it.';
    return `It gives away about ${Math.round(loss)} points of win chance.`;
  }

  /** A game against the engine, picking up where a line stops. */
  let game = $state.raw<{ moves: string[]; side: Color } | null>(null);
  $effect(() => {
    void mode;
    game = null;
  });
  function playOn(moves: string[], side: Color) {
    game = { moves, side };
    learning?.scrollIntoView({ block: 'start' });
  }
  const RESULT = { w: '1–0', b: '0–1', d: '½–½' };
</script>

{#if !lesson}
  <header class="page-head"><h1>Opening</h1></header>
  <div class="sheet stack">
    {#if failed}
      <p class="error" role="alert">Couldn’t load this opening.</p>
      <div class="row">
        <button class="button primary" onclick={load}>Try again</button>
        <a class="button" href="#/openings">See all openings</a>
      </div>
    {:else}
      <p class="soft" role="status">Loading the opening…</p>
    {/if}
  </div>
{:else}
  <header class="page-head lesson">
    <div class="name">
      <h1>{lesson.name}</h1>
      <a href="#/openings">All openings</a>
    </div>
    <fieldset class="repertoire">
      <legend>My repertoire</legend>
      {#each ['white', 'black'] as const as side (side)}
        <label>
          <input
            type="checkbox"
            checked={app.repertoire.includes(choiceId(id, side))}
            onchange={(event) => void app.choose(id, side, event.currentTarget.checked)}
          />
          <span><span class="long">I play this with</span>{' '}{capitalize(side)}</span>
        </label>
      {/each}
    </fieldset>
    <div class="head-row">
      <nav class="chips" aria-label="How to study">
        <a class="chip" href="#/openings/{id}" aria-current={mode === 'learn' ? 'page' : undefined}>
          Learn
        </a>
        <a
          class="chip"
          href="#/openings/{id}/play"
          aria-current={mode === 'play' ? 'page' : undefined}
        >
          Play it
        </a>
      </nav>
      <fieldset class="chips">
        <legend class="visually-hidden">How deep to go</legend>
        {#each DEPTHS as depth (depth)}
          <label class="chip">
            <input type="radio" bind:group={lessonDepth.moves} value={depth} />
            {depth}<span class="unit">&nbsp;moves</span>
          </label>
        {/each}
      </fieldset>
    </div>
  </header>

  <div class="sheet" bind:this={learning}>
    {#if game}
      {#await import('../lib/ui/PlayOn.svelte')}
        <p class="soft" role="status">Setting up the board…</p>
      {:then { default: PlayOn }}
        <PlayOn {...game} onleave={() => (game = null)} />
      {:catch}
        <p class="error" role="alert">Couldn’t load the game. Check your connection.</p>
        <button class="button" onclick={() => (game = null)}>Back to the lesson</button>
      {/await}
    {:else if mode === 'play'}
      {#key lessonDepth.moves}
        <PlayLine {lesson} depth={lessonDepth.moves} onplayon={playOn} />
      {/key}
    {:else}
      {#key start}
        <LearnLine
          {lesson}
          depth={lessonDepth.moves}
          startLine={start.line}
          startAt={start.at}
          onplayon={(line, at) => {
            start = { line, at };
            playOn(
              lesson!.lines[line]!.moves.slice(0, at).map((move) => move.uci),
              lesson!.side,
            );
          }}
        />
      {/key}

      <section class="plans">
        <div>
          <h2>What White wants</h2>
          <p>{lesson.white}</p>
        </div>
        <div>
          <h2>What Black wants</h2>
          <p>{lesson.black}</p>
        </div>
        <div>
          <h2>The pawn structure</h2>
          <p>{lesson.structure}</p>
        </div>
      </section>

      <section>
        <h2>Your games</h2>
        {#if !yours}
          <p class="soft">None of your analyzed games reached this opening yet.</p>
        {:else}
          {#each ['white', 'black'] as const as color (color)}
            {#if yours[color].games > 0}
              <p>
                With {capitalize(color)} you scored {Math.round(yours[color].score)}% in
                {count(yours[color].games, 'game')}.
              </p>
            {/if}
          {/each}
          {#if yours.departures.length > 0}
            <h3>Where you leave these lines</h3>
            <ul class="departures">
              {#each yours.departures.slice(0, limit) as spot (spot.fen + spot.playedUci)}
                <li>
                  <p>
                    <strong>
                      Move {Math.floor(spot.taught.ply / 2) + 1}: you play {spot.played}, the lesson
                      plays {spot.taught.san}.
                    </strong>
                    {cost(spot.loss)} Seen in {count(spot.games.length, 'game')}.
                  </p>
                  <div class="row">
                    <button
                      class="button"
                      onclick={() =>
                        open(lesson!.lines.indexOf(spot.taught.line), spot.taught.ply + 1)}
                    >
                      Show the lesson’s move
                    </button>
                    <a href="#/games/{spot.games[0]!.id}/{spot.games[0]!.ply + 1}">
                      See it in your game
                    </a>
                  </div>
                </li>
              {/each}
            </ul>
            {#if limit < yours.departures.length}
              <button class="button" onclick={() => (limit += 10)}>Show more</button>
            {/if}
          {:else}
            <p class="soft">Your opponents left these lines before you did in every game.</p>
          {/if}
        {/if}
      </section>

      <section>
        <h2>Grandmaster games</h2>
        {#if lesson.players.length > 0}
          <p>
            Who plays it with {capitalize(lesson.side)}:
            {#each lesson.players as player, i (player.id)}{i > 0 ? ', ' : ''}<a
                href="#/masters/{player.id}"
              >
                {player.name}
              </a>
              ({player.games}){/each}.
          </p>
        {/if}
        <ul class="games">
          {#each lesson.games as game (game.id)}
            <li>
              <a href="#/masters/{game.player}/{game.id}">
                {surnameOf(game.white)} against {surnameOf(game.black)}
              </a>
              <span class="soft numeric">{RESULT[game.result]}, {game.year}</span>
            </li>
          {/each}
        </ul>
      </section>

      <p class="soft source">
        The moves and counts come from {lesson.total.toLocaleString()} tournament games between players
        rated 2400 or higher, from Lichess broadcasts. The explanations were written for Luft, not by
        grandmasters. Past the point where theory splits, a line follows the one game it names. Stockfish
        checked every line.
      </p>
    {/if}
  </div>
{/if}

<style>
  /* One line where it fits, to leave the height to the board. */
  .lesson {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem 2rem;
    align-items: center;
    justify-content: space-between;
    padding-block: 1.5rem;
  }
  .name {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1.25rem;
    align-items: baseline;
  }
  .lesson + .sheet {
    padding-top: 1.5rem;
  }
  nav .chip {
    text-decoration: none;
  }
  nav .chip[aria-current] {
    border-color: var(--on-page);
    background: var(--on-page);
    color: var(--page);
  }
  .repertoire {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1.5rem;
    align-items: center;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .repertoire legend {
    float: left;
    padding: 0;
    font-weight: 700;
  }
  .repertoire label {
    display: inline-flex;
    gap: 0.5rem;
    align-items: center;
    min-height: 2rem;
    cursor: pointer;
  }
  .repertoire input {
    width: 1.15rem;
    height: 1.15rem;
    margin: 0;
    accent-color: var(--on-page);
  }
  .sheet {
    scroll-margin-top: 1rem;
  }
  section {
    display: grid;
    gap: 0.75rem;
    justify-items: start;
    max-width: 70rem;
    margin-top: 3.5rem;
  }
  section > p {
    max-width: 65ch;
  }
  section h2 {
    font-size: 1.5rem;
  }
  .plans {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
    gap: 2rem 2.5rem;
  }
  .plans h2 {
    margin-bottom: 0.6rem;
  }
  .departures {
    display: grid;
    gap: 1.5rem;
    max-width: 65ch;
    margin-block: 0.25rem 0.5rem;
  }
  .departures .row {
    margin-top: 0.6rem;
  }
  .games {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
    gap: 0.5rem 2rem;
    width: 100%;
  }
  .games a {
    display: inline-block;
    padding-block: 0.35rem;
  }
  /* Leaves room for the explanation next to the board on a phone. */
  @media (max-width: 800px) {
    .lesson {
      gap: 0.9rem;
    }
    .head-row {
      width: 100%;
      flex-wrap: nowrap;
      gap: 0.5rem;
    }
    .chips {
      flex-wrap: nowrap;
      gap: 0.35rem;
    }
    .chip {
      padding-inline: 0.6rem;
      font-size: 0.9375rem;
      white-space: nowrap;
    }
    .unit,
    .long {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  }
  .source {
    max-width: 65ch;
    margin-top: 3rem;
    font-size: 0.9375rem;
  }
</style>
