import { describe, expect, it } from "vitest";
// ASSUMED interface: createPauseController({ onChange, onBlur? }).handleBlur()
import { createPauseController } from "../src/game/pause";
import * as gameplayMod from "../src/gameplay";

const key = (k: string, repeat = false) => ({ key: k, repeat, preventDefault() {} });

function host(playing = true) {
  const keys = new Set<string>();
  const just = new Set<string>();
  const changes: boolean[] = [];
  let clears = 0;
  const c: any = (createPauseController as any)({
    onChange: (p: boolean) => changes.push(p),
    onBlur: () => { clears++; keys.clear(); just.clear(); },
  });
  return {
    c, keys, just, changes, get clears() { return clears; },
    down(k: string, repeat = false) {
      if (c.paused && k !== "p") return;
      if (playing) c.handleKeyDown(key(k, repeat));
      if (!keys.has(k)) just.add(k);
      keys.add(k);
    },
    up(k: string) { keys.delete(k); c.handleKeyUp(key(k)); },
    blur() { if (playing) c.handleBlur(); },
  };
}

describe.each([["solo", ["d"]], ["co-op", ["d", "arrowright"]]])("blur during %s play", (_n, held) => {
  it("pauses, clears held keys and one-shots, refocus does not resume", () => {
    const h = host();
    for (const k of held) h.down(k);
    h.down("enter");
    h.blur();
    expect(h.c.paused).toBe(true);
    expect(h.keys.size).toBe(0);
    expect(h.just.size).toBe(0);
    expect(h.changes).toEqual([true]);
  });
  it("held key released elsewhere cannot stick; fresh controls work", () => {
    const h = host();
    for (const k of held) h.down(k);
    h.blur();
    h.down("p"); h.up("p");
    expect(h.c.paused).toBe(false);
    expect(h.keys.size).toBe(0);
    for (const k of held) { h.down(k); expect(h.keys.has(k)).toBe(true); h.up(k); expect(h.keys.has(k)).toBe(false); }
  });
});

describe("blur edge cases", () => {
  it("repeated blur is idempotent", () => {
    const h = host();
    h.blur(); h.blur(); h.blur();
    expect(h.changes).toEqual([true]);
    h.down("p"); h.up("p");
    expect(h.c.paused).toBe(false);
  });
  it("blur with manual pause already active stays paused", () => {
    const h = host();
    h.down("p"); h.up("p");
    h.blur();
    expect(h.c.paused).toBe(true);
    expect(h.changes).toEqual([true]);
    h.down("p"); h.up("p");
    expect(h.c.paused).toBe(false);
  });
  it("lost P keyup is cleared by blur", () => {
    const h = host();
    h.down("p");
    h.blur();
    expect(h.c.paused).toBe(true);
    h.down("p");
    expect(h.c.paused).toBe(false);
  });
  it("refocus alone never resumes", () => {
    const h = host();
    h.blur();
    h.down("d"); h.down("enter");
    expect(h.c.paused).toBe(true);
    expect(h.keys.size).toBe(0);
  });
  it("blur outside gameplay does nothing", () => {
    const h = host(false);
    h.down("enter");
    h.blur();
    expect(h.c.paused).toBe(false);
    expect(h.changes).toEqual([]);
    expect(h.clears).toBe(0);
    expect(h.keys.has("enter")).toBe(true);
  });
  it("reset after blur unpauses with fresh latch", () => {
    const h = host();
    h.blur(); h.c.reset();
    expect(h.c.paused).toBe(false);
    h.down("p");
    expect(h.c.paused).toBe(true);
  });
});

describe("gameplay clock across blur", () => {
  it("stays frozen and resumes without a jump", () => {
    let wall = 0;
    const clock = (gameplayMod as any).createGameplayClock(() => wall);
    const c: any = (createPauseController as any)({ onChange: (p: boolean) => clock.setPaused(p), onBlur: () => {} });
    wall = 1000;
    const before = clock.now();
    c.handleBlur();
    wall += 600000;
    expect(clock.now()).toBe(before);
    c.handleKeyDown(key("p"));
    wall += 500;
    expect(clock.now()).toBe(before + 500);
  });
});
