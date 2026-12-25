// Plays the real game and reads the canvas text of each frame around level completion.
import { afterEach, describe, expect, it } from "vitest";
import { boot, HERO_KEY, restoreGame } from "./realGame";

afterEach(restoreGame);

type Game = Awaited<ReturnType<typeof boot>>;

const CLEARED = "Level 1 cleared!";
const NIGHT = "Night falls… 🌙";
const DAY = "A new day dawns… ☀️";
/** Both endings: with a boss, and the bossless "All kitties saved!". */
const BANNERS = ["All saved", "All kitties saved!"];
const FINAL_BANNER = "All saved + Mr. Puppypaws caught!";

async function startRun() {
  const game = await boot({ [HERO_KEY]: "luna" });
  game.start();
  return game;
}

function expectNoBanner(game: Game) {
  for (const banner of BANNERS) expect(game.shows(banner), banner).toBe(false);
}

function expectIntermission(game: Game, level: number, score: string) {
  expect(game.shows(`Level ${level} cleared!`)).toBe(true);
  expect(game.shows(level % 2 ? NIGHT : DAY)).toBe(true);
  expectNoBanner(game);
  expect(game.shows(`Level ${level} ${level % 2 ? "☀️" : "🌙"}`)).toBe(true);
  expect(game.header()).toBe(score);
}

describe("level completion overlay", () => {
  it("shows only the headline and subtitle for the whole 2500 ms level 1 intermission", async () => {
    const game = await startRun();
    game.finishRun(() => game.shows(CLEARED));
    const score = game.header();
    expect(score).not.toBe("0");

    // The first intermission frame, then 150 more frames of 16 ms (2400 ms).
    expectIntermission(game, 1, score);
    for (let frame = 0; frame < 150; frame++) {
      game.tick();
      expectIntermission(game, 1, score);
    }

    let extra = 0;
    while (game.shows(CLEARED) && extra < 10) {
      game.tick();
      extra++;
    }
    // Cleared-frame count brackets the 2500 ms deadline (156.25 frames).
    expect(150 + extra).toBeGreaterThanOrEqual(155);
    expect(150 + extra).toBeLessThanOrEqual(158);
    expect(game.shows("Level 2 🌙")).toBe(true);
    expect(game.shows(CLEARED)).toBe(false);
    expect(game.shows(NIGHT)).toBe(false);
    expectNoBanner(game);
    expect(game.header()).toBe(score);
  }, 60_000);

  it("suppresses the banner after levels 1–6 and keeps it after level 7 until the score screen", async () => {
    const game = await startRun();
    for (let level = 1; level <= 6; level++) {
      game.finishRun(() => game.shows(`Level ${level} cleared!`));
      const score = game.header();
      let frames = 0;
      while (game.shows(`Level ${level} cleared!`) && frames < 200) {
        expectIntermission(game, level, score);
        game.tick();
        frames++;
      }
      expect(game.shows(`Level ${level + 1} ${level % 2 ? "🌙" : "☀️"}`)).toBe(true);
      expectNoBanner(game);
    }

    game.finishRun(() => game.shows(FINAL_BANNER));
    const score = game.header();
    let frames = 0;
    while (!game.onScoreScreen() && frames < 200) {
      expect(game.shows(FINAL_BANNER)).toBe(true);
      expect(game.shows("cleared!")).toBe(false);
      expect(game.shows(NIGHT)).toBe(false);
      expect(game.shows(DAY)).toBe(false);
      expect(game.shows("Level 7 ☀️")).toBe(true);
      expect(game.header()).toBe(score);
      game.tick();
      frames++;
    }
    // The score screen opens 1800 ms (112.5 frames) after the last level completes.
    expect(frames).toBeGreaterThanOrEqual(111);
    expect(frames).toBeLessThanOrEqual(115);
    expect(game.onScoreScreen()).toBe(true);
    expect(game.shows(`Final score: ${score}`)).toBe(true);
    expect(game.shows("cleared!")).toBe(false);
    expect(game.shows(NIGHT)).toBe(false);
    expect(game.shows(DAY)).toBe(false);
    expectNoBanner(game);
  }, 60_000);
});
