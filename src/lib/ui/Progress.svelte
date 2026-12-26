<script lang="ts">
  import { app } from '../state/app.svelte';
  const done = $derived(app.games.length - app.waiting);
  const current = $derived(app.games.find((game) => game.id === app.analyzing[0]));
</script>

{#if app.engineError}
  <div class="row bar">
    <p class="error" role="alert">{app.engineError}</p>
    <button class="button" onclick={() => app.retryEngine()}>Restart analysis</button>
  </div>
{:else if app.waiting > 0}
  <div class="bar">
    <div class="what">
      <label for="analysis-progress">
        {app.paused ? 'Analysis paused' : 'Analyzing your games'}
        <span class="soft">
          <span class="numeric">{done} of {app.games.length}</span>, keep this tab open
        </span>
      </label>
      <p class="current soft numeric">
        {#if current}
          You ({current.rating}) against {current.opponent} ({current.opponentRating})
        {/if}
      </p>
    </div>
    <progress id="analysis-progress" value={done} max={app.games.length}></progress>
    <button class="button" onclick={() => app.setPaused(!app.paused)}>
      {app.paused ? 'Resume' : 'Pause'}
    </button>
  </div>
{/if}

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.25rem;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 1.75rem;
  }
  label {
    font-weight: 700;
  }
  label .soft {
    display: inline-block;
    font-weight: 400;
  }
  /* Keeps its height between games and takes no part in the width, so nothing around it moves. */
  .current {
    width: 0;
    min-width: 100%;
    height: 1.5rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .button {
    min-height: 2.25rem;
    padding-block: 0.25rem;
  }
  progress {
    flex: 1 1 8rem;
    height: 0.8rem;
    overflow: hidden;
    border: 0;
    border-radius: 1rem;
    background: var(--sunken);
    appearance: none;
  }
  progress::-webkit-progress-bar {
    background: var(--sunken);
  }
  progress::-webkit-progress-value {
    background: var(--accent);
  }
  progress::-moz-progress-bar {
    background: var(--accent);
  }
</style>
