<script lang="ts">
  import { app } from '../state/app.svelte';
  const done = $derived(app.games.length - app.waiting);
</script>

{#if app.engineError}
  <div class="row bar">
    <p class="error" role="alert">{app.engineError}</p>
    <button class="button" onclick={() => app.retryEngine()}>Restart analysis</button>
  </div>
{:else if app.waiting > 0}
  <div class="bar">
    <div class="row">
      <label for="analysis-progress">
        {app.paused ? 'Analysis paused' : 'Analyzing your games'}
        <span class="soft numeric">{done} of {app.games.length} done</span>
      </label>
      <button class="button" onclick={() => app.setPaused(!app.paused)}>
        {app.paused ? 'Resume' : 'Pause'}
      </button>
    </div>
    <progress id="analysis-progress" value={done} max={app.games.length}></progress>
    <p class="soft">Runs on this device, newest games first. Keep this tab open.</p>
  </div>
{/if}

<style>
  .bar {
    display: grid;
    gap: 0.5rem;
    margin-bottom: 2rem;
    padding: 1rem 1.25rem;
    border-radius: var(--radius);
    background: var(--sunken);
  }
  .row {
    justify-content: space-between;
  }
  label {
    font-weight: 600;
  }
  .soft {
    font-weight: 400;
  }
  progress {
    width: 100%;
    height: 0.5rem;
    accent-color: var(--accent);
  }
</style>
