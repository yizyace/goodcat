import { describe, expect, it } from "vitest";
import { createPauseController } from "../src/game/pause";

const key = (k: string, repeat = false) => ({ key: k, repeat, preventDefault() {} });
const press = (c: any, k: string) => { c.handleKeyDown(key(k)); c.handleKeyUp({ key: k }); };

for (const mode of ["solo", "co-op"] as const) {
  describe("restart from pause (" + mode + ")", () => {
    const setup = () => {
      const run = { mode, level: 3, score: 40, restarts: 0 };
      const changes: boolean[] = [];
      const c: any = createPauseController({
        onChange: (p: boolean) => changes.push(p),
        onRestart: () => { run.restarts++; run.level = 1; run.score = 0; },
      } as any);
      c.handleKeyDown(key("p")); c.handleKeyUp({ key: "p" });
      return { run, changes, c };
    };

    it("fresh R in ordinary pause opens confirmation", () => {
      const { c } = setup();
      c.handleKeyDown(key("r"));
      expect(c.confirmingRestart).toBe(true);
      expect(c.paused).toBe(true);
    });

    it("Enter confirms exactly once and stays paused", () => {
      const { c, run, changes } = setup();
      press(c, "r");
      c.handleKeyDown(key("Enter"));
      c.handleKeyDown(key("Enter", true));
      c.handleKeyDown(key("Enter"));
      expect(run.restarts).toBe(1);
      expect(run).toMatchObject({ mode, level: 1, score: 0 });
      expect(c.confirmingRestart).toBe(false);
      expect(c.paused).toBe(true);
      expect(changes).toEqual([true]);
    });

    it("Escape cancels without restarting; run intact", () => {
      const { c, run } = setup();
      press(c, "r");
      c.handleKeyDown(key("Escape"));
      expect(c.confirmingRestart).toBe(false);
      expect(c.paused).toBe(true);
      expect(run).toMatchObject({ level: 3, score: 40, restarts: 0 });
    });

    it("blur cancels confirmation, stays paused, no restart", () => {
      const { c, run } = setup();
      press(c, "r");
      c.handleBlur();
      expect(c.confirmingRestart).toBe(false);
      expect(c.paused).toBe(true);
      expect(run.restarts).toBe(0);
    });

    it("repeat R does not open confirmation", () => {
      const { c } = setup();
      c.handleKeyDown(key("r", true));
      expect(c.confirmingRestart).toBe(false);
    });

    it("held R does not open confirmation again after cancel until keyup", () => {
      const { c } = setup();
      c.handleKeyDown(key("r"));
      c.handleKeyDown(key("Escape"));
      c.handleKeyUp({ key: "Escape" });
      c.handleKeyDown(key("r"));
      expect(c.confirmingRestart).toBe(false);
      c.handleKeyUp({ key: "r" });
      c.handleKeyDown(key("r"));
      expect(c.confirmingRestart).toBe(true);
    });

    it("ignores movement, P and C while confirming", () => {
      const { c, run, changes } = setup();
      press(c, "r");
      for (const k of ["ArrowLeft", "ArrowRight", "a", "d", "w", " ", "p", "c"]) press(c, k);
      expect(c.confirmingRestart).toBe(true);
      expect(c.paused).toBe(true);
      expect(c.countdown).toBe(null);
      expect(run.restarts).toBe(0);
      expect(changes).toEqual([true]);
    });

    it("R is ignored when not paused", () => {
      const c: any = createPauseController({ onChange() {}, onRestart() { throw new Error("no"); } } as any);
      c.handleKeyDown(key("r"));
      expect(c.confirmingRestart).toBe(false);
    });

    it("R is ignored during countdown", () => {
      const { c } = setup();
      press(c, "c");
      expect(c.countdown).toBe(3);
      c.handleKeyDown(key("r"));
      expect(c.confirmingRestart).toBe(false);
      expect(c.countdown).toBe(3);
    });

    it("existing P/C still work after cancelled confirmation", () => {
      const { c } = setup();
      press(c, "r"); press(c, "Escape");
      press(c, "c");
      expect(c.countdown).toBe(3);
      press(c, "p");
      expect(c.countdown).toBe(null);
      press(c, "p");
      expect(c.paused).toBe(false);
    });
  });
}
