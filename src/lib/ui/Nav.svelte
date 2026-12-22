<script lang="ts">
  import { menu } from '../state/menu.svelte';
  import Logo from './Logo.svelte';
  import NavIcon from './NavIcon.svelte';

  interface Props {
    current: string;
  }
  const { current }: Props = $props();
  const pages = [
    ['coach', 'Coach'],
    ['games', 'Games'],
    ['openings', 'Openings'],
    ['masters', 'Masters'],
    ['train', 'Train'],
  ] as const;
  const mark = (page: string) => (page === current ? 'page' : undefined);

  /** The folded menu is open for a moment, over the page. */
  let peek = $state(false);

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !peek || menu.pinned) return;
    peek = false;
    // The page has its own use for Escape, which can wait for the next press.
    event.stopImmediatePropagation();
  }
  function toggle() {
    menu.pinned = !menu.pinned;
    peek = false;
  }
</script>

<svelte:window onkeydowncapture={onkeydown} />

<!-- The pointer only peeks. Links, keyboard and the button do everything without it. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<header
  class={{ peek, pinned: menu.pinned }}
  onpointerenter={(event) => (peek = event.pointerType === 'mouse')}
  onpointerleave={() => (peek = false)}
  onfocusin={(event) => {
    if ((event.target as Element).matches(':focus-visible')) peek = true;
  }}
  onfocusout={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) peek = false;
  }}
>
  <a class="home" href="#/coach" aria-label="Luft, home"><Logo size="small" /></a>
  <nav aria-label="Main">
    <ul>
      {#each pages as [page, label] (page)}
        <li>
          <a class="link" href="#/{page}" aria-current={mark(page)}>
            <NavIcon name={page} />
            <span class="label"><span>{label}</span></span>
          </a>
        </li>
      {/each}
    </ul>
  </nav>
  <a class="link settings" href="#/settings" aria-current={mark('settings')}>
    <NavIcon name="settings" />
    <span class="label"><span>Settings</span></span>
  </a>
  <button class="link pin" onclick={toggle}>
    <NavIcon name={menu.pinned ? 'fold' : 'open'} />
    {menu.pinned ? 'Fold menu' : 'Keep open'}
  </button>
</header>

<style>
  .home {
    border-radius: 0.7rem;
    text-decoration: none;
  }
  .link {
    display: flex;
    align-items: center;
    height: 2.75rem;
    padding: 0 0.625rem;
    border: 0;
    border-radius: var(--radius);
    background: none;
    color: inherit;
    font-family: var(--display);
    font-size: 1.2rem;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
  }
  .link:hover {
    background: color-mix(in srgb, var(--on-page) 16%, transparent);
  }
  .link[aria-current] {
    background: linear-gradient(var(--base) 0 0) bottom / 100% 0.25rem no-repeat var(--on-page);
    color: var(--page);
  }

  /*
   * A strip of icons. The menu takes its full width at once and is then uncovered,
   * so nothing is laid out again while it moves.
   */
  @media (min-width: 801px) {
    header {
      position: sticky;
      top: 0;
      z-index: 5;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      align-self: start;
      width: 4.5rem;
      height: 100dvh;
      padding: 1.75rem 0.875rem 1rem;
      overflow: hidden auto;
      border-radius: 0 1.75rem 1.75rem 0;
      background: var(--page);
      clip-path: inset(0 calc(100% - 4.5rem) 0 0);
      transition:
        clip-path 140ms cubic-bezier(0.2, 0.8, 0.2, 1),
        width 0s 140ms;
    }
    .home {
      width: 2.85rem;
      margin: 0 0 1.25rem -0.05rem;
      clip-path: inset(0 calc(100% - 2.85rem) 0 0 round 0.67rem);
      transition:
        clip-path 140ms cubic-bezier(0.2, 0.8, 0.2, 1),
        width 0s 140ms;
    }
    ul {
      display: grid;
      gap: 0.25rem;
    }
    .link {
      flex: none;
      gap: 0.75rem;
      width: 2.75rem;
      clip-path: inset(0 calc(100% - 2.75rem) 0 0 round var(--radius));
      transition:
        clip-path 140ms cubic-bezier(0.2, 0.8, 0.2, 1),
        width 0s 140ms;
    }
    .pin {
      margin-top: auto;
      font-size: 1.05rem;
    }
    header:is(.peek, .pinned) {
      width: 12.5rem;
      transition-delay: 0s;
      clip-path: inset(0 -3rem 0 0);
    }
    /* The negative edges leave room for the focus ring. */
    header:is(.peek, .pinned) .home {
      width: max-content;
    }
    header:is(.peek, .pinned) .link {
      width: 100%;
    }
    header:is(.peek, .pinned) :is(.home, .link) {
      transition-delay: 0s;
      clip-path: inset(-0.5rem -0.5rem -0.5rem -0.5rem round var(--radius));
    }
    /* A mouse that only passes by doesn't open it. */
    header.peek:not(.pinned),
    header.peek:not(.pinned) :is(.home, .link) {
      transition-delay: 60ms;
    }
    .peek:not(.pinned) {
      box-shadow:
        0 0 0 1px color-mix(in srgb, var(--on-page) 18%, transparent),
        0.3rem 0 0.75rem rgb(15 9 28 / 45%),
        0.6rem 0 2.25rem rgb(15 9 28 / 60%);
    }
  }

  @media (max-width: 800px) {
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.6rem 1rem 0;
    }
    .home {
      display: flex;
    }
    .pin {
      display: none;
    }
    .label {
      display: grid;
      grid-template-columns: 0fr;
      transition: grid-template-columns 180ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    .label > span {
      overflow: hidden;
    }
    nav {
      position: fixed;
      right: 0;
      bottom: max(0.75rem, env(safe-area-inset-bottom));
      left: 0;
      z-index: 5;
      width: max-content;
      margin-inline: auto;
      padding: 0.35rem;
      border-radius: 2rem;
      background: var(--page);
      box-shadow:
        0 0 0 1px color-mix(in srgb, var(--on-page) 22%, transparent),
        0 0.5rem 1.5rem rgb(15 9 28 / 45%);
    }
    ul {
      display: flex;
      gap: 0.15rem;
    }
    nav .link {
      border-radius: 2rem;
      font-size: 1.05rem;
    }
    nav [aria-current] .label {
      grid-template-columns: 1fr;
    }
    nav .label > span {
      padding-left: 0;
      transition: padding 180ms;
    }
    nav [aria-current] .label > span {
      padding: 0 0.3rem 0 0.45rem;
    }
  }
</style>
