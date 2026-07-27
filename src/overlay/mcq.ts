import type { DeckPhrase } from "../phrases";

/**
 * Pick up to 4 MCQ options for `target`: distractors always come from the
 * same language as the target (never mixed languages — that trivializes the
 * question), so the result can be fewer than 4 if the library doesn't have
 * 3 other phrases in that language yet. Target's position is randomized.
 * `rng` is injectable for deterministic tests.
 */
export function sampleChoices(
  target: DeckPhrase,
  pool: DeckPhrase[],
  rng: () => number = Math.random,
): DeckPhrase[] {
  const sameLanguage = pool.filter(
    (p) => p.languageName === target.languageName && p.id !== target.id,
  );

  const shuffled = [...sameLanguage].sort(() => rng() - 0.5);
  const distractors = shuffled.slice(0, 3);

  return [target, ...distractors].sort(() => rng() - 0.5);
}
