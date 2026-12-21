export type Theme = 'system' | 'light' | 'dark';
const KEY = 'luft-theme';

function stored(): Theme {
  const value = localStorage.getItem(KEY);
  return value === 'light' || value === 'dark' ? value : 'system';
}

class ThemeState {
  #value = $state<Theme>(stored());

  constructor() {
    document.documentElement.dataset.theme = this.#value;
  }

  get value() {
    return this.#value;
  }

  set value(theme: Theme) {
    this.#value = theme;
    localStorage.setItem(KEY, theme);
    document.documentElement.dataset.theme = theme;
  }
}

export const theme = new ThemeState();
