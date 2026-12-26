import { getAudioUrl, type ApiPhrase } from "./api/client";

// Normalized shape the overlay actually renders — trimmed to just what's
// used. Unlike the mobile app's DeckPhrase, this extension has no slow-audio
// playback, translation-audio, or offline resolution, so those fields don't
// belong here. `tags` is kept: mcq.ts uses it to prefer similar distractors.
export interface DeckPhrase {
  id: string;
  en: string; // English translation — the hero line
  native: string; // native-script text
  ro: string; // romanization (shown when present)
  languageName: string;
  normalUrl: string; // audio URL, always streamed from S3
  tags: string[];
}

export function toDeckPhrase(p: ApiPhrase): DeckPhrase {
  return {
    id: p.phraseId,
    en: p.translation?.trim() || p.text,
    native: p.text,
    ro: p.transcription?.trim() || "",
    languageName: p.languageName,
    normalUrl: getAudioUrl(p.normalS3Key),
    tags: p.tags ?? [],
  };
}

// Narrows each language to its ticked tags. Ticked tags that no phrase in
// that language has any more are ignored: the popup can't show them, so they
// must not filter anything.
export function applyTagFilter(
  phrases: DeckPhrase[],
  selectedTags: Record<string, string[]>,
): DeckPhrase[] {
  const active: Record<string, string[]> = {};
  for (const [language, tags] of Object.entries(selectedTags)) {
    active[language] = tags.filter((tag) =>
      phrases.some((p) => p.languageName === language && p.tags.includes(tag)),
    );
  }
  return phrases.filter((p) => {
    const tags = active[p.languageName] ?? [];
    return tags.length === 0 || p.tags.some((tag) => tags.includes(tag));
  });
}
