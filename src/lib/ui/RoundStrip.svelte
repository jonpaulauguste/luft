<script lang="ts">
  interface Props {
    /** Right or wrong, for each answer so far. */
    results: boolean[];
    size: number;
    /** The square you're on. Null once the round is over. */
    now: number | null;
    label: string;
  }
  const { results, size, now, label }: Props = $props();
  const squares = $derived(Array.from({ length: size }, (_, i) => i));
</script>

<!-- A round is one rank of the board. -->
<ol aria-label={label}>
  {#each squares as i (i)}
    <li class={{ solved: results[i] === true, missed: results[i] === false, now: i === now }}>
      {results[i] === undefined ? '' : results[i] ? '✓' : '×'}
    </li>
  {/each}
</ol>

<style>
  ol {
    display: flex;
    overflow: hidden;
    border: 2px solid var(--on-page);
    border-radius: 0.6rem;
  }
  li {
    display: grid;
    place-items: center;
    width: clamp(1.9rem, 9vw, 2.75rem);
    aspect-ratio: 1;
    font-family: var(--display);
    font-size: 1.4rem;
    font-weight: 700;
    line-height: 1;
  }
  li:nth-child(odd) {
    background: color-mix(in srgb, var(--on-page) 22%, var(--page));
  }
  li.solved.solved {
    background: #ffffff;
    color: #08713b;
    animation: pop 350ms cubic-bezier(0.3, 1.6, 0.5, 1);
  }
  li.missed.missed {
    background: #1b1033;
    color: #ffffff;
  }
  li.now {
    box-shadow: inset 0 0 0 0.3rem var(--luft);
  }
  li.now:not(.solved, .missed) {
    background: var(--luft);
  }
  @keyframes pop {
    from {
      transform: scale(0.4) rotate(-20deg);
    }
  }
</style>
