<script lang="ts">
  import type { Severity } from '../analysis/judge';
  import type { PlayedMove } from '../analysis/position';

  interface Props {
    moves: PlayedMove[];
    /** Position on the board: 0 is the start. Null while it isn't one from this list. */
    at: number | null;
    severities?: (Severity | null)[];
    onselect: (position: number) => void;
  }
  const { moves, at, severities, onselect }: Props = $props();

  const MARKS = { blunder: '??', mistake: '?', inaccuracy: '?!' };
  const rows = $derived(
    Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => ({
      number: i + 1,
      plies: [i * 2, i * 2 + 1].filter((ply) => ply < moves.length),
    })),
  );

  let list = $state<HTMLElement>();
  $effect(() => {
    const button = list?.querySelector<HTMLElement>(`[data-position="${at}"]`);
    if (!list || !button) return;
    // Scroll only the list. scrollIntoView would move the whole page on a phone.
    list.scrollTop = button.offsetTop - list.clientHeight / 2;
  });
</script>

<ol bind:this={list} aria-label="Moves">
  {#each rows as row (row.number)}
    <li>
      <span class="soft numeric">{row.number}.</span>
      {#each row.plies as ply (ply)}
        {const severity = $derived(severities?.[ply])}
        <button
          data-position={ply + 1}
          aria-current={at === ply + 1 ? 'step' : undefined}
          onclick={() => onselect(ply + 1)}
        >
          {moves[ply]!.san}{#if severity}<span class={severity}>
              {MARKS[severity]}<span class="visually-hidden">{severity}</span>
            </span>{/if}
        </button>
      {/each}
    </li>
  {/each}
</ol>

<style>
  ol {
    position: relative;
    max-height: 18rem;
    overflow-y: auto;
    padding: 0.5rem;
    border-radius: 1rem;
    background: var(--sunken);
  }
  li {
    display: grid;
    grid-template-columns: 2.5rem 1fr 1fr;
    align-items: center;
  }
  button {
    min-height: 2rem;
    padding: 0.15rem 0.6rem;
    border: 0;
    border-radius: 0.5rem;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  button:hover {
    background: var(--line);
  }
  button[aria-current] {
    background: var(--luft);
    color: var(--on-luft);
    font-weight: 700;
  }
  button[aria-current] span {
    color: inherit;
  }
  button span {
    font-weight: 700;
  }
</style>
