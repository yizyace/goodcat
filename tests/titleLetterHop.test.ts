import { describe, expect, it } from "vitest";
import {
  TITLE_LETTER_HOP_CYCLE_MS as CYCLE,
  TITLE_LETTER_HOP_DURATION_MS as DURATION,
  TITLE_LETTER_HOP_HEIGHT as HEIGHT,
  TITLE_LETTER_HOP_STAGGER_MS as STAGGER,
  getTitleLetterBaselines,
  getTitleLetterHopOffset,
} from "../src/extras/titleLetterHop";

const TITLES = ["SUPER KITTIES", "Kitty Rescue!"];
const PEAK = DURATION / 2;

describe("title letter hop values", () => {
  it("uses the planned timing and height", () => {
    expect([STAGGER, DURATION, HEIGHT, CYCLE]).toEqual([90, 360, 8, 2500]);
  });

  it("rises along one sine arch from the baseline and back", () => {
    expect(getTitleLetterHopOffset(0, 0, "full")).toBeCloseTo(0);
    expect(getTitleLetterHopOffset(DURATION / 4, 0, "full")).toBeCloseTo(-HEIGHT * Math.SQRT1_2);
    expect(getTitleLetterHopOffset(PEAK, 0, "full")).toBeCloseTo(-HEIGHT);
    expect(getTitleLetterHopOffset((DURATION * 3) / 4, 0, "full")).toBeCloseTo(-HEIGHT * Math.SQRT1_2);
    expect(getTitleLetterHopOffset(DURATION, 0, "full")).toBeCloseTo(0);
    expect(getTitleLetterHopOffset(DURATION + 1, 0, "full")).toBeCloseTo(0);
  });

  it("starts each letter one stagger after the one before", () => {
    for (let i = 0; i < 13; i++) {
      expect(getTitleLetterHopOffset(i * STAGGER, i, "full")).toBeCloseTo(0);
      expect(getTitleLetterHopOffset(i * STAGGER + 1, i, "full")).toBeLessThan(0);
      expect(getTitleLetterHopOffset(i * STAGGER + PEAK, i, "full")).toBeCloseTo(-HEIGHT);
    }
    expect(getTitleLetterHopOffset(STAGGER - 1, 1, "full")).toBeCloseTo(0);
  });

  it("repeats every cycle", () => {
    for (const cycle of [1, 2, 40]) {
      for (const [time, index] of [[PEAK, 0], [100, 0], [3 * STAGGER + 100, 3], [900, 2]]) {
        expect(getTitleLetterHopOffset(cycle * CYCLE + time, index, "full"))
          .toBeCloseTo(getTitleLetterHopOffset(time, index, "full"));
      }
    }
  });

  it.each(TITLES)("rests all of %s before the sequence starts again", title => {
    const lastEnd = (title.length - 1) * STAGGER + DURATION;
    expect(lastEnd).toBeLessThan(CYCLE);
    expect(CYCLE - lastEnd).toBeGreaterThanOrEqual(900);
    for (const time of [lastEnd, (lastEnd + CYCLE) / 2, CYCLE]) {
      for (const y of getTitleLetterBaselines(title, 100, time, "full")) expect(y).toBeCloseTo(100);
    }
    expect(getTitleLetterHopOffset(CYCLE + PEAK, 0, "full")).toBeCloseTo(-HEIGHT);
  });

  it.each(TITLES)("never moves a letter of %s below its baseline or above the hop height", title => {
    for (let time = 0; time <= 2 * CYCLE; time += 15) {
      for (const y of getTitleLetterBaselines(title, 150, time, "full")) {
        expect(y).toBeLessThanOrEqual(150 + 1e-9);
        expect(y).toBeGreaterThanOrEqual(150 - HEIGHT - 1e-9);
      }
    }
  });

  it.each([
    [NaN, 0], [Infinity, 0], [-Infinity, 0], [-1, 0], [-CYCLE + PEAK, 0],
    [PEAK, -1], [PEAK, 0.5], [PEAK, NaN], [PEAK, Infinity],
  ])("returns no offset for elapsed %s, letter %s", (time, index) => {
    expect(getTitleLetterHopOffset(time, index, "full")).toBeCloseTo(0);
  });
});

describe("title letter baselines", () => {
  it("returns one baseline per letter at its own hop offset", () => {
    const time = STAGGER + PEAK;
    const ys = getTitleLetterBaselines("CAT", 100, time, "full");
    expect(ys).toHaveLength(3);
    ys.forEach((y, i) => expect(y).toBeCloseTo(100 + getTitleLetterHopOffset(time, i, "full")));
    expect(ys[1]).toBeCloseTo(100 - HEIGHT);
  });

  it("lets a space keep its place in the sequence", () => {
    const ys = getTitleLetterBaselines("A B", 100, 2 * STAGGER + PEAK, "full");
    expect(ys).toHaveLength(3);
    expect(ys[2]).toBeCloseTo(100 - HEIGHT);
  });

  it("counts a surrogate pair as one letter", () => {
    const ys = getTitleLetterBaselines("A🐱B", 100, 2 * STAGGER + PEAK, "full");
    expect(ys).toHaveLength(3);
    expect(ys[2]).toBeCloseTo(100 - HEIGHT);
  });

  it("returns nothing for empty text", () => {
    expect(getTitleLetterBaselines("", 100, PEAK, "full")).toEqual([]);
  });
});

describe("reduced motion", () => {
  it.each(TITLES)("keeps every letter of %s exactly on its baseline", title => {
    for (let time = 0; time <= 2 * CYCLE; time += 45) {
      expect(getTitleLetterBaselines(title, 100, time, "reduce"))
        .toEqual(Array.from(title, () => 100));
    }
  });

  it("applies as soon as the preference changes", () => {
    expect(getTitleLetterHopOffset(PEAK, 0, "full")).toBeCloseTo(-HEIGHT);
    expect(getTitleLetterHopOffset(PEAK, 0, "reduce")).toBe(0);
    expect(getTitleLetterHopOffset(PEAK, 0, "full")).toBeCloseTo(-HEIGHT);
  });
});
