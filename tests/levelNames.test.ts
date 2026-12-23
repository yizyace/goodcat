import { describe, expect, it } from "vitest";
import { LEVEL_NAMES, formatLevelBanner, getLevelName } from "../src/extras/levelNames";

const NAMES = [
  "Pancake Morning",
  "Tiptoe Night",
  "Washing Line Street",
  "Owl Hour",
  "Ice Cream Weather",
  "Moonbeam Alley",
  "The Long Way Home",
];
const UNSUPPORTED = [-1, 0, 8, 100, 1.5, 6.999, NaN, Infinity];

describe("level names", () => {
  it("lists the seven names in level order, all distinct", () => {
    expect(LEVEL_NAMES).toEqual(NAMES);
    expect(new Set(LEVEL_NAMES).size).toBe(7);
  });

  it.each(NAMES.map((name, i) => [i + 1, name] as const))("level %i is %s", (level, name) => {
    expect(getLevelName(level)).toBe(name);
  });

  it.each(UNSUPPORTED)("has no name for %s", (level) => {
    expect(getLevelName(level)).toBeUndefined();
  });
});

describe("level banner text", () => {
  // Even-numbered levels are night, as in the game's level progression.
  it.each([
    [1, false, "LEVEL 1 — Pancake Morning"],
    [2, true, "LEVEL 2 — Tiptoe Night — NIGHT"],
    [3, false, "LEVEL 3 — Washing Line Street"],
    [4, true, "LEVEL 4 — Owl Hour — NIGHT"],
    [5, false, "LEVEL 5 — Ice Cream Weather"],
    [6, true, "LEVEL 6 — Moonbeam Alley — NIGHT"],
    [7, false, "LEVEL 7 — The Long Way Home"],
  ])("formats level %i (night: %s)", (level, isNight, text) => {
    expect(formatLevelBanner(level, isNight)).toBe(text);
  });

  it("takes the night suffix from the argument, not the level number", () => {
    expect(formatLevelBanner(1, true)).toBe("LEVEL 1 — Pancake Morning — NIGHT");
    expect(formatLevelBanner(2, false)).toBe("LEVEL 2 — Tiptoe Night");
  });

  it("falls back to the number alone for unsupported levels", () => {
    expect(formatLevelBanner(8, false)).toBe("LEVEL 8");
    expect(formatLevelBanner(0, true)).toBe("LEVEL 0 — NIGHT");
    expect(formatLevelBanner(1.5, false)).toBe("LEVEL 1.5");
  });
});
