import '@fontsource-variable/fredoka/standard.css';
import '@fontsource-variable/schibsted-grotesk/wght.css';
import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './app.css';
import './lib/state/theme.svelte';
import { mount } from 'svelte';
import App from './App.svelte';

// Keeps Luft's own files on this device. In development they'd hide your changes.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => {
    // Luft works without it, for example where the browser blocks storage.
    navigator.serviceWorker.register('sw.js').catch(() => undefined);
  });
}

export default mount(App, { target: document.getElementById('app')! });
