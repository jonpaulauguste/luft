<script lang="ts">
  import { typedMove } from '../analysis/variation';

  interface Props {
    fen: string;
    label: string;
    button: string;
    primary?: boolean;
    disabled?: boolean;
    onmove: (uci: string) => void;
  }
  const { fen, label, button, primary = false, disabled = false, onmove }: Props = $props();

  let text = $state('');
  let error = $state<string | null>(null);

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const uci = typedMove(fen, text);
    error = uci ? null : 'That isn’t a legal move here. Write it like Nf3, exd5 or O-O.';
    if (!uci) return;
    text = '';
    onmove(uci);
  }
</script>

<form onsubmit={submit}>
  <label for="move">{label}</label>
  <div class="row">
    <input
      id="move"
      class="field"
      bind:value={text}
      required
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={error ? 'move-error' : undefined}
    />
    <button class={{ button: true, primary }} {disabled}>{button}</button>
  </div>
  {#if error}<p id="move-error" class="error" role="alert">{error}</p>{/if}
</form>

<style>
  form {
    display: grid;
    gap: 0.4rem;
  }
  label {
    font-weight: 700;
  }
  .field {
    width: 9rem;
  }
</style>
