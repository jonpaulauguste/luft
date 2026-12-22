<script lang="ts">
  import type { Snippet } from 'svelte';
  import Verdict from './Verdict.svelte';

  interface Props {
    /** The move that led to this position, such as "3… Nf6". Missing at the start. */
    after: string | undefined | null;
    /** What going forward returns to, such as "your move". */
    home: string;
    onleave: () => void;
    children?: Snippet;
  }
  const { after, home, onleave, children }: Props = $props();
</script>

<Verdict kind={null} title={after ? `After ${after}` : 'The starting position'}>
  {@render children?.()}
  <p>You’re looking back. Step through the moves with the buttons or the arrow keys.</p>
  <div class="row">
    <button class="button" onclick={onleave}>Back to {home}</button>
  </div>
</Verdict>

<style>
  .button {
    background: var(--sheet);
  }
</style>
