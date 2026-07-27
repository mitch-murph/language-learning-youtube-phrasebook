import type { DeckPhrase } from "../phrases";

function shareTag(a: string[], b: string[]): boolean {
  return a.some((tag) => b.includes(tag));
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  return [...items].sort(() => rng() - 0.5);
}

/**
 * Pick up to 4 MCQ options for `target`: distractors always come from the
 * same language as the target (never mixed languages — that trivializes the
 * question), preferring phrases that share a tag with the target (more
 * similar, harder to tell apart) before falling back to any same-language
 * phrase. Result can be fewer than 4 if the library doesn't have 3 other
 * phrases in that language yet. Target's position is randomized. `rng` is
 * injectable for deterministic tests.
 */
export function sampleChoices(
  target: DeckPhrase,
  pool: DeckPhrase[],
  rng: () => number = Math.random,
): DeckPhrase[] {
  const sameLanguage = pool.filter(
    (p) => p.languageName === target.languageName && p.id !== target.id,
  );

  const tagMatches = sameLanguage.filter((p) => shareTag(p.tags, target.tags));
  const others = sameLanguage.filter((p) => !shareTag(p.tags, target.tags));

  const distractors = [...shuffle(tagMatches, rng), ...shuffle(others, rng)].slice(0, 3);

  return [target, ...distractors].sort(() => rng() - 0.5);
}
