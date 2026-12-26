<script lang="ts">
  const { current }: { current: 'mistakes' | 'stop' | 'openings' | 'free' } = $props();

  /** Brings the tab you're on into view where the row is wider than the screen. */
  function reveal(nav: HTMLElement) {
    const tab = nav.querySelector<HTMLElement>('[aria-current]')!;
    nav.scrollLeft = tab.offsetLeft - (nav.clientWidth - tab.clientWidth) / 2;
  }
</script>

<nav class="chips" aria-label="What to practise" {@attach reveal}>
  <a class="chip" href="#/train" aria-current={current === 'mistakes' ? 'page' : undefined}>
    Your mistakes
  </a>
  <a class="chip" href="#/train/stop" aria-current={current === 'stop' ? 'page' : undefined}>
    Play or stop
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
  /* One row on phones, so the board stays in view. What doesn't fit can be swiped to. */
  @media (max-width: 640px) {
    .chips {
      flex-wrap: nowrap;
      gap: 0.4rem;
      width: 100vw;
      margin-inline: calc(-1 * var(--gutter));
      padding: 0.25rem var(--gutter);
      overflow-x: auto;
      scrollbar-width: none;
    }
    .chip {
      flex: none;
      padding-inline: 0.7rem;
      white-space: nowrap;
    }
  }
</style>
