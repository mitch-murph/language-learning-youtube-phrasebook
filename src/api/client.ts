import { sha256 } from "js-sha256";

// Ported from language-learning-mobile-phrasebook/src/api.js. The HMAC secret
// ships in the bundle — inherent to this design, same as the web/mobile clients.
const LAMBDA_URL = (import.meta.env.VITE_LAMBDA_URL ?? "").replace(/\/$/, "");
const AUDIO_BASE_URL = (import.meta.env.VITE_AUDIO_BASE_URL ?? "").replace(/\/$/, "");
const HMAC_SECRET = import.meta.env.VITE_HMAC_SECRET ?? "";

// HMAC-SHA256(secret, floor(Date.now() / 30000)), hex-encoded, matching the
// Lambda exactly. The server accepts the current and previous 30s window.
function generateToken(): string {
  const window = Math.floor(Date.now() / 30000);
  return sha256.hmac(HMAC_SECRET, String(window));
}

/** Resolve an S3 key to a fully-qualified audio URL — always streamed, no offline layer. */
export function getAudioUrl(s3Key: string): string {
  return `${AUDIO_BASE_URL}/${s3Key}`;
}

// Only the fields this extension actually reads — the real API response has
// more (languageCode, nonLatin, slowS3Key, translationS3Key), unused here.
export interface ApiPhrase {
  phraseId: string;
  text: string;
  translation?: string;
  transcription?: string;
  languageName: string;
  normalS3Key: string;
  tags?: string[];
  hide?: boolean;
  createdAt: string;
}

/**
 * Fetch every saved phrase (oldest first). Read-only.
 *
 * `namespace` selects a private library (sent as the `x-namespace` header, in
 * sync with the web/mobile apps). Omit for the shared default library.
 */
export async function listPhrases(namespace?: string | null): Promise<ApiPhrase[]> {
  const headers: Record<string, string> = { "x-app-token": generateToken() };
  if (namespace) headers["x-namespace"] = namespace;

  const res = await fetch(`${LAMBDA_URL}/phrases`, { headers });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error((body && body.error) || `HTTP ${res.status}`);
  }
  const { phrases } = (await res.json()) as { phrases: ApiPhrase[] };
  return phrases.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
