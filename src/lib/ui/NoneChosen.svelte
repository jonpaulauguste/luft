<script lang="ts">
  import { app } from '../state/app.svelte';
  import { speeds } from '../state/speeds.svelte';

  const names = $derived(new Intl.ListFormat('en', { type: 'disjunction' }).format(speeds.chosen));
</script>

<!-- Shown when there are games, but none in the speeds you've chosen. -->
<div class="empty stack">
  <h2>No {names} games yet</h2>
  <p>
    {app.reachedStart
      ? 'You haven’t played any that Luft can read. Turn on another speed above.'
      : 'Turn on another speed above, or look further back on chess.com.'}
  </p>
  {#if app.syncError}<p class="error" role="alert">{app.syncError}</p>{/if}
  {#if !app.reachedStart}
    <button class="button primary" disabled={app.syncing} onclick={() => app.loadOlder()}>
      {app.syncing ? 'Getting games…' : 'Load older games'}
    </button>
  {/if}
</div>
