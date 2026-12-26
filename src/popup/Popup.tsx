import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type {
  ClearCacheResponse,
  GetPhrasesResponse,
  ResetCooldownResponse,
} from "../shared/messages";
import {
  COOLDOWN_MS,
  desktopPhrasebookUrl,
  getGateState,
  normalizeNamespace,
  setGateState,
} from "../shared/storage";

function Popup() {
  const [statusMessage, setStatusMessage] = useState("");
  const showMessage = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(""), 2000);
  };
  const [namespaceInput, setNamespaceInput] = useState("");
  const [lastInterruptAt, setLastInterruptAt] = useState<number | null>(null);
  const [languages, setLanguages] = useState<string[]>([]);
  const [disabledLanguages, setDisabledLanguages] = useState<string[]>([]);

  const [tagsByLanguage, setTagsByLanguage] = useState<Record<string, string[]>>({});
  const [selectedTags, setSelectedTags] = useState<Record<string, string[]>>({});

  useEffect(() => {
    void getGateState().then((state) => {
      setNamespaceInput(state.namespace ?? "");
      setLastInterruptAt(state.lastInterruptAt);
      setDisabledLanguages(state.disabledLanguages);
      setSelectedTags(state.selectedTags);
    });
    // Reuses the same cache the gate itself reads from, so this list matches
    // what's actually available — no separate endpoint just for the popup.
    void chrome.runtime
      .sendMessage({ type: "GET_PHRASES" })
      .then((response: GetPhrasesResponse) => {
        setLanguages(response.languages);
        setTagsByLanguage(response.tagsByLanguage);
      });
  }, []);

  const toggleLanguage = (language: string) => {
    const next = disabledLanguages.includes(language)
      ? disabledLanguages.filter((l) => l !== language)
      : [...disabledLanguages, language];
    setDisabledLanguages(next);
    void setGateState({ disabledLanguages: next });
  };

  const toggleTag = (language: string, tag: string) => {
    const tags = selectedTags[language] ?? [];
    const next = {
      ...selectedTags,
      [language]: tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag],
    };
    setSelectedTags(next);
    void setGateState({ selectedTags: next });
  };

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
      showMessage("Reset — next nav on a gated site will fire.");
    }
  };

  const showOverlayNow = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    console.log("[youtube-phrasebook] showOverlayNow: active tab", tab?.id, tab?.url);

    if (!tab?.id) {
      showMessage("Failed: no active tab found.");
      return;
    }

    // No per-site check here — the gate now covers several sites (see
    // manifest.config.ts), so we just try; a missing content script (wrong
    // site, or a stale tab from before a rebuild) surfaces via the catch below.
    try {
      const response = await chrome.tabs.sendMessage(tab.id, { type: "SHOW_OVERLAY_NOW" });
      console.log("[youtube-phrasebook] showOverlayNow: response", response);
      showMessage("Overlay triggered.");
    } catch (err) {
      console.error("[youtube-phrasebook] showOverlayNow: sendMessage failed", err);
      const reason = err instanceof Error ? err.message : String(err);
      showMessage(`Failed: ${reason} — try refreshing the tab.`);
    }
  };

  const clearCache = async () => {
    const response = (await chrome.runtime.sendMessage({
      type: "CLEAR_CACHE",
    })) as ClearCacheResponse;

    // Best-effort: also drop the active tab's own in-memory copy, or it
    // keeps serving stale phrases until that tab reloads regardless of the
    // background cache being cleared. Ignored if the tab isn't a
    // supported site (no content script there to receive it).
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      await chrome.tabs.sendMessage(tab.id, { type: "CLEAR_CACHE" }).catch(() => {});
    }

    if (response.ok) {
      showMessage("Phrase cache cleared — next gate will re-fetch.");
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

  const desktopUrl = desktopPhrasebookUrl(normalizeNamespace(namespaceInput));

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
      {languages.length > 0 && (
        <>
          <p>Languages</p>
          {languages.map((language) => (
            <div key={language}>
              <p>
                <label>
                  <input
                    type="checkbox"
                    checked={!disabledLanguages.includes(language)}
                    onChange={() => toggleLanguage(language)}
                  />
                  {" " + language}
                </label>
              </p>
              {!disabledLanguages.includes(language) &&
                tagsByLanguage[language]?.map((tag) => (
                  <p key={tag} style={{ marginLeft: 20 }}>
                    <label>
                      <input
                        type="checkbox"
                        checked={selectedTags[language]?.includes(tag) ?? false}
                        onChange={() => toggleTag(language, tag)}
                      />
                      {" " + tag}
                    </label>
                  </p>
                ))}
            </div>
          ))}
          <hr />
        </>
      )}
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
      </p>
      <p>
        <button type="button" onClick={() => void clearCache()}>
          Clear phrase cache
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
