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
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => data.clear(),
  };
}

type StorageMode = undefined | ReturnType<typeof memoryStorage> | "throwing-methods" | "throwing-property";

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
    tick,
    bestLabels: () => drawn.filter(text => text.startsWith("Local best")),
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

describe("local best on mode selection", () => {
  const key = "goodcat.scoreboard.v1";
  const empty1P = ["Local best (1P) — no score yet"];
  const empty2P = ["Local best (2P) — no score yet"];

  function readOnlyStorage(raw?: string) {
    const storage = memoryStorage();
    if (raw !== undefined) storage.data.set(key, raw);
    const writes = [vi.spyOn(storage, "setItem"), vi.spyOn(storage, "removeItem"), vi.spyOn(storage, "clear")];
    return {
      storage,
      assertUnchanged() {
        for (const write of writes) expect(write).not.toHaveBeenCalled();
        expect(storage.data.get(key)).toBe(raw);
      },
    };
  }

  it("renders the unsorted maximum in plain digits and refreshes on return", async () => {
    const { storage, assertUnchanged } = readOnlyStorage(JSON.stringify({
      p1: [8, 12345, 4].map(score => ({ score })),
      p2: [{ score: 42 }, { score: 9000 }],
    }));
    const reads = vi.spyOn(storage, "getItem");
    const game = await boot(storage);
    expect(game.bestLabels()).toEqual(["Local best (1P) 12345"]);
    game.tick();
    expect(reads.mock.calls.filter(([k]) => k === key)).toHaveLength(1);
    game.press("ArrowRight");
    expect(game.bestLabels()).toEqual(["Local best (2P) 9000"]);
    game.press("ArrowLeft");
    expect(game.bestLabels()).toEqual(["Local best (1P) 12345"]);
    assertUnchanged();
    game.press("Enter");
    expect(game.picking()).toBe(1);
    storage.data.set(key, '{"p1":[{"score":54321}]}');
    game.press("Escape");
    expect(game.bestLabels()).toEqual(["Local best (1P) 54321"]);
  });

  it("starts on the remembered mode and distinguishes zero from invalid data", async () => {
    const { storage, assertUnchanged } = readOnlyStorage(JSON.stringify({
      p1: "broken",
      p2: [null, [], {}, ...["99", true, -1, 2.5, 2 ** 53, 0, 0].map(score => ({ score }))],
    }));
    storage.data.set("goodcat.playerCount", "2");
    const game = await boot(storage);
    expect(game.bestLabels()).toEqual(["Local best (2P) 0"]);
    for (const [left, right] of [["1", "2"], ["a", "d"]]) {
      game.press(left);
      expect(game.bestLabels()).toEqual(empty1P);
      game.press(right);
      expect(game.bestLabels()).toEqual(["Local best (2P) 0"]);
    }
    assertUnchanged();
  });

  it.each([undefined, "{", "null", "[]", '{"p1":[],"p2":[{"score":-1},{"score":1e400}]}'])(
    "leaves missing or invalid data untouched (%s)", async raw => {
      const { storage, assertUnchanged } = readOnlyStorage(raw);
      const game = await boot(storage);
      expect(game.bestLabels()).toEqual(empty1P);
      game.press("ArrowRight");
      expect(game.bestLabels()).toEqual(empty2P);
      assertUnchanged();
      game.press("Enter");
      expect(game.picking()).toBe(1);
    },
  );

  it.each([undefined, "throwing-methods", "throwing-property"] as const)(
    "keeps selection usable without storage (%s)", async storage => {
      const game = await boot(storage);
      expect(game.bestLabels()).toEqual(empty1P);
      game.press("2");
      expect(game.bestLabels()).toEqual(empty2P);
      game.press("Enter");
      game.press("Enter");
      expect(game.picking()).toBe(2);
    },
  );
});
