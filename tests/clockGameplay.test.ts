import { afterEach, expect, it, vi } from "vitest";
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

async function play(shown: boolean) {
  vi.useFakeTimers();
  let seed = 2;
  vi.spyOn(Math, "random").mockImplementation(() => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  });
  let orbs = 0;
  let toggle!: () => void;
  const storage = { getItem: () => null, setItem() {}, removeItem() {} };
  vi.resetModules();
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let nextFrame: ((time: number) => void) | null = null;
  let time = 0;
  vi.stubGlobal("performance", { now: () => time });
  let drawn: string[] = [];

  const ctx = anything({ createRadialGradient: (...args: number[]) => { if (args[5] === 16) orbs++; return anything(); }, fillText: (text: string) => { drawn.push(String(text)); } });
  const elements = new Map<string, unknown>();
  const canvas = element({ width: 960, height: 640, getContext: () => ctx });
  const win: any = {
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  win.localStorage = storage;
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    getElementById: (id: string) => {
      if (id === "game") return canvas;
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    documentElement: element(),
    createElement: (tag: string) => element({ addEventListener(type: string, fn: () => void) { if (tag === "button" && type === "click" && !toggle) toggle = fn; } }),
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

  const { mountClock } = await import("../src/elapsedClock");
  mountClock(document.getElementById("clock-controls")!);
  if (shown) toggle();
  await import("../src/main");

  function tick() {
    drawn = []; orbs = 0;
    const run = nextFrame!;
    nextFrame = null;
    run(performance.now());
  }
  function press(key: string) {
    const event = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} };
    listeners.keydown.forEach((fn) => fn(event));
    tick();
    listeners.keyup.forEach((fn) => fn(event));
  }
  tick();
  press("1");
  press("Enter");
  press("Enter");
  tick();
  const initialPower = orbs;
  press("p");
  time += 5000; vi.advanceTimersByTime(5000);
  tick();
  const paused = drawn.includes("PAUSED");
  press("p");
  const event = { key: "ArrowRight", preventDefault() {} };
  listeners.keydown.forEach(fn => fn(event));
  // Seed 2 places the first rescue on frame 73. End that frame at 2s of play.
  for (let i = 0; i < 73; i++) {
    const delta = i === 72 ? 56 : 27;
    time += delta;
    vi.advanceTimersByTime(delta);
    tick();
    if (document.getElementById("score")!.textContent !== "0") break;
  }
  const result = {
    score: Number(document.getElementById("score")!.textContent!.replace(/\D/g, "")),
    counts: document.getElementById("kitten-counts")!.textContent,
    paused, initialPower, time: performance.now()
  };
  vi.restoreAllMocks();
  vi.useRealTimers();
  return result;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("preserves rescue scoring and play timing", async () => {
  const hidden = await play(false);
  expect(hidden).toEqual({
    score: 4600, counts: "Rescued: 1 · Remaining: 5",
    paused: true, initialPower: 1, time: 7000,
  });
  expect(await play(true)).toEqual(hidden);
});
