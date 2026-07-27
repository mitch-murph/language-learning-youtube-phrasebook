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
