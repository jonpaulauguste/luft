<script lang="ts">
  import { parseBackup } from '../lib/db/backup';
  import { SOURCE } from '../lib/site';
  import { app } from '../lib/state/app.svelte';
  import { sync } from '../lib/state/sync.svelte';
  import { theme, type Theme } from '../lib/state/theme.svelte';
  import { count } from '../lib/ui/format';
  import SyncPanel from '../lib/ui/SyncPanel.svelte';

  const THEMES: [Theme, string][] = [
    ['system', 'Match my device'],
    ['light', 'Light'],
    ['dark', 'Dark'],
  ];
  let message = $state<{ text: string; ok: boolean } | null>(null);
  let confirming = $state(false);

  function download() {
    const blob = new Blob([JSON.stringify(app.backup())], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `luft-${app.username}-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }
  async function restore(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const backup = parseBackup(await file.text());
    input.value = '';
    if (!backup) {
      message = { ok: false, text: 'That file isn’t a complete Luft backup. Nothing was changed.' };
      return;
    }
    try {
      await app.restore(backup);
      message = { ok: true, text: `Restored ${count(backup.games.length, 'game')}.` };
    } catch {
      message = {
        ok: false,
        text: 'Couldn’t save the backup in this browser. Nothing was changed.',
      };
    }
  }
  async function remove() {
    try {
      // Otherwise syncing would bring it all straight back.
      if (sync.stage !== 'off') await sync.signOut();
      await app.removeEverything();
      location.hash = '';
    } catch {
      message = { ok: false, text: 'Couldn’t remove your data. Reload the page and try again.' };
    }
  }
</script>

<header class="page-head"><h1>Settings</h1></header>

<div class="sheet">
  <div class="sections">
    <section class="stack">
      <h2>Appearance</h2>
      <fieldset>
        <legend class="visually-hidden">Theme</legend>
        {#each THEMES as [value, label] (value)}
          <label>
            <input type="radio" name="theme" {value} bind:group={theme.value} />
            {label}
          </label>
        {/each}
      </fieldset>
    </section>

    <section class="stack">
      <h2>Sync</h2>
      <SyncPanel />
    </section>

    <section class="stack">
      <h2>Backup</h2>
      <p>Save your games, analysis and practice progress to a file, to keep them safe.</p>
      <div class="row">
        <button class="button" onclick={download}>Save a backup</button>
        <label class="button file">
          Restore a backup
          <input type="file" accept="application/json,.json" onchange={restore} />
        </label>
      </div>
      <p class="soft">Restoring replaces everything that’s here now.</p>
      {#if message}<p class={{ error: !message.ok }} role="status">{message.text}</p>{/if}
    </section>

    <section class="stack">
      <h2>Account</h2>
      <p>
        Reading games from chess.com player <strong>{app.username}</strong>. To use another account,
        remove this one first.
      </p>
      {#if confirming}
        <p>
          <strong>This deletes {count(app.games.length, 'game')} and your practice progress</strong>
          from this browser. Your chess.com account isn’t touched{sync.stage === 'on'
            ? ', and neither is your synced copy. You’ll be signed out here'
            : ''}.
        </p>
        <div class="row">
          <button class="button danger" onclick={remove}>Remove everything</button>
          <button class="button" onclick={() => (confirming = false)}>Keep it</button>
        </div>
      {:else}
        <button class="button" onclick={() => (confirming = true)}>Remove account and data</button>
      {/if}
    </section>

    <section class="stack">
      <h2>About</h2>
      <p>
        Luft isn’t affiliated with chess.com. Theory and master games come from the
        <a href="https://database.lichess.org/#broadcasts" target="_blank" rel="noreferrer">
          Lichess broadcast archive
        </a>
        and are shared under
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">
          CC BY-SA 4.0
        </a>. Analysis is by Stockfish 19.
      </p>
      <p>
        Luft is free software under the GNU GPL.
        <a href={SOURCE} target="_blank" rel="noreferrer">Get the source code</a> or read about
        <a href="#/privacy">your privacy</a>.
      </p>
    </section>
  </div>
</div>

<style>
  .sections {
    display: grid;
    gap: 3rem;
    max-width: 40rem;
  }
  fieldset {
    display: grid;
    margin: 0;
    padding: 0;
    border: 0;
  }
  fieldset label {
    display: flex;
    gap: 0.6rem;
    align-items: center;
    min-height: 2.5rem;
  }
  fieldset input {
    width: 1.1rem;
    height: 1.1rem;
    accent-color: var(--accent);
  }
  .file {
    position: relative;
  }
  .file input {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    cursor: pointer;
  }
  .file:focus-within {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
</style>
