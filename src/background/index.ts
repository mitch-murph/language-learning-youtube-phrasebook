import { listPhrases } from "../api/client";
import { toDeckPhrase } from "../phrases";
import type {
  CheckGateResponse,
  ExtensionMessage,
  GetPhrasesResponse,
  ResetCooldownResponse,
} from "../shared/messages";
import { COOLDOWN_MS, getGateState, setGateState } from "../shared/storage";

const PHRASE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

// Serializes all storage-mutating handlers so two tabs navigating close
// together (or a debug reset racing a live check) can't interleave reads and
// writes. chrome.storage.local durability alone doesn't prevent that race.
let mutex: Promise<unknown> = Promise.resolve();

async function checkGate(): Promise<CheckGateResponse> {
  const state = await getGateState();
  const now = Date.now();
  const shouldGate =
    state.lastInterruptAt === null || now - state.lastInterruptAt >= COOLDOWN_MS;

  if (shouldGate) {
    await setGateState({ lastInterruptAt: now });
  }
  return { shouldGate };
}

async function getPhrases(): Promise<GetPhrasesResponse> {
  const state = await getGateState();
  const cache = state.phraseCache;
  const isFresh =
    cache !== null &&
    cache.namespace === state.namespace &&
    Date.now() - cache.fetchedAt < PHRASE_CACHE_TTL_MS;

  if (isFresh) {
    return { phrases: cache.phrases, namespace: state.namespace };
  }

  const apiPhrases = await listPhrases(state.namespace);
  const phrases = apiPhrases.filter((p) => !p.hide).map(toDeckPhrase);
  await setGateState({
    phraseCache: { phrases, fetchedAt: Date.now(), namespace: state.namespace },
  });
  return { phrases, namespace: state.namespace };
}

async function resetCooldown(): Promise<ResetCooldownResponse> {
  await setGateState({ lastInterruptAt: 0 });
  return { ok: true };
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
        sendResponse({ phrases: [], namespace: null });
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
