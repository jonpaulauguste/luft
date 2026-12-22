<script lang="ts">
  import { onMount } from 'svelte';
  import { SOURCE } from '../lib/site';
  import { app } from '../lib/state/app.svelte';
  import { sync } from '../lib/state/sync.svelte';
  import SyncPanel from '../lib/ui/SyncPanel.svelte';
  import Board from '../lib/ui/Board.svelte';
  import Logo from '../lib/ui/Logo.svelte';

  const CASTLED = '5rk1/5ppp/8/8/8/8/5PPP/5RK1 w - - 0 1';
  const WITH_LUFT = '5rk1/5ppp/8/8/8/7P/5PP1/5RK1 b - - 0 1';

  let name = $state('');
  let open = $state(false);
  onMount(() => {
    const timer = setTimeout(() => (open = true), 700);
    return () => clearTimeout(timer);
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    void app.connect(name);
  }
</script>

<div class="welcome">
  <div class="stack">
    <p><Logo size="large" /></p>
    <h1>See what your own games are trying to teach you</h1>
    <p class="lead">
      Luft reads your finished chess.com games, finds the mistakes that cost you most, and teaches
      you the openings you play.
    </p>
    <form class="stack" onsubmit={submit}>
      <label for="username">Your chess.com username</label>
      <div class="row">
        <input
          id="username"
          class="field"
          bind:value={name}
          required
          autocomplete="username"
          autocapitalize="none"
          spellcheck="false"
          aria-describedby="username-help"
          aria-invalid={app.syncError ? 'true' : undefined}
        />
        <button class="button" disabled={app.syncing}>
          {app.syncing ? 'Getting your games…' : 'Get my games'}
        </button>
      </div>
      {#if app.syncError}<p class="error" role="alert">{app.syncError}</p>{/if}
      <p id="username-help">
        No password needed. Finished games are public, and your analysis stays in this browser.
      </p>
    </form>
    <details open={sync.stage !== 'off' || sync.problem !== null}>
      <summary>Already use Luft on another device?</summary>
      <SyncPanel newDevice />
    </details>
  </div>
  <figure>
    <div class="corner">
      <div class="full">
        <Board
          fen={open ? WITH_LUFT : CASTLED}
          orientation="white"
          coordinates={false}
          luft={open ? 'h2' : undefined}
          label="A castled king with a pawn moved up one square, leaving an escape square behind it"
        />
      </div>
    </div>
    <figcaption>
      Luft is German for air. In chess, it’s the square you open so your king can breathe.
    </figcaption>
  </figure>
</div>
<footer>
  <p>Luft isn’t affiliated with chess.com.</p>
  <p>
    <a href="#/privacy">Privacy</a>
    <a href={SOURCE} target="_blank" rel="noreferrer">Source code</a>
  </p>
</footer>

<style>
  .welcome {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    gap: 5rem;
    align-items: center;
    max-width: 72rem;
    min-height: calc(100dvh - 5rem);
    margin: 0 auto;
    padding: 3rem 2rem;
  }
  h1 {
    max-width: 14ch;
    font-size: clamp(2.75rem, 6.5vw, 5rem);
    line-height: 0.98;
  }
  .lead {
    max-width: 34rem;
    font-size: 1.125rem;
  }
  form {
    gap: 0.5rem;
    margin-top: 1rem;
  }
  label {
    font-weight: 600;
  }
  .button {
    background: var(--ink);
    color: var(--sheet);
  }
  .field {
    width: min(17rem, 100%);
  }
  .error {
    padding: 0.4rem 0.8rem;
    border-radius: 0.6rem;
    background: var(--blunder-fill);
    color: #ffffff;
  }
  .corner {
    position: relative;
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: 2.5rem;
  }
  .full {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 200%;
  }
  details {
    max-width: 34rem;
  }
  summary {
    width: fit-content;
    padding-block: 0.5rem;
    font-weight: 600;
    cursor: pointer;
  }
  figcaption {
    max-width: 24rem;
    margin-top: 1rem;
  }
  footer {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 2rem;
    justify-content: center;
    padding: 1rem 2rem;
  }
  footer a {
    display: inline-block;
    padding: 0.25rem 0.5rem;
  }
  @media (max-width: 800px) {
    .welcome {
      grid-template-columns: minmax(0, 1fr);
      gap: 3rem;
      padding: 2rem 1rem;
    }
  }
</style>
