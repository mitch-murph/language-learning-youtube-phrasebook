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

async function mountOverlay(): Promise<void> {
  if (overlayHost) return; // already showing

  // Start stomping on the video immediately, before the GET_PHRASES
  // round-trip, and keep going for as long as the overlay is up.
  const guardInterval = window.setInterval(pauseCurrentVideo, 200);
  pauseCurrentVideo();

  const releaseVideo = () => {
    window.clearInterval(guardInterval);
    void document.querySelector<HTMLVideoElement>("video")?.play().catch(() => {});
  };

  const { phrases, namespace } = (await chrome.runtime.sendMessage({
    type: "GET_PHRASES",
  })) as GetPhrasesResponse;
  if (phrases.length === 0) {
    releaseVideo();
    return; // cache still empty/fetch failed — don't block on nothing
  }

  const host = document.createElement("div");
  host.id = "youtube-phrasebook-overlay-host";
  document.body.appendChild(host);
  overlayHost = host;

  const shadow = host.attachShadow({ mode: "open" });
  const mountPoint = document.createElement("div");
  shadow.appendChild(mountPoint);

  const root = createRoot(mountPoint);
  const unmount = () => {
    root.unmount();
    host.remove();
    overlayHost = null;
    releaseVideo();
  };

  root.render(<Overlay phrases={phrases} namespace={namespace} onContinue={unmount} />);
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

// Debug-only: the popup sends this straight to this tab to preview the
// overlay on demand, bypassing the cooldown entirely.
chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message.type === "SHOW_OVERLAY_NOW") {
    console.log("[youtube-phrasebook] content script received SHOW_OVERLAY_NOW");
    void mountOverlay().then(() => sendResponse({ ok: true }));
    return true; // keep the channel open for the async response above
  }
  return false;
});
