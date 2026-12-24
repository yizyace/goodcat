import { describe, expect, it } from "vitest";
import {
  KITTEN_SPEECH_DURATION_MS,
  KITTEN_SPEECH_EDGE,
  KITTEN_SPEECH_FILL,
  KITTEN_SPEECH_INK,
  KITTEN_SPEECH_INTERVAL_MS,
  KITTEN_SPEECH_LINES,
  advanceKittenSpeech,
  createKittenSpeechState,
  type KittenSpeechInput,
  type KittenSpeechState,
} from "../src/game/kittenSpeech";

const kitten = (id: string, x = 500, y = 300, saved = false) => ({ id, x, y, saved });
const input = (o: Partial<KittenSpeechInput> = {}): KittenSpeechInput => ({
  active: true,
  paused: false,
  deltaMs: 0,
  kittens: [kitten("2")],
  players: [{ x: 0, y: 0 }],
  ...o,
});
const at = (activeMs: number, o: Partial<KittenSpeechInput> = {}) =>
  advanceKittenSpeech({ activeMs }, input(o));
const silent = { visible: false, kittenId: null, line: null };

describe("kitten speech contract", () => {
  it("uses the agreed lines, timing and colours", () => {
    expect(KITTEN_SPEECH_LINES).toEqual(["Purrlease!", "Mew too!"]);
    expect(KITTEN_SPEECH_INTERVAL_MS).toBe(5000);
    expect(KITTEN_SPEECH_DURATION_MS).toBe(2500);
    expect(KITTEN_SPEECH_FILL).toBe("#c8f7ff");
    expect(KITTEN_SPEECH_EDGE).toBe("#005a70");
    expect(KITTEN_SPEECH_INK).toBe("#172033");
  });

  it("starts with no elapsed time", () => {
    expect(createKittenSpeechState()).toEqual({ activeMs: 0 });
  });
});

describe("when a kitten calls", () => {
  it.each([
    [0, true],
    [2499, true],
    [2500, false],
    [4999, false],
    [5000, true],
    [7499, true],
    [7500, false],
    [10000, true],
  ])("at %i ms of play, visible is %s", (ms, visible) => {
    expect(at(ms)).toMatchObject(
      visible ? { visible: true, kittenId: "2", line: "Purrlease!" } : silent,
    );
  });

  it("goes away by itself as play time accumulates, then calls again", () => {
    let state: KittenSpeechState = createKittenSpeechState();
    const seen: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const result = advanceKittenSpeech(state, input({ deltaMs: 1250 }));
      state = result.state;
      seen.push(result.visible);
    }
    expect(seen).toEqual([true, false, false, true]);
    expect(state.activeMs).toBe(5000);
  });

  it.each([
    ["0", "Purrlease!"],
    ["1", "Mew too!"],
    ["12", "Purrlease!"],
    ["13", "Mew too!"],
  ])("kitten %s says %s, the same every window", (id, line) => {
    for (const ms of [100, 5100]) {
      expect(at(ms, { kittens: [kitten(id)] })).toMatchObject({ kittenId: id, line });
    }
  });
});

describe("who calls", () => {
  it("picks only the first unsaved kitten in input order", () => {
    const kittens = [kitten("3", 400), kitten("4", 600), kitten("5", 800)];
    expect(at(100, { kittens })).toMatchObject({ visible: true, kittenId: "3", line: "Mew too!" });
  });

  it("never selects a rescued kitten", () => {
    const kittens = [kitten("3", 400, 300, true), kitten("4", 600)];
    expect(at(100, { kittens })).toMatchObject({ kittenId: "4", line: "Purrlease!" });
  });

  it("drops the call of a kitten rescued during its window", () => {
    const before = at(100, { kittens: [kitten("2")] });
    const after = advanceKittenSpeech(before.state, input({ deltaMs: 1, kittens: [kitten("2", 500, 300, true)] }));
    expect(before.visible).toBe(true);
    expect(after).toMatchObject(silent);
  });

  it.each([
    ["all rescued", [kitten("1", 500, 300, true), kitten("2", 600, 300, true)]],
    ["no kittens", []],
  ])("stays quiet with %s", (_name, kittens) => {
    expect(at(100, { kittens })).toMatchObject(silent);
  });
});

describe("heroes close by", () => {
  it.each([0, 239, 240])("is quiet with a hero %i px away", (distance) => {
    expect(at(100, { players: [{ x: 500 - distance, y: 300 }] })).toMatchObject(silent);
  });

  it("calls with a hero just over 240 px away", () => {
    expect(at(100, { players: [{ x: 500 - 240.01, y: 300 }] }).visible).toBe(true);
  });

  it("measures distance in both directions at once", () => {
    // 144 and 192 px offsets are exactly 240 px apart.
    expect(at(100, { players: [{ x: 356, y: 108 }] }).visible).toBe(false);
  });

  it("considers every player", () => {
    expect(at(100, { players: [{ x: 0, y: 0 }, { x: 500, y: 300 }] })).toMatchObject(silent);
  });

  it("does not hand a suppressed window to another kitten", () => {
    const kittens = [kitten("2", 100, 100), kitten("3", 800, 500)];
    expect(at(100, { kittens, players: [{ x: 100, y: 100 }] })).toMatchObject(silent);
  });
});

describe("pause, leaving play and purity", () => {
  it.each([
    [1000, true],
    [3000, false],
  ])("freezes time and visibility while paused at %i ms", (ms, visible) => {
    const result = at(ms, { paused: true, deltaMs: 60_000 });
    expect(result.state.activeMs).toBe(ms);
    expect(result.visible).toBe(visible);
    expect(result.kittenId).toBe(visible ? "2" : null);
  });

  it("resets and stays quiet when play is not active", () => {
    const result = at(1000, { active: false, deltaMs: 100 });
    expect(result).toMatchObject(silent);
    expect(result.state).toEqual({ activeMs: 0 });
  });

  it("ignores a negative delta", () => {
    expect(at(2400, { deltaMs: -500 }).state.activeMs).toBe(2400);
  });

  it("leaves the previous state and the game objects unchanged", () => {
    const state = Object.freeze({ activeMs: 10 });
    const data = input({
      deltaMs: 20,
      kittens: Object.freeze([Object.freeze(kitten("1"))]),
      players: Object.freeze([Object.freeze({ x: 0, y: 0 })]),
    });
    const snapshot = JSON.stringify(data);
    const result = advanceKittenSpeech(state, Object.freeze(data));
    expect(result.state.activeMs).toBe(30);
    expect(state.activeMs).toBe(10);
    expect(JSON.stringify(data)).toBe(snapshot);
  });
});
