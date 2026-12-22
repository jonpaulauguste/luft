<script lang="ts">
  import Pawn from './Pawn.svelte';

  interface Props {
    size?: 'small' | 'normal' | 'large';
  }
  const { size = 'normal' }: Props = $props();
</script>

<span class={['logo', 'display', size]}>
  <Pawn />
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
</style>
