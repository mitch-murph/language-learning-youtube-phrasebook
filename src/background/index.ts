import { listPhrases } from "../api/client";
import { applyTagFilter, toDeckPhrase, type DeckPhrase } from "../phrases";
import type {
  CheckGateResponse,
  ClearCacheResponse,
  ExtensionMessage,
  FetchAudioResponse,
  GateCompletedResponse,
  GetPhrasesResponse,
  ResetCooldownResponse,
} from "../shared/messages";
import { COOLDOWN_MS, getGateState, setGateState } from "../shared/storage";

const PHRASE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
// How long a fired-but-not-yet-completed gate blocks a second one from
// firing elsewhere — just enough to dedupe two tabs navigating within the
// same instant, not meant to cover how long the quiz actually takes.
const PENDING_GRACE_MS = 5000;

// Serializes all storage-mutating handlers so two tabs navigating close
// together (or a debug reset racing a live check) can't interleave reads and
// writes. chrome.storage.local durability alone doesn't prevent that race.
let mutex: Promise<unknown> = Promise.resolve();

async function checkGate(): Promise<CheckGateResponse> {
  const state = await getGateState();
  const now = Date.now();

  const cooldownExpired =
    state.lastInterruptAt === null || now - state.lastInterruptAt >= COOLDOWN_MS;
  const pendingRecently =
    state.pendingGateStartedAt !== null && now - state.pendingGateStartedAt < PENDING_GRACE_MS;

  const shouldGate = cooldownExpired && !pendingRecently;

  if (shouldGate) {
    await setGateState({ pendingGateStartedAt: now });
  }
  return { shouldGate };
}

async function gateCompleted(): Promise<GateCompletedResponse> {
  await setGateState({ lastInterruptAt: Date.now(), pendingGateStartedAt: null });
  return { ok: true };
}

// Applies the user's language toggle to the (unfiltered) cached pool. Falls
// back to the full pool if it would otherwise disable every phrase — a
// silently empty gate is indistinguishable from a fetch failure to the
// content script, so this avoids bricking the gate via the popup.
function applyLanguageFilter(phrases: DeckPhrase[], disabledLanguages: string[]): DeckPhrase[] {
  if (disabledLanguages.length === 0) return phrases;
  const filtered = phrases.filter((p) => !disabledLanguages.includes(p.languageName));
  return filtered.length > 0 ? filtered : phrases;
}

async function getPhrases(): Promise<GetPhrasesResponse> {
  const state = await getGateState();
  const cache = state.phraseCache;
  const isFresh =
    cache !== null &&
    cache.namespace === state.namespace &&
    Date.now() - cache.fetchedAt < PHRASE_CACHE_TTL_MS;

  const allPhrases = isFresh
    ? cache.phrases
    : await (async () => {
        const apiPhrases = await listPhrases(state.namespace);
        const phrases = apiPhrases.filter((p) => !p.hide).map(toDeckPhrase);
        await setGateState({
          phraseCache: { phrases, fetchedAt: Date.now(), namespace: state.namespace },
        });
        return phrases;
      })();

  const languages = [...new Set(allPhrases.map((p) => p.languageName))].sort();
  const phrases = applyLanguageFilter(allPhrases, state.disabledLanguages);
  const targets = applyTagFilter(phrases, state.selectedTags);
  const tagsByLanguage = Object.fromEntries(
    languages.map((language) => {
      const tags = allPhrases.filter((p) => p.languageName === language).flatMap((p) => p.tags);
      return [language, [...new Set(tags)].sort()];
    }),
  );
  return { phrases, targets, namespace: state.namespace, languages, tagsByLanguage };
}

async function resetCooldown(): Promise<ResetCooldownResponse> {
  await setGateState({ lastInterruptAt: 0, pendingGateStartedAt: null });
  return { ok: true };
}

async function clearCache(): Promise<ClearCacheResponse> {
  await setGateState({ phraseCache: null });
  return { ok: true };
}

// Chunked to avoid blowing the call stack on String.fromCharCode.apply for a
// multi-hundred-KB clip.
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function fetchAudio(url: string): Promise<FetchAudioResponse> {
  try {
    const res = await fetch(url);
    if (!res.ok) return { ok: false };
    const buffer = await res.arrayBuffer();
    return { ok: true, base64: arrayBufferToBase64(buffer) };
  } catch (err) {
    console.error("[youtube-phrasebook] FETCH_AUDIO failed", err);
    return { ok: false };
  }
}

// Runs `task` after everything already queued, without letting a rejection
// poison the chain for whatever gets queued next (a plain `mutex =
// mutex.then(task)` would leave `mutex` permanently rejected the moment any
// task throws, silently hanging every message handled after it).
function runSerialized<T>(task: () => Promise<T>): Promise<T> {
  const result = mutex.then(task);
  mutex = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, _sender, sendResponse) => {
    if (message.type === "CHECK_GATE") {
      runSerialized(checkGate).then(sendResponse, (err) => {
        console.error("[youtube-phrasebook] CHECK_GATE failed", err);
        sendResponse({ shouldGate: false });
      });
      return true; // keep the message channel open for the async response
    }
    if (message.type === "GET_PHRASES") {
      runSerialized(getPhrases).then(sendResponse, (err) => {
        console.error("[youtube-phrasebook] GET_PHRASES failed", err);
        sendResponse({
          phrases: [],
          targets: [],
          namespace: null,
          languages: [],
          tagsByLanguage: {},
        } satisfies GetPhrasesResponse);
      });
      return true;
    }
    if (message.type === "RESET_COOLDOWN") {
      runSerialized(resetCooldown).then(sendResponse, (err) => {
        console.error("[youtube-phrasebook] RESET_COOLDOWN failed", err);
        sendResponse({ ok: true });
      });
      return true;
    }
    if (message.type === "GATE_COMPLETED") {
      runSerialized(gateCompleted).then(sendResponse, (err) => {
        console.error("[youtube-phrasebook] GATE_COMPLETED failed", err);
        sendResponse({ ok: true });
      });
      return true;
    }
    if (message.type === "CLEAR_CACHE") {
      runSerialized(clearCache).then(sendResponse, (err) => {
        console.error("[youtube-phrasebook] CLEAR_CACHE failed", err);
        sendResponse({ ok: true });
      });
      return true;
    }
    if (message.type === "FETCH_AUDIO") {
      fetchAudio(message.url).then(sendResponse, () => sendResponse({ ok: false }));
      return true;
    }
    return false;
  },
);

// Warm the phrase cache on install/update so the first gate doesn't have to
// wait on a network round-trip.
chrome.runtime.onInstalled.addListener(() => {
  runSerialized(getPhrases).catch((err) => {
    console.error("[youtube-phrasebook] initial phrase fetch failed", err);
  });
});
