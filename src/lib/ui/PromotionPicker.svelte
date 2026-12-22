<script lang="ts">
  import type { Promotion } from '../analysis/variation';
  import type { Color } from '../types';
  import { capitalize } from './format';

  interface Props {
    color: Color;
    onpick: (piece: Promotion) => void;
    oncancel: () => void;
  }
  const { color, onpick, oncancel }: Props = $props();
  const PIECES: Promotion[] = ['queen', 'rook', 'bishop', 'knight'];

  let dialog: HTMLDialogElement;
  $effect(() => dialog.showModal());
</script>

<dialog
  bind:this={dialog}
  oncancel={(e) => (e.preventDefault(), oncancel())}
  aria-label="Promote to"
>
  <p class="display">Promote to</p>
  <div class="pieces cg-wrap">
    {#each PIECES as piece (piece)}
      <button onclick={() => onpick(piece)} aria-label={capitalize(piece)}>
        <piece class="{piece} {color}"></piece>
      </button>
    {/each}
  </div>
  <button class="button" onclick={oncancel}>Cancel</button>
</dialog>

<style>
  dialog {
    padding: 1.25rem;
    border: 0;
    border-radius: 1.25rem;
    background: var(--surface);
    color: var(--ink);
    text-align: center;
  }
  dialog[open] {
    display: grid;
    gap: 0.9rem;
  }
  dialog::backdrop {
    background: rgb(27 16 51 / 55%);
  }
  p {
    font-size: 1.5rem;
  }
  .pieces {
    display: grid;
    grid-template-columns: repeat(4, 4rem);
    aspect-ratio: auto;
    width: auto;
  }
  .pieces button {
    position: relative;
    height: 4rem;
    border: 0;
    background: var(--square-light);
    cursor: pointer;
  }
  .pieces button:nth-child(even) {
    background: var(--square-dark);
  }
  .pieces button:hover,
  .pieces button:focus-visible {
    background: var(--luft);
  }
  piece {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    background-size: cover;
    pointer-events: none;
  }
</style>
