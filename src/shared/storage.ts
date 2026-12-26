import type { DeckPhrase } from "../phrases";

export const COOLDOWN_MS = 10 * 60 * 1000;

export interface PhraseCache {
  phrases: DeckPhrase[];
  fetchedAt: number;
  namespace: string | null;
}

export interface GateState {
  // Only set when a gate is actually completed (user clicked "Close" after
  // answering) — not when it merely fires, so abandoning it (e.g. a
  // refresh) doesn't burn the cooldown for nothing.
  lastInterruptAt: number | null;
  // Set when a gate fires, cleared on completion. Purely to stop two tabs
  // navigating within the same instant from both gating — not a substitute
  // for lastInterruptAt.
  pendingGateStartedAt: number | null;
  namespace: string | null;
  phraseCache: PhraseCache | null;
  // Language names (DeckPhrase.languageName) excluded from the gate's phrase
  // pool. Absence from this list means "included" — so a language added to
  // the library later shows up enabled by default instead of silently
  // missing.
  disabledLanguages: string[];
  // Ticked tags, keyed by language name. A language with none ticked includes
  // every one of its phrases.
  selectedTags: Record<string, string[]>;
}

const DEFAULTS: GateState = {
  lastInterruptAt: null,
  pendingGateStartedAt: null,
  namespace: null,
  phraseCache: null,
  disabledLanguages: [],
  selectedTags: {},
};

export async function getGateState(): Promise<GateState> {
  const stored = await chrome.storage.local.get(DEFAULTS);
  return stored as GateState;
}

export async function setGateState(patch: Partial<GateState>): Promise<void> {
  await chrome.storage.local.set(patch);
}

/**
 * Mirrors mobile-phrasebook's storage.js setNamespace: trim, and treat empty
 * or the reserved word "default" (case-insensitive) as "no namespace" — back
 * to the shared library.
 */
export function normalizeNamespace(raw: string): string | null {
  const word = raw.trim();
  if (!word || word.toLowerCase() === "default") return null;
  return word;
}

export const DESKTOP_PHRASEBOOK_URL =
  "https://mitch-murph.github.io/language-learning-desktop-phrasebook/";

// Same convention as the mobile/web apps: a bookmarkable `#k=` fragment
// carries the active library across apps.
export function desktopPhrasebookUrl(namespace: string | null): string {
  return namespace
    ? `${DESKTOP_PHRASEBOOK_URL}#k=${encodeURIComponent(namespace)}`
    : DESKTOP_PHRASEBOOK_URL;
}
