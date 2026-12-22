<script lang="ts">
  import { sync } from '../state/sync.svelte';

  /** On a new device there's nothing to sync yet, so it only offers signing in. */
  const { newDevice = false }: { newDevice?: boolean } = $props();
  const MIN_PASSWORD = 12;
  const id = $props.id();

  let creating = $state(false);
  let email = $state('');
  let password = $state('');
  let sent = $state<string | null>(null);
  let deleting = $state(false);

  const lastSynced = $derived(
    sync.lastSynced &&
      new Date(sync.lastSynced).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
  );

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    sent = null;
    const secret = password;
    password = '';
    if (sync.stage === 'reset') await sync.setPassword(secret);
    else if (creating) await sync.signUp(email.trim(), secret);
    else await sync.signIn(email.trim(), secret);
  }
  async function switchForm() {
    sent = null;
    creating = !creating && (await sync.canSignUp());
  }
  async function forgot() {
    sent = null;
    if (!email.trim()) {
      sent = 'Enter your email first.';
      return;
    }
    if (await sync.sendReset(email.trim())) {
      sent = 'Check your email for a link to choose a new password. Open it in this browser.';
    }
  }
  async function resend() {
    sent = null;
    if (await sync.sendConfirmation()) sent = 'Sent again.';
  }
</script>

{#snippet passwordField(label: string, fresh: boolean)}
  <label for="{id}-password">{label}</label>
  <input
    id="{id}-password"
    class="field"
    type="password"
    bind:value={password}
    required
    minlength={fresh ? MIN_PASSWORD : undefined}
    autocomplete={fresh ? 'new-password' : 'current-password'}
    aria-describedby={fresh ? `${id}-rule` : undefined}
  />
  {#if fresh}<p id="{id}-rule" class="soft">At least {MIN_PASSWORD} characters.</p>{/if}
{/snippet}

<div class="stack">
  {#if sync.stage === 'on'}
    <p>
      {sync.email ? `Signed in as ${sync.email}.` : 'Signed in.'}
      <span class="soft" role="status">
        {sync.syncing ? 'Syncing…' : lastSynced ? `Last synced at ${lastSynced}.` : ''}
      </span>
    </p>
    {#if !newDevice}
      {#if deleting}
        <p>
          <strong>This deletes the synced copy and signs you out.</strong> Your devices keep what they
          have.
        </p>
        <div class="row">
          <button class="button danger" disabled={sync.asking} onclick={() => sync.deleteCopy()}>
            Delete synced copy
          </button>
          <button class="button" onclick={() => (deleting = false)}>Keep it</button>
        </div>
      {:else}
        <div class="row">
          <button class="button" disabled={sync.syncing} onclick={() => sync.now()}>
            Sync now
          </button>
          <button class="button" onclick={() => sync.signOut()}>Sign out</button>
          <button class="button" onclick={() => (deleting = true)}>Delete synced copy</button>
        </div>
      {/if}
    {:else}
      <button class="button" onclick={() => sync.signOut()}>Sign out</button>
    {/if}
  {:else if sync.stage === 'confirm'}
    <p>
      <strong>Check your email.</strong> Open the link sent to {sync.email}, then come back and sign
      in.
    </p>
    <div class="row">
      <button class="button primary" onclick={() => ((creating = false), sync.startOver())}>
        I’ve confirmed it
      </button>
      <button class="button" disabled={sync.asking} onclick={resend}>Send it again</button>
    </div>
  {:else}
    {#if sync.stage === 'reset'}
      <p>Choose a new password for {sync.email}.</p>
    {:else if !newDevice}
      <p>
        Use Luft on your phone and computer, with the same games, analysis and progress on both. You
        can skip this: Luft works without it.
      </p>
    {/if}
    <form class="stack" onsubmit={submit}>
      {#if sync.stage === 'reset'}
        {@render passwordField('New password', true)}
      {:else}
        <label for="{id}-email">Email</label>
        <input
          id="{id}-email"
          class="field"
          type="email"
          bind:value={email}
          required
          autocomplete="email"
        />
        {@render passwordField('Password', creating)}
      {/if}
      <div class="row">
        <button class="button primary" disabled={sync.asking}>
          {sync.stage === 'reset' ? 'Save password' : creating ? 'Create account' : 'Sign in'}
        </button>
        {#if sync.stage !== 'reset' && !newDevice}
          <button class="button" type="button" disabled={sync.asking} onclick={switchForm}>
            {creating ? 'I have an account' : 'Create an account'}
          </button>
        {/if}
        {#if sync.stage !== 'reset' && !creating}
          <button class="button" type="button" disabled={sync.asking} onclick={forgot}>
            Forgot password
          </button>
        {/if}
      </div>
    </form>
  {/if}
  {#if sync.problem}<p class="error" role="alert">{sync.problem}</p>{/if}
  {#if sent}<p role="status">{sent}</p>{/if}
</div>

<style>
  form {
    gap: 0.5rem;
  }
  label {
    font-weight: 600;
  }
  .field {
    width: min(22rem, 100%);
  }
  .row {
    margin-top: 0.5rem;
  }
</style>
