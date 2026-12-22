import { expect, it, vi } from "vitest";
import { bindScoreReset, resolveScoreSize, initialScoreSize, nextScoreSize, scoreView, type ScoreKey } from "../src/scoreSize";

const press: ScoreKey = {
  key: "g", activePlay: true, editing: false, repeat: false,
  ctrlKey: false, altKey: false, metaKey: false, shiftKey: false,
};

it("starts normal and switches once per fresh press without changing points", () => {
  expect(initialScoreSize).toBe("normal");
  const points = 315000;
  const text = points.toLocaleString();
  expect(scoreView(points, initialScoreSize)).toEqual({ text, large: false });
  let size = nextScoreSize(initialScoreSize, press);
  expect(scoreView(points, size)).toEqual({ text, large: true });
  for (let i = 0; i < 3; i++) {
    size = nextScoreSize(size, { ...press, repeat: true });
    expect(size).toBe("large");
  }
  // After release the browser sends a fresh, non-repeating keydown.
  size = nextScoreSize(size, { ...press, key: "G" });
  expect(scoreView(points, size)).toEqual({ text, large: false });
});

it.each(["normal", "large"] as const)("renders awards and resets in %s mode", size => {
  for (const points of [5000, 5100, 315000, 0]) {
    expect(scoreView(points, size)).toEqual({ text: points.toLocaleString(), large: size === "large" });
  }
});

it.each([{ activePlay: false }, { editing: true }, { key: "h" }, { ctrlKey: true },
  { altKey: true }, { metaKey: true }, { shiftKey: true }, { repeat: true }])(
  "ignores %o", flags => {
    for (const size of ["normal", "large"] as const) {
      expect(nextScoreSize(size, { ...press, ...flags })).toBe(size);
    }
  });

it("tracks width in both directions unless explicitly pinned", () => {
  const widths = [1280, 701, 700, 390, 320, 844, 390, 1280];
  expect(widths.map(width => resolveScoreSize(null, width))).toEqual([
    "normal", "normal", "large", "large", "large", "normal", "large", "normal",
  ]);
  for (const size of ["normal", "large"] as const) {
    for (const width of widths) expect(resolveScoreSize(size, width)).toBe(size);
  }
});

it.each([
  { activation: "pointer", detail: 1, blurs: 1 },
  { activation: "keyboard", detail: 0, blurs: 0 },
])("releases Enter and Space to the game only after a pointer reset ($activation)", ({ detail, blurs }) => {
  const resetScore = Object.assign(new EventTarget(), { blur: vi.fn() });
  const reset = vi.fn();
  bindScoreReset(resetScore, reset);
  resetScore.dispatchEvent(Object.assign(new Event("click"), { detail }));
  expect(reset).toHaveBeenCalledOnce();
  expect(resetScore.blur).toHaveBeenCalledTimes(blurs);
});
