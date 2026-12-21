import { describe, expect, it } from "vitest";
import { createPauseController } from "../src/game/pause";

const key = (k: string, repeat = false) => ({ key: k, repeat, preventDefault() {} });
const press = (c: any, k: string) => { c.handleKeyDown(key(k)); c.handleKeyUp({ key: k }); };

function setup() {
  const log: string[] = [];
  const changes: boolean[] = [];
  const c: any = createPauseController({
    onChange: (p: boolean) => changes.push(p),
    onReturnToTitle: () => log.push("title"),
    onRestart: () => log.push("restart"),
  } as any);
  return { c, log, changes };
}
const paused = () => { const s = setup(); press(s.c, "p"); return s; };

// Solo and co-op share the controller; co-op adds WASD + arrow movement keys.
const MODES: [string, string[]][] = [
  ["solo", ["ArrowUp", "ArrowLeft", "Enter"].slice(0, 2)],
  ["co-op", ["w", "a", "s", "d", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]],
];

describe.each(MODES)("return to title (%s)", (_name, moveKeys) => {
  it("T from ordinary pause opens the confirmation", () => {
    const { c, log } = paused();
    expect(c.confirmingReturnToTitle).toBe(false);
    press(c, "t");
    expect(c.confirmingReturnToTitle).toBe(true);
    expect(log).toEqual([]);
    expect(c.paused).toBe(true);
  });

  it("uppercase T works and repeated/held T does not reopen or toggle", () => {
    const { c } = paused();
    c.handleKeyDown(key("T"));
    c.handleKeyDown(key("T", true));
    c.handleKeyDown(key("t"));
    expect(c.confirmingReturnToTitle).toBe(true);
    c.handleKeyUp({ key: "t" });
    c.handleKeyDown(key("t"));
    expect(c.confirmingReturnToTitle).toBe(true);
  });

  it("Enter confirms exactly once and closes the prompt", () => {
    const { c, log } = paused();
    press(c, "t");
    c.handleKeyDown(key("Enter"));
    c.handleKeyDown(key("Enter", true));
    c.handleKeyUp({ key: "Enter" });
    expect(log).toEqual(["title"]);
    expect(c.confirmingReturnToTitle).toBe(false);
  });

  it("Escape cancels, keeps the same paused run, no callback", () => {
    const { c, log, changes } = paused();
    press(c, "t");
    press(c, "Escape");
    expect(c.confirmingReturnToTitle).toBe(false);
    expect(c.paused).toBe(true);
    expect(log).toEqual([]);
    expect(changes).toEqual([true]);
  });

  it("focus loss cancels and keeps the paused run", () => {
    const { c, log } = paused();
    press(c, "t");
    c.handleBlur();
    expect(c.confirmingReturnToTitle).toBe(false);
    expect(c.paused).toBe(true);
    expect(log).toEqual([]);
  });

  it("ignores pause choices and movement while the prompt is open", () => {
    const { c, log, changes } = paused();
    press(c, "t");
    for (const k of ["p", "c", "r", ...moveKeys]) press(c, k);
    expect(c.confirmingReturnToTitle).toBe(true);
    expect(c.confirmingRestart).toBe(false);
    expect(c.countdown).toBeNull();
    expect(c.paused).toBe(true);
    expect(changes).toEqual([true]);
    expect(log).toEqual([]);
  });

  it("T does nothing from gameplay (unpaused)", () => {
    const { c, log } = setup();
    press(c, "t");
    expect(c.confirmingReturnToTitle).toBe(false);
    press(c, "Enter");
    expect(log).toEqual([]);
    expect(c.paused).toBe(false);
  });

  it("T cannot interrupt the resume countdown", () => {
    const { c } = paused();
    press(c, "c");
    expect(c.countdown).toBe(3);
    press(c, "t");
    expect(c.confirmingReturnToTitle).toBe(false);
    expect(c.countdown).toBe(3);
  });

  it("T cannot interrupt restart confirmation", () => {
    const { c, log } = paused();
    press(c, "r");
    press(c, "t");
    expect(c.confirmingReturnToTitle).toBe(false);
    expect(c.confirmingRestart).toBe(true);
    press(c, "Enter");
    expect(log).toEqual(["restart"]);
  });

  it("Enter outside the prompt never returns to title", () => {
    const { c, log } = paused();
    press(c, "Enter");
    expect(log).toEqual([]);
  });

  it("existing P, C, R still work after a cancelled prompt", () => {
    const { c, log } = paused();
    press(c, "t"); press(c, "Escape");
    press(c, "r");
    expect(c.confirmingRestart).toBe(true);
    press(c, "Escape");
    press(c, "c");
    expect(c.countdown).toBe(3);
    press(c, "p");
    expect(c.countdown).toBeNull();
    press(c, "p");
    expect(c.paused).toBe(false);
    expect(log).toEqual([]);
  });

  it("fresh run after confirm: reset clears prompt and no stuck keys", () => {
    const { c, log } = paused();
    press(c, "t");
    c.handleKeyDown(key("Enter"));
    c.reset();
    expect(c.paused).toBe(false);
    expect(c.confirmingReturnToTitle).toBe(false);
    press(c, "p");
    expect(c.paused).toBe(true);
    press(c, "t");
    expect(c.confirmingReturnToTitle).toBe(true);
    expect(log).toEqual(["title"]);
  });

  it("reset while the prompt is open clears it", () => {
    const { c } = paused();
    press(c, "t");
    c.reset();
    expect(c.confirmingReturnToTitle).toBe(false);
  });
});
