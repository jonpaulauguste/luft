<script lang="ts">
  import { winChance } from '../analysis/judge';
  import type { Color, Evaluation } from '../types';
  import { describeScore, formatScore } from './format';

  interface Props {
    evaluation: Evaluation | null;
    orientation: Color;
    /** False keeps the bar's place without giving anything away. */
    open: boolean;
  }
  const { evaluation, orientation, open }: Props = $props();

  const white = $derived(evaluation ? winChance(evaluation.score, 'white') : 50);
  const whiteAhead = $derived(white >= 50);
</script>

{#if open}
  <div
    class={{ bar: true, flipped: orientation === 'black' }}
    role="img"
    aria-label={evaluation ? `Evaluation: ${describeScore(evaluation)}` : 'Evaluating'}
  >
    <div class="white" style:--share={white / 100}></div>
    {#if evaluation}
      <span class={{ low: whiteAhead === (orientation === 'white'), dark: whiteAhead }}>
        {formatScore(evaluation)}
      </span>
    {/if}
  </div>
{:else}
  <div class="bar closed" role="img" aria-label="Evaluation hidden for now"></div>
{/if}

<style>
  .bar {
    position: relative;
    overflow: hidden;
    border: 2px solid var(--line);
    border-radius: 0.6rem;
    background: #1b1033;
  }
  .closed {
    border-style: dashed;
    background: none;
  }
  .white {
    position: absolute;
    inset: 0;
    background: #ffffff;
    transform: scaleY(var(--share));
    transform-origin: bottom;
    transition: transform 350ms cubic-bezier(0.2, 0.9, 0.3, 1);
  }
  .flipped .white {
    transform-origin: top;
  }
  span {
    position: absolute;
    top: 0.3rem;
    right: 0;
    left: 0;
    color: #ffffff;
    font-family: var(--display);
    font-size: 0.75rem;
    font-stretch: 75%;
    font-weight: 600;
    text-align: center;
    white-space: nowrap;
  }
  .low {
    top: auto;
    bottom: 0.3rem;
  }
  .dark {
    color: #1b1033;
  }
  /* On a phone it lies above the board, with your side on the left. */
  @media (max-width: 640px) {
    .bar {
      border-width: 2px 0;
      border-radius: 0;
    }
    .white {
      transform: scaleX(var(--share));
      transform-origin: left;
    }
    .flipped .white {
      transform-origin: right;
    }
    span {
      inset: 0 0.6rem;
      line-height: 1.25rem;
      text-align: right;
    }
    .low {
      text-align: left;
    }
  }
</style>
