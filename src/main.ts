import '@fontsource-variable/fredoka/standard.css';
import '@fontsource-variable/schibsted-grotesk/wght.css';
import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './app.css';
import './lib/state/theme.svelte';
import { mount } from 'svelte';
import App from './App.svelte';

export default mount(App, { target: document.getElementById('app')! });
