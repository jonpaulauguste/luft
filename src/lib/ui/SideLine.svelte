<script lang="ts">
  import type { Explorer } from '../state/explorer.svelte';
  import Verdict from './Verdict.svelte';

  interface Props {
    explorer: Explorer;
    /** What leaving the side line returns to, such as "the game". */
    home: string;
    onleave: () => void;
  }
  const { explorer, home, onleave }: Props = $props();

  const verdict = $derived(explorer.verdict);
  const kind = $derived(verdict?.best ? 'best' : (verdict?.severity ?? (verdict ? 'good' : null)));
  const san = $derived(explorer.played.moves[explorer.line.at - 1]?.san);
</script>

<!-- What you're trying out, and how it compares. -->
<Verdict
  {kind}
  title={verdict?.headline ??
    (!san ? 'Trying things out' : explorer.failed ? san : `Looking at ${san}…`)}
>
  {#if verdict?.detail}<p>{verdict.detail}</p>{/if}
  <ol aria-label="Moves you’re trying">
    {#each explorer.played.moves as move, i (i)}
      <li>
        {#if move.color === 'white' || i === 0}
          <span class="numeric">{move.number}{move.color === 'white' ? '.' : '…'}</span>
        {/if}
        <button
          aria-current={explorer.line.at === i + 1 ? 'step' : undefined}
          onclick={() => explorer.show(i + 1)}
        >
          {move.san}
        </button>
      </li>
    {/each}
  </ol>
  <div class="row">
    <button class="button" onclick={() => explorer.step(-1)} disabled={explorer.line.at === 0}>
      Undo move
    </button>
    <button class="button" onclick={onleave}>Back to {home}</button>
  </div>
</Verdict>

<style>
  ol {
    display: flex;
    flex-wrap: wrap;
    gap: 0.1rem 0.3rem;
  }
  li {
    display: flex;
    align-items: center;
  }
  ol button {
    min-height: 1.9rem;
    padding: 0 0.45rem;
    border: 0;
    border-radius: 0.45rem;
    background: none;
    color: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  ol button:hover {
    text-decoration: underline;
  }
  ol button[aria-current] {
    background: var(--luft);
    color: var(--on-luft);
  }
  .button {
    background: var(--sheet);
  }
</style>
