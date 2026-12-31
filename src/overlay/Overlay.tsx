import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { DeckPhrase } from "../phrases";
import type { FetchAudioResponse } from "../shared/messages";
import { desktopPhrasebookUrl } from "../shared/storage";
import { paletteFor } from "../theme";
import { sampleChoices } from "./mcq";

type Phase = "prompt" | "choices" | "answered";

interface OverlayProps {
  phrases: DeckPhrase[] | null; // null while GET_PHRASES is still in flight
  targets: DeckPhrase[] | null; // the phrases that can be asked
  namespace: string | null;
  onContinue: () => void;
}

function pickRandomPhrase(pool: DeckPhrase[], excludeId?: string): DeckPhrase {
  const candidates = excludeId ? pool.filter((p) => p.id !== excludeId) : pool;
  const source = candidates.length > 0 ? candidates : pool;
  return source[Math.floor(Math.random() * source.length)];
}

export function Overlay({ phrases, targets, namespace, onContinue }: OverlayProps) {
  const [phase, setPhase] = useState<Phase>("prompt");
  const [round, setRound] = useState(0); // increments each retry phrase, forced by a miss
  const [missed, setMissed] = useState(false);
  const [wrongIds, setWrongIds] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<DeckPhrase | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  // Gates "Close" / "One more" until the answer's clip has been heard. Also set
  // when the clip can't be played, so the overlay is never undismissable.
  const [audioDone, setAudioDone] = useState(false);
  const [target, setTarget] = useState<DeckPhrase | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const blobUrlRef = useRef<string | null>(null);

  // Content scripts render into the host page's own document, so an <audio>
  // pointed straight at the S3 URL is bound by *that page's* CSP media-src
  // (e.g. facebook.com/instagram.com only allowlist their own CDNs, and
  // that varies by page). Routing the fetch through the background service
  // worker sidesteps page CSP entirely and gets a CORS bypass via
  // host_permissions; playing the result back as a blob: URL is universally
  // allowed.
  const playAudioUrl = async (url: string) => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      const response: FetchAudioResponse = await chrome.runtime.sendMessage({
        type: "FETCH_AUDIO",
        url,
      });
      if (!response.ok) {
        console.error("[youtube-phrasebook] FETCH_AUDIO returned not-ok for", url);
        setAudioDone(true);
        return;
      }
      const binary = atob(response.base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      // Every clip is an mp3, and S3 sometimes serves them as
      // application/octet-stream — <audio> won't play a blob: URL unless the
      // Blob itself is stamped with a real audio type, so declare it here.
      const blob = new Blob([bytes], { type: "audio/mpeg" });
      const objectUrl = URL.createObjectURL(blob);
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = objectUrl;
      audio.src = objectUrl;
      await audio.play();
    } catch (err) {
      // Non-fatal — user can retry via togglePlay — but log so it's visible
      // instead of failing invisibly.
      console.error("[youtube-phrasebook] playAudioUrl failed for", url, err);
      // AbortError just means the user hit pause before playback started.
      if (!(err instanceof DOMException && err.name === "AbortError")) setAudioDone(true);
    }
  };

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    };
  }, []);

  const isDark = useMemo(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
    [],
  );
  const palette = paletteFor(isDark ? "dark" : "light");

  // Phrases arrive asynchronously (after the visible backdrop is already up)
  // — pick the target as soon as they land.
  useEffect(() => {
    if (targets && targets.length > 0 && !target) {
      setTarget(pickRandomPhrase(targets));
    }
  }, [targets, target]);

  const choices = useMemo(
    () => (target && phrases ? sampleChoices(target, phrases) : []),
    [target, phrases],
  );

  const totalDots = missed || round > 0 ? 2 : 1;
  // Any miss on the way to the correct answer forces another (different)
  // phrase — repeating for as long as it takes to land one clean.
  const oneMore = wrongIds.size > 0;

  const pick = (choice: DeckPhrase) => {
    if (!target) return;
    if (choice.id !== target.id) {
      setMissed(true);
      setWrongIds((prev) => new Set(prev).add(choice.id));
      return;
    }
    setPicked(choice);
    setPhase("answered");
    void playAudioUrl(choice.normalUrl);
  };

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !picked) return;
    if (audio.paused) {
      if (!audio.src) void playAudioUrl(picked.normalUrl);
      else void audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  };

  const continueOrNext = () => {
    if (!targets || !target) return;
    if (oneMore) {
      setTarget(pickRandomPhrase(targets, target.id));
      setWrongIds(new Set());
      setPicked(null);
      setAudioDone(false);
      audioRef.current?.removeAttribute("src"); // don't let Play replay the last clip
      setRound((r) => r + 1);
      setPhase("prompt");
      return;
    }
    onContinue();
  };

  const rootStyle = {
    "--card": palette.card,
    "--line": palette.line,
    "--fg": palette.fg,
    "--muted": palette.muted,
    "--chip": palette.chip,
    "--acc": palette.acc,
    "--accfg": palette.accfg,
    "--wrong": palette.wrong,
  } as CSSProperties;

  if (!target) {
    return (
      <div id="pc-root" style={rootStyle}>
        <style>{CARD_CSS}</style>
        <div className="pc-card">
          <div className="pc-head">
            <span className="pc-brand">PAUSE ▸ CONSIDER</span>
          </div>
          <div className="pc-sub" style={{ marginTop: 21 }}>
            Loading…
          </div>
        </div>
      </div>
    );
  }

  return (
    <div id="pc-root" style={rootStyle}>
      <style>{CARD_CSS}</style>

      <div className="pc-card">
        <div className="pc-head">
          <span className="pc-brand">PAUSE ▸ CONSIDER</span>
          <span className="pc-dots">
            {Array.from({ length: totalDots }, (_, i) => {
              const filled = round > i || (round === i && phase === "answered");
              const className = filled ? "pc-dot ok" : round === i ? "pc-dot cur" : "pc-dot";
              return <span key={i} className={className} />;
            })}
          </span>
        </div>

        {phase === "prompt" && (
          <>
            <div className="pc-en">“{target.en}”</div>
            <div className="pc-sub">…in {target.languageName}?</div>
            <button className="pc-reveal" onClick={() => setPhase("choices")}>
              REVEAL
            </button>
          </>
        )}

        {phase === "choices" && (
          <>
            <div className="pc-sub">“{target.en}”</div>
            <div className="pc-choices">
              {choices.map((choice, i) => {
                const isWrong = wrongIds.has(choice.id);
                return (
                  <button
                    key={choice.id}
                    className={isWrong ? "pc-choice wrong" : "pc-choice"}
                    style={{ animationDelay: `${i * 40}ms` }}
                    disabled={isWrong}
                    onClick={() => pick(choice)}
                  >
                    {choice.native}
                    {choice.ro && <span className="pc-choice-rom">{choice.ro}</span>}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {phase === "answered" && picked && (
          <>
            {picked.ro ? (
              <>
                <div className="pc-answer">{picked.ro}</div>
                <div className="pc-rom">{picked.native}</div>
              </>
            ) : (
              <div className="pc-answer">{picked.native}</div>
            )}
            <div className="pc-sub">“{target.en}”</div>
            <div className="pc-actions">
              <button
                className="pc-play"
                onClick={togglePlay}
                aria-label={isPlaying ? "Pause" : "Play"}
              >
                {isPlaying ? (
                  <span className="pc-icon-pause">
                    <span />
                    <span />
                  </span>
                ) : (
                  <span className="pc-icon-play" />
                )}
              </button>
              <a className="pc-link" href={desktopPhrasebookUrl(namespace)}>
                Phrasebook
              </a>
              <button className="pc-cont" onClick={continueOrNext} disabled={!audioDone}>
                {oneMore ? "One more →" : "Close"}
              </button>
            </div>
          </>
        )}

        <audio
          ref={audioRef}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setAudioDone(true);
          }}
          onError={() => setAudioDone(true)}
        />
      </div>
    </div>
  );
}

// Ported from the design pass (snap-card.html). System font stack instead of
// the design's Google Fonts (Space Grotesk / Noto Sans KR) — no network
// dependency for a content script.
const CARD_CSS = `
#pc-root {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, .35);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  font-family: -apple-system, "Segoe UI", "Noto Sans KR", "Malgun Gothic", sans-serif;
}
@keyframes pc-pop { 0% { opacity: 0; transform: scale(.85); } 60% { transform: scale(1.04); } 100% { opacity: 1; transform: scale(1); } }
@keyframes pc-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@keyframes pc-shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-5px); } 75% { transform: translateX(5px); } }
@keyframes pc-dot { 0% { transform: scale(.4); opacity: 0; } 70% { transform: scale(1.25); } 100% { transform: scale(1); opacity: 1; } }
.pc-card {
  width: min(450px, 90vw);
  max-height: 85vh;
  overflow-y: auto;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 27px;
  padding: 27px 30px;
  color: var(--fg);
  box-shadow: 0 30px 75px rgba(0, 0, 0, .5);
  animation: pc-pop .4s cubic-bezier(.3, 1.4, .4, 1);
  box-sizing: border-box;
}
.pc-card * { box-sizing: border-box; font-family: inherit; overflow-wrap: break-word; word-break: break-word; }
.pc-head { display: flex; align-items: center; justify-content: space-between; }
.pc-brand { font-size: 17px; font-weight: 700; letter-spacing: .16em; color: var(--acc); }
.pc-dots { display: flex; gap: 8px; }
.pc-dot { width: 12px; height: 12px; border-radius: 3px; background: #3a3a42; animation: pc-dot .3s ease; }
.pc-dot.cur { background: var(--muted); }
.pc-dot.ok { background: var(--acc); }
.pc-en { font-size: 27px; font-weight: 700; margin-top: 21px; line-height: 1.3; }
.pc-sub { font-size: 18px; color: var(--muted); margin-top: 5px; }
.pc-reveal {
  width: 100%;
  margin-top: 24px;
  background: var(--acc);
  color: var(--accfg);
  border: none;
  border-radius: 18px;
  padding: 18px;
  font-size: 21px;
  font-weight: 700;
  letter-spacing: .06em;
  cursor: pointer;
  transition: transform .1s;
}
.pc-reveal:hover { transform: scale(1.02); }
.pc-reveal:active { transform: scale(.97); }
.pc-choices { display: flex; flex-direction: column; gap: 16px; margin-top: 22px; }
.pc-choice {
  text-align: left;
  background: var(--chip);
  border: 2px solid var(--line);
  color: var(--fg);
  border-radius: 15px;
  padding: 14px 18px;
  cursor: pointer;
  font-size: 24px;
  font-weight: 700;
  animation: pc-rise .3s ease both;
  transition: transform .1s;
}
.pc-choice-rom { font-size: 15px; color: var(--muted); font-weight: 400; margin-left: 6px; }
.pc-choice:hover:not(:disabled) { transform: translateX(4px); border-color: var(--acc); }
.pc-choice:active:not(:disabled) { transform: scale(.98); }
.pc-choice.wrong { border-color: var(--wrong); color: var(--wrong); opacity: .55; animation: pc-shake .3s ease; cursor: default; }
.pc-answer { font-size: 45px; font-weight: 900; margin-top: 21px; color: var(--acc); animation: pc-pop .45s cubic-bezier(.3, 1.6, .4, 1); line-height: 1.2; }
.pc-rom { font-size: 22px; font-weight: 600; color: var(--fg); margin-top: 6px; }
.pc-actions { display: flex; gap: 12px; margin-top: 24px; flex-wrap: wrap; }
.pc-play {
  background: var(--chip);
  border: 1px solid var(--line);
  border-radius: 15px;
  width: 54px;
  height: 54px;
  flex-shrink: 0;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.pc-icon-play { width: 0; height: 0; margin-left: 4px; border-top: 10px solid transparent; border-bottom: 10px solid transparent; border-left: 16px solid var(--fg); }
.pc-icon-pause { display: flex; gap: 5px; }
.pc-icon-pause span { width: 6px; height: 20px; border-radius: 1px; background: var(--fg); }
.pc-link {
  background: var(--chip);
  border: 1px solid var(--line);
  border-radius: 15px;
  height: 54px;
  padding: 0 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--fg);
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
}
.pc-cont { flex: 1; background: var(--acc); color: var(--accfg); border: none; border-radius: 15px; padding: 15px; font-size: 20px; font-weight: 700; cursor: pointer; }
.pc-cont:active:not(:disabled) { transform: scale(.97); }
.pc-cont:disabled { opacity: .45; cursor: default; }
`;
