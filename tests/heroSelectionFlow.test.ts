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
  };
}

type StorageMode = ReturnType<typeof memoryStorage> | "throwing-methods" | "throwing-property";

async function boot(storage: StorageMode) {
  vi.resetModules();
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let nextFrame: ((time: number) => void) | null = null;
  let time = 0;
  let drawn: string[] = [];
  let frameScene: string[] = [];
  let lastText = "";
  let highlightedPlayerCount: 1 | 2 = 1;
  const scoreElement = element({ textContent: "0" });

  const ctx = anything({
    fillText: (text: string, x: number, y: number) => { lastText = String(text); drawn.push(lastText); frameScene.push(`text:${lastText}@${x},${y}`); },
    fillRect: (x: number, y: number, width: number, height: number) => { frameScene.push(`rect:${x},${y},${width},${height}`); },
    drawImage: (...args: unknown[]) => { frameScene.push(`image:${args.slice(1).join(",")}`); },
    stroke: () => {
      if (lastText === "1 PLAYER") highlightedPlayerCount = 1;
      if (lastText === "2 PLAYERS") highlightedPlayerCount = 2;
    },
  });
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
      if (!elements.has(id)) elements.set(id, id === "score" ? scoreElement : element());
      return elements.get(id);
    },
    documentElement: element(),
    createElement: () => element(),
    addEventListener() {},
  });
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("performance", { now: () => time });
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
    frameScene = [];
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
    advance(ms: number) {
      let left = ms;
      while (left > 0) {
        const step = Math.min(16, left);
        const run = nextFrame!; nextFrame = null; run((time += step));
        left -= step;
      }
    },
    highlighted,
    picking,
    titleHighlight() { tick(); return highlightedPlayerCount; },
    savedPlayerCount() { return storage !== "throwing-methods" && storage !== "throwing-property" ? Number(storage.data.get("goodcat.playerCount") ?? "1") : 1; },
    visible() { tick(); return [...drawn]; },
    scene() { tick(); return [...frameScene]; },
    storageSnapshot() { return [...(storage === "throwing-methods" || storage === "throwing-property" ? [] : storage.data.entries())]; },
    score() { return scoreElement.textContent; },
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
  it("keeps title selection and saved player count intact through the keyboard guide", async () => {
    const storage = memoryStorage(new Map([["goodcat.playerCount", "1"]]));
    const game = await boot(storage);

    game.press("ArrowRight");
    expect(game.titleHighlight()).toBe(2);
    expect(game.savedPlayerCount()).toBe(1);

    game.press("h");
    expect(game.visible()).toContain("KEYBOARD GUIDE");
    game.press("ArrowRight");
    expect(game.savedPlayerCount()).toBe(1);
    game.press("ArrowDown");
    expect(game.savedPlayerCount()).toBe(1);
    game.press("ArrowLeft");
    expect(game.savedPlayerCount()).toBe(1);
    game.press("ArrowUp");
    expect(game.savedPlayerCount()).toBe(1);
    game.press("h");
    expect(game.visible()).toContain("How many players?");
    expect(game.titleHighlight()).toBe(2);
    expect(game.savedPlayerCount()).toBe(1);

    game.press("h");
    expect(game.visible()).toContain("KEYBOARD GUIDE");
    game.press("Escape");
    expect(game.visible()).toContain("How many players?");
    expect(game.titleHighlight()).toBe(2);
    expect(game.savedPlayerCount()).toBe(1);

    game.press("Enter");
    expect(storage.data.get("goodcat.playerCount")).toBe("2");
    expect(game.picking()).toBe(1);
    game.press("Enter");
    game.press("Enter");
    game.press("p");
    expect(game.visible()).toContain("PAUSED");
    game.press("h");
    expect(game.visible()).toContain("KEYBOARD GUIDE");
    expect(game.visible()).toContain("1/3");
    game.press("ArrowRight");
    expect(game.visible()).toContain("2/3");
    game.press("h");
    expect(game.visible()).toContain("PAUSED");
    expect(game.visible()).not.toContain("KEYBOARD GUIDE");
    game.press("h");
    expect(game.visible()).toContain("KEYBOARD GUIDE");
    game.press("Escape");
    expect(game.visible()).toContain("PAUSED");
    expect(game.visible()).not.toContain("KEYBOARD GUIDE");
  });

  it("preserves a one-player highlight when the saved count is two", async () => {
    const storage = memoryStorage(new Map([["goodcat.playerCount", "2"]]));
    const game = await boot(storage);

    game.press("ArrowLeft");
    expect(game.titleHighlight()).toBe(1);
    expect(game.savedPlayerCount()).toBe(2);
    game.press("h");
    expect(game.visible()).toContain("KEYBOARD GUIDE");
    game.press("ArrowDown");
    game.press("ArrowRight");
    game.press("ArrowUp");
    expect(game.savedPlayerCount()).toBe(2);
    game.press("Escape");
    expect(game.visible()).toContain("How many players?");
    expect(game.titleHighlight()).toBe(1);
    expect(game.savedPlayerCount()).toBe(2);
  });

  it.each([1, 2] as const)("freezes the paused game behind the guide for %i player(s)", async (players) => {
    const storage = memoryStorage();
    const game = await boot(storage);
    game.open(players);
    game.press("Enter");
    if (players === 2) game.press("Enter");
    game.advance(1000);
    game.press("p");
    const pausedFrame = game.visible();
    const pausedScene = game.scene();
    expect(pausedScene.some((item) => item.startsWith("text:LEVEL "))).toBe(true);
    const pausedScore = game.score();
    const pausedStorage = game.storageSnapshot();

    game.press("h");
    expect(game.visible()).toContain("KEYBOARD GUIDE");
    game.press("p");
    expect(game.visible()).toContain("KEYBOARD GUIDE");
    game.press("o");
    expect(game.visible()).toContain("KEYBOARD GUIDE");
    game.press("h");
    expect(game.visible()).toContain("PAUSED");
    expect(game.visible()).not.toContain("KEYBOARD GUIDE");
    expect(game.storageSnapshot()).toEqual(pausedStorage);

    game.press("h");
    expect(game.visible()).toContain("KEYBOARD GUIDE");
    game.advance(2500);
    const guideAfterWait = game.visible();
    expect(guideAfterWait).toContain("KEYBOARD GUIDE");
    expect(game.score()).toBe(pausedScore);
    expect(game.storageSnapshot()).toEqual(pausedStorage);
    const guideScene = game.scene();
    const guideOverlayStart = guideScene.findIndex((item) => item.startsWith("text:KEYBOARD GUIDE"));
    expect(guideOverlayStart).toBeGreaterThanOrEqual(0);
    expect(guideScene.slice(0, guideOverlayStart)).toEqual(pausedScene);
    game.press("Escape");
    const afterExit = game.visible();
    expect(afterExit).toContain("PAUSED");
    expect(afterExit).not.toContain("KEYBOARD GUIDE");
    expect(game.scene()).toEqual(pausedScene);
    expect(afterExit.filter((text) => text !== "PAUSED")).toEqual(pausedFrame.filter((text) => text !== "PAUSED"));
    expect(game.score()).toBe(pausedScore);
    expect(game.storageSnapshot()).toEqual(pausedStorage);

    game.press("p");
    expect(game.scene().some((item) => item.startsWith("text:LEVEL "))).toBe(true);
    game.advance(1000);
    expect(game.scene().some((item) => item.startsWith("text:LEVEL "))).toBe(true);
    expect(game.visible()).not.toContain("PAUSED");
  });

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
