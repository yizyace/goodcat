import { afterEach, expect, it, vi } from "vitest";

// Canvas and audio doubles follow the selection flow tests.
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

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Store = Pick<Storage, "getItem" | "setItem"> & Partial<Pick<Storage, "removeItem">>;

async function boot(width: number, localStorage?: Store, expectedLarge = width <= 700) {
  vi.resetModules();
  const counts = await import("../src/game/kittenCounts");
  const roster = vi.spyOn(counts, "countKittens");
  let narrow = width <= 700;
  const height = 568;
  let now = 0;
  let large = false;
  let firstLayout: boolean | undefined;
  let long = false;
  let frame: FrameRequestCallback;
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  const props: Record<string, string> = {};
  const nodes: Record<string, HTMLElement> = {};
  function node(id: string) {
    return nodes[id] ??= anything({
      style: {}, hidden: false, textContent: "",
      width: 960, height: 640,
      classList: { toggle: (_name: string, value: boolean) => { large = value; } },
      getBoundingClientRect() {
        const top = parseFloat(nodes[id].style.top) || (narrow ? 4 : 8);
        const rect = (left: number, w: number, h: number, y = top) =>
          ({ left, right: left + w, height: h, top: y, bottom: y + h });
        switch (id) {
          case "hud":
            firstLayout ??= large;
            return rect(8, long ? Math.min(width - 16, 390) : large ? 170 : 120, large ? 38 : 26);
          case "sound-indicator": return rect(width - 130, 120, 30);
          case "title": return rect(width / 2 - 95, 190, 28);
          case "help": return rect(6, width - 12, 72, height - 76);
          case "small-title": return rect(6, width - 12, 32, parseFloat(props["--header-top"]));
          case "small-status": return rect(6, width - 12, 48, parseFloat(props["--status-top"]));
          default: return rect(8, 245, 26);
        }
      },
    });
  }
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("window", {
    localStorage,
    addEventListener(type: string, fn: (event: unknown) => void) { (listeners[type] ??= []).push(fn); },
    matchMedia: () => anything({ matches: false }),
  });
  vi.stubGlobal("document", {
    getElementById: node, createElement: () => anything(), addEventListener() {},
    documentElement: anything({ style: { setProperty(k: string, v: string) { props[k] = v; } } }),
  });
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("Audio", function () { return anything({ play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { if (fn.name === "frame") frame = fn; });
  vi.spyOn(performance, "now").mockImplementation(() => now);
  await import("../src/main");
  function tick(ms = 0) { now += ms; frame(now); }
  function send(type: string, key = "", repeat = false, extra: Partial<KeyboardEvent> = {}) {
    const preventDefault = vi.fn();
    listeners[type].forEach(fn => fn({ key, repeat, preventDefault, target: null, ...extra }));
    return preventDefault;
  }
  function press(key: string) { send("keydown", key); tick(); send("keyup", key); }
  function checkLayout() {
    const rect = (id: string) => node(id).getBoundingClientRect();
    const rows = ["hud", "sound-indicator", ...(narrow ? [] : ["title"])];
    for (const [i, id] of rows.entries()) {
      const a = rect(id);
      expect(a.right).toBeLessThanOrEqual(width);
      for (const other of rows.slice(i + 1)) {
        const b = rect(other);
        expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
      }
    }
    let bottom = Math.max(...rows.map(id => rect(id).bottom));
    for (const id of ["kitten-counts", ...(narrow ? ["small-title", "small-status"] : [])]) {
      expect(rect(id).top).toBeGreaterThan(bottom);
      bottom = rect(id).bottom;
    }
    const [above,, below] = node("app").style.inset.split(" ").map(parseFloat);
    expect(above).toBeGreaterThan(bottom);
    expect(height - below).toBeLessThan(node("help").hidden ? height : rect("help").top);
    expect(parseFloat(node("game").style.height)).toBeCloseTo(Math.min(width / 1.5, height - above - below));
  }
  tick();
  expect(firstLayout).toBe(expectedLarge);
  expect(large).toBe(expectedLarge);
  press("l");
  expect(large).toBe(expectedLarge);
  press("1"); press("Enter"); press("Enter");
  expect(node("kitten-counts").hidden).toBe(false);
  return {
    node, press, send, tick, checkLayout, large: () => large,
    resize(next: number, type = "resize") {
      width = next;
      narrow = width <= 700;
      vi.stubGlobal("innerWidth", width);
      send(type);
    },
    stretch() { long = true; send("resize"); },
    rescue() {
      // Place one live kitten on the stationary solo hero.
      const kitten = roster.mock.lastCall![0].find(k => !k.saved)!;
      Object.assign(kitten, { x: 480, y: 320 });
      tick();
      expect(kitten.saved).toBe(true);
    },
  };
}

it.each([320, 390, 700, 701, 1280])("separates HUD rows and canvas at %ipx", async width => {
  const game = await boot(width);
  expect(game.large()).toBe(width <= 700);
  game.checkLayout();
  game.press("l");
  expect(game.large()).toBe(width > 700);
  game.checkLayout();
  game.stretch();
  game.checkLayout();
  game.press("h");
  expect(game.node("help").hidden).toBe(true);
  game.press("l");
  expect(game.node("small-title").textContent).toContain(width <= 700 ? "Score large" : "Score normal");
  game.checkLayout();
});

it("preserves live awards and consumes a held L only once", async () => {
  const g = await boot(1280);
  const score = () => g.node("score").textContent;
  g.rescue();
  expect(score()).toBe((5000).toLocaleString());
  expect(g.send("keydown", "l")).toHaveBeenCalledOnce();
  g.tick();
  expect(g.node("title").textContent).toBe("Score large");
  g.send("keydown", "l", true);
  g.send("keydown", "l");
  expect(g.large()).toBe(true);
  expect(score()).toBe((5000).toLocaleString());
  g.rescue();
  expect(score()).toBe((10000).toLocaleString());
  g.send("keyup", "l");
  g.press("l");
  expect(g.large()).toBe(false);
  expect(score()).toBe((10000).toLocaleString());
  g.rescue();
  expect(score()).toBe((15000).toLocaleString());
  g.tick(1799);
  expect(g.node("title").textContent).toBe("Score normal");
  g.tick(1);
  expect(g.node("title").textContent).toContain("Super Kitties");
});

it("clears held input on blur and ignores pause and countdown", async () => {
  const g = await boot(390);
  g.send("keydown", "l");
  g.send("blur");
  g.press("0");
  expect(g.large()).toBe(false);
  g.press("p");
  g.press("l");
  expect(g.large()).toBe(true);
  g.press("l");
  g.press("p");
  g.press("0");
  g.press("l");
  g.press("c");
  g.press("0");
  g.press("l");
  expect(g.large()).toBe(false);
});

it.each([320, 390, 700, 701, 1280])("restores both sizes across reloads at %ipx", async width => {
  const key = "goodcat.scoreSize";
  const data = new Map([[key, "invalid"]]);
  const storage = {
    getItem: (name: string) => data.get(name) ?? null,
    setItem: vi.fn((name: string, value: string) => { data.set(name, value); }),
  };
  const writes = () => storage.setItem.mock.calls.filter(([name]) => name === key);
  const initial = await boot(width, storage);
  initial.send("resize");
  expect(writes()).toEqual([]);
  initial.press("l");
  const first = width > 700;
  const choices = [first, !first].map(large => [key, large ? "large" : "normal"]);
  expect(writes()).toEqual(choices.slice(0, 1));
  for (const large of [first, !first]) {
    const game = await boot(width, storage, large);
    game.checkLayout();
    game.rescue();
    expect(game.node("score").textContent).toBe((5000).toLocaleString());
    game.checkLayout();
    expect(writes()).toHaveLength(large === first ? 1 : 2);
    game.resize(width <= 700 ? 1280 : 320);
    expect(game.large()).toBe(large);
    if (large === first) game.press("l");
  }
  expect(writes()).toEqual(choices);
});

it.each([320, 390, 700, 701, 1280])("keeps session controls when storage fails at %ipx", async width => {
  function denied(): never { throw new Error("blocked"); }
  const game = await boot(width, { getItem: denied, setItem: denied, removeItem: denied });
  for (const [index, large] of [width > 700, width <= 700].entries()) {
    game.press("l");
    expect(game.large()).toBe(large);
    expect(game.node("title").textContent).toBe(large ? "Score large" : "Score normal");
    game.rescue();
    expect(game.node("score").textContent).toBe(((index + 1) * 5000).toLocaleString());
    game.checkLayout();
  }
  game.press("l");
  game.press("0");
  expect(game.large()).toBe(width <= 700);
});

it.each(["normal", "large"])("resets saved %s even when it matches the viewport", async size => {
  const key = "goodcat.scoreSize";
  const data = new Map([[key, size], ["other", "keep"]]);
  const storage = {
    getItem: (name: string) => data.get(name) ?? null,
    setItem: vi.fn((name: string, value: string) => data.set(name, value)),
    removeItem: vi.fn((name: string) => data.delete(name)),
  };
  const large = size === "large";
  const game = await boot(large ? 1280 : 320, storage, large);
  game.press("0");
  expect(game.large()).toBe(!large);
  expect(data.has(key)).toBe(false);
  game.press("l");
  expect(data.get(key)).toBe(size);
  storage.setItem.mockClear();
  game.resize(large ? 320 : 1280);
  expect(game.large()).toBe(large);
  game.press("h");
  game.press("0");
  expect(game.node("title").textContent).toBe("Score auto");
  expect(data.has(key)).toBe(false);
  expect(data.get("other")).toBe("keep");
  game.stretch();
  for (const width of [701, 700, 701, 320, 1280]) {
    game.resize(width);
    expect(game.large()).toBe(width <= 700);
    game.checkLayout();
  }
  expect(storage.setItem.mock.calls.some(([name]) => name === key)).toBe(false);
  const fresh = await boot(320, storage);
  fresh.resize(701, "orientationchange");
  expect(fresh.large()).toBe(false);
});

it("guards reset independently from L and resets immediately after blur", async () => {
  const removeItem = vi.fn();
  const g = await boot(320, { getItem: () => null, setItem() {}, removeItem });
  g.send("keydown", "l");
  for (const extra of [{ ctrlKey: true }, { shiftKey: true }, { metaKey: true }, { altKey: true },
    { target: Object.assign(new HTMLElement(), { tagName: "INPUT" }) }]) {
    g.send("keydown", "0", false, extra);
    g.send("keyup", "0");
  }
  g.send("keydown", "0", true);
  g.send("keyup", "0");
  expect(g.large()).toBe(false);
  expect(g.send("keydown", "0")).toHaveBeenCalledOnce();
  expect(g.large()).toBe(true);
  g.send("keydown", "0");
  expect(removeItem).toHaveBeenCalledOnce();
  g.send("blur");
  g.press("p");
  g.press("0");
  expect(removeItem).toHaveBeenCalledTimes(2);
});
