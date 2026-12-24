import { describe, expect, it } from "vitest";
import {
  BOSS_SPEECH_DURATION_MS,
  BOSS_SPEECH_INTERVAL_MS,
  BOSS_SPEECH_LINES,
  BOSS_SPEECH_RADIUS,
  BUBBLE_EDGE,
  BUBBLE_FILL,
  BUBBLE_FONT_SIZE,
  BUBBLE_INK,
  advanceBossSpeech,
  createBossSpeechState,
  type BossSpeechInput,
  type BossSpeechKind,
  type BossSpeechState,
} from "../src/extras/bossSpeech";

const PUPPY = "Beep beep, pram coming!";
const BURGLAR = "These paws were never here!";

const input = (over: Partial<BossSpeechInput> = {}): BossSpeechInput => ({
  now: 100,
  kind: "puppy",
  distance: 100,
  caught: false,
  paused: false,
  ...over,
});

/** A state in which the puppy started a bubble at now = 100. */
const speaking = (): BossSpeechState => advanceBossSpeech(createBossSpeechState(), input()).state;

describe("boss speech constants", () => {
  it("uses the planned lines, distances, times and style", () => {
    expect(BOSS_SPEECH_LINES).toEqual({ burglar: BURGLAR, puppy: PUPPY });
    expect([BOSS_SPEECH_RADIUS, BOSS_SPEECH_INTERVAL_MS, BOSS_SPEECH_DURATION_MS]).toEqual([220, 8000, 2500]);
    expect([BUBBLE_FILL, BUBBLE_EDGE, BUBBLE_INK, BUBBLE_FONT_SIZE]).toEqual(["#c8f7ff", "#005a70", "#172033", 16]);
  });

  it("starts silent and ready, with a fresh state each time", () => {
    expect(createBossSpeechState()).toEqual({ startedAt: null, nextAt: 0 });
    expect(createBossSpeechState()).not.toBe(createBossSpeechState());
  });
});

describe("when a hero comes close", () => {
  it.each<[BossSpeechKind, string]>([
    ["puppy", PUPPY],
    ["burglar", BURGLAR],
  ])("the %s says its own line", (kind, line) => {
    const result = advanceBossSpeech(createBossSpeechState(), input({ kind, distance: 200 }));
    expect(result).toEqual({ state: { startedAt: 100, nextAt: 8100 }, bubble: { line, startedAt: 100 } });
  });

  it.each([0, 219.9, 220])("speaks at distance %s", (distance) => {
    expect(advanceBossSpeech(createBossSpeechState(), input({ distance })).bubble?.line).toBe(PUPPY);
  });

  it.each([220.01, 221, 1000, Infinity])("stays silent at distance %s", (distance) => {
    const result = advanceBossSpeech(createBossSpeechState(), input({ distance }));
    expect(result.bubble).toBeNull();
    expect(result.state).toEqual({ startedAt: null, nextAt: 0 });
  });
});

describe("the bubble goes away and does not come back at once", () => {
  it("lasts up to, but not including, 2500 ms", () => {
    expect(advanceBossSpeech(speaking(), input({ now: 2599 })).bubble).toEqual({ line: PUPPY, startedAt: 100 });
    expect(advanceBossSpeech(speaking(), input({ now: 2600 })).bubble).toBeNull();
  });

  it("finishes even if the hero moves away", () => {
    expect(advanceBossSpeech(speaking(), input({ now: 1000, distance: 900 })).bubble?.startedAt).toBe(100);
  });

  it("repeats only every 8000 ms while the hero stays close", () => {
    let state = createBossSpeechState();
    const starts: number[] = [];
    const visible: number[] = [];
    for (let now = 100; now <= 16_100; now += 100) {
      const result = advanceBossSpeech(state, input({ now }));
      state = result.state;
      if (result.bubble) {
        visible.push(now);
        if (!starts.includes(result.bubble.startedAt)) starts.push(result.bubble.startedAt);
      }
    }
    expect(starts).toEqual([100, 8100, 16_100]);
    expect(visible.filter((now) => now < 8100)).toEqual(Array.from({ length: 25 }, (_, i) => 100 + i * 100));
  });

  it("is silent at 8099 and speaks again at 8100", () => {
    const expired = advanceBossSpeech(speaking(), input({ now: 2600 })).state;
    const early = advanceBossSpeech(expired, input({ now: 8099 }));
    expect(early.bubble).toBeNull();
    expect(early.state.nextAt).toBe(8100);
    expect(advanceBossSpeech(early.state, input({ now: 8100 }))).toEqual({
      state: { startedAt: 8100, nextAt: 16_100 },
      bubble: { line: PUPPY, startedAt: 8100 },
    });
  });

  it("keeps the cooldown when the hero leaves and returns", () => {
    const away = advanceBossSpeech(speaking(), input({ now: 3000, distance: 500 })).state;
    expect(advanceBossSpeech(away, input({ now: 4000 })).bubble).toBeNull();
  });

  it("does not speak after the cooldown if no hero is near", () => {
    expect(advanceBossSpeech(speaking(), input({ now: 9000, distance: 500 })).bubble).toBeNull();
  });
});

describe("a beaten boss and pausing", () => {
  it.each<BossSpeechKind>(["puppy", "burglar"])("a caught %s never starts a bubble", (kind) => {
    const result = advanceBossSpeech(createBossSpeechState(), input({ kind, caught: true, distance: 0 }));
    expect(result.bubble).toBeNull();
    expect(result.state.startedAt).toBeNull();
  });

  it("removes an active bubble as soon as the boss is caught", () => {
    const result = advanceBossSpeech(speaking(), input({ now: 500, caught: true }));
    expect(result.bubble).toBeNull();
    expect(result.state.startedAt).toBeNull();
    expect(advanceBossSpeech(result.state, input({ now: 9000, caught: true })).bubble).toBeNull();
  });

  it("shows nothing while paused, keeps the state and resumes the same bubble", () => {
    const paused = advanceBossSpeech(speaking(), input({ now: 500, paused: true }));
    expect(paused.bubble).toBeNull();
    expect(paused.state).toEqual({ startedAt: 100, nextAt: 8100 });
    // Gameplay time does not advance during a pause.
    expect(advanceBossSpeech(paused.state, input({ now: 500 })).bubble).toEqual({ line: PUPPY, startedAt: 100 });
  });

  it("does not start a bubble while paused", () => {
    const result = advanceBossSpeech(createBossSpeechState(), input({ paused: true }));
    expect(result).toEqual({ state: { startedAt: null, nextAt: 0 }, bubble: null });
  });
});

describe("purity", () => {
  it.each<[string, Partial<BossSpeechInput>]>([
    ["starting", { now: 8100 }],
    ["active", { now: 500 }],
    ["expiring", { now: 3000 }],
    ["paused", { now: 500, paused: true }],
    ["caught", { now: 500, caught: true }],
  ])("does not mutate the state or input when %s", (_name, over) => {
    const state = Object.freeze(speaking());
    const args = Object.freeze(input(over));
    expect(() => advanceBossSpeech(state, args)).not.toThrow();
    expect(state).toEqual({ startedAt: 100, nextAt: 8100 });
    expect(args).toEqual(input(over));
  });
});
