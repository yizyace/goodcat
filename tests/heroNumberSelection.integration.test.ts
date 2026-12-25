// Number keys on the hero picker, driven through the real game: keyboard events
// in, canvas text and device storage out.
import { afterEach, describe, expect, it } from "vitest";
import { CHARACTERS } from "../src/gameplay";
import { boot, HERO_KEY, restoreGame } from "./realGame";

/** The picker's cards from left to right, with the power text shown for the highlighted one. */
const CARDS = [
  { key: "1", id: "sparks", name: "Sparks", power: "Summons roaming pigs to rescue kittens" },
  { key: "2", id: "ginny", name: "Ginny", power: "Claw slashes rescue kittens" },
  { key: "3", id: "buddy", name: "Buddy", power: "Grows to extend rescue reach" },
  { key: "4", id: "bitsy", name: "Bitsy", power: "Speed trail rescues kittens" },
  { key: "5", id: "luna", name: "Luna", power: "Moonlight pulse immediately rescues nearby kittens" },
] as const;
const OTHER_DIGITS = ["0", "6", "7", "8", "9"];

type Game = Awaited<ReturnType<typeof boot>>;

function highlighted(game: Game): string {
  const lit = CARDS.filter((card) => game.shows(card.power));
  expect(lit, "exactly one hero is described on the picker").toHaveLength(1);
  return lit[0].name;
}

const picking = (game: Game, player: 1 | 2) => game.shows(`PLAYER ${player} — Choose your hero!`);

/** A fresh page on the picker, with `start` highlighted for player 1. */
async function openPicker(players: 1 | 2, start: string = "sparks"): Promise<Game> {
  const game = await boot({ [HERO_KEY]: start });
  game.press(String(players));
  game.press("Enter");
  expect(picking(game, 1)).toBe(true);
  return game;
}

afterEach(restoreGame);

describe("number keys on the hero picker", () => {
  it("matches the card order the game uses", () => {
    expect(CHARACTERS.map((hero) => hero.id)).toEqual(CARDS.map((card) => card.id));
  });

  it.each(CARDS)("$key highlights $name without picking or starting", async ({ key, id, name }) => {
    const start = id === "sparks" ? "luna" : "sparks";
    const game = await openPicker(1, start);
    const stored = game.stored();

    game.press(key);
    for (let i = 0; i < 30; i++) game.tick();

    expect(highlighted(game)).toBe(name);
    expect(picking(game, 1)).toBe(true);
    expect(game.stored()).toEqual(stored);

    game.press("Enter");
    expect(picking(game, 1)).toBe(false);
    expect(game.stored()[HERO_KEY]).toBe(id);
  });

  it("jumps between cards in any order and keeps a repeated number in place", async () => {
    const game = await openPicker(1);
    for (const key of ["5", "2", "4", "4", "1", "3"]) {
      game.press(key);
      expect(highlighted(game)).toBe(CARDS[Number(key) - 1].name);
      expect(picking(game, 1)).toBe(true);
    }
  });

  it("highlights without picking for player 1 in a two-player game", async () => {
    const game = await openPicker(2);
    game.press("4");
    expect(highlighted(game)).toBe("Bitsy");
    expect(picking(game, 1)).toBe(true);
    expect(game.shows("P1 picked")).toBe(false);
  });

  it("highlights without picking for player 2", async () => {
    const game = await openPicker(2);
    game.press("Enter");
    game.press("5");
    for (let i = 0; i < 30; i++) game.tick();
    expect(highlighted(game)).toBe("Luna");
    expect(picking(game, 2)).toBe(true);

    game.press("Enter");
    expect(picking(game, 2)).toBe(false);
    expect(game.onTitle()).toBe(false);
  });

  it.each(CARDS)("player 2 cannot reach taken $name with $key", async ({ key, id, name }) => {
    const game = await openPicker(2, id);
    game.press("Enter");
    expect(picking(game, 2)).toBe(true);
    // Move twice so that the highlight is not just the one the game chose.
    game.press("ArrowRight");
    game.press("ArrowRight");
    const before = highlighted(game);
    expect(before).not.toBe(name);
    const stored = game.stored();

    game.press(key);
    for (let i = 0; i < 30; i++) game.tick();

    expect(highlighted(game)).toBe(before);
    expect(picking(game, 2)).toBe(true);
    expect(game.shows(`P1 picked ${name.toUpperCase()}`)).toBe(true);
    expect(game.stored()).toEqual(stored);

    game.press("Enter");
    expect(picking(game, 2)).toBe(false);
    expect(game.onTitle()).toBe(false);
  });

  it.each(OTHER_DIGITS)("%s does nothing on the picker", async (key) => {
    const game = await openPicker(1, "buddy");
    const stored = game.stored();
    game.press(key);
    expect(highlighted(game)).toBe("Buddy");
    expect(picking(game, 1)).toBe(true);
    expect(game.stored()).toEqual(stored);
  });

  it.each(OTHER_DIGITS)("%s does nothing for player 2", async (key) => {
    const game = await openPicker(2);
    game.press("Enter");
    game.press("ArrowRight");
    const before = highlighted(game);
    game.press(key);
    expect(highlighted(game)).toBe(before);
    expect(picking(game, 2)).toBe(true);
  });

  it("shows both shortcuts in the top hint for each picking player", async () => {
    const hint = (game: Game, movement: string) => {
      expect(game.shows(movement)).toBe(true);
      // Both must be on the same line as the movement hint.
      expect(game.shows(`${movement} · R random · 1-5 card`) || game.shows(`${movement} · 1-5 card · R random`)).toBe(true);
    };
    const p1 = "Gameplay movement: P1 uses arrow keys (← ↑ ↓ →)";
    const solo = await openPicker(1);
    expect(solo.shows("R random")).toBe(true);
    expect(solo.shows("1-5 card")).toBe(true);
    hint(solo, p1);
    restoreGame();

    const coop = await openPicker(2);
    hint(coop, p1);
    coop.press("Enter");
    hint(coop, "Gameplay movement: P2 uses WASD (W A S D)");
  });
});

describe("existing controls beside the number keys", () => {
  it("moves with arrows from a number-key highlight, wrapping at both ends", async () => {
    const game = await openPicker(1);
    game.press("5");
    game.press("ArrowRight");
    expect(highlighted(game)).toBe("Sparks");
    game.press("ArrowLeft");
    expect(highlighted(game)).toBe("Luna");
    game.press("3");
    game.press("ArrowLeft");
    expect(highlighted(game)).toBe("Ginny");
  });

  it("skips player 1's hero with arrows after a number key", async () => {
    const game = await openPicker(2, "buddy");
    game.press("Enter");
    game.press("2");
    game.press("ArrowRight");
    expect(highlighted(game)).toBe("Bitsy");
    game.press("ArrowLeft");
    expect(highlighted(game)).toBe("Ginny");
  });

  it("picks another hero with R without starting, and Escape undoes it", async () => {
    const game = await openPicker(1);
    game.press("3");
    game.press("r");
    expect(highlighted(game)).not.toBe("Buddy");
    expect(picking(game, 1)).toBe(true);
    game.press("Escape");
    expect(highlighted(game)).toBe("Buddy");
    expect(picking(game, 1)).toBe(true);
  });

  it("goes back from player 2 to player 1, then to the title, with Escape", async () => {
    const game = await openPicker(2);
    game.press("4");
    game.press("Enter");
    game.press("1");
    game.press("Escape");
    expect(picking(game, 1)).toBe(true);
    expect(highlighted(game)).toBe("Bitsy");
    expect(game.shows("P1 picked")).toBe(false);
    game.press("Escape");
    expect(game.onTitle()).toBe(true);
  });

  it.each([1, 2] as const)("title key %i still selects that many players", async (players) => {
    const game = await boot();
    // Start from the other choice so the key has to change it.
    game.press(players === 1 ? "2" : "1");
    game.press(String(players));
    expect(game.onTitle()).toBe(true);
    game.press("Enter");
    expect(picking(game, 1)).toBe(true);
    game.press("Enter");
    expect(picking(game, 2)).toBe(players === 2);
  });
});
