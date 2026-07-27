import type { DeckPhrase } from "../phrases";

export const COOLDOWN_MS = 30 * 60 * 1000;

export interface PhraseCache {
  phrases: DeckPhrase[];
  fetchedAt: number;
  namespace: string | null;
}

export interface GateState {
  lastInterruptAt: number | null;
  namespace: string | null;
  phraseCache: PhraseCache | null;
}

const DEFAULTS: GateState = {
  lastInterruptAt: null,
  namespace: null,
  phraseCache: null,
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
