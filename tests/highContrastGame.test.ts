// Boots the real game for every case and drives it through its registered window
// key handlers, watching the status line, the canvas and localStorage.
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const KEY = "goodcat.highContrast";
const QUERY = "(prefers-contrast: more)";

type System = "more" | "not-more" | "unavailable" | "throwing";
type Setting = "On" | "Off";
type Listener = (event: unknown) => void;

const SYSTEMS: System[] = ["more", "not-more", "unavailable", "throwing"];

/** Accepts any property access or call, for canvas, audio and DOM stubs. */
function anything(own: Record<string | symbol, unknown> = {}): any {
  return new Proxy(function () {} as any, {
    get(_t, key) {
      if (key in own) return own[key];
      if (key === Symbol.toPrimitive) return () => 0;
      if (key === "then") return undefined;
      return (own[key] = anything());
    },
    set(_t, key, value) { own[key] = value; return true; },
    apply: () => anything(),
    construct: () => anything(),
  });
}

function mediaFor(system: System): ((query: string) => unknown) | undefined {
  if (system === "unavailable") return undefined;
  return (query: string) => {
    if (system === "throwing") throw new Error("matchMedia blocked");
    return { media: query, matches: system === "more" && query === QUERY, addEventListener() {}, removeEventListener() {} };
  };
}

/** A fresh page load. Passing the same `data` again is a reload of the same browser. */
async function boot(system: System, data = new Map<string, string>()) {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  const listeners: Record<string, Listener[]> = {};
  let drawn: string[] = [];
  const ctx = anything({
    fillText: (text: string) => { drawn.push(String(text)); },
    measureText: () => ({ width: 10 }),
  });
  const element = (own: Record<string, unknown> = {}) => anything({
    hidden: false, textContent: "", getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }), ...own,
  });
  const canvas = element({ width: 960, height: 640, getContext: () => ctx });
  const elements = new Map<string, any>([["game", canvas]]);
  const byId = (id: string) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const add = (type: string, fn: Listener) => { (listeners[type] ??= []).push(fn); };
  const matchMedia = mediaFor(system);
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("matchMedia", matchMedia);
  vi.stubGlobal("window", { localStorage: storage, addEventListener: add, ...(matchMedia ? { matchMedia } : {}) });
  vi.stubGlobal("document", {
    title: "Super Kitties",
    getElementById: byId,
    documentElement: element(),
    createElement: () => element(),
    addEventListener: add,
  });
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("Audio", function () { return anything({ play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  let nextFrame: (time: number) => void = () => {};
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => { nextFrame = fn; return 1; });
  await import("../src/main");

  /** Advances one frame; `drawn` then holds that frame only. */
  function frame() {
    drawn = [];
    nextFrame((time += 20));
  }
  function emit(type: "keydown" | "keyup", key: string, repeat = false) {
    const event = { key, repeat, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} };
    (listeners[type] ?? []).forEach((fn) => fn(event));
    frame();
  }
  function press(key: string) {
    emit("keydown", key);
    emit("keyup", key);
  }
  frame();
  return {
    data, emit, press,
    get drawn() { return drawn; },
    get status(): string { return byId("small-status").textContent; },
    get saved(): string | undefined { return data.get(KEY); },
  };
}

type Game = Awaited<ReturnType<typeof boot>>;
type Screen = "title" | "picker" | "playing" | "paused";

/** The status line always names the setting; the title and pause panels draw it on the canvas too. */
function expectContrast(game: Game, setting: Setting, screen: Screen = "title") {
  expect(game.status).toContain(`V contrast ${setting}`);
  if (screen === "title") expect(game.drawn.some((t) => t.startsWith(`High Contrast ${setting} (V)`))).toBe(true);
  if (screen === "paused") expect(game.drawn).toContain(`High Contrast ${setting} (V)`);
}

async function bootOn(screen: Screen, system: System, data?: Map<string, string>): Promise<Game> {
  const game = await boot(system, data);
  if (screen !== "title") {
    game.press("Enter");
    expect(game.drawn).toContain("PLAYER 1 — Choose your hero!");
  }
  if (screen === "playing" || screen === "paused") {
    game.press("Enter");
    expect(game.drawn).not.toContain("PLAYER 1 — Choose your hero!");
  }
  if (screen === "paused") {
    game.press("p");
    expect(game.drawn).toContain("PAUSED");
  }
  return game;
}

describe("High Contrast with no saved choice", () => {
  it.each([
    ["more", "On"],
    ["not-more", "Off"],
    ["unavailable", "Off"],
    ["throwing", "Off"],
  ] as [System, Setting][])("starts from a %s system setting as %s, without saving it", async (system, setting) => {
    const game = await boot(system);
    expectContrast(game, setting);
    expect(game.saved).toBeUndefined();
  });

  it("keeps following the system across reloads until V is pressed", async () => {
    const data = new Map<string, string>();
    expectContrast(await boot("more", data), "On");
    expectContrast(await boot("not-more", data), "Off");
    expectContrast(await boot("more", data), "On");
    expect(data.has(KEY)).toBe(false);
  });

  it.each(["playing", "paused"] as Screen[])("carries the system setting into the %s screen", async (screen) => {
    const game = await bootOn(screen, "more");
    expectContrast(game, "On", screen);
    expect(game.saved).toBeUndefined();
  });
});

describe("High Contrast with a saved choice", () => {
  const cases = SYSTEMS.flatMap((system) => [
    ["true", "On", system],
    ["false", "Off", system],
  ] as [string, Setting, System][]);

  it.each(cases)("uses saved %s (%s) when the system is %s", async (saved, setting, system) => {
    const game = await boot(system, new Map([[KEY, saved]]));
    expectContrast(game, setting);
    expect(game.saved).toBe(saved);
  });
});

describe("High Contrast chosen with V", () => {
  it.each([
    ["more", "Off", "false"],
    ["not-more", "On", "true"],
  ] as [System, Setting, string][])("saves the choice made on a %s system and keeps it after reload", async (system, setting, saved) => {
    const game = await boot(system);
    game.press("v");
    expectContrast(game, setting);
    expect(game.saved).toBe(saved);
    for (const next of SYSTEMS) expectContrast(await boot(next, game.data), setting);
    expect(game.saved).toBe(saved);
  });

  it("saves a choice toggled back to the system value", async () => {
    const game = await boot("more");
    game.press("v");
    game.press("v");
    expectContrast(game, "On");
    expect(game.saved).toBe("true");
    expectContrast(await boot("not-more", game.data), "On");
  });

  const screens: Screen[] = ["title", "picker", "playing", "paused"];

  it.each(screens)("toggles both ways on the %s screen without a system preference", async (screen) => {
    const game = await bootOn(screen, "unavailable");
    expectContrast(game, "Off", screen);
    game.press("v");
    expectContrast(game, "On", screen);
    expect(game.saved).toBe("true");
    game.press("V");
    expectContrast(game, "Off", screen);
    expect(game.saved).toBe("false");
  });

  it.each(screens)("toggles once for a held V on the %s screen", async (screen) => {
    const game = await bootOn(screen, "unavailable");
    game.emit("keydown", "v");
    game.emit("keydown", "v", true);
    game.emit("keydown", "v", true);
    game.emit("keyup", "v");
    expectContrast(game, "On", screen);
    expect(game.saved).toBe("true");
  });

  it("ignores a repeated V with no first press, leaving the choice unset", async () => {
    const game = await boot("more");
    game.emit("keydown", "v", true);
    expectContrast(game, "On");
    expect(game.saved).toBeUndefined();
  });
});
