import { useMemo, useRef, useState, type CSSProperties } from "react";
import type { DeckPhrase } from "../phrases";
import { paletteFor, type Palette } from "../theme";
import { sampleChoices } from "./mcq";

type Stage = "prompt" | "choices" | "answered";

interface OverlayProps {
  phrases: DeckPhrase[];
  onContinue: () => void;
}

function pickRandomPhrase(pool: DeckPhrase[], excludeId?: string): DeckPhrase {
  const candidates = excludeId ? pool.filter((p) => p.id !== excludeId) : pool;
  const source = candidates.length > 0 ? candidates : pool;
  return source[Math.floor(Math.random() * source.length)];
}

export function Overlay({ phrases, onContinue }: OverlayProps) {
  const [stage, setStage] = useState<Stage>("prompt");
  const [picked, setPicked] = useState<DeckPhrase | null>(null);
  const [wrongIds, setWrongIds] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState(() => pickRandomPhrase(phrases));
  // Missing on the first phrase costs a second, different phrase — has to be
  // gotten right too — before "Continue watching" unlocks.
  const [onBonusRound, setOnBonusRound] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  const isDark = useMemo(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
    [],
  );
  const palette = paletteFor(isDark ? "dark" : "light");

  const choices = useMemo(() => sampleChoices(target, phrases), [target, phrases]);

  const pick = (choice: DeckPhrase) => {
    if (choice.id !== target.id) {
      setWrongIds((prev) => new Set(prev).add(choice.id));
      return;
    }

    if (wrongIds.size > 0 && !onBonusRound) {
      setTarget(pickRandomPhrase(phrases, target.id));
      setWrongIds(new Set());
      setOnBonusRound(true);
      setStage("prompt");
      return;
    }

    setPicked(choice);
    setStage("answered");
    const audio = audioRef.current;
    if (audio) {
      audio.src = choice.normalUrl;
      void audio.play().catch(() => {});
    }
  };

  const replay = () => {
    void audioRef.current?.play().catch(() => {});
  };

  return (
    <div style={styles.backdrop}>
      <div style={styles.card(palette)}>
        {stage === "prompt" && (
          <>
            <span style={styles.languageBadge(palette)}>{target.languageName}</span>
            <p style={styles.label(palette)}>How do you say...</p>
            <h2 style={styles.hero(palette)}>{target.en}</h2>
            <button
              style={styles.pillPrimary(palette.accent)}
              onClick={() => setStage("choices")}
            >
              REVEAL
            </button>
          </>
        )}

        {stage === "choices" && (
          <>
            <span style={styles.languageBadge(palette)}>{target.languageName}</span>
            <p style={styles.label(palette)}>{target.en}</p>
            <div style={styles.choiceGrid}>
              {choices.map((choice) => {
                const isWrong = wrongIds.has(choice.id);
                return (
                  <button
                    key={choice.id}
                    style={styles.choiceButton(palette, isWrong)}
                    disabled={isWrong}
                    onClick={() => pick(choice)}
                  >
                    <span style={styles.choiceNative}>{choice.native}</span>
                    {choice.ro && (
                      <span style={styles.choiceRomanization(palette)}>{choice.ro}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {stage === "answered" && picked && (
          <>
            <span style={styles.languageBadge(palette)}>{target.languageName}</span>
            <p style={styles.label(palette)}>{target.en}</p>
            <h2 style={styles.hero(palette)}>{picked.native}</h2>
            {picked.ro && <p style={styles.romanization(palette)}>{picked.ro}</p>}
            <button style={styles.pillSecondary(palette)} onClick={replay}>
              ▶ Play again
            </button>
            <button
              style={styles.pillPrimary(palette.green)}
              onClick={onContinue}
            >
              CONTINUE WATCHING
            </button>
          </>
        )}

        <audio ref={audioRef} />
      </div>
    </div>
  );
}

const styles = {
  backdrop: {
    position: "fixed",
    inset: 0,
    background: "rgba(0, 0, 0, 0.75)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2147483647,
    fontFamily: "system-ui, sans-serif",
  } satisfies CSSProperties,

  card: (palette: Palette): CSSProperties => ({
    width: 360,
    minHeight: 320,
    boxSizing: "border-box",
    background: palette.surface,
    color: palette.fg,
    border: `3px solid ${palette.accent}`,
    borderRadius: 28,
    padding: 28,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    textAlign: "center",
  }),

  languageBadge: (palette: Palette): CSSProperties => ({
    padding: "4px 14px",
    borderRadius: 999,
    border: `1px solid ${palette.amber}`,
    color: palette.amber,
    fontSize: 13,
    fontWeight: 600,
  }),

  label: (palette: Palette): CSSProperties => ({
    color: palette.muted,
    fontSize: 14,
    margin: 0,
  }),

  hero: (palette: Palette): CSSProperties => ({
    fontSize: 28,
    margin: 0,
    color: palette.fg,
  }),

  romanization: (palette: Palette): CSSProperties => ({
    color: palette.muted2,
    fontSize: 16,
    margin: 0,
  }),

  choiceGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 12,
    width: "100%",
  } satisfies CSSProperties,

  choiceButton: (palette: Palette, isWrong: boolean): CSSProperties => ({
    padding: "12px 16px",
    borderRadius: 16,
    border: `2px solid ${isWrong ? "#dc2626" : palette.line}`,
    background: isWrong ? "#dc262622" : palette.bg,
    color: isWrong ? "#dc2626" : palette.fg,
    fontSize: 15,
    cursor: isWrong ? "default" : "pointer",
    opacity: isWrong ? 0.6 : 1,
    display: "flex",
    flexDirection: "column",
    gap: 4,
  }),

  choiceNative: {
    fontSize: 15,
  } satisfies CSSProperties,

  choiceRomanization: (palette: Palette): CSSProperties => ({
    fontSize: 12,
    color: palette.muted2,
  }),

  pillPrimary: (color: string): CSSProperties => ({
    padding: "14px 32px",
    borderRadius: 999,
    border: "none",
    background: color,
    color: "#ffffff",
    fontSize: 16,
    fontWeight: 700,
    cursor: "pointer",
  }),

  pillSecondary: (palette: Palette): CSSProperties => ({
    padding: "10px 24px",
    borderRadius: 999,
    border: `2px solid ${palette.accent}`,
    background: "transparent",
    color: palette.accent,
    fontSize: 14,
    cursor: "pointer",
  }),
};
