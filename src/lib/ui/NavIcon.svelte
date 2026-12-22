<script lang="ts" module>
  // Solid shapes with rounded corners, like the pawn in the logo.
  const SHAPES = {
    coach: 'M12 3.5 3.5 10.7V20h5.7v-5.6h5.6V20h5.7v-9.3z',
    games: 'M4 4h16v16H4zM12 4v8h8V4zM4 12v8h8v-8z',
    openings:
      'M11 6.2C9 4.6 6.4 4.2 3.5 4.3v13.5c2.9-.1 5.5.3 7.5 1.9zM13 6.2c2-1.6 4.6-2 7.5-1.9v13.5c-2.9-.1-5.5.3-7.5 1.9z',
    masters: 'M3.5 7.5 7.9 11 12 4.5l4.1 6.5 4.4-3.5-1.5 9H5zM5 19.5h14v.5H5z',
    train:
      'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 3.3a5.7 5.7 0 1 1 0 11.4 5.7 5.7 0 0 1 0-11.4zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
    settings:
      'M10.2 2h3.6l.5 2.7 1.7.7 2.3-1.5 2.5 2.5-1.5 2.3.7 1.7 2.8.5v3.6l-2.8.5-.7 1.7 1.5 2.3-2.5 2.5-2.3-1.5-1.7.7-.5 2.8h-3.6l-.5-2.8-1.7-.7-2.3 1.5-2.5-2.5 1.5-2.3-.7-1.7L1.2 14.5v-3.6l2.8-.5.7-1.7-1.5-2.3 2.5-2.5 2.3 1.5 1.7-.7zM12 8.7a3.7 3.7 0 1 0 0 7.4 3.7 3.7 0 0 0 0-7.4z',
    open: 'M5 5.5 11.5 12 5 18.5zM13 5.5l6.5 6.5-6.5 6.5z',
    fold: 'M19 5.5 12.5 12l6.5 6.5zM11 5.5 4.5 12l6.5 6.5z',
  };
  export type NavIconName = keyof typeof SHAPES;
</script>

<script lang="ts">
  const { name }: { name: NavIconName } = $props();
</script>

<svg viewBox="0 0 24 24" aria-hidden="true"><path d={SHAPES[name]} /></svg>

<style>
  svg {
    flex: none;
    width: 1.5rem;
    fill: currentColor;
    fill-rule: evenodd;
    stroke: currentColor;
    stroke-linejoin: round;
    stroke-width: 1.4;
  }
</style>
