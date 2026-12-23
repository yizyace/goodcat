import { afterEach, expect, it, vi } from "vitest";
import { setupFullscreen } from "../src/fullscreen";

// Minimal game surface adapted from heroSelectionFlow.test.ts.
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

async function boot() {
  vi.resetModules();
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let nextFrame: ((time: number) => void) | null = null;
  let time = 0;
  let drawn: string[] = [];

  const ctx = anything({ fillText: (text: string) => { drawn.push(String(text)); } });
  const elements = new Map<string, unknown>();
  const canvas = element({ width: 960, height: 640, getContext: () => ctx });
  const win: any = {
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  vi.stubGlobal("localStorage", win.localStorage = { getItem: () => null, setItem() {}, removeItem() {} });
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
    // The game loop is the only callback that needs to run.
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
  function press(key: string, focused = false, repeat = false) {
    const event = { key, repeat, target: focused ? document.getElementById("fullscreen") : null, preventDefault: vi.fn() };
    listeners.keydown.forEach((fn) => fn(event));
    tick();
    listeners.keyup.forEach((fn) => fn(event));
    return event.preventDefault;
  }
  tick();
  return { press, screen: () => drawn.join(" ") };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  [false, "r", "Restart?"], [true, "r", "Restart?"],
  [false, "t", "Return to title?"], [true, "t", "Return to title?"],
] as const)("routes game and button keys separately (active=%s, prompt=%s)", async (active, prompt, message) => {
  const { press, screen } = await boot();
  Object.defineProperty(document, "fullscreenElement", { value: active ? document.documentElement : null });
  for (const key of ["Enter", " "]) {
    expect(press(key, true)).not.toHaveBeenCalled();
    expect(press(key, true, true)).toHaveBeenCalledOnce();
    expect(screen()).toContain("How many players?");
  }
  press("ArrowRight");
  press("Enter");
  expect(screen()).toContain("PLAYER 1");
  if (active) {
    expect(press("Escape")).not.toHaveBeenCalled();
    expect(screen()).toContain("PLAYER 1");
  }
  press("Enter");
  expect(screen()).toContain("PLAYER 2");
  press("d");
  press("Enter");
  for (const key of ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "w", "a", "s", "d"]) expect(press(key)).toHaveBeenCalled();
  press("m");
  expect(document.getElementById("sound-indicator")?.textContent).toContain("Sound Off");
  press("p");
  expect(screen()).toContain("PAUSED");
  press("p");
  expect(screen()).not.toContain("PAUSED");
  if (active) {
    press("Escape");
    expect(screen()).not.toContain("How many players?");
  }
  press("p");
  press(prompt);
  for (const key of ["Enter", " "]) {
    press(key, true);
    expect(screen()).toContain(message);
  }
});

function transition() {
  let resolve!: () => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<void>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function controller(active = false, missing?: "permission" | "entry" | "exit") {
  const events = new EventTarget();
  const enter = vi.fn(async () => {});
  const exit = vi.fn(async () => {});
  const root = { requestFullscreen: enter };
  const host = {
    fullscreenEnabled: missing !== "permission",
    fullscreenElement: active ? root as unknown as Element : null,
    documentElement: root,
    exitFullscreen: exit,
    addEventListener: events.addEventListener.bind(events),
  };
  if (missing === "entry") Reflect.deleteProperty(root, "requestFullscreen");
  if (missing === "exit") Reflect.deleteProperty(host, "exitFullscreen");
  const button = Object.assign(new EventTarget(), { hidden: false, textContent: "", blur: vi.fn() });
  const layout = vi.fn();
  setupFullscreen(host, button as unknown as HTMLButtonElement, layout);
  function click(detail = 1) {
    button.dispatchEvent(Object.assign(new Event("click"), { detail }));
  }
  function change(on: boolean) {
    host.fullscreenElement = on ? root as unknown as Element : null;
    events.dispatchEvent(new Event("fullscreenchange"));
  }
  return { button, layout, enter, exit, click, change };
}

it.each(["permission", "entry", "exit"] as const)("hides the button without %s", missing => {
  const f = controller(false, missing);
  expect(f.button.hidden).toBe(true);
  f.click();
  f.change(true);
  f.click();
  expect(f.enter).not.toHaveBeenCalled();
  expect(f.exit).not.toHaveBeenCalled();
});

it("waits for browser state and releases only pointer focus", async () => {
  const f = controller();
  expect(f.button.hidden).toBe(false);
  expect(f.button.textContent).toBe("Full screen");
  f.click(0);
  await Promise.resolve();
  expect(f.button.blur).not.toHaveBeenCalled();
  expect(f.button.textContent).toBe("Full screen");
  f.change(true);
  expect(f.button.textContent).toBe("Exit full screen");
  f.click();
  expect(f.button.blur).toHaveBeenCalledOnce();
  await Promise.resolve();
  expect(f.button.textContent).toBe("Exit full screen");
  f.change(false);
  expect(f.button.textContent).toBe("Full screen");
  expect(f.enter).toHaveBeenCalledOnce();
  expect(f.exit).toHaveBeenCalledOnce();
});

it("re-enters after a browser exit without requesting exit", async () => {
  const f = controller();
  f.click();
  f.change(true);
  await Promise.resolve();
  f.layout.mockClear();
  f.change(false);
  expect(f.layout).toHaveBeenCalledOnce();
  expect(f.button.textContent).toBe("Full screen");
  f.click();
  f.change(true);
  await Promise.resolve();
  expect(f.enter).toHaveBeenCalledTimes(2);
  expect(f.exit).not.toHaveBeenCalled();
  expect(f.button.textContent).toBe("Exit full screen");
});

for (const active of [false, true]) {
  const action = active ? "exit" : "entry";
  const before = active ? "Exit full screen" : "Full screen";
  const after = active ? "Full screen" : "Exit full screen";

  it(`ignores taps throughout pending ${action}, including after the change event`, async () => {
    const f = controller(active);
    const pending = transition();
    const forward = active ? f.exit : f.enter;
    const reverse = active ? f.enter : f.exit;
    forward.mockReturnValueOnce(pending.promise);
    expect(f.button.textContent).toBe(before);
    f.click();
    f.click();
    expect(f.button.textContent).toBe(before);
    f.change(!active);
    expect(f.button.textContent).toBe(after);
    f.click();
    pending.resolve();
    await pending.promise;
    expect(forward).toHaveBeenCalledOnce();
    expect(reverse).not.toHaveBeenCalled();
    f.click();
    expect(reverse).toHaveBeenCalledOnce();
  });

  it(`refreshes from browser state and retries rejected ${action}`, async () => {
    const f = controller(active);
    const denied = transition();
    const forward = active ? f.exit : f.enter;
    forward.mockReturnValueOnce(denied.promise);
    f.click();
    f.layout.mockClear();
    denied.reject(new Error("denied"));
    await Promise.resolve();
    expect(f.layout).toHaveBeenCalledOnce();
    expect(f.button.textContent).toBe(before);
    expect(f.button.hidden).toBe(false);
    f.click();
    f.change(!active);
    await Promise.resolve();
    expect(forward).toHaveBeenCalledTimes(2);
    expect(active ? f.enter : f.exit).not.toHaveBeenCalled();
    expect(f.button.textContent).toBe(after);
  });
}
