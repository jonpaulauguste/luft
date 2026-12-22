<script lang="ts">
  import { FEW_GAMES, type Point, type Span } from '../analysis/progress';
  import { count } from './format';

  interface Props {
    title: string;
    points: Point[];
    span: Span;
    format: (value: number) => string;
    /** The range to always show. Without one, the chart fits the values. */
    range?: [min: number, max: number];
    /** A tidy distance between grid lines, at least this much. */
    step?: number;
  }
  const { title, points, span, format, range, step = 1 }: Props = $props();

  const HEIGHT = 180;
  const LEFT = 46;
  const RIGHT = 14;
  const TOP = 12;
  const BOTTOM = 26;
  let width = $state(420);
  let hovered = $state<number | null>(null);

  const DATE = {
    week: new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
    month: new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }),
  };
  const AXIS = {
    week: new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }),
    month: new Intl.DateTimeFormat(undefined, { month: 'short', year: '2-digit' }),
  };
  const nameOf = (point: Point) =>
    span === 'week' ? `week of ${DATE.week.format(point.start)}` : DATE.month.format(point.start);

  /** Round numbers that cover the values in at most four steps. */
  const ticks = $derived.by(() => {
    const values = points.map((point) => point.value);
    const [low, high] = range ?? [Math.min(...values), Math.max(...values)];
    let size = step;
    for (let i = 0; Math.ceil(high / size) - Math.floor(low / size) > 4; i++) {
      size *= i % 3 === 1 ? 2.5 : 2;
    }
    const first = Math.floor(low / size);
    const last = Math.max(first + 1, Math.ceil(high / size));
    return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * size);
  });
  const x = (start: number) => {
    const [from, to] = [points[0]!.start, points.at(-1)!.start];
    const share = to > from ? (start - from) / (to - from) : 0.5;
    return LEFT + 8 + share * (width - LEFT - RIGHT - 16);
  };
  const y = (value: number) => {
    const [low, high] = [ticks[0]!, ticks.at(-1)!];
    return TOP + (1 - (value - low) / (high - low)) * (HEIGHT - TOP - BOTTOM);
  };
  const line = $derived(points.map(({ start, value }) => `${x(start)},${y(value)}`).join(' '));
  const few = $derived(points.some((point) => point.games < FEW_GAMES));
  const shown = $derived(points[Math.min(hovered ?? points.length - 1, points.length - 1)]!);

  function nearest(event: PointerEvent) {
    const at = event.clientX - (event.currentTarget as SVGElement).getBoundingClientRect().left;
    const distances = points.map(({ start }) => Math.abs(x(start) - at));
    return distances.indexOf(Math.min(...distances));
  }
</script>

<figure bind:clientWidth={width}>
  <figcaption>
    <h3>{title}</h3>
    <p class="reading">
      <strong>{format(shown.value)}</strong>
      <span class="soft">{nameOf(shown)}, {count(shown.games, 'game')}</span>
    </p>
  </figcaption>
  <svg
    {width}
    height={HEIGHT}
    role="img"
    aria-label="{title}, from {format(points[0]!.value)} to {format(
      points.at(-1)!.value,
    )}. The table below has every value."
    onpointermove={(event) => (hovered = nearest(event))}
    onpointerleave={() => (hovered = null)}
  >
    {#each ticks as tick (tick)}
      <line class="grid" x1={LEFT} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} />
      <text x={LEFT - 8} y={y(tick)} dy="0.32em" text-anchor="end">{format(tick)}</text>
    {/each}
    <text
      x={points.length > 1 ? LEFT : x(points[0]!.start)}
      y={HEIGHT - 6}
      text-anchor={points.length > 1 ? 'start' : 'middle'}
    >
      {AXIS[span].format(points[0]!.start)}
    </text>
    {#if points.length > 1}
      <text x={width - RIGHT} y={HEIGHT - 6} text-anchor="end">
        {AXIS[span].format(points.at(-1)!.start)}
      </text>
    {/if}
    {#if hovered !== null}
      <line class="cursor" x1={x(shown.start)} x2={x(shown.start)} y1={TOP} y2={HEIGHT - BOTTOM} />
    {/if}
    <polyline class="curve" points={line} />
    {#each points as point (point.start)}
      <circle
        class={{ few: point.games < FEW_GAMES }}
        cx={x(point.start)}
        cy={y(point.value)}
        r={point === shown ? 6 : 4.5}
      />
    {/each}
  </svg>
  {#if few}
    <p class="soft small">
      Hollow points have fewer than {FEW_GAMES} games, so don’t read much into them.
    </p>
  {/if}
  <details>
    <summary>Show as a table</summary>
    <table>
      <thead>
        <tr>
          <th scope="col">{span === 'week' ? 'Week of' : 'Month'}</th>
          <th scope="col">Value</th>
          <th scope="col">Games</th>
        </tr>
      </thead>
      <tbody>
        {#each points as point (point.start)}
          <tr class="numeric">
            <th scope="row">{DATE[span].format(point.start)}</th>
            <td>{format(point.value)}</td>
            <td>{point.games}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </details>
</figure>

<style>
  figure {
    min-width: 0;
  }
  .reading {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.6rem;
    align-items: baseline;
    margin-bottom: 0.4rem;
  }
  .reading strong {
    font-size: 1.75rem;
    line-height: 1.2;
  }
  svg {
    display: block;
    max-width: 100%;
    touch-action: pan-y;
  }
  .grid {
    stroke: var(--line);
  }
  .cursor {
    stroke: var(--ink-soft);
  }
  text {
    fill: var(--ink-soft);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }
  .curve {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  circle {
    fill: var(--accent);
    stroke: var(--sheet);
    stroke-width: 2;
  }
  circle.few {
    fill: var(--sheet);
    stroke: var(--accent);
  }
  .small,
  details {
    font-size: 0.875rem;
  }
  summary {
    width: fit-content;
    padding-block: 0.35rem;
    cursor: pointer;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th,
  td {
    padding: 0.3rem 1rem 0.3rem 0;
    text-align: left;
  }
</style>
