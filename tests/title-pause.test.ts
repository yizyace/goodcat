// Drives the real game through keyboard, focus and frame events, and watches
// the browser tab title alongside what the game draws.
import { afterEach, describe, expect, it, vi } from "vitest";

// Deliberately not the title in index.html: the game has to keep whatever it was given.
const TITLE = "Super Kitties — Kitty Rescue!  [existing]";
const PAUSED = `Paused — ${TITLE}`;
const OVERLAY = "P: resume   C: countdown   R: restart   T: title";
const TITLE_PROMPT = "Return to title? Enter: yes   Escape: cancel";
const RESTART_PROMPT = "Restart? Enter: yes   Escape: cancel";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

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
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  const data = new Map<string, string>();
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
  const doc = {
    title: TITLE,
    getElementById: (id: string) => id === "game" ? canvas : element(),
    documentElement: element(),
    createElement: () => element(),
    addEventListener: add,
  };
  vi.stubGlobal("document", doc);
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("Audio", function () { return anything({ play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  let nextFrame: (time: number) => void = () => {};
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => { nextFrame = fn; return 1; });
  await import("../src/main");

  /** Advances in 20ms frames; `drawn` then holds the last frame only. */
  function play(ms: number) {
    for (const end = time + ms; time < end;) {
      drawn = [];
      nextFrame((time += 20));
    }
  }
  function emit(type: string, event: unknown = {}) {
    (listeners[type] ?? []).forEach((fn) => fn(event));
  }
  const keyEvent = (key: string, repeat = false) =>
    ({ key, repeat, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} });
  function down(key: string, repeat = false) {
    emit("keydown", keyEvent(key, repeat));
    play(20);
  }
  function up(key: string) {
    emit("keyup", keyEvent(key));
    play(20);
  }
  function press(key: string) {
    down(key);
    up(key);
  }
  play(20);
  return {
    play, press, down, up,
    blur: () => { emit("blur"); play(20); },
    focus: () => { emit("focus"); play(20); },
    get title() { return doc.title; },
    get pausedOnScreen() { return drawn.includes(OVERLAY); },
    get drawn() { return drawn; },
    get titleScreen() { return drawn.includes("How many players?"); },
    get confirmingTitle() { return drawn.includes(TITLE_PROMPT); },
    get confirmingRestart() { return drawn.includes(RESTART_PROMPT); },
  };
}

const MODES: [string, string[]][] = [
  ["solo", ["1", "Enter", "Enter"]],
  ["co-op", ["2", "Enter", "Enter", "Enter"]],
];

async function playing(keys: string[] = MODES[0][1]) {
  const game = await boot();
  for (const key of keys) game.press(key);
  game.play(200);
  expect(game.title).toBe(TITLE);
  return game;
}

describe.each(MODES)("tab title while paused (%s)", (_mode, start) => {
  it("is prefixed by P and restored exactly by P, every time", async () => {
    const game = await playing(start);
    for (let i = 0; i < 3; i++) {
      game.press("p");
      expect(game.pausedOnScreen).toBe(true);
      expect(game.title).toBe(PAUSED);
      game.press("p");
      expect(game.pausedOnScreen).toBe(false);
      expect(game.title).toBe(TITLE);
    }
  });

  it("is prefixed on blur and stays so through background time and refocus", async () => {
    const game = await playing(start);
    game.blur();
    expect(game.title).toBe(PAUSED);
    game.blur();
    game.play(10_000);
    expect(game.title).toBe(PAUSED);
    game.focus();
    game.play(5_000);
    expect(game.pausedOnScreen).toBe(true);
    expect(game.title).toBe(PAUSED);
    game.press("p");
    expect(game.title).toBe(TITLE);
  });

  it("keeps the prefix until the C countdown has finished", async () => {
    const game = await playing(start);
    game.press("p");
    game.press("c"); // the countdown has had one 20ms frame or two
    for (const digit of ["3", "2", "1"]) {
      expect(game.drawn).toContain(digit);
      expect(game.title).toBe(PAUSED);
      game.play(digit === "1" ? 800 : 1000);
    }
    expect(game.title).toBe(PAUSED);
    game.play(400);
    expect(game.pausedOnScreen).toBe(false);
    expect(game.title).toBe(TITLE);
  });

  it.each(["p", "blur"])("keeps the prefix when %s cancels the countdown", async (how) => {
    const game = await playing(start);
    game.press("p");
    game.press("c");
    game.play(1500);
    if (how === "blur") game.blur(); else game.press("p");
    game.play(5_000);
    expect(game.pausedOnScreen).toBe(true);
    expect(game.title).toBe(PAUSED);
  });

  it("is prefixed after a confirmed restart until the new game is resumed", async () => {
    const game = await playing(start);
    game.press("p");
    game.press("r");
    expect(game.title).toBe(PAUSED);
    game.press("Enter");
    game.play(5_000);
    expect(game.pausedOnScreen).toBe(true);
    expect(game.title).toBe(PAUSED);
    game.press("p");
    expect(game.title).toBe(TITLE);
  });

  it("is restored by returning to the title screen, and the next game starts clean", async () => {
    const game = await playing(start);
    game.press("p");
    game.press("t");
    expect(game.title).toBe(PAUSED);
    game.press("Enter");
    expect(game.pausedOnScreen).toBe(false);
    expect(game.title).toBe(TITLE);
    game.blur(); // the title screen has nothing to pause
    game.focus();
    game.press("p");
    expect(game.title).toBe(TITLE);
    for (const key of start) game.press(key);
    expect(game.title).toBe(TITLE);
    game.press("p");
    expect(game.title).toBe(PAUSED); // prefixed once, not twice
  });

  it.each(["r", "t"])("keeps the prefix when the %s confirmation is cancelled or loses focus", async (choice) => {
    const game = await playing(start);
    game.press("p");
    game.press(choice);
    game.press("Escape");
    expect(game.title).toBe(PAUSED);
    game.press(choice);
    game.blur();
    expect(game.pausedOnScreen).toBe(true);
    expect(game.title).toBe(PAUSED);
  });
});

describe("tab title outside gameplay", () => {
  it("is left alone by P and blur on the title and selection screens", async () => {
    const game = await boot();
    for (const key of ["p", "1", "Enter", "p"]) {
      game.press(key);
      expect(game.title).toBe(TITLE);
      game.blur();
      expect(game.title).toBe(TITLE);
    }
  });
});

describe.each(MODES)("Escape and the pause screen (%s)", (_mode, start) => {
  async function paused() {
    const game = await playing(start);
    game.press("p");
    expect(game.pausedOnScreen).toBe(true);
    return game;
  }

  function expectPauseScreen(game: Awaited<ReturnType<typeof boot>>) {
    expect(game.pausedOnScreen).toBe(true);
    expect(game.confirmingTitle).toBe(false);
    expect(game.confirmingRestart).toBe(false);
    expect(game.titleScreen).toBe(false);
    expect(game.title).toBe(PAUSED);
  }

  function expectTitleScreen(game: Awaited<ReturnType<typeof boot>>) {
    expect(game.titleScreen).toBe(true);
    expect(game.pausedOnScreen).toBe(false);
    expect(game.confirmingTitle).toBe(false);
    expect(game.title).toBe(TITLE);
  }

  it("Escape opens the return-to-title confirmation and stays paused", async () => {
    const game = await paused();
    game.press("Escape");
    expect(game.confirmingTitle).toBe(true);
    expect(game.titleScreen).toBe(false);
    expect(game.title).toBe(PAUSED);
    game.play(5_000);
    expect(game.confirmingTitle).toBe(true);
  });

  it("Enter from the Escape-opened confirmation returns to the title screen", async () => {
    const game = await paused();
    game.press("Escape");
    game.press("Enter");
    expectTitleScreen(game);
    game.press("p");
    expectTitleScreen(game);
  });

  it("a second Escape cancels back to the paused game", async () => {
    const game = await paused();
    game.press("Escape");
    game.press("Escape");
    expectPauseScreen(game);
    game.play(5_000);
    expectPauseScreen(game);
    game.press("p");
    expect(game.pausedOnScreen).toBe(false);
    expect(game.titleScreen).toBe(false);
    expect(game.title).toBe(TITLE);
  });

  it("a held Escape opens the confirmation once and does not close it", async () => {
    const game = await paused();
    game.down("Escape");
    expect(game.confirmingTitle).toBe(true);
    for (let i = 0; i < 5; i++) {
      game.down("Escape", true);
      expect(game.confirmingTitle).toBe(true);
    }
    game.up("Escape");
    expect(game.confirmingTitle).toBe(true);
    game.press("Escape");
    expectPauseScreen(game);
  });

  it("an Escape held after cancelling does not reopen the confirmation", async () => {
    const game = await paused();
    game.press("Escape");
    game.down("Escape");
    expectPauseScreen(game);
    for (let i = 0; i < 5; i++) {
      game.down("Escape", true);
      expectPauseScreen(game);
    }
    game.up("Escape");
    game.press("Escape");
    expect(game.confirmingTitle).toBe(true);
  });

  it("T still opens the confirmation and Enter returns to title", async () => {
    const game = await paused();
    game.press("t");
    expect(game.confirmingTitle).toBe(true);
    game.press("Enter");
    expectTitleScreen(game);
  });

  it("R still opens the restart confirmation and Escape only cancels it", async () => {
    const game = await paused();
    game.press("r");
    expect(game.confirmingRestart).toBe(true);
    game.down("Escape");
    expectPauseScreen(game);
    game.down("Escape", true);
    expectPauseScreen(game);
    game.up("Escape");
    expectPauseScreen(game);
  });

  it("Escape does nothing during the 3-2-1 countdown", async () => {
    const game = await paused();
    game.press("c");
    for (const digit of ["3", "2", "1"]) {
      expect(game.drawn).toContain(digit);
      game.press("Escape");
      expect(game.drawn).toContain(digit);
      expect(game.confirmingTitle).toBe(false);
      expect(game.titleScreen).toBe(false);
      expect(game.title).toBe(PAUSED);
      game.play(digit === "1" ? 700 : 960);
    }
    game.play(500);
    expect(game.pausedOnScreen).toBe(false);
    expect(game.titleScreen).toBe(false);
    expect(game.title).toBe(TITLE);
  });

  it("Escape during active play returns to the title immediately", async () => {
    const game = await playing(start);
    expect(game.titleScreen).toBe(false);
    game.down("Escape");
    expectTitleScreen(game);
  });
});
