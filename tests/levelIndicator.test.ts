// Plays the real game and watches the level indicator that it draws on the canvas.
import { afterEach, describe, expect, it } from "vitest";
import { boot, HERO_KEY, restoreGame } from "./realGame";

afterEach(restoreGame);

const TOTAL = 7;
const BANNERS = [
  "LEVEL 1 — Pancake Morning",
  "LEVEL 2 — Tiptoe Night — NIGHT",
  "LEVEL 3 — Washing Line Street",
  "LEVEL 4 — Owl Hour — NIGHT",
  "LEVEL 5 — Ice Cream Weather",
  "LEVEL 6 — Moonbeam Alley — NIGHT",
  "LEVEL 7 — The Long Way Home",
];
/** Even-numbered levels are night. */
const label = (level: number) => `Level ${level} of ${TOTAL} ${level % 2 === 0 ? "🌙" : "☀️"}`;
/** Any form of the indicator, so that a wrong or second one is seen too. */
const INDICATOR = /^Level \d+.*(☀️|🌙)$/u;
const PLACEMENT = { x: 480, y: 8, font: "bold 18px system-ui", align: "center", baseline: "top" };

interface Draw {
  text: string;
  x: number;
  y: number;
  font: string;
  align: string;
  baseline: string;
}

async function startRun() {
  const game = await boot({ [HERO_KEY]: "luna", "goodcat.soundMuted": "false" });
  // The harness hands out one context. Wrapping its fillText records position and
  // style, and still feeds `shows` and the bot.
  const context = (document.getElementById("game") as HTMLCanvasElement).getContext("2d")!;
  const original = context.fillText.bind(context);
  let frame: Draw[] = [];
  /** Every distinct text drawn since the start, in order of first appearance. */
  const seen = new Set<string>();
  context.fillText = (text: string, x: number, y: number) => {
    frame.push({ text, x, y, font: context.font, align: context.textAlign, baseline: context.textBaseline });
    seen.add(text);
    original(text, x, y);
  };
  const tick = () => {
    frame = [];
    game.tick();
  };
  const expectIndicator = (level: number) => {
    tick();
    const drawn = frame.filter((d) => INDICATOR.test(d.text));
    expect(drawn).toEqual([{ text: label(level), ...PLACEMENT }]);
  };
  game.start();
  return { game, tick, expectIndicator, seen };
}

describe("in-game level indicator", () => {
  it("keeps its text, place and size through play, pause and intermission", async () => {
    const { game, tick, expectIndicator } = await startRun();
    expectIndicator(1);

    game.press("p");
    expect(game.shows("PAUSED")).toBe(true);
    expectIndicator(1);
    game.press("p");
    expect(game.shows("PAUSED")).toBe(false);
    expectIndicator(1);

    game.finishRun(() => game.shows("Level 1 cleared!"));
    expectIndicator(1);
    expect(game.shows("Level 1 cleared!")).toBe(true);
    expect(game.shows("Night falls… 🌙")).toBe(true);

    // 200 frames of 16 ms outlast the 2500 ms intermission.
    for (let i = 0; i < 200 && game.shows("Level 1 cleared!"); i++) tick();
    expect(game.shows("Level 1 cleared!")).toBe(false);
    expectIndicator(2);
    expect(game.shows(BANNERS[1])).toBe(true);
  }, 60_000);

  it("counts every level out of the total and ends after the last one", async () => {
    const { game, tick, expectIndicator, seen } = await startRun();
    for (let level = 1; level < TOTAL; level++) {
      expectIndicator(level);
      expect(game.shows(BANNERS[level - 1])).toBe(true);
      const cleared = `Level ${level} cleared!`;
      game.finishRun(() => game.shows(cleared));
      expectIndicator(level);
      for (let i = 0; i < 200 && game.shows(cleared); i++) tick();
      expect(game.shows(cleared)).toBe(false);
    }
    expectIndicator(TOTAL);
    expect(game.shows(BANNERS[TOTAL - 1])).toBe(true);

    game.finishRun();
    expect(game.onScoreScreen()).toBe(true);

    const levels = Array.from({ length: TOTAL }, (_, i) => i + 1);
    const texts = [...seen];
    expect(texts.filter((t) => INDICATOR.test(t))).toEqual(levels.map(label));
    expect(texts.filter((t) => t.startsWith("LEVEL "))).toEqual(BANNERS);
    expect(texts.filter((t) => t.endsWith(" cleared!"))).toEqual(levels.slice(0, -1).map((n) => `Level ${n} cleared!`));
  }, 120_000);
});
