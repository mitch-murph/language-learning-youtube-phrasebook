import { createRoot } from "react-dom/client";
import { Overlay } from "../overlay/Overlay";
import type {
  CheckGateResponse,
  ExtensionMessage,
  GetPhrasesResponse,
} from "../shared/messages";

let overlayHost: HTMLElement | null = null;

// Repeatedly pauses whatever <video> currently exists on the page. Needed
// because right after a YouTube SPA nav the player's <video> element may not
// be in the DOM yet, or gets swapped out for a fresh one — a single pause()
// call (or a "play" listener on one specific element) can miss it entirely.
function pauseCurrentVideo(): void {
  const video = document.querySelector<HTMLVideoElement>("video");
  if (video && !video.paused) video.pause();
}

// Mirrors the background worker's own cache so a second gate in the same
// tab session doesn't pay for the message round-trip again. Not
// namespace-aware — if the library is changed via the popup mid-session,
// an already-open tab won't see it until it navigates/reloads.
let cachedPhrases: GetPhrasesResponse | null = null;

async function getPhrasesCached(): Promise<GetPhrasesResponse> {
  if (cachedPhrases) return cachedPhrases;
  const response = (await chrome.runtime.sendMessage({
    type: "GET_PHRASES",
  })) as GetPhrasesResponse;
  if (response.phrases.length > 0) cachedPhrases = response;
  return response;
}

async function mountOverlay(): Promise<void> {
  if (overlayHost) return; // already showing

  // Start stomping on the video immediately, and keep going for as long as
  // the overlay is up.
  const guardInterval = window.setInterval(pauseCurrentVideo, 200);
  pauseCurrentVideo();

  const releaseVideo = () => {
    window.clearInterval(guardInterval);
    void document.querySelector<HTMLVideoElement>("video")?.play().catch(() => {});
  };

  // Mount the blocking backdrop immediately, in a loading state — don't
  // wait on the GET_PHRASES round-trip to render anything, or the page
  // stays fully visible/interactive for however long that takes.
  const host = document.createElement("div");
  host.id = "youtube-phrasebook-overlay-host";
  document.body.appendChild(host);
  overlayHost = host;

  const shadow = host.attachShadow({ mode: "open" });
  const mountPoint = document.createElement("div");
  shadow.appendChild(mountPoint);

  const root = createRoot(mountPoint);
  const cleanup = () => {
    root.unmount();
    host.remove();
    overlayHost = null;
    releaseVideo();
  };

  // Only reachable by actually finishing the quiz (Overlay's "Close" only
  // renders once you've answered correctly) — this is what starts the
  // cooldown, not the gate merely firing, so abandoning it via a refresh
  // doesn't burn it for nothing.
  const onGateCompleted = () => {
    cleanup();
    void chrome.runtime.sendMessage({ type: "GATE_COMPLETED" }).catch(() => {});
  };

  root.render(
    <Overlay phrases={null} targets={null} namespace={null} onContinue={onGateCompleted} />,
  );

  try {
    const { phrases, targets, namespace } = await getPhrasesCached();
    if (phrases.length === 0) {
      cleanup(); // cache still empty/fetch failed — not a completion, don't touch the cooldown
      return;
    }
    root.render(
      <Overlay
        phrases={phrases}
        targets={targets}
        namespace={namespace}
        onContinue={onGateCompleted}
      />,
    );
  } catch (err) {
    // Without this, a thrown GET_PHRASES (e.g. the background worker is
    // briefly unreachable) leaves the user staring at an undismissable
    // "Loading…" card forever, and overlayHost stays set — silently
    // blocking every future gate in this tab until a manual refresh.
    console.error("[youtube-phrasebook] mountOverlay: GET_PHRASES failed", err);
    cleanup();
  }
}

async function checkGate(): Promise<void> {
  const response = (await chrome.runtime.sendMessage({
    type: "CHECK_GATE",
  })) as CheckGateResponse;

  if (response.shouldGate) {
    void mountOverlay();
  }
}

// First page load won't fire yt-navigate-finish (content script runs at
// document_idle, after YouTube's own bootstrap nav may have already fired),
// so run the check once unconditionally on init...
void checkGate();

// ...then attach the listener for every SPA navigation after that. Kept as a
// fast path, but not relied on alone — YouTube's own custom events aren't
// reliably dispatched for every in-app navigation (e.g. clicking a video
// from suggestions), so it silently misses some navigations on its own.
document.addEventListener("yt-navigate-finish", () => {
  void checkGate();
});

// Reliable fallback that doesn't depend on YouTube's internal events at all:
// poll the URL for changes. Cheap, and catches every navigation the event
// above misses.
let lastUrl = location.href;
window.setInterval(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    void checkGate();
  }
}, 1000);

// Debug-only: the popup sends these straight to this tab.
chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message.type === "SHOW_OVERLAY_NOW") {
    console.log("[youtube-phrasebook] content script received SHOW_OVERLAY_NOW");
    void mountOverlay().then(() => sendResponse({ ok: true }));
    return true; // keep the channel open for the async response above
  }
  if (message.type === "CLEAR_CACHE") {
    // The popup already clears the background's storage cache — this drops
    // this tab's own in-memory mirror too, or it'd keep serving stale
    // phrases for the rest of the tab's session regardless.
    cachedPhrases = null;
    sendResponse({ ok: true });
    return false;
  }
  return false;
});
