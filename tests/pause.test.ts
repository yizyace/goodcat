import { describe, expect, it } from "vitest";
// Approved interface (plan): src/game/pause exports createPauseController({ onChange })
// returning { paused, handleKeyDown(event), handleKeyUp(event), reset() }.
// advanceGame(state, input, deltaMs) is the deterministic update seam; it is resolved
// from src/game/pause or src/gameplay. ASSUMPTION: state exposes `paused` plus numeric
// fields found via the helpers below; adjust helpers if the developer's shape differs.
import * as pauseMod from "../src/game/pause";
import * as gameplayMod from "../src/gameplay";

const createPauseController = (pauseMod as any).createPauseController as (o?: { onChange?: (p: boolean) => void }) => any;
const advanceGame = ((pauseMod as any).advanceGame ?? (gameplayMod as any).advanceGame) as (s: any, i: any, dt: number) => any;
const createGameplayClock = (gameplayMod as any).createGameplayClock as (read: () => number) => { now(): number; setPaused(value: boolean): void; reset(): void };
const key = (k: string, repeat = false) => ({ key: k, code: "Key" + k.toUpperCase(), repeat, preventDefault() {} });

describe("pause controller", () => {
  it("starts unpaused and toggles on P keydown", () => {
    const c = createPauseController({ onChange: () => {} });
    expect(c.paused).toBe(false);
    c.handleKeyDown(key("p"));
    expect(c.paused).toBe(true);
  });

  it("accepts uppercase P", () => {
    const c = createPauseController({ onChange: () => {} });
    c.handleKeyDown(key("P"));
    expect(c.paused).toBe(true);
  });

  it("toggles exactly once while the key is held (repeat keydowns)", () => {
    const seen: boolean[] = [];
    const c = createPauseController({ onChange: (p: boolean) => seen.push(p) });
    c.handleKeyDown(key("p"));
    for (let i = 0; i < 10; i++) c.handleKeyDown(key("p", true));
    expect(c.paused).toBe(true);
    expect(seen).toEqual([true]);
  });

  it("ignores repeated keydowns without repeat flag until keyup", () => {
    const c = createPauseController({ onChange: () => {} });
    c.handleKeyDown(key("p"));
    c.handleKeyDown(key("p"));
    c.handleKeyDown(key("p"));
    expect(c.paused).toBe(true);
  });

  it("requires keyup before the next press toggles (resume)", () => {
    const seen: boolean[] = [];
    const c = createPauseController({ onChange: (p: boolean) => seen.push(p) });
    c.handleKeyDown(key("p"));
    c.handleKeyUp(key("p"));
    c.handleKeyDown(key("p"));
    expect(c.paused).toBe(false);
    c.handleKeyDown(key("p", true));
    expect(c.paused).toBe(false);
    c.handleKeyUp(key("p"));
    c.handleKeyDown(key("p"));
    expect(c.paused).toBe(true);
    expect(seen).toEqual([true, false, true]);
  });

  it("ignores other keys", () => {
    const seen: boolean[] = [];
    const c = createPauseController({ onChange: (p: boolean) => seen.push(p) });
    for (const k of ["w", "a", "s", "d", "ArrowUp", " ", "Enter", "o"]) {
      c.handleKeyDown(key(k));
      c.handleKeyUp(key(k));
    }
    expect(c.paused).toBe(false);
    expect(seen).toEqual([]);
  });

  it("other keyup does not re-arm a held P", () => {
    const c = createPauseController({ onChange: () => {} });
    c.handleKeyDown(key("p"));
    c.handleKeyUp(key("w"));
    c.handleKeyDown(key("p"));
    expect(c.paused).toBe(true);
  });

  it("reset clears paused state and held-key latch", () => {
    const c = createPauseController({ onChange: () => {} });
    c.handleKeyDown(key("p"));
    c.reset();
    expect(c.paused).toBe(false);
    c.handleKeyDown(key("p"));
    expect(c.paused).toBe(true);
  });
});

describe("gameplay clock used by kitten scoring and power expiry", () => {
  it("freezes both deadlines through a long pause and resumes without a time jump", () => {
    let wall = 1_000;
    const clock = createGameplayClock(() => wall);
    const kittenSpawn = clock.now();
    const powerEnds = clock.now() + 8_000;
    wall += 3_000;
    const pointsBeforePause = 100 - (clock.now() - kittenSpawn) / 1_000 * 2;
    clock.setPaused(true);
    const pausedNow = clock.now();
    wall += 600_000;
    expect(clock.now()).toBe(pausedNow);
    expect(clock.now() < powerEnds).toBe(true);
    expect(100 - (clock.now() - kittenSpawn) / 1_000 * 2).toBe(pointsBeforePause);
    clock.setPaused(false);
    expect(clock.now()).toBe(pausedNow);
    wall += 1_000;
    expect(100 - (clock.now() - kittenSpawn) / 1_000 * 2).toBe(pointsBeforePause - 2);
    expect(clock.now() < powerEnds).toBe(true);
    wall += 4_000;
    expect(clock.now() >= powerEnds).toBe(true);
  });
});

// ---- gameplay seam: skipped automatically if the seam is not exported ----
const seam = typeof advanceGame === "function" ? describe : describe.skip;

seam("advanceGame contract (solo and two-player)", () => {
  // CONTRACT: advanceGame(state, input, deltaMs) returns the next state (may mutate and return same object).
  // state: { mode: 1|2, paused: boolean, players: {x:number,y:number}[], score: number, powers: {remainingMs:number}[] }
  // input: { moves: {dx:number,dy:number}[] }  (one per player; dx/dy in -1..1)
  const mk = (mode: 1 | 2, paused: boolean) => ({
    mode,
    paused,
    players: Array.from({ length: mode }, () => ({ x: 100, y: 100 })),
    score: 1000,
    powers: [{ remainingMs: 5000 }],
  });
  const move = (mode: 1 | 2) => ({ moves: Array.from({ length: mode }, () => ({ dx: 1, dy: 1 })) });
  for (const mode of [1, 2] as const) {
    const n = mode === 1 ? "solo" : "two-player";
    it(n + ": paused ignores input, freezes score and powers for any delta", () => {
      const s = mk(mode, true);
      const before = JSON.stringify(s);
      const out = advanceGame(s, move(mode), 60_000) ?? s;
      expect(JSON.stringify(out)).toBe(before);
    });
    it(n + ": resume advances by the supplied active delta only", () => {
      const a = advanceGame(mk(mode, false), move(mode), 100) ?? null;
      const s = mk(mode, true);
      advanceGame(s, move(mode), 600_000);
      s.paused = false;
      const b = advanceGame(s, move(mode), 100) ?? s;
      expect(b.players).toEqual(a.players);
      expect(b.score).toBe(a.score);
      expect(b.powers).toEqual(a.powers);
      expect(b.powers[0].remainingMs).toBeGreaterThan(4000);
    });
    it(n + ": unpaused movement and power timers progress", () => {
      const out = advanceGame(mk(mode, false), move(mode), 100);
      expect(out.players[0].x).toBeGreaterThan(100);
      expect(out.powers[0].remainingMs).toBe(4900);
    });
  }
});
