// Boots the real game page and drives the title cards with mouse and touch events.
//
// Each gesture is sent as the whole sequence a browser would fire (pointer, mouse
// or touch, and the compatibility mouse events after a tap), so these tests hold
// whichever of those events the page listens to.
import { afterEach, describe, expect, it, vi } from "vitest";

const THEME_MODULE = "../src/assets/audio/game-intro-theme-song.mp3";
const THEME_URL = "test:menu-theme";
const COUNT_KEY = "goodcat.playerCount";
const TITLE_PROMPT = "How many players?";

afterEach(() => {
  vi.doUnmock(THEME_MODULE);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Count = 1 | 2;
type Point = { x: number; y: number };
type Rect = { left: number; top: number; width: number; height: number };
type Listener = (event: any) => void;

/** Logical canvas size and the two cards drawn on it. */
const W = 960;
const H = 640;
const CARD: Record<Count, Point> = { 1: { x: 288, y: 360 }, 2: { x: 672, y: 360 } };

const FULL: Rect = { left: 0, top: 0, width: W, height: H };
const SMALL: Rect = { left: 120, top: 70, width: 480, height: 320 };
const NARROW: Rect = { left: 8, top: 190, width: 359, height: 359 * H / W };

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

class FakeAudio {
  static requireActivation = false;
  static activation = false;
  loop = false;
  muted = false;
  volume = 1;
  currentTime = 0;
  paused = true;
  plays = 0;
  constructor(readonly src: string) {}
  play(): Promise<void> {
    this.plays++;
    if (FakeAudio.requireActivation && !FakeAudio.activation) return Promise.reject(new Error("NotAllowedError"));
    this.paused = false;
    return Promise.resolve();
  }
  pause(): void { this.paused = true; }
  addEventListener(): void {}
}

async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await vi.dynamicImportSettled();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

interface Options {
  muted?: boolean;
  stored?: Count;
  rect?: Rect;
  holdImport?: Promise<void>;
  requireAudioActivation?: boolean;
}

async function boot({ muted = true, stored, rect = FULL, holdImport, requireAudioActivation = false }: Options = {}) {
  vi.resetModules();
  const asset = { requests: 0 };
  vi.doMock(THEME_MODULE, async () => {
    asset.requests++;
    await holdImport;
    return { default: THEME_URL };
  });

  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  const data = new Map<string, string>([["goodcat.soundMuted", String(muted)]]);
  if (stored) data.set(COUNT_KEY, String(stored));
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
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
  const bounds = () => ({ ...rect, x: rect.left, y: rect.top, right: rect.left + rect.width, bottom: rect.top + rect.height });
  const canvas = element({
    width: W, height: H, clientWidth: rect.width, clientHeight: rect.height,
    getContext: () => ctx, getBoundingClientRect: bounds, addEventListener: adder("canvas"),
  });
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", {
    localStorage: storage,
    addEventListener: adder("window"),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  vi.stubGlobal("document", {
    title: "Goodcat",
    getElementById: (id: string) => id === "game" ? canvas : element(),
    documentElement: element(),
    createElement: () => element(),
    addEventListener: adder("document"),
  });
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", class {});
  const audios: FakeAudio[] = [];
  FakeAudio.requireActivation = requireAudioActivation;
  FakeAudio.activation = false;
  vi.stubGlobal("Audio", class extends FakeAudio {
    constructor(src: string) { super(src); audios.push(this); }
  });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  let nextFrame: (time: number) => void = () => {};
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => { nextFrame = fn; return 1; });
  await import("../src/main");

  /** Runs one frame and returns everything it drew. `at` pins the clock. */
  function frame(at?: number): string[] {
    log.length = 0;
    time = at ?? time + 20;
    nextFrame(time);
    return [...log];
  }

  /** Sends one event and reports whether the page cancelled its default. */
  function dispatch(type: string, client: Point, fields: Record<string, unknown>): boolean {
    const inside = client.x >= rect.left && client.x <= rect.left + rect.width &&
      client.y >= rect.top && client.y <= rect.top + rect.height;
    let stopped = false;
    let prevented = false;
    const event: any = {
      type, timeStamp: time, cancelable: true,
      target: inside ? canvas : null, currentTarget: null,
      clientX: client.x, clientY: client.y, pageX: client.x, pageY: client.y,
      offsetX: client.x - rect.left, offsetY: client.y - rect.top,
      ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
      preventDefault() { prevented = true; },
      stopPropagation() { stopped = true; },
      stopImmediatePropagation() { stopped = true; },
      ...fields,
    };
    const activating = ["click", "touchend", "pointerup"].includes(type);
    const previousActivation = FakeAudio.activation;
    if (activating) FakeAudio.activation = true;
    try {
      for (const name of ["canvas", "document", "window"] as const) {
        if (name === "canvas" && !inside) continue;
        for (const fn of targets[name][type] ?? []) fn(event);
        if (stopped) break;
      }
    } finally {
      FakeAudio.activation = previousActivation;
    }
    return prevented;
  }

  /** The client position of a logical canvas point on the displayed canvas. */
  const onScreen = (p: Point): Point => ({
    x: rect.left + p.x * rect.width / W,
    y: rect.top + p.y * rect.height / H,
  });

  function mouseAt(client: Point, button = 0) {
    const held = button === 0 ? 1 : button === 2 ? 2 : 4;
    const down = { button, buttons: held, detail: 1 };
    const up = { button, buttons: 0, detail: 1 };
    const pointer = { pointerType: "mouse", pointerId: 1, isPrimary: true };
    const cancelled = dispatch("pointerdown", client, { ...down, ...pointer });
    if (!cancelled) dispatch("mousedown", client, down);
    if (button === 2) dispatch("contextmenu", client, down);
    dispatch("pointerup", client, { ...up, ...pointer });
    if (!cancelled) dispatch("mouseup", client, up);
    dispatch(button === 0 ? "click" : "auxclick", client, up);
  }

  function touchList(points: Point[]) {
    const list: any = points.map((p, identifier) => ({
      identifier, target: canvas, clientX: p.x, clientY: p.y, pageX: p.x, pageY: p.y,
    }));
    list.item = (i: number) => list[i] ?? null;
    return list;
  }

  /**
   * Puts down the fingers listed in `landing` while those in `resting` are already
   * held, then lifts them all.
   */
  function touchAt(landing: Point[], resting: Point[] = []) {
    const all = touchList([...resting, ...landing]);
    const changed: any = all.slice(resting.length);
    changed.item = (i: number) => changed[i] ?? null;
    const first = landing[0];
    const isPrimary = resting.length === 0;
    const pointer = { pointerType: "touch", pointerId: 10 + resting.length, isPrimary, button: 0 };
    let cancelled = false;
    landing.forEach((p, i) => {
      cancelled = dispatch("pointerdown", p, {
        ...pointer, pointerId: pointer.pointerId + i, isPrimary: isPrimary && i === 0, buttons: 1,
      }) || cancelled;
    });
    const startCancelled = dispatch("touchstart", first, { touches: all, targetTouches: all, changedTouches: changed });
    landing.forEach((p, i) => {
      dispatch("pointerup", p, {
        ...pointer, pointerId: pointer.pointerId + i, isPrimary: isPrimary && i === 0, buttons: 0,
      });
    });
    const left = touchList(resting);
    const endCancelled = dispatch("touchend", first, { touches: left, targetTouches: left, changedTouches: changed });
    // A lone tap is followed by compatibility mouse events unless cancelled.
    if (resting.length || landing.length > 1 || startCancelled || endCancelled) return;
    if (!cancelled) {
      dispatch("mousedown", first, { button: 0, buttons: 1, detail: 1 });
      dispatch("mouseup", first, { button: 0, buttons: 0, detail: 1 });
    }
    dispatch("click", first, { button: 0, buttons: 0, detail: 1, pointerType: "touch" });
  }

  function key(value: string) {
    const event = { key: value, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} };
    const previousActivation = FakeAudio.activation;
    FakeAudio.activation = true;
    try {
      for (const fn of targets.window.keydown ?? []) fn(event);
    } finally {
      FakeAudio.activation = previousActivation;
    }
    frame();
    for (const fn of targets.window.keyup ?? []) fn(event);
    frame();
  }

  frame();
  await settle();

  return {
    asset, audios, frame, key,
    click: (p: Point, button = 0) => mouseAt(onScreen(p), button),
    tap: (p: Point) => touchAt([onScreen(p)]),
    touch: (landing: Point[], resting: Point[] = []) => touchAt(landing.map(onScreen), resting.map(onScreen)),
    clickClient: (p: Point) => mouseAt(p),
    tapClient: (p: Point) => touchAt([p]),
    count: () => data.get(COUNT_KEY) ?? null,
    onTitle: () => frame().some((line) => line.startsWith(`fillText(${TITLE_PROMPT},`)),
    themes: () => audios.filter((a) => a.src === THEME_URL || a.src.includes("game-intro-theme-song")),
  };
}

type Game = Awaited<ReturnType<typeof boot>>;
type Gesture = "click" | "tap";

const PINNED = 100_000;

/** The hero picker as the keyboard opens it for a player count. */
async function keyboardPicker(count: Count, stored: Count): Promise<{ picture: string[]; count: string | null }> {
  const game = await boot({ stored });
  game.key(String(count));
  game.key("Enter");
  return { picture: game.frame(PINNED), count: game.count() };
}

/** Asserts that input changed neither the screen, the highlight nor the preference. */
function expectUnchanged(game: Game, input: () => void) {
  const before = game.frame(PINNED);
  const count = game.count();
  input();
  game.frame();
  expect(game.frame(PINNED)).toEqual(before);
  expect(game.count()).toBe(count);
}

const GESTURES: [Gesture, Count][] = [["click", 1], ["click", 2], ["tap", 1], ["tap", 2]];

describe("choosing a player count with a title card", () => {
  it("draws the cards where these tests aim", async () => {
    const drawn = (await boot()).frame();
    expect(drawn).toContain("fillText(1 PLAYER,288,360)");
    expect(drawn).toContain("fillText(2 PLAYERS,672,360)");
  });

  it.each(GESTURES)("a %s on the %i-player card matches that key then Enter", async (gesture, count) => {
    const other: Count = count === 1 ? 2 : 1;
    const expected = await keyboardPicker(count, other);
    const game = await boot({ stored: other });
    game[gesture](CARD[count]);
    expect(game.onTitle()).toBe(false);
    expect(game.count()).toBe(String(count));
    expect(game.count()).toBe(expected.count);
    // The same picture, so the initial hero is highlighted and none is chosen.
    expect(game.frame(PINNED)).toEqual(expected.picture);
  });

  it.each(GESTURES)("a %s on the %i-player card writes the preference when none is stored", async (gesture, count) => {
    const game = await boot();
    expect(game.count()).toBeNull();
    game[gesture](CARD[count]);
    expect(game.onTitle()).toBe(false);
    expect(game.count()).toBe(String(count));
  });

  it.each(["click", "tap"] as const)("ignores a further %s on the hero screen", async (gesture) => {
    const game = await boot();
    game[gesture](CARD[1]);
    expect(game.onTitle()).toBe(false);
    expectUnchanged(game, () => {
      game[gesture](CARD[2]);
      game[gesture](CARD[1]);
    });
  });
});

describe("ignored title input", () => {
  it.each([["middle", 1], ["right", 2], ["back", 3], ["forward", 4]])("ignores the %s mouse button", async (_name, button) => {
    const game = await boot({ stored: 1 });
    expectUnchanged(game, () => {
      game.click(CARD[2], button);
      game.click(CARD[1], button);
    });
    expect(game.onTitle()).toBe(true);
  });

  it("ignores a second finger on a card while the first rests elsewhere", async () => {
    const game = await boot({ stored: 1 });
    expectUnchanged(game, () => game.touch([CARD[2]], [{ x: 40, y: 600 }]));
    expect(game.onTitle()).toBe(true);
  });

  it("ignores two fingers landing together", async () => {
    const game = await boot({ stored: 1 });
    expectUnchanged(game, () => game.touch([CARD[2], CARD[1]]));
    expect(game.onTitle()).toBe(true);
  });

  const OUTSIDE: [string, Point][] = [
    ["between the cards", { x: 480, y: 360 }],
    ["left of card 1", { x: 156, y: 360 }],
    ["right of card 1", { x: 420, y: 360 }],
    ["left of card 2", { x: 540, y: 360 }],
    ["right of card 2", { x: 804, y: 360 }],
    ["above card 1", { x: 288, y: 308 }],
    ["below card 2", { x: 672, y: 412 }],
    ["on the title", { x: 480, y: 100 }],
    ["past the canvas", { x: 1100, y: 360 }],
  ];

  describe.each([["full size", FULL], ["displayed small", SMALL]])("canvas %s", (_name, rect) => {
    it.each(OUTSIDE)("ignores a click and a tap %s", async (_where, point) => {
      const game = await boot({ stored: 1, rect, muted: false });
      expectUnchanged(game, () => {
        game.click(point);
        game.tap(point);
      });
      expect(game.onTitle()).toBe(true);
      await settle();
      expect(game.asset.requests).toBe(0);
      expect(game.themes()).toHaveLength(0);
    });
  });

  it.each(GESTURES)("ignores a %s where the %i-player card is while the guide is open", async (gesture, count) => {
    const stored: Count = count === 1 ? 2 : 1;
    const game = await boot({ stored });
    const title = game.frame(PINNED);
    game.key("h");
    expect(game.onTitle()).toBe(false);
    expectUnchanged(game, () => game[gesture](CARD[count]));
    game.key("h");
    // Closing the guide shows the same title, with the same card highlighted.
    expect(game.frame(PINNED)).toEqual(title);
    expect(game.count()).toBe(String(stored));
  });
});

describe("card hit testing", () => {
  const EDGES: [Count, Point][] = ([1, 2] as const).flatMap((count) => {
    const { x, y } = CARD[count];
    return [
      [count, { x: x - 130, y: y - 50 }],
      [count, { x: x + 130, y: y - 50 }],
      [count, { x: x - 130, y: y + 50 }],
      [count, { x: x + 130, y: y + 50 }],
    ] as [Count, Point][];
  });

  it.each(EDGES)("includes the corners of the %i-player card (%o)", async (count, point) => {
    const game = await boot();
    game.click(point);
    expect(game.onTitle()).toBe(false);
    expect(game.count()).toBe(String(count));
  });

  describe.each([["a smaller canvas", SMALL], ["a narrow window", NARROW]])("on %s", (_name, rect) => {
    it.each(GESTURES)("a %s selects the %i-player card at its displayed position", async (gesture, count) => {
      const game = await boot({ rect });
      // Near the outer corner, well away from where the card would be unscaled.
      const point = { x: CARD[count].x + (count === 1 ? -120 : 120), y: CARD[count].y + 42 };
      game[gesture](point);
      expect(game.onTitle()).toBe(false);
      expect(game.count()).toBe(String(count));
    });

    it("ignores unscaled card coordinates that miss the displayed cards", async () => {
      const game = await boot({ rect, stored: 1 });
      expectUnchanged(game, () => {
        game.clickClient(CARD[2]);
        game.tapClient(CARD[2]);
      });
      expect(game.onTitle()).toBe(true);
    });
  });
});

describe("menu song from a title card", () => {
  it("retries a rejected touchstart play on the activating touchend", async () => {
    const game = await boot({ muted: false, requireAudioActivation: true });
    game.tap(CARD[1]);
    await settle();
    expect(game.onTitle()).toBe(false);
    expect(game.asset.requests).toBe(1);
    expect(game.themes()).toHaveLength(1);
    expect(game.themes()[0]).toMatchObject({ loop: true, paused: true, plays: 1 });
    game.key("ArrowRight");
    expect(game.themes()[0]).toMatchObject({ paused: false, plays: 2 });
  });

  it.each(GESTURES)("a %s on the %i-player card starts one looping song", async (gesture, count) => {
    const game = await boot({ muted: false });
    expect(game.asset.requests).toBe(0);
    game[gesture](CARD[count]);
    await settle();
    expect(game.asset.requests).toBe(1);
    expect(game.themes()).toHaveLength(1);
    expect(game.themes()[0]).toMatchObject({ loop: true, paused: false, muted: false, plays: 1 });

    game[gesture](CARD[1]);
    game[gesture](CARD[2]);
    await settle();
    expect(game.asset.requests).toBe(1);
    expect(game.themes()).toHaveLength(1);
    expect(game.themes()[0].plays).toBe(1);
  });

  it.each(["click", "tap"] as const)("makes one song from a repeated %s while it loads", async (gesture) => {
    let release!: () => void;
    const holdImport = new Promise<void>((resolve) => { release = resolve; });
    const game = await boot({ muted: false, holdImport });
    for (const count of [1, 1, 2, 1] as const) game[gesture](CARD[count]);
    release();
    await settle();
    expect(game.asset.requests).toBe(1);
    expect(game.themes()).toHaveLength(1);
    expect(game.themes()[0].plays).toBe(1);
  });

  it.each(GESTURES)("a muted %s on the %i-player card never requests the song", async (gesture, count) => {
    const game = await boot({ muted: true });
    game[gesture](CARD[count]);
    await settle();
    expect(game.onTitle()).toBe(false);
    expect(game.asset.requests).toBe(0);
    expect(game.themes()).toHaveLength(0);
  });
});
