import { describe, expect, it } from "vitest";
import { KITTEN_NAMES, KITTEN_NAME_RADIUS, isKittenNameVisible } from "../src/extras/kittenNames";

const EXPECTED_NAMES = ["Captain Crumb", "Noodlebug", "Tuppence", "Doorbell", "Kazoo", "Mothball"];

describe("kitten names", () => {
  it("has the six planned names in roster order", () => {
    expect(KITTEN_NAMES).toEqual(EXPECTED_NAMES);
  });

  it.each(EXPECTED_NAMES.map((name, slot) => [slot, name] as const))("slot %i is %s", (slot, name) => {
    expect(KITTEN_NAMES[slot]).toBe(name);
  });

  it("gives every kitten a different, non-empty name", () => {
    expect(new Set(KITTEN_NAMES).size).toBe(6);
    for (const name of KITTEN_NAMES) expect(name.trim()).not.toBe("");
  });
});

describe("kitten name proximity", () => {
  const kitten = { x: 0, y: 0 };

  it("uses a 150 px radius", () => {
    expect(KITTEN_NAME_RADIUS).toBe(150);
  });

  it.each([
    ["on the kitten", 0, 0, true],
    ["just inside", 149.99, 0, true],
    ["at the radius", 150, 0, true],
    ["just beyond", 150.01, 0, false],
    ["far away", 800, 600, false],
    ["left, at the radius", -150, 0, true],
    ["above, at the radius", 0, -150, true],
    ["below, just beyond", 0, 150.01, false],
    ["diagonal, at the radius", 90, 120, true],
    ["diagonal, negative, at the radius", -90, -120, true],
    ["diagonal, just beyond", 90, 120.01, false],
    ["within 150 px on each axis but not by distance", 107, 107, false],
  ])("hero %s", (_label, x, y, visible) => {
    expect(isKittenNameVisible(kitten, [{ x, y }])).toBe(visible);
  });

  it("measures from the kitten's position, not the origin", () => {
    const away = { x: 500, y: 300 };
    expect(isKittenNameVisible(away, [{ x: 590, y: 420 }])).toBe(true);
    expect(isKittenNameVisible(away, [{ x: 0, y: 0 }])).toBe(false);
  });

  it("is hidden when there are no heroes", () => {
    expect(isKittenNameVisible(kitten, [])).toBe(false);
  });

  it("is visible when either of two heroes is in range", () => {
    const near = { x: 20, y: 0 };
    const far = { x: 500, y: 0 };
    expect(isKittenNameVisible(kitten, [near, far])).toBe(true);
    expect(isKittenNameVisible(kitten, [far, near])).toBe(true);
    expect(isKittenNameVisible(kitten, [far, { x: 0, y: 500 }])).toBe(false);
  });

  it("follows the hero approaching and leaving", () => {
    const hero = { x: 300, y: 0 };
    expect(isKittenNameVisible(kitten, [hero])).toBe(false);
    hero.x = 100;
    expect(isKittenNameVisible(kitten, [hero])).toBe(true);
    hero.x = 300;
    expect(isKittenNameVisible(kitten, [hero])).toBe(false);
  });

  it("does not change the kitten or the heroes", () => {
    const k = Object.freeze({ x: 10, y: 20, saved: false, held: false });
    const heroes = Object.freeze([Object.freeze({ x: 30, y: 40 }), Object.freeze({ x: 900, y: 900 })]);
    expect(() => isKittenNameVisible(k, heroes)).not.toThrow();
    expect(k).toEqual({ x: 10, y: 20, saved: false, held: false });
    expect(heroes).toEqual([{ x: 30, y: 40 }, { x: 900, y: 900 }]);
  });
});
