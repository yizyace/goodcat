// Boots the real game and watches when the menu song asset is imported and what
// happens to the Audio elements built from it.
import { afterEach, describe, expect, it, vi } from "vitest";

const THEME_MODULE = "../src/assets/audio/game-intro-theme-song.mp3";
const THEME_URL = "test:menu-theme";
const PAUSE_OVERLAY = "P: resume   C: countdown   R: restart   T: title";

afterEach(() => {
  vi.doUnmock(THEME_MODULE);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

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

class FakeAudio {
  loop = false;
  muted = false;
  volume = 1;
  currentTime = 0;
  paused = true;
  plays = 0;
  constructor(readonly src: string) {}
  play(): Promise<void> { this.plays++; this.paused = false; return Promise.resolve(); }
  pause(): void { this.paused = true; }
  addEventListener(): void {}
}

/** Lets any pending deferred import and its continuations finish. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await vi.dynamicImportSettled();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

async function boot({ muted, holdImport }: { muted: boolean; holdImport?: Promise<void> }) {
  vi.resetModules();
  const asset = { requests: 0 };
  vi.doMock(THEME_MODULE, async () => {
    asset.requests++;
    await holdImport;
    return { default: THEME_URL };
  });

  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  const data = new Map<string, string>([["goodcat.soundMuted", String(muted)]]);
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let drawn: string[] = [];
  const ctx = anything({ fillText: (text: string) => { drawn.push(String(text)); } });
  const element = (own: Record<string, unknown> = {}) => anything({
    hidden: false, textContent: "", getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }), ...own,
  });
  const canvas = element({ width: 960, height: 640, getContext: () => ctx });
  const add = (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", {
    localStorage: storage,
    addEventListener: add,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  vi.stubGlobal("document", {
    title: "Goodcat",
    getElementById: (id: string) => id === "game" ? canvas : element(),
    documentElement: element(),
    createElement: () => element(),
    addEventListener: add,
  });
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", class {});
  const audios: FakeAudio[] = [];
  vi.stubGlobal("Audio", class extends FakeAudio {
    constructor(src: string) { super(src); audios.push(this); }
  });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  let nextFrame: (time: number) => void = () => {};
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => { nextFrame = fn; return 1; });
  await import("../src/main");

  function frame() {
    drawn = [];
    nextFrame((time += 20));
  }
  function emit(type: string, event: unknown) {
    (listeners[type] ?? []).forEach((fn) => fn(event));
  }
  /** A key press that does not wait for any import it may have begun. */
  function tap(key: string) {
    const event = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} };
    emit("keydown", event);
    frame();
    emit("keyup", event);
    frame();
  }
  async function press(...keys: string[]) {
    for (const key of keys) {
      tap(key);
      await settle();
    }
  }
  frame();
  await settle();

  return {
    asset, audios, tap, press,
    themes: () => audios.filter((a) => a.src === THEME_URL || a.src.includes("game-intro-theme-song")),
    get drawn() { return drawn; },
  };
}

type Game = Awaited<ReturnType<typeof boot>>;

/** Title and picker keys, including every title setting shortcut and the guide. */
const MENU_KEYS = ["ArrowRight", "ArrowLeft", "2", "1", "v", "f", "j", "k", "u", "i", "h", "h", "z"];
const START: [string, string[]][] = [
  ["solo", ["1", "Enter", "Enter"]],
  ["co-op", ["2", "Enter", "Enter", "Enter"]],
];

/** Proves a level is running by pausing and unpausing it. */
async function expectInLevel(game: Game) {
  await game.press("p");
  expect(game.drawn).toContain(PAUSE_OVERLAY);
  await game.press("p");
  expect(game.drawn).not.toContain(PAUSE_OVERLAY);
}

function expectNoTheme(game: Game) {
  expect(game.asset.requests).toBe(0);
  expect(game.themes()).toHaveLength(0);
}

function onlyTheme(game: Game): FakeAudio {
  expect(game.asset.requests).toBe(1);
  expect(game.themes()).toHaveLength(1);
  return game.themes()[0];
}

describe("menu theme with sound muted", () => {
  it("is neither requested nor constructed on boot, title, guide or picker keys", async () => {
    const game = await boot({ muted: true });
    expectNoTheme(game);
    await game.press(...MENU_KEYS);
    expectNoTheme(game);
    await game.press("Enter", "ArrowRight", "x", "h", "h");
    expectNoTheme(game);
  });

  it.each(START)("is neither requested nor constructed while playing a %s level", async (_mode, start) => {
    const game = await boot({ muted: true });
    await game.press(...start);
    await expectInLevel(game);
    await game.press("ArrowUp", "w", " ", "j", "u");
    expectNoTheme(game);
  });

  it("starts on M at the title, and later title keys reuse the one element", async () => {
    const game = await boot({ muted: true });
    await game.press("m");
    const theme = onlyTheme(game);
    expect(theme).toMatchObject({ paused: false, muted: false, loop: true, plays: 1 });
    await game.press(...MENU_KEYS);
    expect(onlyTheme(game)).toBe(theme);
  });

  describe.each(START)("unmuted with M during a %s level", (_mode, start) => {
    it.each([
      ["Escape", ["Escape"]],
      ["the pause menu", ["p", "t", "Enter"]],
    ])("waits until a key after returning to the title through %s", async (_route, leave) => {
      const game = await boot({ muted: true });
      await game.press(...start);
      await expectInLevel(game);
      await game.press("m", "ArrowUp", "w", "j", "u");
      expectNoTheme(game);
      await expectInLevel(game);
      expectNoTheme(game);
      await game.press(...leave);
      expectNoTheme(game);
      await game.press("ArrowRight");
      expect(onlyTheme(game)).toMatchObject({ paused: false, muted: false, loop: true });
    });
  });
});

describe("menu theme with sound enabled", () => {
  it("is not requested before the first key", async () => {
    expectNoTheme(await boot({ muted: false }));
  });

  it("starts once on the first title key, looping", async () => {
    const game = await boot({ muted: false });
    await game.press("ArrowRight");
    const theme = onlyTheme(game);
    expect(theme).toMatchObject({ paused: false, muted: false, loop: true, plays: 1 });
    await game.press(...MENU_KEYS);
    expect(onlyTheme(game)).toBe(theme);
    expect(theme.plays).toBe(1);
  });

  it.each(START)("pauses for a %s level and resumes the same element at the title", async (_mode, start) => {
    const game = await boot({ muted: false });
    await game.press(...start);
    const theme = onlyTheme(game);
    expect(theme.paused).toBe(true);
    await expectInLevel(game);
    expect(theme.paused).toBe(true);
    theme.currentTime = 12;
    await game.press("Escape");
    expect(onlyTheme(game)).toBe(theme);
    expect(theme).toMatchObject({ paused: false, currentTime: 12 });
  });

  it("mutes, unmutes and changes volume on that element without loading again", async () => {
    const game = await boot({ muted: false });
    await game.press("ArrowRight");
    const theme = onlyTheme(game);
    const volume = theme.volume;
    await game.press("m");
    expect(theme.muted).toBe(true);
    await game.press("m");
    expect(theme.muted).toBe(false);
    await game.press("j");
    expect(theme.volume).toBeLessThan(volume);
    await game.press("1", "Enter", "Enter", "m");
    expect(theme).toMatchObject({ muted: true, paused: true });
    await game.press("m");
    expect(theme).toMatchObject({ muted: false, paused: true });
    expect(onlyTheme(game)).toBe(theme);
  });
});

describe("menu theme import that resolves late", () => {
  function gate() {
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    return { held, release };
  }

  it("makes one element from several title keys pressed while it loads", async () => {
    const { held, release } = gate();
    const game = await boot({ muted: false, holdImport: held });
    for (const key of ["ArrowRight", "ArrowLeft", "v", "j"]) game.tap(key);
    release();
    await settle();
    expect(onlyTheme(game)).toMatchObject({ paused: false, plays: 1 });
  });

  it("does not play during a level entered before it loaded", async () => {
    const { held, release } = gate();
    const game = await boot({ muted: false, holdImport: held });
    for (const key of START[0][1]) game.tap(key);
    release();
    await settle();
    await expectInLevel(game);
    expect(game.themes().filter((a) => !a.paused)).toHaveLength(0);
    await game.press("Escape", "ArrowRight");
    expect(onlyTheme(game).paused).toBe(false);
  });
});
