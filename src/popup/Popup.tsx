import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { ResetCooldownResponse } from "../shared/messages";
import { COOLDOWN_MS, getGateState, normalizeNamespace, setGateState } from "../shared/storage";

const DESKTOP_PHRASEBOOK_URL =
  "https://mitch-murph.github.io/language-learning-desktop-phrasebook/";

function Popup() {
  const [statusMessage, setStatusMessage] = useState("");
  const showMessage = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(""), 2000);
  };
  const [namespaceInput, setNamespaceInput] = useState("");
  const [lastInterruptAt, setLastInterruptAt] = useState<number | null>(null);

  useEffect(() => {
    void getGateState().then((state) => {
      setNamespaceInput(state.namespace ?? "");
      setLastInterruptAt(state.lastInterruptAt);
    });
  }, []);

  const saveNamespace = () => {
    const namespace = normalizeNamespace(namespaceInput);
    setNamespaceInput(namespace ?? "");
    void setGateState({ namespace });
  };

  const forceGateOnNextNav = async () => {
    const response = (await chrome.runtime.sendMessage({
      type: "RESET_COOLDOWN",
    })) as ResetCooldownResponse;
    if (response.ok) {
      setLastInterruptAt(0);
      showMessage("Reset — next YouTube nav will gate.");
    }
  };

  const showOverlayNow = async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error("no active tab");
      await chrome.tabs.sendMessage(tab.id, { type: "SHOW_OVERLAY_NOW" });
      showMessage("Overlay triggered.");
    } catch {
      showMessage("Failed — is the active tab on youtube.com?");
    }
  };

  const lastInterruptLabel =
    lastInterruptAt === null
      ? "Never"
      : lastInterruptAt === 0
        ? "Forced (will gate next nav)"
        : new Date(lastInterruptAt).toLocaleString();

  const nextDueLabel = (() => {
    if (lastInterruptAt === null) return "now";
    const remainingMs = COOLDOWN_MS - (Date.now() - lastInterruptAt);
    if (remainingMs <= 0) return "now";
    const minutes = Math.ceil(remainingMs / 60000);
    return `in ${minutes} min${minutes === 1 ? "" : "s"}`;
  })();

  // Same convention as the mobile/web apps: a bookmarkable `#k=` fragment
  // carries the active library across apps.
  const namespace = normalizeNamespace(namespaceInput);
  const desktopUrl = namespace
    ? `${DESKTOP_PHRASEBOOK_URL}#k=${encodeURIComponent(namespace)}`
    : DESKTOP_PHRASEBOOK_URL;

  return (
    <div>
      <p>
        <a href={desktopUrl} target="_blank" rel="noreferrer">
          Open Desktop Phrasebook
        </a>
      </p>
      <hr />
      <p>
        <label>
          Library
          <br />
          <input
            type="text"
            value={namespaceInput}
            placeholder="default"
            onChange={(e) => setNamespaceInput(e.target.value)}
            onBlur={saveNamespace}
          />
        </label>
      </p>
      <hr />
      <p>Last interruption: {lastInterruptLabel}</p>
      <p>Next due: {nextDueLabel}</p>
      <p>
        <button type="button" onClick={() => void forceGateOnNextNav()}>
          Force gate on next nav
        </button>
      </p>
      <p>
        <button type="button" onClick={() => void showOverlayNow()}>
          Show overlay now
        </button>
        {statusMessage && <div>{statusMessage}</div>}
      </p>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Popup />
  </StrictMode>,
);
