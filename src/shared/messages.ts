import type { DeckPhrase } from "../phrases";

export interface CheckGateMessage {
  type: "CHECK_GATE";
}

export interface CheckGateResponse {
  shouldGate: boolean;
}

export interface GetPhrasesMessage {
  type: "GET_PHRASES";
}

export interface GetPhrasesResponse {
  phrases: DeckPhrase[];
  namespace: string | null;
}

// Debug-only: forces the cooldown to have "expired ages ago" so the gate
// fires on the very next navigation, without waiting out 30 real minutes.
export interface ResetCooldownMessage {
  type: "RESET_COOLDOWN";
}

export interface ResetCooldownResponse {
  ok: true;
}

// Debug-only: popup → content script directly, mounts the overlay right now
// regardless of cooldown state.
export interface ShowOverlayNowMessage {
  type: "SHOW_OVERLAY_NOW";
}

// Content script → background: the user actually finished the quiz (clicked
// "Close" after answering correctly) — this is what starts the cooldown,
// not the gate merely firing.
export interface GateCompletedMessage {
  type: "GATE_COMPLETED";
}

export interface GateCompletedResponse {
  ok: true;
}

// Debug-only: drops the cached phrase list so the next GET_PHRASES does a
// live fetch instead of serving stale data.
export interface ClearCacheMessage {
  type: "CLEAR_CACHE";
}

export interface ClearCacheResponse {
  ok: true;
}

export type ExtensionMessage =
  | CheckGateMessage
  | GetPhrasesMessage
  | ResetCooldownMessage
  | ShowOverlayNowMessage
  | GateCompletedMessage
  | ClearCacheMessage;
