// Design tokens for the overlay card, from the dedicated UI/UX design pass
// (see snap-card.html). Supersedes the old mobile-app-ported palette.

export interface Palette {
  card: string;
  line: string;
  fg: string;
  muted: string;
  chip: string;
  acc: string;
  accfg: string;
  wrong: string;
}

export const THEMES: Record<"light" | "dark", Palette> = {
  dark: {
    card: "#18181d",
    line: "#2e2e35",
    fg: "#f0f0f2",
    muted: "#7f7f89",
    chip: "#222229",
    acc: "oklch(0.82 0.17 145)",
    accfg: "#101012",
    wrong: "oklch(0.62 0.17 25)",
  },
  light: {
    card: "#ffffff",
    line: "#e2e2e8",
    fg: "#16161a",
    muted: "#82828c",
    chip: "#f0f0f3",
    acc: "oklch(0.62 0.17 145)",
    accfg: "#ffffff",
    wrong: "oklch(0.62 0.17 25)",
  },
};

export function paletteFor(themeName: "light" | "dark"): Palette {
  return THEMES[themeName] ?? THEMES.light;
}
