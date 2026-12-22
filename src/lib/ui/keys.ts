/** Handles the keys given here, and leaves typing, settings and open dialogs alone. */
export const onKeys = (acts: Record<string, () => void>) => (event: KeyboardEvent) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const { target } = event;
  if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) return;
  const act = Object.hasOwn(acts, event.key) ? acts[event.key] : undefined;
  if (!act || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  act();
};
