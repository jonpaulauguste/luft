<script lang="ts">
  import type { Snippet } from 'svelte';
  import Pawn from './Pawn.svelte';
  import { SYMBOLS, type Badge } from './badges';

  interface Props {
    kind: Badge | null;
    title: string;
    /** A brief burst of squares, for a solved exercise. */
    celebrate?: boolean;
    children?: Snippet;
  }
  const { kind, title, celebrate = false, children }: Props = $props();
  const SQUARES = Array.from({ length: 14 }, (_, i) => i);
</script>

<section class={['verdict', kind]}>
  {#if celebrate}
    <div class="burst" aria-hidden="true">
      {#each SQUARES as square (square)}<i></i>{/each}
    </div>
  {/if}
  <div class="title">
    <span class="badge display" aria-hidden="true">
      {#if kind}{SYMBOLS[kind]}{:else}<Pawn />{/if}
    </span>
    <h2 aria-live="polite">{title}</h2>
  </div>
  {#if children}<div class="body">{@render children()}</div>{/if}
</section>

<style>
  .verdict {
    --fill: var(--raised);
    --text: var(--ink);
    position: relative;
    overflow: hidden;
    border-radius: 1.25rem;
    background: var(--fill);
    color: var(--text);
  }
  .best,
  .good {
    --fill: var(--good-fill);
    --text: var(--on-fill);
  }
  .inaccuracy {
    --fill: var(--inaccuracy-fill);
    --text: var(--on-fill);
  }
  .mistake {
    --fill: var(--mistake-fill);
    --text: var(--on-fill);
  }
  .blunder {
    --fill: var(--blunder-fill);
    --text: #ffffff;
  }
  .title {
    display: flex;
    gap: 0.8rem;
    align-items: center;
    padding: 1.1rem 1.25rem 0.5rem;
  }
  .title:last-child {
    padding-bottom: 1.1rem;
  }
  h2 {
    font-size: clamp(1.5rem, 2.4vw, 2rem);
  }
  .badge {
    display: grid;
    flex: none;
    place-items: center;
    width: 2.6rem;
    height: 2.6rem;
    border-radius: 0.65rem;
    background: var(--text);
    color: var(--fill);
    font-size: 1.4rem;
  }
  /* Without a verdict it's Luft talking. */
  .verdict:not(.best, .good, .inaccuracy, .mistake, .blunder) .badge {
    background: var(--luft);
    color: var(--on-luft);
    font-size: 1.9rem;
  }
  .body {
    display: grid;
    gap: 0.6rem;
    padding: 0 1.25rem 1.2rem;
  }
  .burst i {
    position: absolute;
    top: 2rem;
    left: 2rem;
    width: 0.9rem;
    height: 0.9rem;
    border-radius: 0.2rem;
    background: var(--luft);
    opacity: 0;
    animation: fly 750ms cubic-bezier(0.15, 0.8, 0.4, 1);
  }
  .burst i:nth-child(even) {
    background: var(--on-fill);
  }
  .burst i:nth-child(3n) {
    background: var(--base);
  }
  .burst i:nth-child(1) {
    --x: 3rem;
    --y: -3rem;
    --r: 90deg;
  }
  .burst i:nth-child(2) {
    --x: 6rem;
    --y: -1.5rem;
    --r: 200deg;
  }
  .burst i:nth-child(3) {
    --x: 9rem;
    --y: -3.5rem;
    --r: 140deg;
  }
  .burst i:nth-child(4) {
    --x: 12rem;
    --y: 1rem;
    --r: 260deg;
  }
  .burst i:nth-child(5) {
    --x: 15rem;
    --y: -2.5rem;
    --r: 90deg;
  }
  .burst i:nth-child(6) {
    --x: 18rem;
    --y: 2rem;
    --r: 300deg;
  }
  .burst i:nth-child(7) {
    --x: 21rem;
    --y: -1rem;
    --r: 180deg;
  }
  .burst i:nth-child(8) {
    --x: 5rem;
    --y: 3.5rem;
    --r: 220deg;
  }
  .burst i:nth-child(9) {
    --x: 8rem;
    --y: 5rem;
    --r: 120deg;
  }
  .burst i:nth-child(10) {
    --x: 11rem;
    --y: 3.5rem;
    --r: 280deg;
  }
  .burst i:nth-child(11) {
    --x: 14rem;
    --y: 5.5rem;
    --r: 160deg;
  }
  .burst i:nth-child(12) {
    --x: 17rem;
    --y: 4rem;
    --r: 240deg;
  }
  .burst i:nth-child(13) {
    --x: 20rem;
    --y: 5.5rem;
    --r: 100deg;
  }
  .burst i:nth-child(14) {
    --x: 24rem;
    --y: 2.5rem;
    --r: 320deg;
  }
  @keyframes fly {
    from {
      opacity: 1;
    }
    60% {
      opacity: 1;
    }
    to {
      opacity: 0;
      transform: translate(var(--x), var(--y)) rotate(var(--r));
    }
  }
</style>
