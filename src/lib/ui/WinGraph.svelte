<script lang="ts">
  import type { JudgedMove } from '../analysis/judge';
  import type { Color } from '../types';

  interface Props {
    moves: JudgedMove[];
    color: Color;
    /** Position being shown: 0 is the start, 1 is after the first move. */
    current: number;
    onselect: (position: number) => void;
    label?: string;
    /** Marks both players' slips instead of only this colour's. */
    both?: boolean;
  }
  const {
    moves,
    color,
    current,
    onselect,
    label = 'Your win chance',
    both = false,
  }: Props = $props();

  let width = $state(600);
  const HEIGHT = 140;
  const LEFT = 40;
  const PAD = 8;

  const values = $derived([
    moves[0] ? (color === 'white' ? moves[0].before : 100 - moves[0].before) : 50,
    ...moves.map((move) => (move.color === color ? move.after : 100 - move.after)),
  ]);
  const x = (index: number) =>
    LEFT + (index / Math.max(1, values.length - 1)) * (width - LEFT - PAD);
  const y = (value: number) => PAD + (1 - value / 100) * (HEIGHT - 2 * PAD);
  const line = $derived(values.map((value, i) => `${x(i)},${y(value)}`).join(' '));
  const slips = $derived(
    moves.filter(
      (move) => (both || move.color === color) && move.severity && move.severity !== 'inaccuracy',
    ),
  );

  let hovered = $state<number | null>(null);
  const shown = $derived(hovered ?? current);
  const shownMove = $derived(shown > 0 ? moves[shown - 1] : undefined);

  function nearest(event: PointerEvent | MouseEvent) {
    const box = (event.currentTarget as SVGElement).getBoundingClientRect();
    const share = (event.clientX - box.left - LEFT) / (width - LEFT - PAD);
    return Math.round(Math.min(1, Math.max(0, share)) * (values.length - 1));
  }
</script>

<figure bind:clientWidth={width}>
  <figcaption>
    <span>{label}</span>
    <span class="numeric">
      <strong>{Math.round(values[shown] ?? 50)}%</strong>
      <span class="soft">
        {shownMove
          ? `after ${shownMove.number}${shownMove.color === 'white' ? '.' : '…'} ${shownMove.san}`
          : 'at the start'}
      </span>
    </span>
  </figcaption>
  <!-- The move list next to the graph offers the same jumps to keyboard users. -->
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
  <svg
    {width}
    height={HEIGHT}
    role="img"
    aria-label="{label} over the game, ending at {Math.round(values.at(-1) ?? 50)}%"
    onpointermove={(event) => (hovered = nearest(event))}
    onpointerleave={() => (hovered = null)}
    onclick={(event) => onselect(nearest(event))}
  >
    {#each [0, 50, 100] as tick (tick)}
      <line class="grid" x1={LEFT} x2={width - PAD} y1={y(tick)} y2={y(tick)} />
      <text x={LEFT - 6} y={y(tick)} dy="0.32em" text-anchor="end">{tick}%</text>
    {/each}
    <polygon class="area" points="{x(0)},{y(0)} {line} {x(values.length - 1)},{y(0)}" />
    <polyline class="curve" points={line} />
    {#each slips as move (move.ply)}
      <circle class={move.severity} cx={x(move.ply + 1)} cy={y(values[move.ply + 1]!)} r="5" />
    {/each}
    <line class="cursor" x1={x(shown)} x2={x(shown)} y1={PAD} y2={HEIGHT - PAD} />
  </svg>
</figure>

<style>
  figure {
    width: 100%;
    min-width: 0;
  }
  figcaption {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 1rem;
    margin-bottom: 0.25rem;
  }
  svg {
    display: block;
    max-width: 100%;
    cursor: pointer;
    touch-action: pan-y;
  }
  .grid {
    stroke: var(--line);
  }
  text {
    fill: var(--ink-soft);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }
  .area {
    fill: var(--accent);
    opacity: 0.16;
  }
  .curve {
    fill: none;
    stroke: var(--accent);
    stroke-width: 3;
    stroke-linejoin: round;
  }
  circle {
    fill: currentColor;
    stroke: var(--sheet);
    stroke-width: 2;
  }
  .cursor {
    stroke: var(--ink);
    stroke-width: 2;
  }
</style>
