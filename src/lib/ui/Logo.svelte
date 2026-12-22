<script lang="ts">
  interface Props {
    size?: 'small' | 'normal' | 'large';
  }
  const { size = 'normal' }: Props = $props();
</script>

<!-- A pawn that has stepped up a square. The square it left is the luft. -->
<span class={['logo', 'display', size]}>
  <svg viewBox="0 0 24 28" aria-hidden="true">
    <path class="square" d="M5 21.5h14V28H5z" />
    <path
      d="M12 .5a5.3 5.3 0 0 0-3.5 9.27H6.7a1.35 1.35 0 0 0 0 2.7h2.75c-.2 3.1-1.6 4.9-3.85 6.5a1.8 1.8 0 0 0 1.05 3.3h10.7a1.8 1.8 0 0 0 1.05-3.3c-2.25-1.6-3.65-3.4-3.85-6.5h2.75a1.35 1.35 0 0 0 0-2.7h-1.8A5.3 5.3 0 0 0 12 .5z"
    />
  </svg>
  Luft
</span>

<style>
  .logo {
    display: inline-flex;
    gap: 0.22em;
    align-items: center;
    padding: 0.16em 0.42em 0.2em 0.3em;
    border-radius: 0.32em;
    background: var(--luft);
    color: var(--on-luft);
    font-size: 2.5rem;
    line-height: 1;
  }
  .small {
    font-size: 2.1rem;
  }
  .large {
    font-size: clamp(3rem, 6vw, 4.25rem);
  }
  svg {
    width: 0.86em;
    height: 1em;
    fill: currentColor;
  }
  .square {
    fill: #ff7a1a;
  }
</style>
