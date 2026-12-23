import { afterEach, expect, vi } from "vitest";
import { build } from "vite";

type Point = { x: number; y: number };
interface Game {
  players: Point[];
  kittens: (Point & { saved: boolean })[];
  boss: Point;
  state: string;
  level: number;
  pauseCountdown: number | null;
  pauseController: { paused: boolean };
  lowFlash: { enabled: boolean };
}

// Keep actor placement confined to the test bundle. All updates, collisions,
// keyboard handlers and DOM writes run through the real entry point.
async function bundle() {
  const result = await build({
    configFile: false, logLevel: "error",
    plugins: [{
      name: "boss-fixture",
      transform(code, id) {
        if (id.endsWith("/src/main.ts")) return code + `
          export function snapshot() {
            return { players, kittens, boss, state, level, pauseCountdown, pauseController, lowFlash };
          }`;
      },
    }],
    build: { write: false, minify: false, rollupOptions: {
      preserveEntrySignatures: "strict", input: "src/main.ts", output: { format: "iife", name: "fixture" },
    }},
  });
  if (Array.isArray(result) || !("output" in result)) throw Error("Expected one game bundle");
  return new Function(result.output[0].code + "\nreturn fixture.snapshot") as () => () => Game;
}
let compiled: ReturnType<typeof bundle> | undefined;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

export async function runGame(width: number, height: number, count: number) {
  const start = await (compiled ??= bundle());
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let wall = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => wall);
  function node(hidden = false) {
    return { hidden, textContent: "", style: { setProperty() {} } } as unknown as HTMLElement;
  }
  const elements = new Map<string, HTMLElement>();
  function getElementById(id: string) {
    if (!elements.has(id)) elements.set(id, node(id === "kitten-counts" || id === "boss-status"));
    return elements.get(id)!;
  }
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, { get: () => () => gradient });
  Object.assign(getElementById("game"), { width: 960, height: 640, getContext: () => ctx });
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  vi.stubGlobal("window", {
    addEventListener(type: string, fn: (event: unknown) => void) { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  });
  vi.stubGlobal("document", { getElementById, documentElement: node(), addEventListener() {} });
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("Audio", class { play() { return Promise.resolve(); } pause() {} addEventListener() {} load() {} });
  vi.stubGlobal("location", { search: "" });
  let frame: FrameRequestCallback;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { if (fn.name !== "updateResponsiveLayout") frame = fn; });

  const el = getElementById;
  // Model wrapped phone totals and the taller pause help band.
  const bandHeight = () => innerWidth < 701 && el("boss-status").textContent?.includes("Shielded") ? 52 : 26;
  for (const id of ["hud", "sound-indicator", "small-title", "small-status", "kitten-counts", "help"]) {
    el(id).getBoundingClientRect = () => ({
      bottom: 32, height: id === "kitten-counts" ? bandHeight() : 16, top: innerHeight - 60,
    } as DOMRect);
  }
  let seed = 6;
  vi.spyOn(Math, "random").mockImplementation(() => (seed = seed * 16807 % 2147483647) / 2147483647);
  const game = start();
  function tick(ms = 0) {
    wall += ms;
    vi.advanceTimersByTime(ms);
    frame(wall);
  }
  function keyEvent(type: string, key: string) {
    listeners[type].forEach(fn => fn({ key, preventDefault() {} }));
  }
  function press(key: string) {
    keyEvent("keydown", key);
    tick();
    keyEvent("keyup", key);
  }

  function absent(screen: string) {
    expect(game().state).toBe(screen);
    expect(el("boss-status").hidden).toBe(true);
    expect(el("boss-status").textContent).toBe("");
  }
  function status(expected: string) {
    expect(el("kitten-counts").hidden).toBe(false);
    expect(el("boss-status").hidden).toBe(false);
    expect(el("boss-status").textContent).toBe("Boss hits " + expected);
  }
  function layout() {
    const [above, , below] = el("app").style.inset.split(" ").map(parseFloat);
    expect(above).toBeGreaterThanOrEqual(36 + bandHeight() + (innerWidth < 701 ? 46 : 8));
    expect(below).toBeGreaterThanOrEqual(el("help").hidden ? 42 : 68);
    const w = parseFloat(el("game").style.width);
    const h = parseFloat(el("game").style.height);
    expect(w).toBeGreaterThan(0);
    expect(w).toBeLessThanOrEqual(innerWidth);
    expect(w / h).toBeCloseTo(960 / 640);
    expect(h + above + below).toBeLessThanOrEqual(innerHeight + 0.001);
  }
  function check(ok: boolean, message: string) { expect(ok, message).toBe(true); }
  function contact(i: number) {
    Object.assign(game().boss, { x: game().players[i].x, y: game().players[i].y });
    tick();
    Object.assign(game().boss, { x: 80, y: 80 });
  }
  tick();
  absent("mode-select");
  if (!game().lowFlash.enabled) press("f");
  check(game().lowFlash.enabled, "Low Flash");
  press(String(count));
  press(" ");
  absent("character-select");
  for (let i = 0; i < count; i++) {
    absent("character-select");
    press("Enter");
  }
  check(game().players.length === count, "player count");
  status("0/3 · Ready");
  check(el("rescue-counts").textContent === "Rescued: 0 · Remaining: 6", "initial totals");
  layout();
  vi.stubGlobal("innerWidth", width === 390 ? 568 : 390);
  vi.stubGlobal("innerHeight", width === 390 ? 320 : 844);
  listeners.resize.forEach(fn => fn({}));
  layout();
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  listeners.orientationchange.forEach(fn => fn({}));
  layout();
  const starts = game().players.map(p => p.x);
  press("ArrowRight");
  check(game().players[0].x > starts[0], "P1 arrows");
  if (count === 2) {
    check(game().players[1].x === starts[1], "P2 moved with arrows");
    press("a");
    check(game().players[1].x < starts[1], "P2 WASD");
  }
  for (const hit of [1, 2]) {
    contact((hit - 1) % count);
    for (let s = 5; s >= 1; s--) {
      const cue = hit + "/3 · Shielded " + s + (s === 1 ? " second" : " seconds");
      status(cue);
      layout();
      if (s === 5) {
        tick(250);
        contact(count - 1);
        status(cue);
        tick(749);
      } else if (s === 4) {
        tick(300);
        press("p");
        tick(6200);
        status(cue);
        layout();
        press("c");
        for (const digit of [3, 2, 1]) {
          check(game().pauseCountdown === digit, "resume digit " + digit);
          status(cue);
          tick(1000);
        }
        check(!game().pauseController.paused, "resume");
        tick(699);
      } else tick(999);
      status(cue);
      tick(1);
    }
    status(hit + "/3 · Ready");
  }
  contact(0);
  status("3/3 · Caught");
  check(game().state === "playing" && game().kittens.some(k => !k.saved), "early level end");
  function rescueRemaining() {
    for (const k of game().kittens) {
      if (k.saved) continue;
      check(game().state === "playing", "ended before final kitten");
      Object.assign(game().players[0], { x: k.x, y: k.y });
      tick();
      check(k.saved, "missed kitten on level " + game().level);
    }
    tick();
  }
  function nextLevel(expected: number) {
    absent("intermission");
    tick(2499);
    absent("intermission");
    tick(1);
    check(game().level === expected && game().state === "playing", "expected level " + expected);
    status("0/3 · Ready");
  }
  rescueRemaining();
  check(el("rescue-counts").textContent === "Rescued: 6 · Remaining: 0", "final totals");
  nextLevel(2);
  contact(0);
  status("1/3 · Shielded 5 seconds");
  press("p");
  press("r");
  press("Enter");
  check(game().level === 1 && game().pauseController.paused, "restart");
  expect(el("rescue-counts").textContent).toBe("Rescued: 0 · Remaining: 6");
  status("0/3 · Ready");
  press("c");
  tick(3000);
  check(!game().pauseController.paused, "resume after restart");
  status("0/3 · Ready");
  press("p");
  press("t");
  press("Enter");
  absent("mode-select");
  press(String(count));
  press(" ");
  for (let i = 0; i < count; i++) press("Enter");
  status("0/3 · Ready");
  for (let n = 1; n <= 7; n++) {
    contact(0);
    tick(5000);
    contact(0);
    tick(5000);
    contact(0);
    status("3/3 · Caught");
    rescueRemaining();
    if (n < 7) nextLevel(n + 1);
  }
  tick(1799);
  check(game().state === "playing", "early score entry");
  tick(1);
  absent("score-entry");
}

