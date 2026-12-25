// Boots the real game page and resumes a paused run with the mouse or a finger.
//
// Each gesture is sent as the whole sequence a browser would fire (pointer, mouse
// or touch, and the compatibility mouse events after a tap), so these tests hold
// whichever of those events the page listens to.
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Listener = (event: any) => void;
type Point = { x: number; y: number };
type Gesture = "click" | "tap";

/** Logical canvas size. It is displayed smaller and offset, as on a real page. */
const W = 960;
const H = 640;
const RECT = { left: 120, top: 70, width: 480, height: 320 };
const CENTRE: Point = { x: W / 2, y: H / 2 };
const GESTURES: Gesture[] = ["click", "tap"];

const PAUSE_PROMPT = "P: resume   C: countdown   R: restart   T: title";
const RESTART_PROMPT = "Restart? Enter: yes   Escape: cancel";
const TITLE_PROMPT = "Return to title? Enter: yes   Escape: cancel";

/** Accepts any property access or call, for canvas and DOM stubs. */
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

/** A canvas context that logs every call and assignment, to compare whole frames. */
function recorder(log: string[]): any {
  const own: Record<string | symbol, unknown> = {};
  const show = (value: unknown) => typeof value === "object" || typeof value === "function" ? "*" : String(value);
  return new Proxy({}, {
    get(_t, key) {
      if (key in own) return own[key];
      return (...args: unknown[]) => {
        log.push(`${String(key)}(${args.map(show).join(",")})`);
        return anything();
      };
    },
    set(_t, key, value) { own[key] = value; log.push(`${String(key)}=${show(value)}`); return true; },
  });
}

/** Boots the page and starts a one-player run with the keyboard. */
async function boot() {
  vi.resetModules();
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  let seed = 7;
  vi.spyOn(Math, "random").mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  const data = new Map<string, string>([["goodcat.soundMuted", "true"]]);
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  };

  // Listeners in bubbling order: canvas, then document, then window.
  const targets: Record<"canvas" | "document" | "window", Record<string, Listener[]>> =
    { canvas: {}, document: {}, window: {} };
  const adder = (name: keyof typeof targets) => (type: string, fn: Listener) => {
    (targets[name][type] ??= []).push(fn);
  };

  const log: string[] = [];
  const ctx = recorder(log);
  const element = (own: Record<string, unknown> = {}) => anything({
    hidden: false, textContent: "",
    getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }),
    ...own,
  });
  const canvas = element({
    width: W, height: H, clientWidth: RECT.width, clientHeight: RECT.height,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ ...RECT, x: RECT.left, y: RECT.top, right: RECT.left + RECT.width, bottom: RECT.top + RECT.height }),
    addEventListener: adder("canvas"),
  });
  const page = {
    title: "Goodcat",
    getElementById: (id: string) => id === "game" ? canvas : element(),
    documentElement: element(),
    createElement: () => element(),
    addEventListener: adder("document"),
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", {
    localStorage: storage,
    addEventListener: adder("window"),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  vi.stubGlobal("document", page);
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("Audio", function () {
    return anything({ paused: true, play: () => Promise.resolve(), pause() {} });
  });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  let nextFrame: (time: number) => void = () => {};
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => {
    if (fn.name === "frame") nextFrame = fn;
    return 1;
  });
  await import("../src/main");

  /** Moves the clock on by `ms`, runs one frame and returns everything it drew. */
  function frame(ms = 16): string[] {
    log.length = 0;
    nextFrame((time += ms));
    return [...log];
  }

  function dispatch(type: string, at: Point, fields: Record<string, unknown>): boolean {
    let stopped = false;
    let prevented = false;
    const clientX = RECT.left + at.x * RECT.width / W;
    const clientY = RECT.top + at.y * RECT.height / H;
    const event: any = {
      type, timeStamp: time, cancelable: true, target: canvas, currentTarget: null,
      clientX, clientY, pageX: clientX, pageY: clientY,
      offsetX: clientX - RECT.left, offsetY: clientY - RECT.top,
      ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
      preventDefault() { prevented = true; },
      stopPropagation() { stopped = true; },
      stopImmediatePropagation() { stopped = true; },
      ...fields,
    };
    for (const name of ["canvas", "document", "window"] as const) {
      for (const fn of targets[name][type] ?? []) fn(event);
      if (stopped) break;
    }
    return prevented;
  }

  function click(at = CENTRE, button = 0) {
    const held = button === 0 ? 1 : button === 2 ? 2 : 4;
    const down = { button, buttons: held, detail: 1 };
    const up = { button, buttons: 0, detail: 1 };
    const pointer = { pointerType: "mouse", pointerId: 1, isPrimary: true };
    const cancelled = dispatch("pointerdown", at, { ...down, ...pointer });
    if (!cancelled) dispatch("mousedown", at, down);
    if (button === 2) dispatch("contextmenu", at, down);
    dispatch("pointerup", at, { ...up, ...pointer });
    if (!cancelled) dispatch("mouseup", at, up);
    dispatch(button === 0 ? "click" : "auxclick", at, { ...up, ...pointer });
  }

  function tap(at = CENTRE) {
    const pointer = { pointerType: "touch", pointerId: 10, isPrimary: true, button: 0 };
    const finger = { identifier: 0, target: canvas, clientX: RECT.left + at.x / 2, clientY: RECT.top + at.y / 2 };
    const list = (items: object[]) => Object.assign([...items], { item: (i: number) => items[i] ?? null });
    const cancelled = dispatch("pointerdown", at, { ...pointer, buttons: 1 });
    const startCancelled = dispatch("touchstart", at, { touches: list([finger]), targetTouches: list([finger]), changedTouches: list([finger]) });
    dispatch("pointerup", at, { ...pointer, buttons: 0 });
    const endCancelled = dispatch("touchend", at, { touches: list([]), targetTouches: list([]), changedTouches: list([finger]) });
    // A tap is followed by compatibility mouse events unless cancelled.
    if (startCancelled || endCancelled) return;
    if (!cancelled) {
      dispatch("mousedown", at, { button: 0, buttons: 1, detail: 1 });
      dispatch("mouseup", at, { button: 0, buttons: 0, detail: 1 });
    }
    dispatch("click", at, { ...pointer, buttons: 0, detail: 1 });
  }

  const keyEvent = (key: string) => ({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} });
  const down = (key: string) => { for (const fn of targets.window.keydown ?? []) fn(keyEvent(key)); };
  const up = (key: string) => { for (const fn of targets.window.keyup ?? []) fn(keyEvent(key)); };
  function key(value: string) { down(value); frame(); up(value); frame(); }

  /** What the player can see of the pause, from one frame that takes no time. */
  function view() {
    const drawn = frame(0);
    const has = (text: string) => drawn.some((line) => line.startsWith(`fillText(${text},`));
    return {
      paused: page.title.startsWith("Paused"),
      digit: [3, 2, 1].find((n) => drawn.includes(`fillText(${n},${W / 2},${H / 2 - 8})`)) ?? null,
      prompt: [PAUSE_PROMPT, RESTART_PROMPT, TITLE_PROMPT].find(has) ?? null,
      banner: has("PAUSED"),
    };
  }

  frame();
  for (const value of ["1", "Enter", "Enter"]) key(value);

  return { frame, view, key, down, up, click, tap, gesture: (kind: Gesture, at?: Point) => kind === "click" ? click(at) : tap(at) };
}

type Game = Awaited<ReturnType<typeof boot>>;

const PLAYING = { paused: false, digit: null, prompt: null, banner: false };
const PAUSED = { paused: true, digit: null, prompt: PAUSE_PROMPT, banner: true };
const counting = (digit: number) => ({ paused: true, digit, prompt: null, banner: false });

async function bootPaused(): Promise<Game> {
  const game = await boot();
  expect(game.view()).toEqual(PLAYING);
  game.key("p");
  expect(game.view()).toEqual(PAUSED);
  return game;
}

/** From a countdown that has `done` ms behind it, follows it to the resume. */
function expectCountdownFrom(game: Game, done = 0) {
  let elapsed = done;
  const advanceTo = (ms: number) => { game.frame(ms - elapsed); elapsed = ms; return game.view(); };
  expect(game.view()).toEqual(counting(3 - Math.floor(done / 1000)));
  if (done < 999) expect(advanceTo(999)).toEqual(counting(3));
  if (done < 1000) expect(advanceTo(1000)).toEqual(counting(2));
  expect(advanceTo(1999)).toEqual(counting(2));
  expect(advanceTo(2000)).toEqual(counting(1));
  expect(advanceTo(2999)).toEqual(counting(1));
  expect(advanceTo(3000)).toEqual(PLAYING);
}

describe("pointer activation while paused", () => {
  it.each(GESTURES)("a %s on the canvas counts 3-2-1 and resumes only at the end", async (kind) => {
    const game = await bootPaused();
    game.gesture(kind);
    expectCountdownFrom(game);
  });

  it.each(GESTURES)("a %s away from the pause panel works too", async (kind) => {
    const game = await bootPaused();
    game.gesture(kind, { x: 20, y: 20 });
    expect(game.view()).toEqual(counting(3));
  });

  it.each(GESTURES)("a %s draws the same countdown as C", async (kind) => {
    const run = async (start: (game: Game) => void) => {
      const game = await bootPaused();
      start(game);
      return [0, 1000, 1000, 1000, 16].map((ms) => game.frame(ms));
    };
    const withC = await run((game) => { game.down("c"); game.up("c"); });
    const withPointer = await run((game) => game.gesture(kind));
    expect(withPointer).toEqual(withC);
  });

  it.each(GESTURES)("a %s works again on a later pause", async (kind) => {
    const game = await bootPaused();
    game.gesture(kind);
    expectCountdownFrom(game);
    game.key("p");
    game.gesture(kind);
    expectCountdownFrom(game);
  });

  it.each(["middle", "right"])("ignores the %s mouse button", async (name) => {
    const game = await bootPaused();
    game.click(CENTRE, name === "middle" ? 1 : 2);
    expect(game.view()).toEqual(PAUSED);
  });
});

describe("pointer activation during a confirmation", () => {
  const CONFIRMATIONS = [["r", RESTART_PROMPT], ["t", TITLE_PROMPT], ["Escape", TITLE_PROMPT]];

  it.each(CONFIRMATIONS.flatMap(([key, prompt]) => GESTURES.map((kind) => [kind, key, prompt] as const)))(
    "a %s does nothing after %s opens %s",
    async (kind, key, prompt) => {
      const game = await bootPaused();
      game.key(key);
      const open = { paused: true, digit: null, prompt, banner: true };
      expect(game.view()).toEqual(open);
      const before = game.frame(0);
      game.gesture(kind);
      expect(game.frame(0)).toEqual(before);
      game.frame(3000);
      expect(game.view()).toEqual(open);
      // Cancelling returns to an ordinary pause, with no countdown queued up.
      game.key("Escape");
      expect(game.view()).toEqual(PAUSED);
      game.gesture(kind);
      expect(game.view()).toEqual(counting(3));
    },
  );
});

describe("pointer activation during a countdown", () => {
  const STARTS = ["c", ...GESTURES] as const;

  it.each(STARTS.flatMap((start) => GESTURES.map((kind) => [kind, start] as const)))(
    "a %s leaves a countdown started by %s on its schedule",
    async (kind, start) => {
      const game = await bootPaused();
      if (start === "c") game.key("c");
      else game.gesture(start);
      // The C key press takes two 16 ms frames of its own.
      const done = 1500 + (start === "c" ? 32 : 0);
      game.frame(1500);
      game.gesture(kind);
      expectCountdownFrom(game, done);
    },
  );
});

describe("pointer activation during active play", () => {
  it.each(GESTURES)("a %s changes nothing, even while a hero is moving", async (kind) => {
    const run = async (gestures: boolean) => {
      const game = await boot();
      game.down("ArrowRight");
      const frames: string[][] = [];
      for (let i = 0; i < 60; i++) {
        if (gestures && i % 10 === 5) game.gesture(kind);
        frames.push(game.frame());
      }
      expect(game.view()).toEqual(PLAYING);
      return frames;
    };
    const untouched = await run(false);
    expect(await run(true)).toEqual(untouched);
  });
});

describe("keyboard controls beside pointer activation", () => {
  it("P still resumes at once and C still counts down", async () => {
    const game = await bootPaused();
    game.key("p");
    expect(game.view()).toEqual(PLAYING);
    game.key("p");
    game.down("c");
    game.up("c");
    expectCountdownFrom(game);
  });

  it.each(GESTURES)("P cancels a countdown started by a %s, and C starts another", async (kind) => {
    const game = await bootPaused();
    game.gesture(kind);
    game.frame(1500);
    game.key("p");
    expect(game.view()).toEqual(PAUSED);
    game.frame(3000);
    expect(game.view()).toEqual(PAUSED);
    game.down("c");
    game.up("c");
    expectCountdownFrom(game);
  });
});
