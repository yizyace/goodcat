// Drives the real game through its public surface only: keyboard events in,
// canvas text and device storage out. Each boot() is a fresh page load.
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHARACTERS } from "../src/gameplay";
import { getHeroPowerDescriptionById } from "../src/heroPowerDescription";

const P1_KEY = "goodcat.lastHero.player1";
const P2_KEY = "goodcat.lastHero.player2";

type HeroId = Parameters<typeof getHeroPowerDescriptionById>[0];

/** Accepts any property access or call, for canvas, audio and DOM stubs. */
function anything(overrides: Record<string | symbol, unknown> = {}): any {
  const target: any = function () {};
  return new Proxy(target, {
    get(_t, key) {
      if (key in overrides) return overrides[key];
      if (key === Symbol.toPrimitive) return () => 0;
      if (key === "then") return undefined;
      return (overrides[key] = anything());
    },
    set(_t, key, value) { overrides[key] = value; return true; },
    apply: () => anything(),
    construct: () => anything(),
  });
}

function element(extra: Record<string, unknown> = {}) {
  return anything({
    hidden: false,
    textContent: "",
    style: anything(),
    getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }),
    ...extra,
  });
}

function memoryStorage(data = new Map<string, string>()) {
  return {
    data,
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
}

type StorageMode = ReturnType<typeof memoryStorage> | "throwing-methods" | "throwing-property";

async function boot(storage: StorageMode) {
  vi.resetModules();
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let nextFrame: ((time: number) => void) | null = null;
  let time = 0;
  let drawn: string[] = [];

  const ctx = anything({ fillText: (text: string) => { drawn.push(String(text)); } });
  const elements = new Map<string, unknown>();
  const canvas = element({ width: 960, height: 640, getContext: () => ctx });
  const win: any = {
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  if (storage === "throwing-property") {
    const denied = { configurable: true, get() { throw new Error("SecurityError"); } };
    Object.defineProperty(win, "localStorage", denied);
    vi.stubGlobal("localStorage", undefined);
    Object.defineProperty(globalThis, "localStorage", denied);
  } else {
    const value = storage === "throwing-methods"
      ? {
          getItem: () => { throw new Error("blocked"); },
          setItem: () => { throw new Error("blocked"); },
          removeItem: () => { throw new Error("blocked"); },
        }
      : storage;
    win.localStorage = value;
    vi.stubGlobal("localStorage", value);
  }
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    getElementById: (id: string) => {
      if (id === "game") return canvas;
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    documentElement: element(),
    createElement: () => element(),
    addEventListener() {},
  });
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("Audio", function () { return anything({ play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => {
    // The game loop is the only callback that needs to run.
    if (fn.name === "frame") nextFrame = fn;
    return 1;
  });

  await import("../src/main");

  function tick() {
    drawn = [];
    const run = nextFrame!;
    nextFrame = null;
    run((time += 16));
  }
  function press(key: string) {
    const event = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} };
    listeners.keydown.forEach((fn) => fn(event));
    tick();
    listeners.keyup.forEach((fn) => fn(event));
  }
  tick();

  /** The hero currently highlighted on the picker, identified by its power text. */
  function highlighted(): string {
    const hero = CHARACTERS.find((c) => drawn.includes(getHeroPowerDescriptionById(c.id as HeroId)));
    if (!hero) throw new Error("hero select is not on screen: " + drawn.join(" | "));
    return hero.id;
  }
  function picking(): 1 | 2 {
    highlighted();
    return drawn.some((text) => text.startsWith("PLAYER 2")) ? 2 : 1;
  }
  return {
    press,
    bestLines: () => drawn.filter(text => text.startsWith("Best score")),
    highlighted,
    picking,
    open(players: 1 | 2) { press(String(players)); press("Enter"); },
    /** Leave a running game for the title screen. */
    quit() { press("Escape"); },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, "localStorage");
});

describe("remembered hero across selection flows", () => {
  it("remembers a confirmed solo hero in the same session and after reload", async () => {
    const storage = memoryStorage();
    const first = await boot(storage);
    first.open(1);
    expect(first.highlighted()).toBe("sparks");
    first.press("ArrowRight");
    first.press("ArrowRight");
    first.press("Enter");
    expect(storage.data.get(P1_KEY)).toBe("buddy");
    expect(storage.data.has(P2_KEY)).toBe(false);
    first.quit();
    first.open(1);
    expect(first.highlighted()).toBe("buddy");

    const reloaded = await boot(storage);
    reloaded.open(1);
    expect(reloaded.highlighted()).toBe("buddy");
  });

  it("remembers the hero confirmed with Space", async () => {
    const storage = memoryStorage();
    const game = await boot(storage);
    game.open(1);
    game.press("ArrowRight");
    game.press(" ");
    expect(storage.data.get(P1_KEY)).toBe("ginny");
  });

  it("does not remember a highlight that was never confirmed", async () => {
    const storage = memoryStorage();
    const game = await boot(storage);
    game.open(2);
    game.press("ArrowRight");
    game.press("Escape");
    expect(storage.data.has(P1_KEY)).toBe(false);
    expect(storage.data.has(P2_KEY)).toBe(false);
  });

  it("keeps both players independent across sessions and player-count changes", async () => {
    const storage = memoryStorage(new Map([[P1_KEY, "buddy"], [P2_KEY, "luna"]]));
    const game = await boot(storage);
    game.open(2);
    expect(game.highlighted()).toBe("buddy");
    game.press("Enter");
    expect(game.picking()).toBe(2);
    expect(game.highlighted()).toBe("luna");
    game.press("Enter");
    game.quit();

    game.open(1);
    expect(game.highlighted()).toBe("buddy");
    game.press("ArrowRight");
    game.press("Enter");
    expect(storage.data.get(P1_KEY)).toBe("bitsy");
    expect(storage.data.get(P2_KEY)).toBe("luna");

    const reloaded = await boot(storage);
    reloaded.open(2);
    expect(reloaded.highlighted()).toBe("bitsy");
    reloaded.press("Enter");
    expect(reloaded.highlighted()).toBe("luna");
  });

  it.each([
    ["ginny", "buddy"],
    ["luna", "sparks"],
  ])("moves player 2 off taken %s to %s", async (remembered, expected) => {
    const storage = memoryStorage(new Map([[P1_KEY, remembered], [P2_KEY, remembered]]));
    const game = await boot(storage);
    game.open(2);
    game.press("Enter");
    expect(game.picking()).toBe(2);
    expect(game.highlighted()).toBe(expected);
    // Merely being moved is not a confirmation.
    expect(storage.data.get(P2_KEY)).toBe(remembered);
    game.press("Enter");
    expect(storage.data.get(P2_KEY)).toBe(expected);
  });

  it("Escape from player 2 restores player 1, then player 2 starts from memory again", async () => {
    const storage = memoryStorage(new Map([[P1_KEY, "buddy"], [P2_KEY, "luna"]]));
    const game = await boot(storage);
    game.open(2);
    game.press("ArrowRight");
    game.press("Enter");
    game.press("ArrowLeft");
    game.press("Escape");
    expect(game.picking()).toBe(1);
    expect(game.highlighted()).toBe("bitsy");
    game.press("Enter");
    expect(game.highlighted()).toBe("luna");
  });
});

describe("random pick and undo with remembered heroes", () => {
  it("undoes repeated random rolls back to the remembered hero", async () => {
    const storage = memoryStorage(new Map([[P1_KEY, "buddy"]]));
    const game = await boot(storage);
    game.open(1);
    const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
    game.press("r");
    expect(game.highlighted()).toBe("luna");
    random.mockReturnValue(0);
    game.press("r");
    expect(game.highlighted()).toBe("sparks");
    game.press("Escape");
    expect(game.highlighted()).toBe("buddy");
    expect(storage.data.get(P1_KEY)).toBe("buddy");
  });

  it("never rolls player 1's hero for player 2, and Escape undoes before going back", async () => {
    const storage = memoryStorage(new Map([[P1_KEY, "sparks"], [P2_KEY, "bitsy"]]));
    const game = await boot(storage);
    game.open(2);
    game.press("Enter");
    vi.spyOn(Math, "random").mockReturnValue(0);
    game.press("r");
    expect(game.highlighted()).toBe("ginny");
    game.press("Escape");
    expect(game.picking()).toBe(2);
    expect(game.highlighted()).toBe("bitsy");
    game.press("Escape");
    expect(game.picking()).toBe(1);
    expect(game.highlighted()).toBe("sparks");
  });

  it("remembers a randomly picked hero once confirmed", async () => {
    const storage = memoryStorage();
    const game = await boot(storage);
    game.open(1);
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    game.press("r");
    game.press("Enter");
    expect(storage.data.get(P1_KEY)).toBe("luna");
  });
});

describe("unchanged behavior without usable memory", () => {
  it.each<[string, () => StorageMode]>([
    ["no remembered hero", () => memoryStorage()],
    ["unknown stored values", () => memoryStorage(new Map([[P1_KEY, "nobody"], [P2_KEY, "GINNY"]]))],
    ["throwing storage methods", () => "throwing-methods"],
    ["a throwing localStorage property", () => "throwing-property"],
  ])("starts as before with %s", async (_name, storage) => {
    const game = await boot(storage());
    game.open(2);
    expect(game.highlighted()).toBe("sparks");
    game.press("ArrowRight");
    game.press("ArrowRight");
    game.press("Enter");
    // Player 2 has always started on the hero after player 1's pick.
    expect(game.picking()).toBe(2);
    expect(game.highlighted()).toBe("bitsy");
    game.press("Escape");
    expect(game.highlighted()).toBe("buddy");
    game.press("Enter");
    game.press("Enter");
    game.quit();
  });

  it("applies one player's memory without changing the other's default", async () => {
    const game = await boot(memoryStorage(new Map([[P1_KEY, "bitsy"]])));
    game.open(2);
    expect(game.highlighted()).toBe("bitsy");
    game.press("Enter");
    expect(game.highlighted()).toBe("luna");
  });
});

describe("mode selection best score", () => {
  const key = "goodcat.scoreboard.v1";
  const row = (score: unknown) => ({ name: "CAT", score, date: "2026-01-01" });
  const invalid = [null, false, {}, row("99999"), row(-1), row(99999.5), row(Number.MAX_SAFE_INTEGER + 1)];
  const mixed = JSON.stringify({
    p1: [row(7), ...invalid, row(12345), row(8)],
    p2: [row(67890)],
  });

  async function checkModes(raw: string | undefined, first: string, second: string, savedTwo = false) {
    const storage = memoryStorage();
    if (raw !== undefined) storage.data.set(key, raw);
    if (savedTwo) storage.data.set("goodcat.playerCount", "2");
    const write = vi.spyOn(storage, "setItem");
    const remove = vi.spyOn(storage, "removeItem");
    const clear = vi.spyOn(storage, "clear");
    const game = await boot(storage);
    function unchanged() {
      expect(storage.data.get(key)).toBe(raw);
      expect(write.mock.calls.map(([k]) => k)).not.toContain(key);
      expect(remove).not.toHaveBeenCalledWith(key);
      expect(clear).not.toHaveBeenCalled();
    }
    function check(players: string, value: string) {
      expect(game.bestLines()).toEqual([`Best score (${players}): ${value}`]);
      unchanged();
    }
    check(savedTwo ? "2 PLAYERS" : "1 PLAYER", first);
    game.press(savedTwo ? "ArrowLeft" : "ArrowRight");
    check(savedTwo ? "1 PLAYER" : "2 PLAYERS", second);
    game.press(savedTwo ? "ArrowRight" : "ArrowLeft");
    check(savedTwo ? "2 PLAYERS" : "1 PLAYER", first);
    game.press(savedTwo ? " " : "Enter");
    expect(game.picking()).toBe(1);
    unchanged();
  }

  it("shows unsorted maxima in plain digits and restores the first mode", async () => {
    await checkModes(mixed, "12345", "67890");
  });

  it("starts with the remembered two-player mode", async () => {
    await checkModes(mixed, "67890", "12345", true);
  });

  it("distinguishes zero from empty and invalid lists", async () => {
    for (const p2 of [[], invalid]) {
      await checkModes(JSON.stringify({ p1: [row(0)], p2 }), "0", "No scores yet");
    }
  });

  it.each([undefined, "{", '{"p1":{},"p2":[]}'])("handles missing or malformed data %s", async raw => {
    await checkModes(raw, "No scores yet", "No scores yet");
  });

  it.each(["throwing-property", "throwing-methods"] as const)("keeps selection usable with %s", async mode => {
    const game = await boot(mode);
    expect(game.bestLines()).toEqual(["Best score (1 PLAYER): No scores yet"]);
    game.press("ArrowRight");
    expect(game.bestLines()).toEqual(["Best score (2 PLAYERS): No scores yet"]);
    game.press("Enter");
    expect(game.picking()).toBe(1);
  });
});
