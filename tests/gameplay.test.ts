import { describe, expect, it } from "vitest";
import {
  ARROW_CONTROLS,
  CHARACTERS,
  GAMEPLAY_TIMING,
  MOONLIGHT_RESCUE_RADIUS,
  WASD_CONTROLS,
  activatePower,
  expireMoonlightPower,
  rescueKittensInRadius,
  selectCharacter,
  type MoonlightKitten,
} from "../src/gameplay";

// ASSUMPTIONS about parts of the interface that were only described in prose:
// Interface per developer: selectCharacter(mode, player 1|2, index, picked: Character[]),
// activatePower(id, now, kittens, origin). Luna's id is "luna".
const EXISTING_IDS = ["sparks", "ginny", "buddy", "bitsy"];

function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const f = h.length === 3 ? h.replace(/./g, (c) => c + c) : h;
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)) as [number, number, number];
}
const kit = (x: number, y: number): MoonlightKitten =>
  ({ x, y, saved: false }) as MoonlightKitten;

describe("roster", () => {
  it("has five characters, Luna fifth, existing four unchanged in order", () => {
    expect(CHARACTERS).toHaveLength(5);
    expect(CHARACTERS.slice(0, 4).map((c) => c.id)).toEqual(EXISTING_IDS);
    expect(CHARACTERS[4].id).toBe("luna");
    expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(5);
    expect(new Set(CHARACTERS.map((c) => c.name)).size).toBe(5);
  });

  it("keeps the existing characters' colors", () => {
    const byId = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));
    expect(byId.sparks).toMatchObject({ fur: "#ffe066", suit: "#7e57c2" });
    expect(byId.ginny).toMatchObject({ fur: "#ffb066", suit: "#ec407a" });
    expect(byId.buddy).toMatchObject({ fur: "#ffe0b3", suit: "#ff7043" });
    expect(byId.bitsy).toMatchObject({ fur: "#ffffff", suit: "#26c6da" });
  });

  it("Luna is gray with a deep blue suit and silver accents", () => {
    const luna = CHARACTERS[4];
    const [fr, fg, fb] = rgb(luna.fur);
    expect(Math.max(fr, fg, fb) - Math.min(fr, fg, fb)).toBeLessThanOrEqual(24);
    expect(fr).toBeGreaterThan(80);
    expect(fr).toBeLessThan(215);

    const [sr, sg, sb] = rgb(luna.suit);
    expect(sb).toBeGreaterThan(sr + 40);
    expect(sb).toBeGreaterThan(sg + 20);
    expect(sb).toBeLessThan(180); // deep, not light
    expect(sr).toBeLessThan(80);

    const isSilver = (hex: string) => {
      const [r, g, b] = rgb(hex);
      return Math.max(r, g, b) - Math.min(r, g, b) <= 30 && r >= 170;
    };
    const accents = [luna.mask, luna.emblem, luna.cape].filter(isSilver);
    expect(accents.length).toBeGreaterThanOrEqual(1);
  });
});

describe("moonlight rescue radius", () => {
  const R = MOONLIGHT_RESCUE_RADIUS;
  const origin = { x: 500, y: 400 };

  it("is a single positive finite radius", () => {
    expect(Number.isFinite(R)).toBe(true);
    expect(R).toBeGreaterThan(0);
  });

  it("rescues only kittens within the radius and marks them saved", () => {
    const inside = kit(origin.x + R - 1, origin.y);
    const edge = kit(origin.x, origin.y + R);
    const outside = kit(origin.x + R + 1, origin.y);
    const far = kit(origin.x - 5000, origin.y);
    const diagonalOut = kit(origin.x + R * 0.8, origin.y + R * 0.8); // ~1.13R
    const result = rescueKittensInRadius(origin, [inside, edge, outside, far, diagonalOut], R);
    expect(result).toContain(inside);
    expect(result).not.toContain(outside);
    expect(result).not.toContain(far);
    expect(result).not.toContain(diagonalOut);
    expect(inside.saved).toBe(true);
    expect(outside.saved).toBe(false);
    expect(far.saved).toBe(false);
    expect(diagonalOut.saved).toBe(false);
    // boundary is consistent between returned set and saved flag
    expect(result.includes(edge)).toBe(edge.saved);
  });

  it("does not return already-saved kittens as newly rescued", () => {
    const done = { ...kit(origin.x, origin.y), saved: true } as MoonlightKitten;
    expect(rescueKittensInRadius(origin, [done], R)).not.toContain(done);
  });

  it("rescues nothing from an empty list or when none are near", () => {
    expect(rescueKittensInRadius(origin, [], R)).toEqual([]);
    expect(rescueKittensInRadius(origin, [kit(9999, 9999)], R)).toEqual([]);
  });

  it("is deterministic", () => {
    const mk = () => [kit(500, 400), kit(500 + R * 2, 400)];
    const a = rescueKittensInRadius(origin, mk(), R).length;
    const b = rescueKittensInRadius(origin, mk(), R).length;
    expect(a).toBe(b);
  });
});

describe("power activation", () => {
  const now = 12_345;
  const ORIGIN = { x: 0, y: 0 };

  it("Luna activates the moonlight pulse immediately", () => {
    const res = activatePower("luna", now, [kit(0, 0), kit(100, 100)], ORIGIN);
    expect(res.kind).toBe("moonlight");
    expect(res.endsAt).toBeGreaterThanOrEqual(now);
    expect(Array.isArray(res.rescued)).toBe(true);
  });

  it("Luna's activation immediately rescues only kittens within the fixed radius", () => {
    const R = MOONLIGHT_RESCUE_RADIUS;
    const near = kit(R - 1, 0);
    const farK = kit(R + 1, 0);
    const res = activatePower("luna", now, [near, farK], ORIGIN);
    expect(res.rescued).toEqual([near]);
    expect(near.saved).toBe(true);
    expect(farK.saved).toBe(false);
  });

  it("runtime expiry keeps Luna unavailable before 8 seconds and releases her at 8 seconds", () => {
    const activation = activatePower("luna", now, [], ORIGIN);
    expect(expireMoonlightPower({ kind: "moonlight", endsAt: activation.endsAt }, now + 7_999)).toBe(false);
    expect(expireMoonlightPower({ kind: "moonlight", endsAt: activation.endsAt }, now + 8_000)).toBe(true);
    // The gameplay update loop uses this predicate before endPower clears activePower,
    // which makes the hero eligible for the next orb pickup.
  });

  it("activation radius is fixed regardless of time", () => {
    const k = kit(MOONLIGHT_RESCUE_RADIUS + 1, 0);
    activatePower("luna", 0, [k], ORIGIN);
    activatePower("luna", 9_999_999, [k], ORIGIN);
    expect(k.saved).toBe(false);
  });

  it.each(EXISTING_IDS)("%s keeps its existing power and rescues nothing", (id) => {
    const k = kit(0, 0);
    const res = activatePower(id, now, [k], ORIGIN);
    expect(res.kind).toBe("existing");
    expect(res.rescued).toEqual([]);
    expect(k.saved).toBe(false);
    expect(res.endsAt).toBeGreaterThan(now);
  });

  it("existing power durations are unchanged", () => {
    expect(activatePower("bitsy", now, [], ORIGIN).endsAt - now).toBe(8_000);
    expect(activatePower("buddy", now, [], ORIGIN).endsAt - now).toBe(10_000);
    expect(activatePower("sparks", now, [], ORIGIN).endsAt - now).toBe(20_000);
    expect(activatePower("ginny", now, [], ORIGIN).endsAt - now).toBe(1500 * 6 + 200);
  });
});

describe("timing and controls are preserved", () => {
  it("keeps baseline timing values", () => {
    expect(GAMEPLAY_TIMING.powerUpIntervalMs).toBe(30_000);
    expect(GAMEPLAY_TIMING.powerUpFirstDelayMs).toBe(0);
    expect(GAMEPLAY_TIMING.moonlightRescueRadius).toBe(MOONLIGHT_RESCUE_RADIUS);
    expect(GAMEPLAY_TIMING.moonlightDurationMs).toBeGreaterThan(0);
  });

  it("keeps arrow and WASD controls", () => {
    expect(ARROW_CONTROLS).toEqual({
      up: ["arrowup"], down: ["arrowdown"], left: ["arrowleft"], right: ["arrowright"],
    });
    expect(WASD_CONTROLS).toEqual({ up: ["w"], down: ["s"], left: ["a"], right: ["d"] });
  });
});

describe("character selection", () => {
  it("one player: a valid pick completes selection", () => {
    const r = selectCharacter(1, 1, 4, []);
    expect(r).not.toBeNull();
    expect(r!.selected).toBe(CHARACTERS[4]);
    expect(r!.complete).toBe(true);
  });

  it("every one of the five cards can be picked in one-player mode", () => {
    for (let i = 0; i < 5; i++) {
      expect(selectCharacter(1, 1, i, [])?.selected).toBe(CHARACTERS[i]);
    }
  });

  it("two players: P1 pick is incomplete, P2 pick completes", () => {
    const p1 = selectCharacter(2, 1, 4, []);
    expect(p1).not.toBeNull();
    expect(p1!.complete).toBe(false);
    const p2 = selectCharacter(2, 2, 0, [CHARACTERS[4]]);
    expect(p2).not.toBeNull();
    expect(p2!.selected).toBe(CHARACTERS[0]);
    expect(p2!.complete).toBe(true);
  });

  it("two players cannot pick the same character, for any card", () => {
    for (let i = 0; i < 5; i++) {
      expect(selectCharacter(2, 2, i, [CHARACTERS[i]])).toBeNull();
    }
  });

  it("nextIndex never lands on an already-picked card and stays in range", () => {
    const r = selectCharacter(2, 1, 2, []);
    expect(r!.nextIndex).toBeGreaterThanOrEqual(0);
    expect(r!.nextIndex).toBeLessThan(5);
    expect(r!.nextIndex).not.toBe(2);
  });

  it("rejects out-of-range indices", () => {
    expect(selectCharacter(1, 1, -1, [])).toBeNull();
    expect(selectCharacter(1, 1, 5, [])).toBeNull();
  });
});
