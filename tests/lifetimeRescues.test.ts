// Regression tests for the device's lifetime rescued-kitten total.
// The module is imported inside each test so that, before it exists, the
// game-level tests still run and fail on their own assertions.
import { afterEach, describe, expect, it, vi } from "vitest";

const KEY = "goodcat.homeSafe";
const INK = "#ffdc75";
const ROW = 484;
const HERO_KEY = "goodcat.lastHero.player1";
const LINE = /^Kittens home safe: /;

const load = () => import("../src/extras/lifetimeRescues");

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const writes: [string, string][] = [];
  return {
    data,
    writes,
    getItem: (k: string): string | null => data.get(k) ?? null,
    setItem: (k: string, v: string) => { writes.push([k, v]); data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  };
}
const denied = () => { throw new Error("blocked"); };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.doUnmock("../src/gameplay");
});

describe("lifetime rescues module", () => {
  it("publishes the agreed key, ink and row", async () => {
    const m = await load();
    expect(m.LIFETIME_RESCUES_STORAGE_KEY).toBe(KEY);
    expect(m.LIFETIME_RESCUES_INK).toBe(INK);
    expect(m.LIFETIME_RESCUES_Y).toBe(ROW);
  });

  it("reads zero while nothing is saved and a saved total otherwise", async () => {
    const { readLifetimeRescues } = await load();
    expect(readLifetimeRescues(fakeStorage())).toBe(0);
    expect(readLifetimeRescues(fakeStorage({ [KEY]: "0" }))).toBe(0);
    expect(readLifetimeRescues(fakeStorage({ [KEY]: "12" }))).toBe(12);
  });

  it.each(["", "abc", "-1", "1.5", "NaN", "Infinity", "12kittens", "{\"n\":2}", "9007199254740992"])(
    "reads the unusable value %j as zero",
    async (raw) => {
      const { readLifetimeRescues } = await load();
      expect(readLifetimeRescues(fakeStorage({ [KEY]: raw }))).toBe(0);
    },
  );

  it("adds to the saved total as a plain number under its own key only", async () => {
    const { addLifetimeRescues, readLifetimeRescues } = await load();
    const s = fakeStorage({ [KEY]: "4", "goodcat.scoreboard.v1": "scores" });
    expect(addLifetimeRescues(2, s)).toBe(6);
    expect(addLifetimeRescues(1, s)).toBe(7);
    expect(readLifetimeRescues(s)).toBe(7);
    expect(s.writes).toEqual([[KEY, "6"], [KEY, "7"]]);
    expect(s.data.get("goodcat.scoreboard.v1")).toBe("scores");
  });

  it.each([0, -1, 1.5, NaN, Infinity])("ignores the amount %s without writing", async (amount) => {
    const { addLifetimeRescues } = await load();
    const s = fakeStorage({ [KEY]: "4" });
    expect(addLifetimeRescues(amount, s)).toBe(4);
    expect(s.writes).toEqual([]);
  });

  it("survives blocked reads and full storage", async () => {
    const { addLifetimeRescues, readLifetimeRescues } = await load();
    expect(readLifetimeRescues({ getItem: denied })).toBe(0);
    expect(() => addLifetimeRescues(1, { getItem: denied, setItem: denied })).not.toThrow();
    expect(addLifetimeRescues(1, { getItem: () => "4", setItem: denied })).toBe(4);
  });
});

// --- The real game, driven by keys, observed through canvas, DOM and storage.

type Drawn = { text: string; x: number; y: number; fillStyle: string; font: string; textAlign: string };

/** Accepts any property access or call, for canvas, audio and DOM stubs. */
function anything(overrides: Record<string | symbol, unknown> = {}): any {
  return new Proxy(function () {} as any, {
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

/** Repeatable Math.random, so that every run lays out the same level. */
function seedRandom(seed = 7) {
  vi.spyOn(Math, "random").mockImplementation(() => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
}

async function boot(storage: ReturnType<typeof fakeStorage> | "throwing-methods" | "throwing-property") {
  vi.resetModules();
  seedRandom();
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let nextFrame: ((time: number) => void) | null = null;
  let drawn: Drawn[] = [];

  const stack: unknown[][] = [];
  const props: Record<string, any> = { fillStyle: "", font: "", textAlign: "" };
  props.save = () => { stack.push([props.fillStyle, props.font, props.textAlign]); };
  props.restore = () => { const s = stack.pop(); if (s) [props.fillStyle, props.font, props.textAlign] = s; };
  props.fillText = (text: string, x: number, y: number) => {
    drawn.push({ text: String(text), x, y, fillStyle: props.fillStyle, font: props.font, textAlign: props.textAlign });
  };
  const element = (extra: Record<string, unknown> = {}) => anything({
    hidden: false,
    textContent: "",
    style: anything(),
    getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }),
    ...extra,
  });
  const elements = new Map<string, any>();
  const canvas = element({ width: 960, height: 640, getContext: () => anything(props) });
  const win: any = {
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  if (storage === "throwing-property") {
    Object.defineProperty(win, "localStorage", { get: denied });
    vi.stubGlobal("localStorage", undefined);
  } else {
    const value = storage === "throwing-methods" ? { getItem: denied, setItem: denied, removeItem: denied } : storage;
    win.localStorage = value;
    vi.stubGlobal("localStorage", value);
  }
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    getElementById: (id: string) => {
      if (id === "game") return canvas;
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    documentElement: element(),
    createElement: () => element(),
    addEventListener() {},
  });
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

  await import("../src/main");

  function tick() {
    drawn = [];
    const run = nextFrame!;
    nextFrame = null;
    run((time += 16));
  }
  const event = (key: string) => ({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} });
  const down = (key: string) => listeners.keydown.forEach((fn) => fn(event(key)));
  const up = (key: string) => listeners.keyup.forEach((fn) => fn(event(key)));
  function press(key: string) { down(key); tick(); up(key); tick(); }
  tick();

  /** Kittens rescued in the running game, from the on-screen counter. */
  function rescued(): number {
    for (const el of elements.values()) {
      const match = /^Rescued: (\d+)/.exec(String(el.textContent));
      if (match) return Number(match[1]);
    }
    throw new Error("no kitten counter on screen");
  }
  function hold(key: string, frames: number) {
    down(key);
    for (let i = 0; i < frames; i++) tick();
    up(key);
  }
  return {
    press,
    rescued,
    screen: () => drawn,
    countLines: () => drawn.filter((d) => LINE.test(d.text)),
    start() { press("1"); press("Enter"); press("Enter"); },
    quit() { press("Escape"); },
    /** Walk the hero back and forth over the city until enough kittens are safe. */
    sweep(goal = 1) {
      hold("ArrowUp", 90);
      hold("ArrowLeft", 130);
      for (let row = 0; row < 12 && rescued() < goal; row++) {
        hold(row % 2 ? "ArrowLeft" : "ArrowRight", 280);
        hold("ArrowDown", 14);
      }
      return rescued();
    },
  };
}

describe("title screen total", () => {
  it.each<[string, Record<string, string>]>([
    ["nothing saved", {}],
    ["zero", { [KEY]: "0" }],
    ["an unreadable value", { [KEY]: "lots" }],
  ])("shows no count with %s", async (_name, initial) => {
    const s = fakeStorage(initial);
    const game = await boot(s);
    expect(game.screen().map((d) => d.text)).toContain("How many players?");
    expect(game.countLines()).toEqual([]);
    expect(s.writes.filter(([k]) => k === KEY)).toEqual([]);
  });

  it.each(["1", "12"])("shows a saved total of %s once, centred on its row", async (total) => {
    const game = await boot(fakeStorage({ [KEY]: total }));
    expect(game.countLines()).toEqual([
      { text: `Kittens home safe: ${total}`, x: 480, y: ROW, fillStyle: INK, font: "bold 18px system-ui", textAlign: "center" },
    ]);
  });

  it("leaves the rest of the title screen as it is", async () => {
    const plain = (await boot(fakeStorage())).screen();
    const counted = (await boot(fakeStorage({ [KEY]: "5" }))).screen();
    expect(counted.filter((d) => !LINE.test(d.text))).toEqual(plain);
    expect(counted).toHaveLength(plain.length + 1);
  });

  it.each(["throwing-methods", "throwing-property"] as const)("shows no count and still plays with %s", async (mode) => {
    const game = await boot(mode);
    expect(game.countLines()).toEqual([]);
    game.start();
    expect(game.sweep()).toBeGreaterThan(0);
    game.quit();
    expect(game.countLines()).toEqual([]);
  });
});

describe("counting rescues in play", () => {
  it("counts nothing for a game without a rescue", async () => {
    const s = fakeStorage();
    const game = await boot(s);
    game.start();
    expect(game.rescued()).toBe(0);
    game.quit();
    expect(s.data.has(KEY)).toBe(false);
    expect(game.countLines()).toEqual([]);
  });

  it("counts each touched kitten once, across games and visits", async () => {
    const s = fakeStorage();
    const first = await boot(s);
    first.start();
    const one = first.sweep(3);
    expect(one).toBeGreaterThan(0);
    expect(s.data.get(KEY)).toBe(String(one));
    first.quit();
    expect(first.countLines().map((d) => d.text)).toEqual([`Kittens home safe: ${one}`]);

    first.start();
    expect(s.data.get(KEY)).toBe(String(one));
    const two = first.sweep(1);
    expect(two).toBeGreaterThan(0);
    expect(s.data.get(KEY)).toBe(String(one + two));

    const later = await boot(s);
    expect(later.countLines().map((d) => d.text)).toEqual([`Kittens home safe: ${one + two}`]);
  });

  it("counts every kitten that Luna's moonlight rescues", async () => {
    let byMoonlight = 0;
    vi.doMock("../src/gameplay", async () => {
      const real = await vi.importActual<typeof import("../src/gameplay")>("../src/gameplay");
      return {
        ...real,
        // Reach the whole city, so one orb rescues everyone still out.
        rescueKittensInRadius: (...[origin, kittens]: Parameters<typeof real.rescueKittensInRadius>) => {
          const found = real.rescueKittensInRadius(origin, kittens, Infinity);
          byMoonlight += found.length;
          return found;
        },
        activatePower: real.activatePower,
      };
    });
    const s = fakeStorage({ [HERO_KEY]: "luna", [KEY]: "10" });
    const game = await boot(s);
    game.start();
    const saved = game.sweep(6);
    expect(byMoonlight).toBeGreaterThan(1);
    expect(saved).toBe(6);
    expect(s.data.get(KEY)).toBe("16");
  });

  it("plays the same whether or not the total can be saved", async () => {
    const normal = await boot(fakeStorage());
    normal.start();
    const expected = normal.sweep(3);
    const blocked = await boot("throwing-methods");
    blocked.start();
    expect(blocked.sweep(3)).toBe(expected);
  });
});
