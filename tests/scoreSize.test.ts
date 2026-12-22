import { expect, it } from "vitest";
import { resolveScoreSize, nextScoreSize, type ScoreSizeInput } from "../src/scoreSize";

const press: ScoreSizeInput = {
  key: "l", repeat: false, ctrlKey: false, metaKey: false, altKey: false,
  shiftKey: false, activePlay: true, editing: false, held: false,
};

it("switches in both directions on plain L", () => {
  expect(nextScoreSize("normal", press)).toBe("large");
  expect(nextScoreSize("large", { ...press, key: "L" })).toBe("normal");
});

it.each([
  { key: "p" }, { repeat: true }, { held: true }, { ctrlKey: true },
  { metaKey: true }, { altKey: true }, { shiftKey: true },
  { activePlay: false }, { editing: true },
])("ignores %o", change => {
  for (const size of ["normal", "large"] as const) {
    expect(nextScoreSize(size, { ...press, ...change })).toBe(size);
  }
});

it("uses the inclusive narrow breakpoint only in auto mode", () => {
  expect(resolveScoreSize(null, 700)).toBe("large");
  expect(resolveScoreSize(null, 701)).toBe("normal");
  expect(resolveScoreSize("normal", 320)).toBe("normal");
  expect(resolveScoreSize("large", 1280)).toBe("large");
});
