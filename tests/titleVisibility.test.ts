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

function memoryStorage(data = new Map<string, string>()) {
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([1280, 320])("renders title changes through game frames at %i px", async (width) => {
  vi.resetModules();
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let nextFrame: ((time: number) => void) | null = null;
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  const button = Object.assign(new EventTarget(), { textContent: "" });
  const ctx = anything();
  const elements = new Map<string, unknown>();
  const canvas = element({ width: 960, height: 640, getContext: () => ctx });
  const win: any = {
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  win.localStorage = memoryStorage();
  vi.stubGlobal("localStorage", win.localStorage);
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    getElementById: (id: string) => {
      if (id === "game") return canvas;
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    documentElement: element(),
    createElement: (tag: string) => tag === "button" ? button : element(),
    addEventListener() {},
  });
  vi.stubGlobal("innerWidth", width);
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

  await import("../src/main");

  function tick() {
    const run = nextFrame!;
    nextFrame = null;
    run((time += 16));
  }

  function press(key: string, onButton = false) {
    for (const type of ["keydown", "keyup"]) {
      const event = Object.assign(new Event(type, { cancelable: true }), { key });
      if (onButton) {
        button.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
      }
      if (!event.cancelBubble) listeners[type].forEach(fn => fn(event));
      tick();
    }
  }

  const read = (id: string) => document.getElementById(id)!.textContent;
  const decoration = "Super Kitties 🦸‍♀️";
  const menu = "←/→ players · Enter play · H guide";
  function check(visible: boolean, hint: string, title = visible ? decoration : "") {
    tick();
    tick();
    expect(read("title")).toBe(title);
    expect(read("small-title")).toBe(title ? title + " · " + hint : hint);
    expect(button.textContent).toBe(visible ? "Hide title" : "Show title");
  }

  check(true, menu);
  const status = read("small-status");
  expect(status).toContain("V contrast Off");
  for (const key of ["Enter", " "]) {
    press(key, true);
    button.dispatchEvent(new Event("click"));
    check(false, menu);
    expect(read("small-status")).toBe(status);
    button.dispatchEvent(new Event("click"));
    check(true, menu);
  }

  press("1");
  press("Enter");
  check(true, "←/→ choose · Enter confirm");
  press("Enter");
  check(true, "P pause");
  expect(read("score")).toBe("0");
  button.dispatchEvent(new Event("click"));
  check(false, "P pause");
  expect(read("score")).toBe("0");
  press("p", true);
  const paused = "P resume · C countdown · R restart · T title";
  check(false, paused);
  press("v");
  check(false, paused, "High Contrast On");
  time += 1900;
  check(false, paused);
  button.dispatchEvent(new Event("click"));
  check(true, paused);
});
