<script lang="ts">
  import Logo from './Logo.svelte';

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
  ];
  const mark = (page: string) => (page === current ? 'page' : undefined);
</script>

<header>
  <a class="home" href="#/coach" aria-label="Luft, home"><Logo /></a>
  <nav aria-label="Main">
    <ul>
      {#each pages as [page, label] (page)}
        <li><a class="link" href="#/{page}" aria-current={mark(page!)}>{label}</a></li>
      {/each}
    </ul>
  </nav>
  <a class="link settings" href="#/settings" aria-current={mark('settings')}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M10.2 2h3.6l.5 2.7 1.7.7 2.3-1.5 2.5 2.5-1.5 2.3.7 1.7 2.8.5v3.6l-2.8.5-.7 1.7 1.5 2.3-2.5 2.5-2.3-1.5-1.7.7-.5 2.8h-3.6l-.5-2.8-1.7-.7-2.3 1.5-2.5-2.5 1.5-2.3-.7-1.7L1.2 14.500v-3.600l2.800-.500.700-1.700-1.500-2.300 2.500-2.500 2.300 1.500 1.700-.700zM12 8.700a3.700 3.700 0 1 0 0 7.400 3.700 3.700 0 0 0 0-7.400z"
      />
    </svg>
    <span>Settings</span>
  </a>
</header>

<style>
  header {
    position: sticky;
    top: 0;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    align-self: start;
    padding: 2.25rem 1rem 0;
  }
  .home {
    align-self: start;
    margin-bottom: 1.5rem;
    border-radius: 0.8rem;
    text-decoration: none;
  }
  ul {
    display: grid;
    gap: 0.25rem;
  }
  .link {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    min-height: 2.9rem;
    padding: 0 0.9rem;
    border-radius: var(--radius);
    font-family: var(--display);
    font-size: 1.2rem;
    font-weight: 600;
    text-decoration: none;
  }
  .link:hover {
    background: color-mix(in srgb, var(--on-page) 16%, transparent);
  }
  .link[aria-current] {
    background: var(--on-page);
    color: var(--page);
  }
  svg {
    width: 1.35rem;
    fill: currentColor;
    fill-rule: evenodd;
  }
  @media (max-width: 800px) {
    header {
      position: static;
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      padding: 0.9rem 1rem 0;
    }
    .home {
      margin: 0;
      font-size: 0.8em;
    }
    .settings {
      width: 2.9rem;
      padding: 0;
      justify-content: center;
    }
    .settings svg {
      width: 1.6rem;
    }
    .settings span {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    nav {
      position: fixed;
      right: 0;
      bottom: 0;
      left: 0;
      z-index: 5;
      padding: 0.35rem 0.35rem max(0.35rem, env(safe-area-inset-bottom));
      background: var(--page);
    }
    ul {
      grid-template-columns: repeat(5, auto);
      justify-content: space-between;
    }
    nav .link {
      padding: 0 0.55rem;
      font-size: 1rem;
    }
  }
</style>
