// Plays the real game and reads the canvas text of each frame around level completion.
import { afterEach, describe, expect, it } from "vitest";
import { boot, HERO_KEY, restoreGame } from "./realGame";

afterEach(restoreGame);

const TOTAL = 7;
/** Frames are 16 ms. The next level starts on the 157th frame after the 2500 ms intermission begins. */
const INTERMISSION_FRAMES = Math.ceil(2500 / 16);
/** The score screen opens on the 113th frame after the last level is completed, 1800 ms later. */
const FINAL_BANNER_FRAMES = Math.ceil(1800 / 16);
const COMPLETION = /^All (saved \+ .+ caught!|kitties saved!)$/;
const INDICATOR = /^Level \d+ of \d+/;
const PLACEMENT = { x: 480, y: 8, font: "bold 18px system-ui", align: "center", baseline: "top" };

async function startRun() {
  const game = await boot({ [HERO_KEY]: "luna", "goodcat.soundMuted": "false" });
  // Wrap the harness canvas to keep each frame's text with its place and style.
  const context = (document.getElementById("game") as HTMLCanvasElement).getContext("2d")!;
  const original = context.fillText.bind(context);
  let frame: { text: string; x: number; y: number; font: string; align: string; baseline: string }[] = [];
  context.fillText = (text: string, x: number, y: number) => {
    frame.push({ text, x, y, font: context.font, align: context.textAlign, baseline: context.textBaseline });
    original(text, x, y);
  };
  const tick = () => {
    frame = [];
    game.tick();
  };
  const completionBanners = () => frame.map((d) => d.text).filter((t) => COMPLETION.test(t));
  const expectIndicator = (level: number) => {
    const icon = level % 2 === 0 ? "🌙" : "☀️";
    expect(frame.filter((d) => INDICATOR.test(d.text))).toEqual([
      { text: `Level ${level} of ${TOTAL} ${icon}`, ...PLACEMENT },
    ]);
  };
  /** Plays up to the first frame on which `done` holds, keeping only that frame's text. */
  const playUntil = (done: () => boolean) => {
    game.finishRun(() => {
      const reached = done();
      if (!reached) frame = [];
      return reached;
    });
  };
  game.start();
  return { game, tick, playUntil, completionBanners, expectIndicator };
}

describe("level completion banner", () => {
  it("is left out of every intermission frame, which keeps its message, length, score and indicator", async () => {
    const { game, tick, playUntil, completionBanners, expectIndicator } = await startRun();

    // Level 1 leads into a night, level 2 into a day.
    for (const [level, subtitle] of [[1, "Night falls… 🌙"], [2, "A new day dawns… ☀️"]] as const) {
      const cleared = `Level ${level} cleared!`;
      playUntil(() => game.shows(cleared));
      const score = game.header();
      expect(score).not.toBe("0");

      const expectIntermissionFrame = () => {
        expect(game.shows(cleared)).toBe(true);
        expect(game.shows(subtitle)).toBe(true);
        expect(completionBanners()).toEqual([]);
        expect(game.header()).toBe(score);
        expectIndicator(level);
      };

      expectIntermissionFrame();
      for (let i = 1; i < INTERMISSION_FRAMES; i++) {
        tick();
        expectIntermissionFrame();
      }

      tick();
      expect(game.shows(cleared)).toBe(false);
      expect(game.shows(subtitle)).toBe(false);
      expect(completionBanners()).toEqual([]);
      expect(game.header()).toBe(score);
      expectIndicator(level + 1);
    }
  }, 60_000);

  it("stays up after level seven until the score screen opens", async () => {
    const { game, tick, playUntil, completionBanners, expectIndicator } = await startRun();
    for (let level = 1; level < TOTAL; level++) {
      const cleared = `Level ${level} cleared!`;
      playUntil(() => game.shows(cleared));
      for (let i = 0; i < INTERMISSION_FRAMES; i++) tick();
      expect(game.shows(cleared)).toBe(false);
    }

    playUntil(() => completionBanners().length > 0 || game.onScoreScreen());
    expect(game.onScoreScreen()).toBe(false);
    const score = game.header();
    const banner = completionBanners();
    expect(banner).toHaveLength(1);

    const expectBannerFrame = () => {
      expect(completionBanners()).toEqual(banner);
      expect(game.onScoreScreen()).toBe(false);
      expect(game.shows(" cleared!")).toBe(false);
      expect(game.header()).toBe(score);
      expectIndicator(TOTAL);
    };

    expectBannerFrame();
    for (let i = 1; i < FINAL_BANNER_FRAMES; i++) {
      tick();
      expectBannerFrame();
    }

    tick();
    expect(game.onScoreScreen()).toBe(true);
    expect(completionBanners()).toEqual([]);
    expect(game.header()).toBe(score);
    expect(game.shows(`Final score: ${score}`)).toBe(true);
  }, 120_000);
});
