<script lang="ts">
  import { app } from './lib/state/app.svelte';
  import { sync } from './lib/state/sync.svelte';
  import { menu } from './lib/state/menu.svelte';
  import { router } from './lib/state/router.svelte';
  import Nav from './lib/ui/Nav.svelte';
  import Connect from './routes/Connect.svelte';
  import Coach from './routes/Coach.svelte';
  import Games from './routes/Games.svelte';
  import Lesson from './routes/Lesson.svelte';
  import MasterGame from './routes/MasterGame.svelte';
  import Masters from './routes/Masters.svelte';
  import OpeningReview from './routes/OpeningReview.svelte';
  import Openings from './routes/Openings.svelte';
  import PlayOrStop from './routes/PlayOrStop.svelte';
  import Privacy from './routes/Privacy.svelte';
  import Progress from './routes/Progress.svelte';
  import Review from './routes/Review.svelte';
  import Settings from './routes/Settings.svelte';
  import Train from './routes/Train.svelte';

  void app.start(() => sync.start());

  const TITLES = {
    coach: 'Coach',
    progress: 'Your progress',
    games: 'Games',
    review: 'Game review',
    openings: 'Openings',
    masters: 'Masters',
    train: 'Train',
    settings: 'Settings',
    privacy: 'Privacy',
  };
  /** The rest would look empty until what was learned from your games is here, or save half of it. */
  const SHOWN_AT_ONCE = new Set<string>(['games', 'masters', 'privacy']);
  const route = $derived(router.route);
  const section = $derived(
    route.page === 'review'
      ? 'games'
      : route.page === 'progress'
        ? 'coach'
        : route.page === 'privacy'
          ? 'settings'
          : route.page,
  );
</script>

<svelte:head>
  <title>{app.username || route.page === 'privacy' ? `${TITLES[route.page]} – Luft` : 'Luft'}</title
  >
</svelte:head>

{#if app.storageFailed}
  <main class="alone stack">
    <h1>Luft can’t store your games</h1>
    <p>
      This browser is blocking storage for the page. Leave private browsing or allow site data, then
      reload.
    </p>
  </main>
{:else if !app.ready}
  <main class="alone">
    <p class="soft" role="status">
      {app.blocked
        ? 'An older version of Luft is open in another tab. Close it to continue.'
        : 'Opening your games…'}
    </p>
  </main>
{:else if !app.username}
  <main>
    {#if route.page === 'privacy'}<Privacy />{:else}<Connect />{/if}
  </main>
{:else}
  <a
    class="skip"
    href="#main"
    onclick={(e) => (e.preventDefault(), document.getElementById('main')?.focus())}
  >
    Skip to content
  </a>
  <div class={{ frame: true, pinned: menu.pinned }}>
    <Nav current={section} />
    <main id="main" tabindex="-1">
      {#if !app.loaded && !SHOWN_AT_ONCE.has(route.page)}
        <div class="sheet"><p class="soft" role="status">Opening your games…</p></div>
      {:else if route.page === 'review'}
        {#key route.id}
          <Review id={route.id} startPly={route.ply} />
        {/key}
      {:else if route.page === 'coach'}
        <Coach />
      {:else if route.page === 'games'}
        <Games />
      {:else if route.page === 'openings'}
        {#if route.lesson}
          {#key route.lesson}
            <Lesson id={route.lesson} mode={route.mode} />
          {/key}
        {:else}
          <Openings />
        {/if}
      {:else if route.page === 'masters'}
        {#if route.player && route.game}
          {#key route.game}
            <MasterGame player={route.player} id={route.game} />
          {/key}
        {:else}
          <Masters player={route.player ?? 'carlsen'} />
        {/if}
      {:else if route.page === 'train'}
        {#if route.what === 'openings'}
          <OpeningReview />
        {:else if route.what === 'stop'}
          <PlayOrStop />
        {:else if route.what === 'free'}
          {#await import('./routes/FreePractice.svelte')}
            <div class="sheet"><p class="soft" role="status">Setting up the board…</p></div>
          {:then { default: FreePractice }}
            <FreePractice />
          {:catch}
            <div class="sheet">
              <p class="error" role="alert">Couldn’t load the board. Check your connection.</p>
            </div>
          {/await}
        {:else}
          <Train />
        {/if}
      {:else if route.page === 'progress'}
        <Progress />
      {:else if route.page === 'privacy'}
        <Privacy />
      {:else}
        <Settings />
      {/if}
    </main>
  </div>
{/if}

<style>
  .alone {
    max-width: 36rem;
    margin: 20vh auto 0;
    padding: 1.5rem;
  }
  .skip {
    position: absolute;
    left: -100vw;
    z-index: 10;
    padding: 0.75rem 1rem;
    background: var(--surface);
    color: var(--ink);
  }
  .skip:focus {
    left: 0;
  }
  main,
  .frame {
    --gutter: clamp(1rem, 4vw, 3.5rem);
  }
  .frame {
    display: grid;
    grid-template-columns: 4.5rem minmax(0, 1fr);
    min-height: 100dvh;
  }
  .pinned {
    grid-template-columns: 12.5rem minmax(0, 1fr);
  }
  .frame main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    outline: none;
  }
  @media (max-width: 800px) {
    .frame {
      grid-template-rows: auto 1fr;
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
