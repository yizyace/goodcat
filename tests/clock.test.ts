import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";


afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function bootClock() {
  vi.useFakeTimers({ toFake: ["performance", "setTimeout", "clearTimeout"] });
  const button = Object.assign(new EventTarget(), { setAttribute: vi.fn(), blur: vi.fn() });
  const reset = Object.assign(new EventTarget(), { hidden: true, blur: vi.fn() });
  const display = { hidden: true, textContent: "" };
  const score = { textContent: "123" };
  const elements = new Map<string, unknown>([
    ["clock-toggle", button], ["clock-reset", reset], ["elapsed-time", display], ["score", score],
  ]);
  vi.stubGlobal("document", { getElementById: (id: string) => elements.get(id) });
  await import("../src/clock");
  function click() {
    button.dispatchEvent(new Event("click"));
    expect(reset.hidden).toBe(display.hidden);
    expect(button.setAttribute).toHaveBeenLastCalledWith("aria-pressed", String(!display.hidden));
    expect(vi.getTimerCount()).toBe(display.hidden ? 0 : 1);
  }
  return { button, reset, display, click, elements, score };
}

it("starts hidden and follows page seconds across toggles", async () => {
  const html = readFileSync("index.html", "utf8");
  expect(html).toMatch(/<button type="button" id="clock-toggle" aria-label="Elapsed time" aria-pressed="false" aria-controls="elapsed-time"/);
  expect(html).toMatch(/<button type="button" id="clock-reset" aria-label="Reset timer"[^>]* hidden>/);
  expect(html).toMatch(/id="elapsed-time"[^>]* hidden/);
  const { display, click, score } = await bootClock();
  expect(display.hidden).toBe(true);
  vi.advanceTimersByTime(5400);
  click();
  expect(display.hidden).toBe(false);
  expect(display.textContent).toBe("00:05");
  vi.advanceTimersByTime(53600);
  expect(display.textContent).toBe("00:59");
  vi.advanceTimersByTime(1000);
  expect(display.textContent).toBe("01:00");
  vi.advanceTimersByTime(1000);
  click();
  expect(display.hidden).toBe(true);
  vi.advanceTimersByTime(14000);
  click();
  expect(display.textContent).toBe("01:15");
  click();
  vi.advanceTimersByTime(2000);
  click();
  expect(display.textContent).toBe("01:17");
  expect(score.textContent).toBe("123");
});

it("counts hidden seconds across repeated resets and ticks from each new start", async () => {
  const { display, click, reset } = await bootClock();
  expect(reset.hidden).toBe(true);
  vi.advanceTimersByTime(5400);
  click();
  expect(display.textContent).toBe("00:05");
  click();
  vi.advanceTimersByTime(3000);
  click();
  expect(display.textContent).toBe("00:08");

  function resetAndCheckTick() {
    expect(reset.hidden).toBe(false);
    reset.dispatchEvent(new Event("click"));
    expect(vi.getTimerCount()).toBe(1);
    expect(display.textContent).toBe("00:00");
    vi.advanceTimersByTime(999);
    expect(display.textContent).toBe("00:00");
    vi.advanceTimersByTime(1);
    expect(display.textContent).toBe("00:01");
  }
  resetAndCheckTick();
  click();
  vi.advanceTimersByTime(4000);
  click();
  expect(display.textContent).toBe("00:05");
  vi.advanceTimersByTime(250);
  resetAndCheckTick();
  click();
});

it.each(["button", "reset"] as const)("releases %s focus only after pointer clicks", async (control) => {
  const clock = await bootClock();
  if (control === "reset") clock.click();
  const button = clock[control];
  button.dispatchEvent(Object.assign(new Event("click"), { detail: 0 }));
  expect(button.blur).not.toHaveBeenCalled();
  button.dispatchEvent(Object.assign(new Event("click"), { detail: 1 }));
  expect(button.blur).toHaveBeenCalledTimes(1);
});

it.each(["button", "reset"] as const)("keeps %s activation keys out of menus without canceling native clicks", async (control) => {
  const clock = await bootClock();
  clock.click();
  const button = clock[control];
  for (const key of [" ", "Enter", "Tab", "ArrowLeft"]) {
    const event = Object.assign(new Event("keydown", { cancelable: true }), { key });
    const stop = vi.spyOn(event, "stopPropagation");
    button.dispatchEvent(event);
    expect(stop).toHaveBeenCalledTimes([" ", "Enter"].includes(key) ? 1 : 0);
    expect(event.defaultPrevented).toBe(false);
    expect(clock.display.hidden).toBe(false);
  }
});

// Minimal canvas and audio doubles following heroSelectionFlow.test.ts.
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

async function play(toggle: boolean) {
  vi.resetModules();
  const { elements, click, reset, score } = await bootClock();
  const gameplay = await import("../src/gameplay");
  const createClock = vi.spyOn(gameplay, "createGameplayClock");
  const win = Object.assign(new EventTarget(), {
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    localStorage: { getItem: () => null, setItem() {} },
  });
  elements.set("game", element({ width: 960, height: 640 }));
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    getElementById(id: string) {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    documentElement: element(), createElement: () => element(), addEventListener() {},
  });
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("innerWidth", 1280);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("Audio", function () { return anything({ play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  let frame: FrameRequestCallback;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
    if (fn.name === "frame") frame = fn;
    return 1;
  });
  let seed = 42;
  vi.spyOn(Math, "random").mockImplementation(() => (seed = seed * 16807 % 2147483647) / 2147483647);
  await import("../src/main");
  const game = createClock.mock.results[0].value;
  function press(key: string) {
    win.dispatchEvent(Object.assign(new Event("keydown"), { key }));
    frame(performance.now());
    win.dispatchEvent(Object.assign(new Event("keyup"), { key }));
  }
  frame!(0);
  press("1");
  press("Enter");
  press("Enter");
  expect(score.textContent).toBe("0");
  vi.advanceTimersByTime(1200);
  press("p");
  if (toggle) {
    click();
    reset.dispatchEvent(new Event("click"));
  }
  vi.advanceTimersByTime(3000);
  if (toggle) click();
  expect(score.textContent).toBe("0");
  press("p");
  vi.advanceTimersByTime(500);
  // Force contact after spawning, leaving rescue points and HUD writes to main.
  vi.spyOn(Math, "hypot").mockReturnValue(0);
  frame!(performance.now());
  const result = {
    score: score.textContent, time: game.now(),
    deadline: gameplay.activatePower("luna", game.now(), [], { x: 0, y: 0 }).endsAt,
  };
  vi.restoreAllMocks();
  vi.useRealTimers();
  return result;
}

it("preserves rescue points, paused gameplay time and power deadlines", async () => {
  const baseline = await play(false);
  expect(parseInt(baseline.score, 10)).toBeGreaterThan(0);
  expect(baseline.time).toBe(1700);
  expect(await play(true)).toEqual(baseline);
});
