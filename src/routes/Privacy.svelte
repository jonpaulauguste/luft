<script lang="ts">
  import { SOURCE } from '../lib/site';
  import { app } from '../lib/state/app.svelte';
</script>

<header class="page-head">
  <h1>Privacy</h1>
  {#if !app.username}<p><a href="#/">Back to Luft</a></p>{/if}
</header>

<div class="sheet">
  <div class="sections">
    <section class="stack">
      <h2>Your games stay with you</h2>
      <p>
        Your games, analysis and practice progress are kept in this browser. Stockfish runs on your
        own device. Luft has no ads, no tracking and no cookies.
      </p>
      <p>
        Your browser also keeps a copy of Luft itself, so it opens without a connection. That copy
        holds nothing about you.
      </p>
      <p>
        You can delete your data in Settings, under “Remove account and data”. Clearing this site’s
        data in your browser does the same, and removes the copy of Luft too.
      </p>
    </section>

    <section class="stack">
      <h2>What leaves your device</h2>
      <p>
        <strong>Your chess.com username.</strong> Luft’s server uses it to ask chess.com for your finished
        games, which chess.com makes public. The answers are kept there for up to a day, so chess.com
        gets fewer requests. Luft never asks for your chess.com password.
      </p>
      <p>
        <strong>The usual details of a web request.</strong> Vercel, which hosts Luft, sees your IP
        address, your browser type and the addresses you request, and may keep them in its logs for
        a while. The requests for your games contain your username.
        <a href="https://vercel.com/legal/privacy-policy" target="_blank" rel="noreferrer">
          Vercel’s privacy policy
        </a>
      </p>
    </section>

    <section class="stack">
      <h2>If you sign in to sync</h2>
      <p>
        Syncing is optional. It stores your email, a scrambled form of your password, your chess.com
        username, and your games, analysis and progress with Supabase. Only your account can read
        them through Luft, though whoever runs this copy of Luft can reach its database.
      </p>
      <p>
        “Delete synced copy” in Settings removes the games, analysis and progress. To have the
        account itself deleted too, ask on the GitHub page below.
        <a href="https://supabase.com/privacy" target="_blank" rel="noreferrer">
          Supabase’s privacy policy
        </a>
      </p>
    </section>

    <section class="stack">
      <h2>Questions</h2>
      <p>
        Ask on
        <a href="{SOURCE}/issues" target="_blank" rel="noreferrer">Luft’s GitHub page</a>. Anyone
        can read what you write there, so leave out private details.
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
</style>
