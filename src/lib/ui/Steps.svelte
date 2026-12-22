<script lang="ts">
  interface Props {
    onback: () => void;
    onforward: () => void;
    canBack: boolean;
    canForward: boolean;
  }
  const { onback, onforward, canBack, canForward }: Props = $props();
</script>

<!-- For touch screens. The arrow keys do the same. -->
<div class="row">
  <button
    class="button"
    title="Left arrow key"
    aria-keyshortcuts="ArrowLeft"
    onclick={onback}
    disabled={!canBack}
  >
    Back
  </button>
  <button
    class="button"
    title="Right arrow key"
    aria-keyshortcuts="ArrowRight"
    onclick={onforward}
    disabled={!canForward}
  >
    Forward
  </button>
</div>

<style>
  .row {
    margin-top: 0.75rem;
  }
</style>
