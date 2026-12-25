// Plays the real picker on the stub page, presses L and reads what the downloaded
// picture paints, next to what the highlighted hero card paints.
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHARACTERS } from "../src/gameplay";
import { CAPE_COLOURS } from "../src/extras/capeColour";
import { HATS } from "../src/extras/heroHat";
import { boot, restoreGame } from "./realGame";

afterEach(restoreGame);

interface Op { name: string; args: unknown[]; fill?: unknown; stroke?: unknown; lineWidth?: unknown; font?: unknown; align?: unknown }

/** A canvas context that logs every call with the paint it uses, honouring save/restore. */
function recorder() {
  const log: Op[] = [];
  let style: Record<string | symbol, unknown> = {};
  const stack: typeof style[] = [];
  const context = new Proxy({}, {
    get: (_t, key) => key in style ? style[key] : (...args: unknown[]) => {
      if (key === "save") stack.push({ ...style });
      if (key === "restore") style = stack.pop() ?? style;
      const op: Op = { name: String(key), args };
      if (op.name === "fill" || op.name === "fillRect" || op.name === "fillText") op.fill = style.fillStyle;
      if (op.name === "fillText") { op.font = style.font; op.align = style.textAlign; }
      if (op.name === "stroke" || op.name === "strokeRect") { op.stroke = style.strokeStyle; op.lineWidth = style.lineWidth; }
      log.push(op);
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

/** Every enlarged portrait in the ops, without the translate that only places it. */
function portraits(ops: Op[]): Op[][] {
  return ops.flatMap((op, i) =>
    op.name === "scale" && op.args[0] === 2.4 ? [block(ops, i - 2).filter((_o, j) => j !== 1)] : []);
}

async function openPicker(players: 1 | 2) {
  const screen = recorder();
  const game = await boot({}, null, screen.context);

  const pictures: { width: number; height: number; type?: string; ops: Op[]; filename: string }[] = [];
  let output: { width: number; height: number; type?: string; ops: Op[] } | undefined;
  const createElement = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
    if (tag === "canvas") {
      const paint = recorder();
      const canvas = {
        width: 0, height: 0,
        getContext: () => paint.context,
        toBlob: (done: BlobCallback, type?: string) => {
          output = { width: canvas.width, height: canvas.height, type, ops: [...paint.log] };
          done(new Blob(["png"], { type: "image/png" }));
        },
      };
      return canvas as unknown as HTMLElement;
    }
    if (tag === "a") {
      const link = { href: "", download: "", click: () => { pictures.push({ ...output!, filename: link.download }); } };
      return link as unknown as HTMLElement;
    }
    return createElement(tag);
  });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:hero");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const RealDate = Date;
  vi.stubGlobal("Date", class extends RealDate {
    constructor(...args: unknown[]) {
      super(...(args.length ? args : [2026, 0, 5, 12]) as [number, number]);
    }
  });

  game.press(String(players));
  game.press("Enter");

  function card(hero: number) {
    screen.log.length = 0;
    game.tick();
    const cards = portraits(screen.log);
    expect(cards, "the picker is showing its hero cards").toHaveLength(CHARACTERS.length);
    return cards[hero];
  }

  /** Presses L and returns the one picture that downloads. */
  function save() {
    const before = pictures.length;
    game.press("l");
    expect(pictures).toHaveLength(before + 1);
    return pictures[before];
  }

  function choose(key: string, times: number) {
    for (let i = 0; i < times; i++) game.press(key);
  }

  return { game, card, save, choose };
}

type Picture = ReturnType<Awaited<ReturnType<typeof openPicker>>["save"]>;

function kittyIn(picture: Picture): Op[] {
  const found = portraits(picture.ops);
  expect(found).toHaveLength(1);
  return found[0];
}

const capeIn = (kitty: Op[]) => kitty.find((op) => op.name === "fill")!.fill;
const capeOf = (hero: number, cape: number) => cape === 0 ? CHARACTERS[hero].cape : CAPE_COLOURS[cape - 1].value;
const hatColours = HATS.flatMap((hat) => hat.colors);
/** The hat colours painted; no kitty's own colours are among them. */
const hatPaint = (kitty: Op[]) => [...new Set(kitty.map((op) => op.fill).filter((fill) => hatColours.includes(fill as string)))].sort();

function expectOutfit(picture: Picture, card: Op[], hero: number, cape: number, hat: number) {
  const kitty = kittyIn(picture);
  expect(capeIn(kitty), "cape").toBe(capeOf(hero, cape));
  expect(hatPaint(kitty), "hat").toEqual([...HATS[hat].colors].sort());
  expect(kitty, "same drawing as the selected card").toEqual(card);
}

function expectKeepsake(picture: Picture, hero: number) {
  expect(picture.filename).toBe("keepsake-20260105.png");
  expect(picture.type).toBe("image/png");
  expect([picture.width, picture.height]).toEqual([960, 640]);
  expect(picture.ops[0]).toMatchObject({ name: "fillRect", args: [0, 0, 960, 640], fill: "#171b45" });
  expect(picture.ops.filter((op) => op.name === "fillText")).toEqual([
    { name: "fillText", args: [CHARACTERS[hero].name, 480, 70], fill: "#fff", font: "bold 30px system-ui", align: "center" },
  ]);
  const at = picture.ops.findIndex((op) => op.name === "scale" && op.args[0] === 2.4);
  expect(picture.ops[at - 1]).toMatchObject({ name: "translate", args: [480, 350] });
}

describe("player 1 saving a hero picture", () => {
  it.each([
    [0, 1, 1],
    [1, 2, 2],
    [2, 3, 3],
    [3, 4, 1],
    [4, 6, 2],
  ])("draws hero %i in cape %i and hat %i, as on the card, and keeps the choice", async (hero, cape, hat) => {
    const { game, card, save, choose } = await openPicker(1);
    choose("ArrowRight", hero);
    choose("x", cape);
    choose("y", hat);
    const selected = card(hero);
    const stored = game.stored();

    const picture = save();
    expectKeepsake(picture, hero);
    expectOutfit(picture, selected, hero, cape, hat);

    expect(card(hero)).toEqual(selected);
    expect(game.stored()).toEqual(stored);
    expectOutfit(save(), selected, hero, cape, hat);
  });

  it.each([
    ["cape only", 5, 0],
    ["hat only", 0, 3],
  ])("draws a %s", async (_name, cape, hat) => {
    const { card, save, choose } = await openPicker(1);
    choose("x", cape);
    choose("y", hat);
    expectOutfit(save(), card(0), 0, cape, hat);
  });

  it.each(CHARACTERS.map((c, i) => [c.id, i] as const))("leaves %s plain with hat None and cape Original", async (_id, hero) => {
    const { card, save, choose } = await openPicker(1);
    choose("ArrowRight", hero);
    const picture = save();
    expectKeepsake(picture, hero);
    expectOutfit(picture, card(hero), hero, 0, 0);
    // The body alone: no second block for a hat.
    expect(kittyIn(picture).filter((op) => op.name === "save")).toHaveLength(2);
  });
});

describe("player 2 saving a hero picture", () => {
  it.each([
    ["different outfits", { cape: 2, hat: 1 }, { cape: 5, hat: 3 }],
    ["player 2 dressed, player 1 plain", { cape: 0, hat: 0 }, { cape: 4, hat: 2 }],
    ["player 2 plain, player 1 dressed", { cape: 3, hat: 2 }, { cape: 0, hat: 0 }],
  ])("uses player 2's outfit with %s", async (_name, p1, p2) => {
    const { game, card, save, choose } = await openPicker(2);
    choose("x", p1.cape);
    choose("y", p1.hat);
    choose("Enter", 1);
    // Player 2 starts on the second card, with no hat and the original cape.
    choose("x", p2.cape);
    choose("y", p2.hat);
    const own = card(1);
    const taken = card(0);
    const stored = game.stored();

    const picture = save();
    expectKeepsake(picture, 1);
    expectOutfit(picture, own, 1, p2.cape, p2.hat);

    // Neither player's choice moved, and it is still player 2's turn.
    expect(card(1)).toEqual(own);
    expect(card(0)).toEqual(taken);
    expect(game.stored()).toEqual(stored);
    expectOutfit(save(), own, 1, p2.cape, p2.hat);
  });
});
