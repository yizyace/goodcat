import { describe, expect, it } from "vitest";
import { RandomHeroUndo } from "../src/randomHeroUndo";

describe("RandomHeroUndo", () => {
  it("restores the highlight saved before the first of repeated rolls", () => {
    const undo = new RandomHeroUndo();
    expect(undo.roll(0, 2)).toBe(2);
    expect(undo.roll(0, 4)).toBe(2);
    expect(undo.roll(0, 1)).toBe(2);
    expect(undo.undo(0)).toBe(2);
    expect(undo.undo(0)).toBeNull();
  });
  it("keeps player undo independent and clears it when switching players", () => {
    const undo = new RandomHeroUndo();
    undo.roll(0, 3);
    expect(undo.undo(1)).toBeNull();
    expect(undo.roll(1, 4)).toBe(4);
    expect(undo.undo(1)).toBe(4);
    expect(undo.undo(0)).toBeNull();
  });
  it("clears the saved undo on picker reset", () => {
    const undo = new RandomHeroUndo();
    undo.roll(0, 3);
    undo.clear();
    expect(undo.undo(0)).toBeNull();
    expect(undo.roll(0, 1)).toBe(1);
    expect(undo.undo(0)).toBe(1);
  });
});
