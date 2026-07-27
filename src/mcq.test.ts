import { describe, expect, it } from "vitest";
import type { DeckPhrase } from "./phrases";
import { sampleChoices } from "./overlay/mcq";

function phrase(overrides: Pick<DeckPhrase, "id" | "en" | "native" | "languageName">): DeckPhrase {
  return {
    ro: "",
    normalUrl: `https://example.com/${overrides.id}.mp3`,
    ...overrides,
  };
}

function seededRng(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}

describe("sampleChoices", () => {
  const target = phrase({ id: "1", en: "hello", native: "hola", languageName: "Spanish" });

  it("returns exactly 4 options including the target exactly once", () => {
    const pool: DeckPhrase[] = [
      target,
      phrase({ id: "2", en: "bye", native: "adios", languageName: "Spanish" }),
      phrase({ id: "3", en: "yes", native: "si", languageName: "Spanish" }),
      phrase({ id: "4", en: "no", native: "no", languageName: "Spanish" }),
      phrase({ id: "5", en: "please", native: "por favor", languageName: "Spanish" }),
    ];

    const choices = sampleChoices(target, pool, seededRng(1));
    expect(choices).toHaveLength(4);
    expect(choices.filter((c) => c.id === target.id)).toHaveLength(1);
  });

  it("has no duplicate options", () => {
    const pool: DeckPhrase[] = [
      target,
      phrase({ id: "2", en: "bye", native: "adios", languageName: "Spanish" }),
      phrase({ id: "3", en: "yes", native: "si", languageName: "Spanish" }),
      phrase({ id: "4", en: "no", native: "no", languageName: "Spanish" }),
      phrase({ id: "5", en: "please", native: "por favor", languageName: "Spanish" }),
    ];

    const choices = sampleChoices(target, pool, seededRng(7));
    const ids = choices.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("never mixes languages, even if that means fewer than 4 options", () => {
    const pool: DeckPhrase[] = [
      target,
      phrase({ id: "2", en: "bye", native: "adios", languageName: "Spanish" }),
      phrase({ id: "3", en: "cat", native: "kot", languageName: "Polish" }),
      phrase({ id: "4", en: "dog", native: "pies", languageName: "Polish" }),
    ];

    const choices = sampleChoices(target, pool, seededRng(2));
    expect(choices).toHaveLength(2); // target + the one other Spanish phrase
    expect(choices.every((c) => c.languageName === "Spanish")).toBe(true);
  });

  it("is deterministic given the same injected RNG seed", () => {
    const pool: DeckPhrase[] = [
      target,
      phrase({ id: "2", en: "bye", native: "adios", languageName: "Spanish" }),
      phrase({ id: "3", en: "yes", native: "si", languageName: "Spanish" }),
      phrase({ id: "4", en: "no", native: "no", languageName: "Spanish" }),
      phrase({ id: "5", en: "please", native: "por favor", languageName: "Spanish" }),
    ];

    const first = sampleChoices(target, pool, seededRng(42));
    const second = sampleChoices(target, pool, seededRng(42));
    expect(first).toEqual(second);
  });
});
