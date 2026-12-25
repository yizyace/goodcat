// Plays the real picker on the stub page and reads what each hero card paints.
import { afterEach, describe, expect, it } from "vitest";
import { CHARACTERS } from "../src/gameplay";
import { CAPE_COLOURS, CAPE_COLOUR_STORAGE_KEY } from "../src/extras/capeColour";
import { HATS } from "../src/extras/heroHat";
import { boot, restoreGame } from "./realGame";

afterEach(restoreGame);

interface Op { name: string; args: unknown[]; fill: unknown; stroke: unknown; alpha: unknown }

/** A canvas context that logs every call with the paint in force, honouring save/restore. */
function recorder() {
  const log: Op[] = [];
  let style: Record<string | symbol, unknown> = { globalAlpha: 1 };
  const stack: typeof style[] = [];
  const context = new Proxy({}, {
    get: (_t, key) => key in style ? style[key] : (...args: unknown[]) => {
      if (key === "save") stack.push({ ...style });
      if (key === "restore") style = stack.pop() ?? style;
      log.push({ name: String(key), args, fill: style.fillStyle, stroke: style.strokeStyle, alpha: style.globalAlpha });
      return { width: 0, addColorStop() {} };
    },
    set: (_t, key, value) => { style[key] = value; return true; },
  });
  return { context, log };
}

/** The ops from the save() at `start` to its matching restore(). */
function block(ops: Op[], start: number): Op[] {
  let depth = 0;
  for (let i = start; i < ops.length; i++) {
    if (ops[i].name === "save") depth++;
    if (ops[i].name === "restore" && --depth === 0) return ops.slice(start, i + 1);
  }
  throw new Error("unbalanced save/restore");
}

/** The card row of one picker frame, and each card's body and hat drawing. */
function readCards(frame: Op[]) {
  const textAt = (prefix: string) => frame.findIndex((op) => op.name === "fillText" && String(op.args[0]).startsWith(prefix));
  const from = textAt("X Cape:");
  const to = textAt("P1 picked") >= 0 ? textAt("P1 picked") : textAt("Menu navigation");
  expect(from).toBeGreaterThanOrEqual(0);
  expect(to).toBeGreaterThan(from);
  const row = frame.slice(from + 1, to);
  const cards = row.flatMap((op, i) => {
    if (op.name !== "scale" || op.args[0] !== 2.4) return [];
    const portrait = block(row, i - 2);
    const bodyAt = portrait.findIndex((o, j) => j > 0 && o.name === "save");
    const body = block(portrait, bodyAt);
    const after = bodyAt + body.length;
    const hat = portrait[after]?.name === "save" ? block(portrait, after) : [];
    return [{ body, hat, cape: body.find((o) => o.name === "fill")!.fill, alpha: body[0].alpha }];
  });
  expect(cards).toHaveLength(CHARACTERS.length);
  return { row, cards };
}

/** The hat a card shows, by name, judged from the colours it is painted with. */
function hatOn(card: { hat: Op[] }): string {
  if (card.hat.length === 0) return "None";
  const used = new Set(card.hat.map((op) => op.fill));
  return HATS.find((hat) => hat.colors.length > 0 && hat.colors.every((c) => used.has(c)))!.name;
}

interface Outfit { cape: number; hat: number }
const capeOf = (hero: number, cape: number) => cape === 0 ? CHARACTERS[hero].cape : CAPE_COLOURS[cape - 1].value;

/** Opens a two-player picker, dresses player 1 and confirms the kitty at `hero`. */
async function pickForPlayer1(hero: number, outfit: Outfit) {
  const canvas = recorder();
  const game = await boot({}, null, canvas.context);
  game.press("2");
  game.press("Enter");
  for (let i = 0; i < hero; i++) game.press("ArrowRight");
  for (let i = 0; i < outfit.cape; i++) game.press("x");
  for (let i = 0; i < outfit.hat; i++) game.press("y");
  game.press("Enter");
  function frame() {
    canvas.log.length = 0;
    game.tick();
    return [...canvas.log];
  }
  return { game, frame, picker: () => readCards(frame()) };
}

const PREVIEWS = ["x", "x", "y", "x", "y", "ArrowRight", "x", "y", "ArrowRight", "y", "x", "x"];

describe("player 1's TAKEN card", () => {
  it.each(CHARACTERS.map((c, i) => [c.id, i] as const))("shows %s in player 1's chosen cape and hat while player 2 previews", async (_id, hero) => {
    const outfit = { cape: 2, hat: 2 };
    const { game, picker } = await pickForPlayer1(hero, outfit);
    for (const key of [null, ...PREVIEWS]) {
      if (key) game.press(key);
      const card = picker().cards[hero];
      expect(card.cape, `cape after ${key}`).toBe(capeOf(hero, outfit.cape));
      expect(hatOn(card), `hat after ${key}`).toBe(HATS[outfit.hat].name);
      expect(card.alpha).toBe(0.35);
    }
  });

  it.each(CAPE_COLOURS.map((c, i) => [c.name, i + 1] as const))("wears %s when player 1 chose it", async (_name, cape) => {
    const { picker } = await pickForPlayer1(0, { cape, hat: 1 });
    expect(picker().cards[0].cape).toBe(capeOf(0, cape));
  });

  it.each(HATS.map((h, i) => [h.name, i] as const))("keeps the original cape, with hat %s", async (name, hat) => {
    const { game, picker } = await pickForPlayer1(1, { cape: 0, hat });
    for (const key of [null, "x", "y", "x"]) {
      if (key) game.press(key);
      const card = picker().cards[1];
      expect(card.cape).toBe(CHARACTERS[1].cape);
      expect(hatOn(card)).toBe(name);
      expect(card.alpha).toBe(0.35);
    }
  });
});

describe("cards other than the TAKEN one during player 2's previews", () => {
  it("show player 2's hat, with player 2's cape on the highlighted card only", async () => {
    const taken = 0;
    const { game, picker } = await pickForPlayer1(taken, { cape: 2, hat: 2 });
    let highlighted = 1;
    // Player 2 starts with the hat stored for them (none) and the original cape.
    const p2 = { cape: 0, hat: 0 };
    for (const key of [null, ...PREVIEWS]) {
      if (key) game.press(key);
      if (key === "x") p2.cape = (p2.cape + 1) % (CAPE_COLOURS.length + 1);
      if (key === "y") p2.hat = (p2.hat + 1) % HATS.length;
      if (key === "ArrowRight") highlighted++;
      picker().cards.forEach((card, i) => {
        if (i === taken) return;
        expect(card.cape, `card ${i} after ${key}`).toBe(capeOf(i, i === highlighted ? p2.cape : 0));
        expect(hatOn(card), `card ${i} after ${key}`).toBe(HATS[p2.hat].name);
        expect(card.alpha).toBe(1);
      });
    }
  });

  it("paint exactly the same whatever player 1 wears, apart from the TAKEN cape", async () => {
    async function rows(outfit: Outfit) {
      const { game, picker } = await pickForPlayer1(0, outfit);
      return [null, ...PREVIEWS].map((key) => {
        if (key) game.press(key);
        return picker();
      });
    }
    const plain = await rows({ cape: 0, hat: 2 });
    restoreGame();
    const dressed = await rows({ cape: 5, hat: 2 });
    dressed.forEach(({ row, cards }, step) => {
      const recoloured = new Set(cards[0].body.filter((op) => op.fill === capeOf(0, 5)));
      expect(row.map((op) => recoloured.has(op) ? { ...op, fill: CHARACTERS[0].cape } : op), `step ${step}`)
        .toEqual(plain[step].row);
    });
  });
});

describe("outfits once the game starts", () => {
  it("stores both choices and gives each hero its own cape and hat", async () => {
    const { game, frame } = await pickForPlayer1(0, { cape: 2, hat: 2 });
    for (const key of ["x", "x", "x", "y"]) game.press(key);
    game.press("Enter");
    expect(JSON.parse(game.stored()[CAPE_COLOUR_STORAGE_KEY])).toEqual({ "1": { cape: 2, hat: 2 }, "2": { cape: 3, hat: 1 } });

    const ops = frame();
    // A hero's cape is the shape that starts at (-6, -8).
    const capes = ops.filter((op) => op.name === "moveTo" && op.args[0] === -6 && op.args[1] === -8).map((op) => op.fill);
    expect(capes).toEqual([capeOf(0, 2), capeOf(1, 3)]);
    const fills = new Set(ops.filter((op) => op.name === "fill" || op.name === "fillRect").map((op) => op.fill));
    for (const color of [...HATS[1].colors, ...HATS[2].colors]) expect(fills).toContain(color);
  });
});
