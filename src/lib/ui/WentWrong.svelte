<script lang="ts">
  import { judgeMoves } from '../analysis/judge';
  import type { Replay } from '../analysis/position';
  import { swingsIn, type Swing } from '../analysis/swings';
  import type { Lookback } from '../state/lookback.svelte';
  import type { Color } from '../types';
  import { SYMBOLS } from './badges';
  import { capitalize, plyLabel } from './format';
  import WinGraph from './WinGraph.svelte';

  interface Props {
    lookback: Lookback;
    played: Replay;
    side: Color;
    /** Where your part began, counted in moves by either side. */
    from?: number;
    /** Moves you tried that didn't stay on the board. */
    tries?: Swing[];
    /** How many moves have been played in the position on the board. */
    current: number;
    /** Shows the position after this many moves. */
    onselect: (ply: number) => void;
    /** Shows a jump on the board. */
    onswing: (swing: Swing) => void;
    onretry: () => void;
  }
  const {
    lookback,
    played,
    side,
    from = 0,
    tries = [],
    current,
    onselect,
    onswing,
    onretry,
  }: Props = $props();

  const analysis = $derived(lookback.analysis);
  const judged = $derived(analysis ? judgeMoves(played.moves, analysis.positions) : []);
  const swings = $derived(
    [...tries, ...(analysis ? swingsIn(played, analysis, side, from) : [])].sort(
      (a, b) => a.ply - b.ply || Number(b.tried) - Number(a.tried),
    ),
  );
  const mine = $derived(swings.filter((swing) => swing.yours));
  const theirs = $derived(swings.filter((swing) => !swing.yours));
  const percent = (value: number) => `${Math.round(value)}%`;
</script>

{#snippet list(shown: Swing[])}
  <ul>
    {#each shown as swing (`${swing.ply} ${swing.uci} ${swing.tried}`)}
      <li>
        <button onclick={() => onswing(swing)}>
          <span class={['mark display', swing.yours ? swing.severity : 'good']} aria-hidden="true">
            {swing.yours ? SYMBOLS[swing.severity] : '↑'}
          </span>
          <strong>{plyLabel(swing.ply, swing.san)}</strong>
          <span class="numeric">
            {percent(swing.from)}
            <span class="visually-hidden">to</span><span aria-hidden="true">→</span>
            {percent(swing.to)}
          </span>
        </button>
        <p>
          {swing.tried ? 'You tried this first. ' : ''}{swing.why}
        </p>
      </li>
    {/each}
  </ul>
{/snippet}

<section>
  <h2>Where you went wrong</h2>
  {#if mine.length > 0}
    <p class="soft">Your win chance before and after each move. Choose one to see it.</p>
    {@render list(mine)}
  {:else if analysis}
    <p>Nowhere. None of your moves gave away much.</p>
  {/if}
  {#if lookback.failed}
    <p>The chess engine stopped before it could look back at your moves.</p>
    <div><button class="button" onclick={onretry}>Try again</button></div>
  {:else if !analysis}
    <p class="soft" role="status">Looking back at your moves…</p>
  {:else}
    {#if theirs.length > 0}
      <h3>Where {capitalize(side === 'white' ? 'black' : 'white')} slipped</h3>
      {@render list(theirs)}
    {/if}
    <WinGraph moves={judged} color={side} {current} {onselect} both />
  {/if}
</section>

<style>
  section,
  ul {
    display: grid;
    gap: 0.75rem;
  }
  li {
    display: grid;
    gap: 0.25rem;
    padding: 0.4rem 0.9rem 0.8rem;
    border-radius: var(--radius);
    background: var(--raised);
  }
  li button {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.7rem;
    align-items: center;
    width: 100%;
    min-height: 2.75rem;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }
  li button:hover strong {
    text-decoration: underline;
  }
  li button .numeric {
    margin-inline-start: auto;
    font-weight: 700;
  }
  .mark {
    display: grid;
    flex: none;
    place-items: center;
    min-width: 1.9rem;
    height: 1.9rem;
    border-radius: 0.5rem;
    color: var(--on-fill);
  }
  .good {
    background: var(--good-fill);
  }
  .inaccuracy {
    background: var(--inaccuracy-fill);
  }
  .mistake {
    background: var(--mistake-fill);
  }
  .blunder {
    background: var(--blunder-fill);
    color: #ffffff;
  }
</style>
