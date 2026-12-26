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
  // Every phrase in the enabled languages — the pool for wrong answers.
  phrases: DeckPhrase[];
  // The subset of `phrases` that can be asked, after the tag selection.
  targets: DeckPhrase[];
  namespace: string | null;
  // Every language present in the (unfiltered) cache, for the popup's
  // language toggle list — independent of which ones are disabled.
  languages: string[];
  // Likewise every tag in the cache, per language, for the popup.
  tagsByLanguage: Record<string, string[]>;
}

// Debug-only: forces the cooldown to have "expired ages ago" so the gate
// fires on the very next navigation, without waiting out 10 real minutes.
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

// Content script → background: fetch an audio clip on the extension's behalf.
// The content script's own DOM lives in the host page (YouTube/Reddit/
// Facebook/Instagram) and is bound by that page's CSP + CORS rules, which
// intermittently block the S3 audio origin. The background service worker
// isn't subject to page CSP and gets a CORS bypass for the S3 origin via
// host_permissions, so it fetches the bytes and hands them back.
export interface FetchAudioMessage {
  type: "FETCH_AUDIO";
  url: string;
}

// Base64, not a raw ArrayBuffer — extension message passing doesn't reliably
// preserve binary payloads intact across the content-script/background
// boundary, so the bytes get corrupted in transit. Base64 text survives.
export type FetchAudioResponse = { ok: true; base64: string } | { ok: false };

export type ExtensionMessage =
  | CheckGateMessage
  | GetPhrasesMessage
  | ResetCooldownMessage
  | ShowOverlayNowMessage
  | GateCompletedMessage
  | ClearCacheMessage
  | FetchAudioMessage;
