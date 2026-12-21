import { describe, expect, it } from "vitest";
import {
  LAST_KITTEN_CUE_DELAY_MS,
  advanceLastKittenCue,
  createLastKittenCueState,
  type CueDirection,
  type CueKitten,
  type CuePlayer,
  type LastKittenCueInput,
  type LastKittenCueState,
} from "../src/game/lastKittenCue";

const P = (id: string, x: number, y: number): CuePlayer => ({ id, position: { x, y } });
const K = (id: string, x: number, y: number, saved = false): CueKitten => ({ id, position: { x, y }, saved });
const input = (o: Partial<LastKittenCueInput> = {}): LastKittenCueInput => ({
  active: true,
  paused: false,
  deltaMs: 0,
  players: [P("p", 0, 0)],
  kittens: [K("k", 10, 0)],
  ...o,
});
const step = (s: LastKittenCueState, o: Partial<LastKittenCueInput> = {}) => advanceLastKittenCue(s, input(o));

describe("last kitten cue contract", () => {
  it("exposes the 5000ms delay and an initial state", () => {
    expect(LAST_KITTEN_CUE_DELAY_MS).toBe(5000);
    expect(createLastKittenCueState()).toEqual({ activeMs: 0, targetId: null });
  });

  it("is hidden at 4999ms and visible at 5000ms", () => {
    const a = step(createLastKittenCueState(), { deltaMs: 4999 });
    expect(a.state).toEqual({ activeMs: 4999, targetId: "k" });
    expect(a.visible).toBe(false);
    expect(a.direction).toBeNull();
    expect(a.anchor).toBeNull();
    const b = step(a.state, { deltaMs: 1 });
    expect(b.visible).toBe(true);
    expect(b.direction).toBe("right");
    expect(b.anchor).toEqual({ x: 0, y: 0 });
  });

  it("counts the first eligible call's delta and can show in one call", () => {
    const r = step(createLastKittenCueState(), { deltaMs: 5000 });
    expect(r.visible).toBe(true);
  });

  it("accumulates across many small frames, no early cue", () => {
    let s = createLastKittenCueState();
    for (let i = 0; i < 299; i++) {
      const r = step(s, { deltaMs: 1000 / 60 });
      expect(r.visible).toBe(false);
      s = r.state;
    }
    let shown = false;
    for (let i = 0; i < 5; i++) {
      const r = step(s, { deltaMs: 1000 / 60 });
      s = r.state;
      shown = shown || r.visible;
    }
    expect(shown).toBe(true);
  });

  it("pause freezes the delay and resume continues", () => {
    const a = step(createLastKittenCueState(), { deltaMs: 3000 });
    const p = step(a.state, { paused: true, deltaMs: 9000 });
    expect(p.state).toEqual(a.state);
    expect(p.visible).toBe(false);
    const r = step(p.state, { deltaMs: 1999 });
    expect(r.visible).toBe(false);
    expect(r.state.activeMs).toBe(4999);
    expect(step(r.state, { deltaMs: 1 }).visible).toBe(true);
  });

  it("pausing while visible keeps the timer and does not advance it", () => {
    const a = step(createLastKittenCueState(), { deltaMs: 6000 });
    const p = step(a.state, { paused: true, deltaMs: 5000 });
    expect(p.state).toEqual(a.state);
    expect(p.visible).toBe(true);
  });

  it("paused first call preserves state exactly and consumes nothing", () => {
    const s = createLastKittenCueState();
    expect(step(s, { paused: true, deltaMs: 8000 }).state).toEqual(s);
  });

  const octants: [CueDirection, number, number][] = [
    ["right", 10, 0],
    ["down-right", 10, 10],
    ["down", 0, 10],
    ["down-left", -10, 10],
    ["left", -10, 0],
    ["up-left", -10, -10],
    ["up", 0, -10],
    ["up-right", 10, -10],
  ];
  it.each(octants)("direction %s uses screen coordinates (+y down)", (dir, x, y) => {
    const r = step(createLastKittenCueState(), { deltaMs: 5000, kittens: [K("k", x, y)] });
    expect(r.direction).toBe(dir);
  });

  it("assigns near-boundary angles to the nearest octant", () => {
    const t = (x: number, y: number) =>
      step(createLastKittenCueState(), { deltaMs: 5000, kittens: [K("k", x, y)] }).direction;
    expect(t(100, 41)).toBe("right"); // ~22.3deg
    expect(t(100, 42)).toBe("down-right"); // ~22.8deg
  });

  it("follows the same kitten as it moves without resetting the timer", () => {
    const a = step(createLastKittenCueState(), { deltaMs: 5000 });
    expect(a.direction).toBe("right");
    const b = step(a.state, { deltaMs: 16, kittens: [K("k", 0, 50)] });
    expect(b.visible).toBe(true);
    expect(b.direction).toBe("down");
    expect(b.state.targetId).toBe("k");
  });

  it("solo anchor is the player; co-op anchor is the centroid", () => {
    const solo = step(createLastKittenCueState(), { deltaMs: 5000 });
    expect(solo.anchor).toEqual({ x: 0, y: 0 });
    const co = step(createLastKittenCueState(), {
      deltaMs: 5000,
      players: [P("a", 0, 0), P("b", 10, 0)],
      kittens: [K("k", 5, 10)],
    });
    expect(co.anchor).toEqual({ x: 5, y: 0 });
    expect(co.direction).toBe("down");
  });

  it("co-op direction is relative to centroid, not any one player", () => {
    const r = step(createLastKittenCueState(), {
      deltaMs: 5000,
      players: [P("a", 0, 0), P("b", 100, 0)],
      kittens: [K("k", 60, 0)],
    });
    expect(r.direction).toBe("right"); // centroid 50 -> 60
    const l = step(createLastKittenCueState(), {
      deltaMs: 5000,
      players: [P("a", 0, 0), P("b", 100, 0)],
      kittens: [K("k", 40, 0)],
    });
    expect(l.direction).toBe("left");
  });

  it("is hidden with null direction when target coincides with centroid", () => {
    const r = step(createLastKittenCueState(), { deltaMs: 6000, kittens: [K("k", 0, 0)] });
    expect(r.visible).toBe(false);
    expect(r.direction).toBeNull();
  });

  it("clears with no players", () => {
    const a = step(createLastKittenCueState(), { deltaMs: 4000 });
    const r = step(a.state, { deltaMs: 2000, players: [] });
    expect(r.visible).toBe(false);
    expect(r.direction).toBeNull();
    expect(r.anchor).toBeNull();
    expect(r.state.activeMs).toBe(0);
  });

  it("never shows with zero or multiple unsaved kittens", () => {
    const none = step(createLastKittenCueState(), { deltaMs: 9000, kittens: [] });
    expect(none.visible).toBe(false);
    expect(none.state).toEqual({ activeMs: 0, targetId: null });
    const allSaved = step(createLastKittenCueState(), { deltaMs: 9000, kittens: [K("a", 1, 1, true), K("b", 2, 2, true)] });
    expect(allSaved.visible).toBe(false);
    const multi = step(createLastKittenCueState(), { deltaMs: 9000, kittens: [K("a", 1, 1), K("b", 2, 2)] });
    expect(multi.visible).toBe(false);
    expect(multi.state.activeMs).toBe(0);
  });

  it("ignores saved kittens when counting the single remaining one", () => {
    const r = step(createLastKittenCueState(), {
      deltaMs: 5000,
      kittens: [K("a", 99, 99, true), K("k", 10, 0), K("b", -5, 5, true)],
    });
    expect(r.visible).toBe(true);
    expect(r.direction).toBe("right");
    expect(r.state.targetId).toBe("k");
  });

  it("restarts the delay when going from multiple to one remaining", () => {
    const two = step(createLastKittenCueState(), { deltaMs: 9000, kittens: [K("a", 1, 1), K("k", 10, 0)] });
    const one = step(two.state, { deltaMs: 100 });
    expect(one.visible).toBe(false);
    expect(one.state.activeMs).toBe(100);
  });

  it("clears when the target is rescued", () => {
    const a = step(createLastKittenCueState(), { deltaMs: 6000 });
    expect(a.visible).toBe(true);
    const r = step(a.state, { deltaMs: 16, kittens: [K("k", 10, 0, true)] });
    expect(r.visible).toBe(false);
    expect(r.direction).toBeNull();
    expect(r.state).toEqual({ activeMs: 0, targetId: null });
  });

  it("a replacement kitten id starts a fresh delay, even in one frame", () => {
    const a = step(createLastKittenCueState(), { deltaMs: 6000 });
    const r = step(a.state, { deltaMs: 16, kittens: [K("other", 10, 0)] });
    expect(r.visible).toBe(false);
    expect(r.state).toEqual({ activeMs: 16, targetId: "other" });
  });

  it("identity is by id, not array position", () => {
    const a = step(createLastKittenCueState(), { deltaMs: 6000, kittens: [K("x", 1, 1, true), K("k", 10, 0)] });
    const r = step(a.state, { deltaMs: 16, kittens: [K("k", 10, 0), K("x", 1, 1, true)] });
    expect(r.visible).toBe(true);
    expect(r.state.targetId).toBe("k");
  });

  it("inactive input clears (restart, level change, leaving play) and a new run restarts the delay", () => {
    const a = step(createLastKittenCueState(), { deltaMs: 6000 });
    const off = step(a.state, { active: false, deltaMs: 16 });
    expect(off.visible).toBe(false);
    expect(off.direction).toBeNull();
    expect(off.anchor).toBeNull();
    expect(off.state).toEqual({ activeMs: 0, targetId: null });
    const again = step(off.state, { deltaMs: 4999 });
    expect(again.visible).toBe(false);
  });

  it("does not mutate its inputs or the previous state", () => {
    const s = createLastKittenCueState();
    const frozen = Object.freeze({ ...s });
    const inp = input({ deltaMs: 5000 });
    const snap = JSON.stringify(inp);
    advanceLastKittenCue(frozen, inp);
    expect(JSON.stringify(inp)).toBe(snap);
    expect(s).toEqual({ activeMs: 0, targetId: null });
  });

  it("targets only kittens: input shape has no boss field", () => {
    const r = step(createLastKittenCueState(), { deltaMs: 5000 });
    expect(r.state.targetId).toBe("k");
    // A boss cannot be passed: kittens are the only target candidates (compile-time via CueKitten).
    const kitten: CueKitten = K("k", 0, 0);
    expect(Object.keys(kitten).sort()).toEqual(["id", "position", "saved"]);
  });
});
