// highlight.js themes, bundled as text (nothing is fetched). Generated list; keep ids stable:
// they are saved in settings.

import t0 from 'highlight.js/styles/github.css?raw';
import t1 from 'highlight.js/styles/atom-one-light.css?raw';
import t2 from 'highlight.js/styles/vs.css?raw';
import t3 from 'highlight.js/styles/xcode.css?raw';
import t4 from 'highlight.js/styles/intellij-light.css?raw';
import t5 from 'highlight.js/styles/stackoverflow-light.css?raw';
import t6 from 'highlight.js/styles/a11y-light.css?raw';
import t7 from 'highlight.js/styles/tokyo-night-light.css?raw';
import t8 from 'highlight.js/styles/rose-pine-dawn.css?raw';
import t9 from 'highlight.js/styles/panda-syntax-light.css?raw';
import t10 from 'highlight.js/styles/base16/solarized-light.css?raw';
import t11 from 'highlight.js/styles/github-dark.css?raw';
import t12 from 'highlight.js/styles/github-dark-dimmed.css?raw';
import t13 from 'highlight.js/styles/atom-one-dark.css?raw';
import t14 from 'highlight.js/styles/vs2015.css?raw';
import t15 from 'highlight.js/styles/stackoverflow-dark.css?raw';
import t16 from 'highlight.js/styles/a11y-dark.css?raw';
import t17 from 'highlight.js/styles/monokai.css?raw';
import t18 from 'highlight.js/styles/base16/dracula.css?raw';
import t19 from 'highlight.js/styles/nord.css?raw';
import t20 from 'highlight.js/styles/night-owl.css?raw';
import t21 from 'highlight.js/styles/tokyo-night-dark.css?raw';
import t22 from 'highlight.js/styles/rose-pine.css?raw';
import t23 from 'highlight.js/styles/rose-pine-moon.css?raw';
import t24 from 'highlight.js/styles/panda-syntax-dark.css?raw';
import t25 from 'highlight.js/styles/base16/solarized-dark.css?raw';

export interface CodeTheme {
  id: string;
  label: string;
  dark: boolean;
  css: string;
}

export const CODE_THEMES: CodeTheme[] = [
  { id: 'github', label: 'GitHub', dark: false, css: t0 },
  { id: 'atom-one-light', label: 'Atom One Light', dark: false, css: t1 },
  { id: 'vs', label: 'Visual Studio', dark: false, css: t2 },
  { id: 'xcode', label: 'Xcode', dark: false, css: t3 },
  { id: 'intellij-light', label: 'IntelliJ Light', dark: false, css: t4 },
  { id: 'stackoverflow-light', label: 'Stack Overflow Light', dark: false, css: t5 },
  { id: 'a11y-light', label: 'Accessible Light', dark: false, css: t6 },
  { id: 'tokyo-night-light', label: 'Tokyo Night Light', dark: false, css: t7 },
  { id: 'rose-pine-dawn', label: 'Rosé Pine Dawn', dark: false, css: t8 },
  { id: 'panda-syntax-light', label: 'Panda Light', dark: false, css: t9 },
  { id: 'solarized-light', label: 'Solarized Light', dark: false, css: t10 },
  { id: 'github-dark', label: 'GitHub Dark', dark: true, css: t11 },
  { id: 'github-dark-dimmed', label: 'GitHub Dark Dimmed', dark: true, css: t12 },
  { id: 'atom-one-dark', label: 'Atom One Dark', dark: true, css: t13 },
  { id: 'vs2015', label: 'Visual Studio Dark', dark: true, css: t14 },
  { id: 'stackoverflow-dark', label: 'Stack Overflow Dark', dark: true, css: t15 },
  { id: 'a11y-dark', label: 'Accessible Dark', dark: true, css: t16 },
  { id: 'monokai', label: 'Monokai', dark: true, css: t17 },
  { id: 'dracula', label: 'Dracula', dark: true, css: t18 },
  { id: 'nord', label: 'Nord', dark: true, css: t19 },
  { id: 'night-owl', label: 'Night Owl', dark: true, css: t20 },
  { id: 'tokyo-night-dark', label: 'Tokyo Night Dark', dark: true, css: t21 },
  { id: 'rose-pine', label: 'Rosé Pine', dark: true, css: t22 },
  { id: 'rose-pine-moon', label: 'Rosé Pine Moon', dark: true, css: t23 },
  { id: 'panda-syntax-dark', label: 'Panda Dark', dark: true, css: t24 },
  { id: 'solarized-dark', label: 'Solarized Dark', dark: true, css: t25 },
];

export const DEFAULT_THEME_ID = 'github-dark-dimmed';

export function findTheme(id: string): CodeTheme {
  return CODE_THEMES.find(theme => theme.id === id) ?? CODE_THEMES.find(theme => theme.id === DEFAULT_THEME_ID)!;
}

/** The light theme for a dark one and the other way round, for a student who wants the other kind. */
const PARTNERS: Record<string, string> = {
  github: 'github-dark', 'github-dark': 'github', 'github-dark-dimmed': 'github',
  'atom-one-light': 'atom-one-dark', 'atom-one-dark': 'atom-one-light',
  vs: 'vs2015', vs2015: 'vs',
  'stackoverflow-light': 'stackoverflow-dark', 'stackoverflow-dark': 'stackoverflow-light',
  'a11y-light': 'a11y-dark', 'a11y-dark': 'a11y-light',
  'tokyo-night-light': 'tokyo-night-dark', 'tokyo-night-dark': 'tokyo-night-light',
  'rose-pine-dawn': 'rose-pine', 'rose-pine': 'rose-pine-dawn', 'rose-pine-moon': 'rose-pine-dawn',
  'panda-syntax-light': 'panda-syntax-dark', 'panda-syntax-dark': 'panda-syntax-light',
  'solarized-light': 'solarized-dark', 'solarized-dark': 'solarized-light',
};

/** A theme of the kind asked for: this one if it already is, else its partner. */
export function themeOfKind(id: string, dark: boolean): string {
  const theme = findTheme(id);
  if (theme.dark === dark) {
    return theme.id;
  }
  return PARTNERS[theme.id] ?? (dark ? 'github-dark' : 'github');
}
