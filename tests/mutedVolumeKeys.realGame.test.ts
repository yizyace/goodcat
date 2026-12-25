// Plays the real game with sound muted and presses the four volume keys.
import { afterEach, describe, expect, it } from "vitest";
import { boot, restoreGame } from "./realGame";

afterEach(restoreGame);

const MUTED = "goodcat.soundMuted";
const MUSIC = "goodcat.musicVolume";
const EFFECTS = "goodcat.effectsVolume";
const PAUSE_OVERLAY = "P: resume   C: countdown   R: restart   T: title";

type Game = Awaited<ReturnType<typeof boot>>;

const prefs = (muted: boolean, music: number, effects: number) => ({
  [MUTED]: String(muted), [MUSIC]: String(music), [EFFECTS]: String(effects),
});

function expectPrefs(game: Game, muted: boolean, music: number, effects: number) {
  expect(game.stored()).toMatchObject(prefs(muted, music, effects));
}

/** Each screen the volume keys work on, with a check that the game is still there. */
const SCREENS: [string, (game: Game) => void, (game: Game) => void][] = [
  ["on the title screen", () => {}, (game) => expect(game.onTitle()).toBe(true)],
  ["during a level", (game) => game.start(), (game) => {
    expect(game.onTitle()).toBe(false);
    expect(game.shows(PAUSE_OVERLAY)).toBe(false);
  }],
  ["while paused", (game) => { game.start(); game.press("p"); }, (game) => expect(game.shows(PAUSE_OVERLAY)).toBe(true)],
];

// key, music after, effects after, starting from 50 each.
const INCREASES: [string, number, number][] = [["k", 60, 50], ["i", 50, 60], ["K", 60, 50], ["I", 50, 60]];
const DECREASES: [string, number, number][] = [["j", 40, 50], ["u", 50, 40], ["J", 40, 50], ["U", 50, 40]];

describe.each(SCREENS)("volume keys %s", (_screen, enter, expectScreen) => {
  async function at(muted: boolean, level = 50) {
    const game = await boot(prefs(muted, level, level));
    enter(game);
    expectScreen(game);
    expectPrefs(game, muted, level, level);
    return game;
  }

  it.each(INCREASES)("%s unmutes and raises only its channel", async (key, music, effects) => {
    const game = await at(true);
    game.press(key);
    expectScreen(game);
    expectPrefs(game, false, music, effects);
  });

  it.each(["k", "i"])("%s unmutes at full volume, which stays at 100", async (key) => {
    const game = await at(true, 100);
    game.press(key);
    expectPrefs(game, false, 100, 100);
  });

  it.each(DECREASES)("%s lowers only its channel and stays muted", async (key, music, effects) => {
    const game = await at(true);
    game.press(key);
    expectScreen(game);
    expectPrefs(game, true, music, effects);
  });

  it.each([...INCREASES, ...DECREASES])("%s with sound on adjusts its channel and leaves sound on", async (key, music, effects) => {
    const game = await at(false);
    game.press(key);
    expectPrefs(game, false, music, effects);
  });

  it("M still toggles sound both ways without changing volume", async () => {
    const game = await at(false);
    game.press("m");
    expectPrefs(game, true, 50, 50);
    game.press("m");
    expectPrefs(game, false, 50, 50);
  });

  it("M after an unmuting increase mutes again", async () => {
    const game = await at(true);
    game.press("k");
    game.press("m");
    expectPrefs(game, true, 60, 50);
  });
});

describe("menu song after muted volume keys", () => {
  it.each(["k", "i"])("%s starts it", async (key) => {
    const game = await boot(prefs(true, 50, 50));
    game.press(key);
    await expect.poll(() => game.themes().map((a) => a.paused)).toEqual([false]);
  });
});

describe("mute preference after a reload", () => {
  it.each([["k", false], ["i", false], ["j", true], ["u", true]] as const)("keeps what %s left", async (key, muted) => {
    const first = await boot(prefs(true, 50, 50));
    first.press(key);
    const saved = first.stored();
    expect(saved[MUTED]).toBe(String(muted));
    restoreGame();

    const second = await boot(saved);
    // One M from the restored state flips it, which shows what was read.
    second.press("m");
    expect(second.stored()[MUTED]).toBe(String(!muted));
  });
});
