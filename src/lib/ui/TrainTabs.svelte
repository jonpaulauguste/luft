<script lang="ts">
  const { current }: { current: 'mistakes' | 'openings' } = $props();
</script>

<nav class="chips" aria-label="What to practise">
  <a class="chip" href="#/train" aria-current={current === 'mistakes' ? 'page' : undefined}>
    Your mistakes
  </a>
  <a
    class="chip"
    href="#/train/openings"
    aria-current={current === 'openings' ? 'page' : undefined}
  >
    Openings
  </a>
</nav>

<style>
  .chip {
    text-decoration: none;
  }
  .chip[aria-current] {
    border-color: var(--on-page);
    background: var(--on-page);
    color: var(--page);
  }
</style>
