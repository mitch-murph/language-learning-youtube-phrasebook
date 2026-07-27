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
}

// Debug-only: forces the cooldown to have "expired ages ago" so the gate
// fires on the very next navigation, without waiting out 30 real minutes.
export interface ResetCooldownMessage {
  type: "RESET_COOLDOWN";
}

export interface ResetCooldownResponse {
  ok: true;
}

export type ExtensionMessage =
  | CheckGateMessage
  | GetPhrasesMessage
  | ResetCooldownMessage;
