<script lang="ts">
  import { TIME_CLASSES } from '../analysis/insights';
  import { app } from '../state/app.svelte';
  import { speeds } from '../state/speeds.svelte';
  import { capitalize } from './format';

  const total = (kind: string) => app.games.filter((game) => game.timeClass === kind).length;
</script>

<fieldset class="chips">
  <legend class="visually-hidden">Speeds to include</legend>
  {#each TIME_CLASSES as kind (kind)}
    {const on = $derived(speeds.chosen.includes(kind))}
    <label class="chip">
      <input
        type="checkbox"
        checked={on}
        disabled={on && speeds.chosen.length === 1}
        onchange={() => speeds.toggle(kind)}
      />
      {capitalize(kind)}
      <span class="numeric" aria-hidden="true">{total(kind)}</span>
    </label>
  {/each}
</fieldset>

<style>
  .numeric {
    font-weight: 500;
  }
  @media (max-width: 500px) {
    fieldset {
      width: 100%;
    }
    .chip {
      flex: 1;
      justify-content: center;
      padding-inline: 0.4rem;
    }
    .numeric {
      display: none;
    }
  }
</style>
