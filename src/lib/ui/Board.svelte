<script lang="ts">
  import { Chessground } from '@lichess-org/chessground';
  import type { Api } from '@lichess-org/chessground/api';
  import type { DrawBrushes, DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import { chessgroundDests } from 'chessops/compat';
  import { onMount, tick, untrack } from 'svelte';
  import { positionFrom } from '../analysis/position';
  import type { Color } from '../types';
  import { badgeSvg, type Badge } from './badges';

  interface Props {
    fen: string;
    orientation: Color;
    /** Described to screen readers in place of the picture. */
    label: string;
    lastMove?: string | null;
    arrows?: { uci: string; brush: 'green' | 'red' | 'ink' }[];
    /** A verdict on the move that ended on this square. */
    badge?: { square: string; kind: Badge } | null;
    luft?: Key;
    /** Off for small boards, where the letters would crowd the pieces. */
    coordinates?: boolean;
    /** Set to let the side to move be played on the board. */
    onmove?: (from: string, to: string) => void;
  }
  const {
    fen,
    orientation,
    label,
    lastMove,
    arrows = [],
    badge,
    luft,
    coordinates = true,
    onmove,
  }: Props = $props();

  /**
   * For a move that hasn't been judged. Stands out on both squares and on the last move's yellow.
   * Chessground adds it to its own brushes, though its types ask for the full set.
   */
  const INK = {
    ink: { key: 'ink', color: '#1b1033', opacity: 0.8, lineWidth: 12 },
  } as unknown as DrawBrushes;

  let element: HTMLElement;
  let board: Api | undefined;

  const squares = (uci: string) => [uci.slice(0, 2), uci.slice(2, 4)] as [Key, Key];

  async function moved(from: Key, to: Key) {
    onmove?.(from, to);
    // The board has already moved the piece. Show the real position if the move wasn't accepted.
    await tick();
    board?.set(config());
  }

  // Playing without a mouse: arrow keys walk a cursor over the squares, Enter picks up and drops.
  let cursor = $state<Key | null>(null);
  let spoken = $state('');

  function describe(square: Key) {
    const piece = board?.state.pieces.get(square);
    return `${square}, ${piece ? `${piece.color} ${piece.role}` : 'empty'}`;
  }
  function onkeydown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || !board) return;
    const at = cursor ?? (orientation === 'white' ? 'e2' : 'e7');
    const flip = orientation === 'white' ? 1 : -1;
    const [file, rank] = [at.charCodeAt(0) - 97, Number(at[1]) - 1];
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[
      event.key
    ];
    if (by) {
      const within = (n: number) => Math.min(7, Math.max(0, n));
      const to = [within(file + by[0]! * flip), within(rank + by[1]! * flip)] as const;
      cursor = `${'abcdefgh'[to[0]]}${to[1] + 1}` as Key;
      spoken = describe(cursor);
    } else if (event.key === 'Enter' || event.key === ' ') {
      const from = board.state.selected;
      board.selectSquare(at);
      spoken = board.state.selected
        ? `${describe(at)}, picked up`
        : from && from !== at
          ? `Moved to ${at}`
          : 'Put back';
    } else if (event.key === 'Escape' && board.state.selected) {
      board.selectSquare(null);
      spoken = 'Put back';
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  function release() {
    const { activeElement } = document;
    if (activeElement instanceof HTMLInputElement || activeElement instanceof HTMLSelectElement)
      activeElement.blur();
  }

  function config() {
    const turn: Color = fen.split(' ')[1] === 'b' ? 'black' : 'white';
    const shapes: DrawShape[] = arrows.map(({ uci, brush }) => {
      const [orig, dest] = squares(uci);
      return { orig, dest, brush };
    });
    const marks = new Map<Key, string>();
    if (luft) marks.set(luft, 'luft');
    if (cursor) marks.set(cursor, 'cursor');
    if (badge) {
      shapes.push({ orig: badge.square as Key, customSvg: { html: badgeSvg(badge.kind) } });
    }
    return {
      fen,
      orientation,
      turnColor: turn,
      lastMove: lastMove ? squares(lastMove) : undefined,
      coordinates,
      viewOnly: !onmove,
      movable: {
        free: false,
        color: onmove ? turn : undefined,
        dests: onmove ? chessgroundDests(positionFrom(fen)) : new Map<Key, Key[]>(),
        events: { after: moved },
      },
      highlight: { custom: marks },
      drawable: {
        enabled: false,
        autoShapes: shapes,
        brushes: INK,
      },
    };
  }

  function create() {
    const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    board?.destroy();
    board = Chessground(element, { ...config(), animation: { enabled: animate, duration: 180 } });
  }
  onMount(() => {
    create();
    return () => board?.destroy();
  });
  $effect(() => {
    const next = config();
    board?.set(next);
    // chessground only listens for taps if the board was playable when it was last drawn in full,
    // which happens on creation and when it's turned around.
    if (board && !next.viewOnly && !element.classList.contains('manipulable')) untrack(create);
  });
</script>

<!-- Playing on the board takes the arrow keys away from the setting you changed last. -->
<div class="holder" role="presentation" onpointerdowncapture={release}>
  <div role="img" aria-label={label}><div bind:this={element}></div></div>
  {#if onmove}
    <button
      class="keys"
      aria-label="Move pieces with the keyboard: arrow keys choose a square, Enter picks up and puts down"
      {onkeydown}
      onfocus={() => (cursor ??= orientation === 'white' ? 'e2' : 'e7')}
      onblur={() => (cursor = null)}
    ></button>
    <span class="visually-hidden" aria-live="polite">{spoken}</span>
  {/if}
</div>

<style>
  .holder {
    position: relative;
    width: 100%;
    overflow: hidden;
    border-radius: var(--radius);
  }
  /* Reached with Tab only. Clicks and taps go straight to the pieces. */
  .keys {
    position: absolute;
    inset: 0;
    z-index: 3;
    padding: 0;
    border: 0;
    border-radius: inherit;
    background: none;
    pointer-events: none;
  }
  .keys:focus-visible {
    outline: 4px solid var(--luft);
    outline-offset: -4px;
  }
  @media (max-width: 640px) {
    .holder {
      border-radius: 0;
    }
  }
</style>
