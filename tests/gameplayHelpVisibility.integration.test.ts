// Plays the real game and watches the rendered #help element across screens.
import { afterEach, describe, expect, it } from "vitest";
import { boot, HERO_KEY, restoreGame } from "./realGame";

afterEach(restoreGame);

const HELP_KEY = "goodcat.gameplayHelpVisible";
const CLEARED = "Level 1 cleared!";

type Game = Awaited<ReturnType<typeof boot>>;

const element = (id: string) => document.getElementById(id)!;
const helpHidden = () => element("help").hidden;

/** What decides where the game picture sits and how big it is. */
function pictureLayout() {
  const { width, height } = element("game").style;
  return { inset: element("app").style.inset, width, height };
}

async function bootWith(initial: Record<string, string>) {
  const game = await boot({ [HERO_KEY]: "luna", ...initial });
  // A footer high enough that showing or hiding it resizes the picture.
  element("help").getBoundingClientRect = () => ({ top: 600, bottom: 800, height: 200, width: 1200 }) as DOMRect;
  return game;
}

function frames(game: Game, count: number, check: () => void) {
  for (let i = 0; i < count; i++) {
    game.tick();
    check();
  }
}

/** Long enough for the resume countdown to finish. */
const RESUME_FRAMES = 300;

function pauseAndResume(game: Game, hiddenInPlay: boolean) {
  game.press("p");
  expect(helpHidden(), "while paused").toBe(false);
  frames(game, 5, () => expect(helpHidden(), "while paused").toBe(false));
  game.press("p");
  frames(game, RESUME_FRAMES, () => {});
  expect(helpHidden(), "after resume").toBe(hiddenInPlay);
}

/** Plays level 1 to its end, checking every frame of the intermission. */
function playThroughIntermission(game: Game, hidden: boolean) {
  let playing = pictureLayout();
  game.finishRun(() => {
    if (game.shows(CLEARED)) return true;
    playing = pictureLayout();
    return false;
  });
  expect(helpHidden(), "first intermission frame").toBe(hidden);
  expect(pictureLayout(), "layout at intermission start").toEqual(playing);
  let seen = 1;
  for (; seen < 400; seen++) {
    game.tick();
    if (!game.shows(CLEARED)) break;
    expect(helpHidden(), `intermission frame ${seen}`).toBe(hidden);
    expect(pictureLayout(), `intermission frame ${seen}`).toEqual(playing);
  }
  expect(seen, "frames of a 2500 ms intermission").toBeGreaterThan(150);
  expect(game.shows("Level 2")).toBe(true);
  expect(helpHidden(), "level 2").toBe(hidden);
}

describe.each([
  { preference: "hidden", stored: "false", hidden: true },
  { preference: "visible", stored: "true", hidden: false },
])("with the $preference help preference", ({ stored, hidden }) => {
  it("shows hints on the menus and applies the preference in play, pause and back on the menu", async () => {
    const game = await bootWith({ [HELP_KEY]: stored });
    expect(game.onTitle()).toBe(true);
    expect(helpHidden(), "title").toBe(false);
    game.press("1");
    expect(helpHidden(), "hero selection").toBe(false);
    game.press("Enter");
    game.press("Enter");
    frames(game, 10, () => expect(helpHidden(), "active play").toBe(hidden));
    const inPlay = pictureLayout();
    pauseAndResume(game, hidden);
    expect(pictureLayout()).toEqual(inPlay);
    game.press("Escape");
    expect(game.onTitle()).toBe(true);
    expect(helpHidden(), "menu after play").toBe(false);
  });

  it("keeps the preference through the level-clear intermission", async () => {
    const game = await bootWith({ [HELP_KEY]: stored });
    game.start();
    expect(helpHidden()).toBe(hidden);
    playThroughIntermission(game, hidden);
    expect(game.stored()[HELP_KEY]).toBe(stored);
  }, 60_000);

  it("shows hints on the score screen", async () => {
    const game = await bootWith({ [HELP_KEY]: stored });
    game.start();
    game.finishRun();
    expect(game.onScoreScreen()).toBe(true);
    frames(game, 5, () => expect(helpHidden(), "score screen").toBe(false));
  }, 180_000);
});

describe("H during active play", () => {
  it("toggles the hints, saves the choice and restores it after a reload", async () => {
    let game = await bootWith({});
    game.start();
    expect(helpHidden()).toBe(false);
    for (const [saved, hidden] of [["false", true], ["true", false]] as const) {
      game.press("h");
      expect(helpHidden()).toBe(hidden);
      expect(game.stored()[HELP_KEY]).toBe(saved);
      const storage = game.stored();
      restoreGame();
      game = await bootWith(storage);
      expect(helpHidden(), "title after reload").toBe(false);
      game.start();
      expect(helpHidden(), "play after reload").toBe(hidden);
    }
  });
});
