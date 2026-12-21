<script lang="ts">
  import { Chessground } from '@lichess-org/chessground';
  import type { Api } from '@lichess-org/chessground/api';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import { chessgroundDests } from 'chessops/compat';
  import { onMount, tick } from 'svelte';
  import { positionFrom } from '../analysis/position';
  import type { Color } from '../types';
  import { badgeSvg, type Badge } from './badges';

  interface Props {
    fen: string;
    orientation: Color;
    /** Described to screen readers in place of the picture. */
    label: string;
    lastMove?: string | null;
    arrows?: { uci: string; brush: 'green' | 'red' }[];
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

  let element: HTMLElement;
  let board: Api | undefined;

  const squares = (uci: string) => [uci.slice(0, 2), uci.slice(2, 4)] as [Key, Key];

  async function moved(from: Key, to: Key) {
    onmove?.(from, to);
    // The board has already moved the piece. Show the real position if the move wasn't accepted.
    await tick();
    board?.set(config());
  }

  function config() {
    const turn: Color = fen.split(' ')[1] === 'b' ? 'black' : 'white';
    const shapes: DrawShape[] = arrows.map(({ uci, brush }) => {
      const [orig, dest] = squares(uci);
      return { orig, dest, brush };
    });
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
      highlight: { custom: new Map(luft ? [[luft, 'luft']] : []) },
      drawable: { enabled: false, autoShapes: shapes },
    };
  }

  onMount(() => {
    const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    board = Chessground(element, { ...config(), animation: { enabled: animate, duration: 180 } });
    return () => board?.destroy();
  });
  $effect(() => {
    const next = config();
    board?.set(next);
  });
</script>

<div class="holder" role="img" aria-label={label}><div bind:this={element}></div></div>

<style>
  .holder {
    width: 100%;
    overflow: hidden;
    border-radius: var(--radius);
  }
</style>
