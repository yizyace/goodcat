import { describe, expect, it } from "vitest";
// Approved plan interface: createPauseController({onChange,onBlur?,onCountdown?}) with
// countdown getter (3|2|1|null), advanceCountdown(deltaMs), handleKeyDown/Up, handleBlur, reset.
import { createPauseController } from "../src/game/pause";
import { advanceGame } from "../src/gameplay";

const key = (k: string, repeat = false) => ({ key: k, repeat, preventDefault() {} });

function setup() {
  const changes: boolean[] = [];
  const digits: (number | null)[] = [];
  const c: any = (createPauseController as any)({
    onChange: (p: boolean) => changes.push(p),
    onCountdown: (d: number | null) => digits.push(d),
  });
  const press = (k: string, repeat = false) => c.handleKeyDown(key(k, repeat));
  const tap = (k: string) => { press(k); c.handleKeyUp(key(k)); };
  return { c, changes, digits, press, tap };
}
const pauseThenC = () => { const s = setup(); s.tap("p"); s.tap("c"); return s; };

describe("pause + C countdown (fake deltas)", () => {
  it("P resumes immediately from pause", () => {
    const s = setup(); s.tap("p");
    expect(s.c.paused).toBe(true);
    expect(s.c.countdown).toBeNull();
    s.tap("p");
    expect(s.c.paused).toBe(false);
    expect(s.changes).toEqual([true, false]);
  });

  it("C does nothing while playing", () => {
    const s = setup(); s.tap("c"); s.tap("C");
    expect(s.c.paused).toBe(false);
    expect(s.c.countdown).toBeNull();
    expect(s.changes).toEqual([]);
  });

  it("C from pause starts at 3 and stays paused", () => {
    const s = pauseThenC();
    expect(s.c.countdown).toBe(3);
    expect(s.c.paused).toBe(true);
    expect(s.changes).toEqual([true]);
  });

  it("uppercase C works", () => {
    const s = setup(); s.tap("p"); s.tap("C");
    expect(s.c.countdown).toBe(3);
  });

  it("exact digits at 0/1000/2000ms with one second each", () => {
    const s = pauseThenC();
    expect(s.c.countdown).toBe(3);
    expect(s.c.advanceCountdown(999)).toBe(3);
    expect(s.c.advanceCountdown(1)).toBe(2);
    expect(s.c.advanceCountdown(999)).toBe(2);
    expect(s.c.advanceCountdown(1)).toBe(1);
    expect(s.c.advanceCountdown(999)).toBe(1);
    expect(s.c.paused).toBe(true);
    expect(s.digits.filter((d) => d !== null)).toEqual([3, 2, 1]);
  });

  it("auto-resumes at exactly 3000ms", () => {
    const s = pauseThenC();
    s.c.advanceCountdown(2999);
    expect(s.c.paused).toBe(true);
    expect(s.c.advanceCountdown(1)).toBeNull();
    expect(s.c.paused).toBe(false);
    expect(s.c.countdown).toBeNull();
    expect(s.changes).toEqual([true, false]);
    expect(s.digits[s.digits.length - 1]).toBeNull();
  });

  it("advanceCountdown is inert when not counting", () => {
    const s = setup();
    expect(s.c.advanceCountdown(5000)).toBeNull();
    s.tap("p");
    expect(s.c.advanceCountdown(5000)).toBeNull();
    expect(s.c.paused).toBe(true);
  });

  it("repeated C and movement keys are ignored during countdown", () => {
    const s = pauseThenC();
    s.press("c", true); s.press("c"); s.tap("c");
    for (const k of ["w", "a", "s", "d", "ArrowUp", "ArrowLeft"]) s.tap(k);
    s.c.advanceCountdown(1000);
    expect(s.c.countdown).toBe(2);
    s.tap("c");
    expect(s.c.countdown).toBe(2);
    s.c.advanceCountdown(2000);
    expect(s.c.paused).toBe(false);
    expect(s.changes).toEqual([true, false]);
  });

  it("held C does not restart a countdown after auto-resume", () => {
    const s = setup(); s.tap("p"); s.press("c");
    s.c.advanceCountdown(3000);
    s.press("c", true);
    expect(s.c.paused).toBe(false);
    expect(s.c.countdown).toBeNull();
  });

  it("P during countdown cancels to pause without resuming", () => {
    const s = pauseThenC();
    s.c.advanceCountdown(1500);
    s.tap("p");
    expect(s.c.countdown).toBeNull();
    expect(s.c.paused).toBe(true);
    s.c.advanceCountdown(10_000);
    expect(s.c.paused).toBe(true);
    expect(s.changes).toEqual([true]);
  });

  it("C can restart a fresh countdown from 3 after cancel", () => {
    const s = pauseThenC();
    s.c.advanceCountdown(2500);
    s.tap("p"); s.tap("c");
    expect(s.c.countdown).toBe(3);
  });

  it("blur cancels countdown and preserves pause", () => {
    const s = pauseThenC();
    s.c.advanceCountdown(2000);
    s.c.handleBlur();
    expect(s.c.countdown).toBeNull();
    expect(s.c.paused).toBe(true);
    s.c.advanceCountdown(10_000);
    expect(s.c.paused).toBe(true);
    expect(s.changes).toEqual([true]);
  });

  it("blur while playing still pauses", () => {
    const s = setup(); s.c.handleBlur();
    expect(s.c.paused).toBe(true);
    expect(s.c.countdown).toBeNull();
  });

  it("reset clears countdown", () => {
    const s = pauseThenC();
    s.c.reset();
    expect(s.c.paused).toBe(false);
    expect(s.c.countdown).toBeNull();
    s.c.advanceCountdown(5000);
    expect(s.c.paused).toBe(false);
  });

  it("other keys never start a countdown", () => {
    const s = setup(); s.tap("p");
    for (const k of ["o", "x", "Enter", " "]) s.tap(k);
    expect(s.c.countdown).toBeNull();
  });
});

describe.each([1, 2] as const)("frozen state during countdown (mode %i)", (mode) => {
  it("game, score and power timers stay frozen byte-for-byte", () => {
    const state = {
      mode, paused: true,
      players: Array.from({ length: mode }, () => ({ x: 10, y: 20 })),
      score: 500, powers: [{ remainingMs: 4000 }],
    };
    const before = JSON.stringify(state);
    const moves = { moves: Array.from({ length: mode }, () => ({ dx: 1, dy: -1 })) };
    const s = pauseThenC();
    for (const d of [0, 1000, 1000, 500]) {
      s.c.advanceCountdown(d);
      advanceGame(state, moves, d);
      expect(JSON.stringify(state)).toBe(before);
    }
    advanceGame(state, moves, 60_000);
    expect(JSON.stringify(state)).toBe(before);
  });
});
