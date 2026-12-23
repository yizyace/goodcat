import { afterEach, expect, it, vi } from "vitest";
import html from "../index.html?raw";
import { renderRescueTotals } from "../src/game/rescueTotals";

function node(hidden = false) {
  return { hidden, textContent: "", style: { setProperty() {} },
    getBoundingClientRect: () => ({ bottom: 20, height: 16, top: 760 }) } as unknown as HTMLElement;
}

it("renders both shield windows and keeps rescues independent through capture", () => {
  const band = node(true), counts = node(), status = node(true);
  const roster = [{ saved: false }, { saved: false }];
  const boss = { kind: "burglar" as const, hitsTaken: 0, caught: false, invulnUntil: 0 };
  const draw = (now: number) => renderRescueTotals(band, counts, status, "playing", roster, boss, now);
  expect(draw(0)).toBe(true);
  expect(status.textContent).toBe("Boss hits 0/3 · Ready");
  expect(counts.textContent).toBe("Rescued: 0 · Remaining: 2");
  for (const hits of [1, 2]) {
    boss.hitsTaken = hits;
    const start = hits * 6000;
    boss.invulnUntil = start + 5000;
    for (const seconds of [5, 4, 3, 2, 1]) {
      const now = boss.invulnUntil - seconds * 1000;
      expect(draw(now)).toBe(true);
      expect(status.textContent).toBe(`Boss hits ${hits}/3 · Shielded ${seconds} ${seconds === 1 ? "second" : "seconds"}`);
      expect(draw(now + 999)).toBe(false);
    }
    expect(draw(boss.invulnUntil)).toBe(true);
    expect(status.textContent).toBe(`Boss hits ${hits}/3 · Ready`);
  }
  roster[0].saved = true;
  draw(17000);
  expect(counts.textContent).toBe("Rescued: 1 · Remaining: 1");
  boss.hitsTaken = 3;
  boss.caught = true;
  draw(18000);
  expect(status.textContent).toBe("Boss hits 3/3 · Caught");
  expect(counts.textContent).toBe("Rescued: 1 · Remaining: 1");
  roster[1].saved = true;
  expect(draw(19000)).toBe(true);
  expect(counts.textContent).toBe("Rescued: 2 · Remaining: 0");
  expect(status.textContent).toBe("Boss hits 3/3 · Caught");
});

it.each(["mode-select", "character-select", "score-entry", "intermission", "playing"] as const)(
  "clears the status on %s without an active boss", screen => {
    const band = node(), counts = node(), status = node();
    const boss = { kind: "puppy" as const, hitsTaken: 1, caught: false, invulnUntil: 5000 };
    const roster = [{ saved: true }];
    renderRescueTotals(band, counts, status, "playing", roster, boss, 0);
    expect(renderRescueTotals(band, counts, status, screen, roster, screen === "playing" ? null : boss, 1)).toBe(true);
    expect(status.hidden).toBe(true);
    expect(status.textContent).toBe("");
    expect(band.hidden).toBe(screen !== "playing" && screen !== "intermission");
    if (!band.hidden) expect(counts.textContent).toBe("Rescued: 1 · Remaining: 0");
  },
);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("binds one named status beside the polite counts in the real game with Low Flash", async () => {
  expect(html.match(/id="boss-status"/g)).toHaveLength(1);
  expect(html).toMatch(/<div id="kitten-counts" hidden>\s*<span id="rescue-counts" aria-live="polite"><\/span>\s*<span id="boss-status" role="status" aria-label="Boss status" hidden><\/span>/);
  vi.resetModules();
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
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("Audio", class { play() { return Promise.resolve(); } pause() {} addEventListener() {} load() {} });
  vi.stubGlobal("location", { search: "" });
  let frame: FrameRequestCallback;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { if (fn.name === "frame") frame = fn; });
  let time = 0;
  const tick = () => frame(time += 16);
  function keyEvent(type: string, key: string) {
    listeners[type].forEach(fn => fn({ key, preventDefault() {} }));
  }
  function press(key: string) {
    keyEvent("keydown", key);
    tick();
    keyEvent("keyup", key);
  }
  // This seed places the puppy in the path of a rightward run.
  let seed = 6;
  vi.spyOn(performance, "now").mockReturnValue(1000);
  vi.spyOn(Math, "random").mockImplementation(() => (seed = seed * 16807 % 2147483647) / 2147483647);
  await import("../src/main");
  const status = getElementById("boss-status");
  tick();
  expect(status.hidden).toBe(true);
  press("f");
  press("1");
  press("Enter");
  expect(status.hidden).toBe(true);
  press("Enter");
  expect(getElementById("small-status").textContent).toContain("low flash On");
  expect(getElementById("kitten-counts").hidden).toBe(false);
  expect(status.hidden).toBe(false);
  expect(status.textContent).toBe("Boss hits 0/3 · Ready");
  expect(getElementById("rescue-counts").textContent).toBe("Rescued: 0 · Remaining: 6");
  keyEvent("keydown", "ArrowRight");
  for (let i = 0; i < 150 && status.textContent?.includes("Ready"); i++) tick();
  expect(status.textContent).toBe("Boss hits 1/3 · Shielded 5 seconds");
  for (let i = 0; i < 10; i++) tick();
  expect(status.textContent).toContain("1/3 · Shielded");
});
