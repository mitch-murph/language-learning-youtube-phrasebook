// Ported verbatim from language-learning-mobile-phrasebook/src/theme.js.
// A plain object (not CSS variables) is the right fit here since the overlay
// renders in a Shadow DOM that doesn't inherit host-page styles.

export interface Palette {
  name: "light" | "dark";
  bg: string;
  surface: string;
  fg: string;
  muted: string;
  muted2: string;
  line: string;
  accent: string;
  green: string;
  amber: string;
}

export const THEMES: Record<"light" | "dark", Palette> = {
  light: {
    name: "light",
    bg: "#ffffff",
    surface: "#fafafa",
    fg: "#1a1a1a",
    muted: "#666666",
    muted2: "#999999",
    line: "#e3e3e3",
    accent: "#1f6feb",
    green: "#15803d",
    amber: "#b56b00",
  },
  dark: {
    name: "dark",
    bg: "#0f1115",
    surface: "#1a1d24",
    fg: "#f2f3f5",
    muted: "#9aa0aa",
    muted2: "#6b7280",
    line: "#2a2e37",
    accent: "#4a8bf0",
    green: "#34c77b",
    amber: "#e0a33a",
  },
};

export function paletteFor(themeName: "light" | "dark"): Palette {
  return THEMES[themeName] ?? THEMES.light;
}
