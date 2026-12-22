<script lang="ts">
  interface Props {
    current: string;
  }
  const { current }: Props = $props();
  const pages = [
    ['coach', 'Coach'],
    ['games', 'Games'],
    ['openings', 'Openings'],
    ['train', 'Train'],
    ['settings', 'Settings'],
  ];
</script>

<nav aria-label="Main">
  <span class="name display">Luft</span>
  <ul>
    {#each pages as [page, label] (page)}
      <li><a href="#/{page}" aria-current={page === current ? 'page' : undefined}>{label}</a></li>
    {/each}
  </ul>
</nav>

<style>
  nav {
    position: sticky;
    top: 0;
    align-self: start;
    padding: 2.25rem 1rem 0;
  }
  .name {
    display: block;
    margin-bottom: 1.75rem;
    padding-left: 0.9rem;
    font-size: 2.5rem;
  }
  ul {
    display: grid;
    gap: 0.25rem;
  }
  a {
    display: flex;
    align-items: center;
    min-height: 2.9rem;
    padding: 0 0.9rem;
    border-radius: var(--radius);
    font-family: var(--display);
    font-size: 1.2rem;
    font-weight: 600;
    text-decoration: none;
  }
  a:hover {
    background: color-mix(in srgb, var(--on-page) 16%, transparent);
  }
  a[aria-current] {
    background: var(--luft);
    color: var(--on-luft);
  }
  @media (max-width: 800px) {
    nav {
      position: fixed;
      top: auto;
      right: 0;
      bottom: 0;
      left: 0;
      z-index: 5;
      padding: 0.35rem 0.35rem max(0.35rem, env(safe-area-inset-bottom));
      background: var(--page);
    }
    .name {
      display: none;
    }
    ul {
      grid-template-columns: repeat(5, auto);
      justify-content: space-between;
    }
    a {
      padding: 0 0.6rem;
      font-size: 1rem;
    }
  }
</style>
