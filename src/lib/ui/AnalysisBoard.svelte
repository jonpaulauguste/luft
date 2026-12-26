<script lang="ts">
  import { boardMove, isPromotion, type Promotion } from '../analysis/variation';
  import { engineView, type Explorer } from '../state/explorer.svelte';
  import type { Color } from '../types';
  import type { Badge } from './badges';
  import Board from './Board.svelte';
  import EvalBar from './EvalBar.svelte';
  import PromotionPicker from './PromotionPicker.svelte';

  interface Props {
    explorer: Explorer;
    orientation: Color;
    label: string;
    lastMove: string | null;
    arrows?: { uci: string; brush: 'green' | 'red' | 'ink' }[];
    badge?: { square: string; kind: Badge } | null;
    /** Where moves go. Leave it out to lock the board. */
    onmove?: (uci: string) => void;
  }
  const { explorer, orientation, label, lastMove, arrows = [], badge, onmove }: Props = $props();

  /** Without arrows of its own, the board shows what was better than the move you tried. */
  const shown = $derived.by(() => {
    const better = explorer.verdict?.better;
    return arrows.length === 0 && better ? [{ uci: better, brush: 'green' as const }] : arrows;
  });

  let promoting = $state<{ from: string; to: string } | null>(null);

  function moved(from: string, to: string) {
    if (isPromotion(explorer.fen, from, to)) promoting = { from, to };
    else onmove?.(boardMove(explorer.fen, from, to));
  }
  function promote(piece: Promotion) {
    if (!promoting) return;
    const { from, to } = promoting;
    promoting = null;
    onmove?.(boardMove(explorer.fen, from, to, piece));
  }
</script>

<div class={{ area: true, bare: !engineView.shown }}>
  {#if engineView.shown}
    <EvalBar evaluation={explorer.evaluation} {orientation} open={explorer.open} />
  {/if}
  <Board
    fen={explorer.fen}
    {orientation}
    {label}
    {lastMove}
    arrows={shown}
    {badge}
    onmove={onmove && moved}
  />
</div>
{#if promoting}
  <PromotionPicker
    color={explorer.fen.split(' ')[1] === 'b' ? 'black' : 'white'}
    onpick={promote}
    oncancel={() => (promoting = null)}
  />
{/if}

<style>
  .area {
    /* Keeps the pieces below the menu. */
    isolation: isolate;
    display: grid;
    grid-template-columns: 2.1rem minmax(0, 1fr);
    gap: 0.6rem;
  }
  .bare {
    grid-template-columns: minmax(0, 1fr);
  }
  /* The board gets the whole width of a phone. */
  @media (max-width: 640px) {
    .area {
      grid-template-rows: 1.5rem auto;
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
      margin-inline: calc(-1 * var(--gutter));
    }
    .bare {
      grid-template-rows: auto;
    }
  }
</style>
