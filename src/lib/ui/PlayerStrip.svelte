<script lang="ts">
  import type { Color } from '../types';
  import { capitalize, formatClock } from './format';

  interface Props {
    color: Color;
    name: string;
    rating: number;
    /** Pawns' worth of pieces this side is ahead by. Nothing is shown at zero or below. */
    lead: number;
    /** Seconds left, or null to leave the clock out. */
    clock: number | null;
    toMove: boolean;
  }
  const { color, name, rating, lead, clock, toMove }: Props = $props();
</script>

<div class="strip numeric">
  <span class="piece {color}" role="img" aria-label={capitalize(color)}></span>
  <strong>{name}</strong>
  <span class="soft"><span class="visually-hidden">rated</span> {rating}</span>
  {#if lead > 0}
    <span class="lead">
      <span aria-hidden="true">+{lead}</span>
      <span class="visually-hidden">ahead by {lead} in material</span>
    </span>
  {/if}
  {#if clock !== null}
    <span class={{ clock: true, active: toMove }}>
      <span class="visually-hidden">Clock</span>
      {formatClock(clock)}
      {#if toMove}<span class="visually-hidden">, to move</span>{/if}
    </span>
  {/if}
</div>

<style>
  .strip {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    height: 2.25rem;
    white-space: nowrap;
  }
  .piece {
    flex: none;
    width: 1rem;
    height: 1rem;
    border: 2px solid var(--ink-soft);
    border-radius: 0.25rem;
  }
  .white {
    background: #ffffff;
  }
  .black {
    background: #1b1033;
  }
  strong {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .lead {
    font-weight: 700;
  }
  .clock {
    /* Hidden text inside is placed against this, so it can't stretch the page. */
    position: relative;
    min-width: 3.75rem;
    margin-left: auto;
    padding: 0.1rem 0.6rem;
    border-radius: 0.5rem;
    background: var(--sunken);
    color: var(--ink-soft);
    text-align: center;
  }
  .active {
    background: var(--luft);
    color: var(--on-luft);
    font-weight: 700;
  }
</style>
