<script lang="ts">
  const { current }: { current: 'mistakes' | 'openings' | 'free' } = $props();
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
  <a class="chip" href="#/train/free" aria-current={current === 'free' ? 'page' : undefined}>
    Free play
  </a>
</nav>

<style>
  .chip {
    text-decoration: none;
  }
  /* Fits all three on one row of most phones, so the board stays in view. */
  @media (max-width: 640px) {
    .chips {
      gap: 0.4rem;
    }
    .chip {
      padding-inline: 0.7rem;
      white-space: nowrap;
    }
  }
</style>
