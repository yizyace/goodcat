// Boots the real game on stub page objects and sends keydowns with Ctrl or Meta
// held to the listeners it registers. Those belong to the browser: the game must
// neither prevent them nor act on them. tests/realGame.ts cannot send modifiers,
// so this file has its own small harness.
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const MUTED = "goodcat.soundMuted";
const MUSIC = "goodcat.musicVolume";
const EFFECTS = "goodcat.effectsVolume";
const CONTRAST = "goodcat.highContrast";
const FLASH = "goodcat.lowFlash";
const HINTS = "goodcat.gameplayHelpVisible";
const DRESS_UP = "goodcat.dressUp.v1";

const PAUSE_OVERLAY = "P: resume   C: countdown   R: restart   T: title";
const RESTART = "Restart? Enter: yes   Escape: cancel";
const TO_TITLE = "Return to title? Enter: yes   Escape: cancel";

const LETTERS = [..."abcdefghijklmnopqrstuvwxyz"];
const MODIFIERS = ["ctrlKey", "metaKey"] as const;
type Modifier = (typeof MODIFIERS)[number];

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

async function boot() {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let seed = 7;
  vi.spyOn(Math, "random").mockImplementation(() => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);

  // A saved score, so that the title screen offers O.
  const board = { p1: [{ name: "AAA", score: 5, date: "2026-01-01" }], p2: [] };
  const data = new Map([
    ["goodcat.scoreboard.v1", JSON.stringify(board)],
    [MUTED, "false"], [MUSIC, "50"], [EFFECTS, "50"], [CONTRAST, "false"], [FLASH, "false"], [HINTS, "true"],
  ]);
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  };
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  const listen = (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); };
  let drawn: string[] = [];
  let points: { x: number; y: number }[] = [];
  const context = anything({
    fillText: (text: string) => { drawn.push(String(text)); },
    translate: (x: number, y: number) => { points.push({ x, y }); },
  });
  const element = (own: Record<string, unknown> = {}) => anything({
    hidden: false, textContent: "", style: anything(),
    getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }), ...own,
  });
  const elements = new Map<string, any>();
  const canvas = element({ width: 960, height: 640, getContext: () => context });
  const byId = (id: string) => {
    if (id === "game") return canvas;
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  // Saving a picture makes a canvas or a link, so this shows that one was started.
  const created: string[] = [];
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", {
    localStorage: storage,
    addEventListener: listen,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  vi.stubGlobal("document", {
    getElementById: byId,
    documentElement: element(),
    createElement: (tag: string) => { created.push(tag); return element({ getContext: () => context }); },
    addEventListener: listen,
  });
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("Audio", function () { return anything({ paused: true, play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  let nextFrame: ((time: number) => void) | null = null;
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => {
    if (fn.name === "frame") nextFrame = fn;
    return 1;
  });
  await import("../src/main");

  function tick(ms = 16) {
    drawn = [];
    points = [];
    time += ms;
    vi.advanceTimersByTime(ms);
    const run = nextFrame!;
    nextFrame = null;
    run(time);
  }
  /** Sends a keydown and says whether the game prevented it. */
  function down(key: string, modifiers: Partial<Record<Modifier | "shiftKey", boolean>> = {}) {
    const preventDefault = vi.fn();
    const event = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault, ...modifiers };
    listeners.keydown.forEach((fn) => fn(event));
    return preventDefault.mock.calls.length > 0;
  }
  const up = (key: string) => listeners.keyup.forEach((fn) => fn({ key }));
  function press(key: string) { down(key); tick(); up(key); tick(); }
  tick();

  const shows = (text: string) => drawn.some((d) => d.includes(text));
  return {
    tick, down, up, press, shows, created,
    stored: (): Record<string, string> => Object.fromEntries(data),
    /** What can be seen: the canvas text of the last frame and the page header. */
    screen: () => ({ canvas: [...drawn], header: String(byId("score").textContent) }),
    /** A hero is drawn at its position and then moved only by its little bob. */
    hero: () => {
      const { x, y } = points[points.findLastIndex((p, i) => points[i + 1]?.x === 0 && Math.abs(points[i + 1].y) <= 2 && p.x > 0)];
      return { x, y };
    },
  };
}

type Game = Awaited<ReturnType<typeof boot>>;

interface Screen {
  name: string;
  enter: (game: Game) => void;
  check: (game: Game) => void;
}

const startLevel = (game: Game) => { game.press("1"); game.press("Enter"); game.press("Enter"); };
const pause = (game: Game) => { startLevel(game); game.press("p"); };
const shows = (...texts: string[]) => (game: Game) => { for (const text of texts) expect(game.shows(text), text).toBe(true); };
const playing = (game: Game) => {
  expect(game.shows("Level 1 of")).toBe(true);
  expect(game.shows("PAUSED")).toBe(false);
};

const TITLE: Screen = { name: "the title screen", enter: () => {}, check: shows("How many players?") };
const PICKER: Screen = { name: "the hero picker", enter: (g) => { g.press("1"); g.press("Enter"); }, check: shows("Choose your hero!") };
const LEVEL: Screen = { name: "a level", enter: startLevel, check: playing };
const PAUSED: Screen = { name: "the pause screen", enter: pause, check: shows(PAUSE_OVERLAY) };

const SCREENS: Screen[] = [
  TITLE, PICKER, LEVEL, PAUSED,
  { name: "the title keyboard guide", enter: (g) => g.press("h"), check: shows("KEYBOARD GUIDE", "H or ESC: close guide") },
  { name: "the picker keyboard guide", enter: (g) => { PICKER.enter(g); g.press("h"); }, check: shows("H or ESC: close guide") },
  { name: "the restart question", enter: (g) => { pause(g); g.press("r"); }, check: shows(RESTART) },
  { name: "the return-to-title question", enter: (g) => { pause(g); g.press("t"); }, check: shows(TO_TITLE) },
];

describe.each(SCREENS)("Ctrl and Meta letters on $name", ({ enter, check }) => {
  describe.each(MODIFIERS)("with %s", (modifier) => {
    it.each(LETTERS)("leaves %s to the browser", async (letter) => {
      const game = await boot();
      enter(game);
      game.tick();
      check(game);
      for (const [key, shiftKey] of [[letter, false], [letter.toUpperCase(), false], [letter.toUpperCase(), true]] as const) {
        const before = { screen: game.screen(), stored: game.stored(), created: game.created.length };
        const prevented = game.down(key, { [modifier]: true, shiftKey });
        // Looked at while the key is still held, then again after its release.
        game.tick();
        const held = { screen: game.screen(), stored: game.stored(), created: game.created.length };
        game.up(key);
        game.tick();
        expect(prevented, `${key} was prevented`).toBe(false);
        expect(held, `${key} held`).toEqual(before);
        expect({ screen: game.screen(), stored: game.stored(), created: game.created.length }, `${key} released`).toEqual(before);
      }
    });
  });
});

describe.each(MODIFIERS)("game state with %s", (modifier) => {
  it.each(["w", "a", "s", "d", "W", "A", "S", "D"])("does not move the hero on %s", async (key) => {
    const game = await boot();
    startLevel(game);
    const start = game.hero();
    game.down(key, { [modifier]: true });
    for (let i = 0; i < 20; i++) game.tick();
    expect(game.hero()).toEqual(start);
    game.up(key);
  });

  it("does not count a letter as activity, so the level still pauses on time", async () => {
    const game = await boot();
    startLevel(game);
    game.down("x");
    game.up("x");
    game.tick(119_900);
    playing(game);
    for (const letter of LETTERS) { game.down(letter, { [modifier]: true }); game.up(letter); }
    game.tick(200);
    shows(PAUSE_OVERLAY)(game);
  });
});

describe.each([["lowercase", (k: string) => k], ["uppercase", (k: string) => k.toUpperCase()]] as const)("unmodified %s letters", (_case, as) => {
  const PREFERENCES: [string, string, string][] = [
    ["f", FLASH, "true"], ["v", CONTRAST, "true"], ["m", MUTED, "true"],
    ["j", MUSIC, "40"], ["k", MUSIC, "60"], ["u", EFFECTS, "40"], ["i", EFFECTS, "60"],
  ];

  describe.each([TITLE, PICKER, LEVEL, PAUSED])("on $name", ({ enter, check }) => {
    it.each(PREFERENCES)("%s changes only its preference", async (key, stored, value) => {
      const game = await boot();
      enter(game);
      const before = game.stored();
      game.press(as(key));
      check(game);
      expect(game.stored()).toEqual({ ...before, [stored]: value });
    });
  });

  it("H opens and closes both keyboard guides", async () => {
    for (const screen of [TITLE, PICKER]) {
      const game = await boot();
      screen.enter(game);
      game.press(as("h"));
      shows("H or ESC: close guide")(game);
      game.press(as("h"));
      screen.check(game);
    }
  });

  it("H toggles gameplay hints during a level", async () => {
    const game = await boot();
    startLevel(game);
    game.press(as("h"));
    expect(game.stored()[HINTS]).toBe("false");
    game.press(as("h"));
    expect(game.stored()[HINTS]).toBe("true");
  });

  it("O saves the top scores on the title screen", async () => {
    const game = await boot();
    const before = game.created.length;
    game.press(as("o"));
    expect(game.created.slice(before)).toContain("canvas");
  });

  it("X and Y dress up the hero on the picker", async () => {
    const game = await boot();
    PICKER.enter(game);
    game.press(as("x"));
    const cape = game.stored()[DRESS_UP];
    expect(cape).toBeDefined();
    game.press(as("y"));
    expect(game.shows("Y Hat:")).toBe(true);
    expect(game.stored()[DRESS_UP]).not.toBe(cape);
  });

  it("P pauses and resumes", async () => {
    const game = await boot();
    startLevel(game);
    game.press(as("p"));
    shows(PAUSE_OVERLAY)(game);
    game.press(as("p"));
    playing(game);
  });

  it.each([["r", RESTART], ["t", TO_TITLE]])("%s asks its question while paused", async (key, question) => {
    const game = await boot();
    pause(game);
    game.press(as(key));
    shows(question)(game);
  });

  it("C counts down and resumes", async () => {
    const game = await boot();
    pause(game);
    game.press(as("c"));
    expect(game.shows(PAUSE_OVERLAY)).toBe(false);
    game.tick(3000);
    game.tick();
    playing(game);
  });

  it("E hides the pause panel while held", async () => {
    const game = await boot();
    pause(game);
    game.down(as("e"));
    game.tick();
    expect(game.shows("PAUSED")).toBe(false);
    game.up(as("e"));
    game.tick();
    shows(PAUSE_OVERLAY)(game);
  });

  it.each(["w", "a", "s", "d"])("%s moves the hero", async (key) => {
    const game = await boot();
    startLevel(game);
    const start = game.hero();
    expect(game.down(as(key))).toBe(true);
    for (let i = 0; i < 20; i++) game.tick();
    expect(game.hero()).not.toEqual(start);
    game.up(as(key));
  });
});
