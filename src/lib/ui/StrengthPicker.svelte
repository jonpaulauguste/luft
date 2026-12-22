<script lang="ts">
  import { STRENGTH } from '../engine/opponent';
  import { strength } from '../state/strength.svelte';
</script>

<label>
  <span>Strength <strong class="numeric">{strength.value}</strong></span>
  <input
    type="range"
    min={STRENGTH.min}
    max={STRENGTH.max}
    step={STRENGTH.step}
    value={strength.value}
    oninput={(event) => strength.set(event.currentTarget.valueAsNumber)}
  />
  <span class="ends soft numeric" aria-hidden="true">
    <span>{STRENGTH.min}</span><span>{STRENGTH.max}</span>
  </span>
</label>

<style>
  label {
    display: grid;
    gap: 0.4rem;
    max-width: 28rem;
  }
  strong {
    font-family: var(--display);
    font-size: 1.75rem;
  }
  input {
    width: 100%;
    height: 2rem;
    margin: 0;
    accent-color: var(--accent);
  }
  .ends {
    display: flex;
    justify-content: space-between;
    font-size: 0.875rem;
  }
</style>
