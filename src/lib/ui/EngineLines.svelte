<script lang="ts">
  import { lineToText } from '../analysis/position';
  import { engineView, type Explorer } from '../state/explorer.svelte';
  import { formatScore } from './format';

  const { explorer }: { explorer: Explorer } = $props();
</script>

<section aria-label="Engine">
  <div class="head">
    <h3>Best moves here</h3>
    <label>
      <input type="checkbox" role="switch" bind:checked={engineView.shown} />
      Show evaluation
    </label>
  </div>
  {#if engineView.shown}
    {#if explorer.failed}
      <div class="row">
        <p class="error" role="alert">The chess engine stopped working.</p>
        <button class="button" onclick={() => explorer.retry()}>Restart it</button>
      </div>
    {:else}
      <ol>
        {#each explorer.lines as line, i (i)}
          <li>
            <button
              onclick={() => explorer.playOut(line.line)}
              title="Play this line on the board"
              aria-label="Play {lineToText(explorer.fen, line.line)}, evaluated {formatScore(line)}"
            >
              <span class={{ score: true, black: line.score.value < 0 }}>{formatScore(line)}</span>
              <span class="line">{lineToText(explorer.fen, line.line)}</span>
            </button>
          </li>
        {:else}
          <li class="soft">{explorer.thinking ? 'Thinking…' : 'The game is over here.'}</li>
        {/each}
      </ol>
    {/if}
  {/if}
</section>

<style>
  section {
    display: grid;
    gap: 0.4rem;
    min-width: 0;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    gap: 0 1rem;
    align-items: center;
    justify-content: space-between;
  }
  label {
    display: inline-flex;
    gap: 0.5rem;
    align-items: center;
    min-height: 2rem;
    font-size: 0.875rem;
    cursor: pointer;
  }
  input {
    width: 1.1rem;
    height: 1.1rem;
    margin: 0;
    accent-color: var(--accent);
  }
  /* Room for three lines from the start, so nothing below jumps while they arrive. */
  ol {
    min-height: 7.25rem;
  }
  button:not(.button) {
    display: grid;
    grid-template-columns: 3.4rem minmax(0, 1fr);
    gap: 0.6rem;
    align-items: center;
    width: 100%;
    min-height: 2.4rem;
    padding: 0.2rem 0.4rem 0.2rem 0.2rem;
    border: 0;
    border-radius: 0.6rem;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  button:not(.button):hover {
    background: var(--sunken);
  }
  .score {
    padding: 0.1rem 0;
    border: 2px solid #1b1033;
    border-radius: 0.45rem;
    background: #ffffff;
    color: #1b1033;
    font-size: 0.875rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }
  .score.black {
    border-color: var(--line);
    background: #1b1033;
    color: #ffffff;
  }
  .line {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
