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
  <span class="name">Luft</span>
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
    padding: 2.5rem 0 0 1.5rem;
  }
  .name {
    display: block;
    margin-bottom: 1.75rem;
    padding-left: 1.5rem;
    font-size: 1.5rem;
    font-weight: 800;
    letter-spacing: -0.03em;
  }
  a {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 2.75rem;
    color: var(--ink-soft);
    font-weight: 600;
    text-decoration: none;
  }
  a::before {
    width: 0.75rem;
    height: 0.75rem;
    content: '';
  }
  a:hover,
  a[aria-current] {
    color: var(--ink);
  }
  a[aria-current]::before {
    background: var(--luft);
    outline: 1px solid var(--ink);
  }
  @media (max-width: 800px) {
    nav {
      position: fixed;
      top: auto;
      right: 0;
      bottom: 0;
      left: 0;
      z-index: 5;
      padding: 0 0 env(safe-area-inset-bottom);
      border-top: 1px solid var(--line);
      background: var(--surface);
    }
    .name {
      display: none;
    }
    ul {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
    }
    a {
      flex-direction: column;
      gap: 0.25rem;
      justify-content: center;
      min-height: 3.5rem;
      font-size: 0.8125rem;
    }
    a::before {
      width: 0.5rem;
      height: 0.5rem;
    }
  }
</style>
