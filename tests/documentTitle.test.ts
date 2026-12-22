// Drives the real game through keyboard, focus and animation-frame events and
// observes only document.title plus what the player can see on screen.
import { afterEach, describe, expect, it, vi } from "vitest";

/** Not the shipped title, so a hard-coded restore value cannot pass. */
const SENTINEL = "Sentinel — Page Title 🐾";
const SHIPPED = "Super Kitties — Kitty Rescue!";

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

function element(extra: Record<string, unknown> = {}): any {
  return anything({
    hidden: false,
    textContent: "",
    style: anything(),
    getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }),
    ...extra,
  });
}

type Listeners = Record<string, ((event: unknown) => void)[]>;

async function boot(baseline = SENTINEL) {
  vi.resetModules();
  const windowListeners: Listeners = {};
  const documentListeners: Listeners = {};
  const listen = (into: Listeners) => (type: string, fn: (event: unknown) => void) => { (into[type] ??= []).push(fn); };
  const emit = (from: Listeners, type: string, event: unknown = {}) => (from[type] ?? []).forEach((fn) => fn(event));
  let nextFrame: ((time: number) => void) | null = null;
  let time = 0;
  let drawn: string[] = [];
  let title = baseline;
  const writes: string[] = [];

  const ctx = anything({ fillText: (text: string) => { drawn.push(String(text)); } });
  const elements = new Map<string, any>();
  const canvas = element({ width: 960, height: 640, getContext: () => ctx });
  const storage = { getItem: () => null, setItem() {}, removeItem() {} };
  const doc = {
    get title() { return title; },
    set title(value: string) { title = String(value); writes.push(title); },
    hidden: false,
    visibilityState: "visible",
    getElementById: (id: string) => {
      if (id === "game") return canvas;
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    documentElement: element(),
    createElement: () => element(),
    addEventListener: listen(documentListeners),
  };
  vi.stubGlobal("window", {
    addEventListener: listen(windowListeners),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    localStorage: storage,
  });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("Audio", function () { return anything({ play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => {
    if (fn.name === "frame") nextFrame = fn;
    return 1;
  });
  vi.spyOn(performance, "now").mockImplementation(() => time);

  await import("../src/main");

  /** Run one animation frame, `ms` after the previous one. */
  function tick(ms = 16) {
    drawn = [];
    const run = nextFrame!;
    nextFrame = null;
    run((time += ms));
  }
  const event = (key: string, repeat = false) => ({ key, repeat, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} });
  const down = (key: string, repeat = false) => { emit(windowListeners, "keydown", event(key, repeat)); tick(0); };
  const up = (key: string) => { emit(windowListeners, "keyup", event(key)); tick(0); };
  const press = (key: string) => { down(key); up(key); };
  tick();

  const hint = () => String(elements.get("small-title")?.textContent ?? "");
  return {
    baseline,
    paused: `Paused ${baseline}`,
    writes,
    tick,
    press,
    down,
    up,
    get title() { return title; },
    /** What the player sees, independent of document.title. */
    screen(): "title" | "picker" | "playing" | "paused" | "other" {
      if (hint().includes("Enter play")) return "title";
      if (hint().includes("Enter confirm") && hint().includes("choose")) return "picker";
      if (hint().includes("P pause")) return "playing";
      if (hint().includes("P resume") || hint().includes("Escape cancel")) return "paused";
      return "other";
    },
    drawn: () => drawn,
    start(players: 1 | 2) {
      press(String(players));
      press("Enter");
      press("Enter");
      if (players === 2) press("Enter");
      tick();
    },
    blur() { emit(windowListeners, "blur"); tick(0); },
    focus() { emit(windowListeners, "focus"); tick(0); },
    visibility(hidden: boolean) {
      doc.hidden = hidden;
      doc.visibilityState = hidden ? "hidden" : "visible";
      emit(documentListeners, "visibilitychange");
      tick(0);
    },
  };
}

type Game = Awaited<ReturnType<typeof boot>>;

function expectPaused(game: Game) {
  expect(game.screen()).toBe("paused");
  expect(game.title).toBe(game.paused);
}

function expectRunning(game: Game) {
  expect(game.screen()).toBe("playing");
  expect(game.title).toBe(game.baseline);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each([1, 2] as const)("document title in %i-player mode", (players) => {
  async function playing() {
    const game = await boot();
    game.start(players);
    return game;
  }
  async function pausedGame() {
    const game = await playing();
    game.press("p");
    return game;
  }

  it("is unchanged on the title screen, picker and during play", async () => {
    const game = await boot();
    expect(game.screen()).toBe("title");
    expect(game.title).toBe(SENTINEL);
    game.press(String(players));
    game.press("Enter");
    expect(game.screen()).toBe("picker");
    expect(game.title).toBe(SENTINEL);
    game.press("Enter");
    if (players === 2) game.press("Enter");
    game.tick();
    expectRunning(game);
    expect(game.writes.every((value) => value === SENTINEL)).toBe(true);
  });

  it.each(["p", "P"])("prefixes on %s and restores on resume, repeatedly without stacking", async (key) => {
    const game = await playing();
    for (let i = 0; i < 3; i++) {
      game.press(key);
      expectPaused(game);
      game.tick(5000);
      expectPaused(game);
      game.press(key);
      expectRunning(game);
    }
    expect(game.writes.filter((value) => value !== game.baseline && value !== game.paused)).toEqual([]);
  });

  it("ignores a held or auto-repeated P", async () => {
    const game = await playing();
    game.down("p");
    game.down("p", true);
    game.down("p");
    expectPaused(game);
    game.up("p");
    expectPaused(game);
  });

  it("is prefixed after blur and stays so after focus returns until resumed", async () => {
    const game = await playing();
    game.blur();
    expectPaused(game);
    game.blur();
    game.focus();
    expectPaused(game);
    game.press("p");
    expectRunning(game);
  });

  it("is prefixed when the tab is hidden and the window blurs", async () => {
    const game = await playing();
    game.visibility(true);
    game.blur();
    expectPaused(game);
    game.visibility(false);
    game.focus();
    expectPaused(game);
    game.press("p");
    expectRunning(game);
  });

  it("stays prefixed when a manually paused game loses visibility and focus", async () => {
    const game = await pausedGame();
    game.visibility(true);
    game.blur();
    game.visibility(false);
    expectPaused(game);
  });

  it.each(["c", "C"])("stays prefixed for the whole countdown started with %s", async (key) => {
    const game = await pausedGame();
    game.press(key);
    for (const [ms, digit] of [[0, "3"], [999, "3"], [1, "2"], [999, "2"], [1, "1"], [999, "1"]] as const) {
      game.tick(ms);
      expect(game.drawn()).toContain(digit);
      expectPaused(game);
    }
    game.tick(1);
    expectRunning(game);
  });

  it("stays prefixed when P cancels a countdown", async () => {
    const game = await pausedGame();
    game.press("c");
    game.tick(1500);
    game.press("p");
    game.tick(10_000);
    expectPaused(game);
    game.press("p");
    expectRunning(game);
  });

  it("stays prefixed when blur cancels a countdown", async () => {
    const game = await pausedGame();
    game.press("c");
    game.tick(2000);
    game.blur();
    game.tick(10_000);
    expectPaused(game);
  });

  it.each(["r", "t"])("stays prefixed while the %s confirmation is open, cancelled or blurred", async (key) => {
    const game = await pausedGame();
    game.press(key);
    expectPaused(game);
    game.press("Escape");
    expectPaused(game);
    game.press(key);
    game.blur();
    expectPaused(game);
  });

  it.each(["p", "c"])("keeps a restarted game prefixed until %s resumes it", async (resumeKey) => {
    const game = await pausedGame();
    game.press("r");
    const before = game.writes.length;
    game.press("Enter");
    game.tick(10_000);
    expectPaused(game);
    // The title must not flicker back to unpaused while restarting.
    expect(game.writes.slice(before).filter((value) => value !== game.paused)).toEqual([]);
    game.press(resumeKey);
    if (resumeKey === "c") {
      game.tick(2999);
      expectPaused(game);
      game.tick(1);
    }
    expectRunning(game);
  });

  it("restores the exact title on returning to the title screen from pause", async () => {
    const game = await pausedGame();
    game.press("t");
    game.press("Enter");
    expect(game.screen()).toBe("title");
    expect(game.title).toBe(game.baseline);
    game.blur();
    expect(game.title).toBe(game.baseline);
    game.start(players);
    expectRunning(game);
    game.press("p");
    expectPaused(game);
  });

  it("keeps the exact title when Escape leaves running play", async () => {
    const game = await playing();
    game.press("Escape");
    expect(game.screen()).toBe("title");
    expect(game.title).toBe(game.baseline);
  });
});

describe("document title outside gameplay", () => {
  it("is not prefixed by P, C, blur or hiding on the title screen or picker", async () => {
    const game = await boot();
    for (const screen of ["title", "picker"] as const) {
      expect(game.screen()).toBe(screen);
      game.press("p");
      game.press("c");
      game.visibility(true);
      game.blur();
      game.visibility(false);
      expect(game.screen()).toBe(screen);
      expect(game.title).toBe(SENTINEL);
      game.press("Enter");
    }
  });

  it("prefixes the shipped page title exactly", async () => {
    const game = await boot(SHIPPED);
    game.start(1);
    game.press("p");
    expect(game.title).toBe("Paused Super Kitties — Kitty Rescue!");
    game.press("p");
    expect(game.title).toBe(SHIPPED);
  });
});
