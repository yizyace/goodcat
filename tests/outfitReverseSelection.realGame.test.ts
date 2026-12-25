// Plays the real picker with Shift held or not, and reads what it paints and stores.
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHARACTERS } from "../src/gameplay";
import { CAPE_COLOURS, CAPE_COLOUR_STORAGE_KEY } from "../src/extras/capeColour";
import { HATS } from "../src/extras/heroHat";
import { boot, restoreGame } from "./realGame";

afterEach(restoreGame);

const CAPES = ["Original", "Ruby", "Ocean", "Forest", "Amber", "Violet", "Teal"];
const HAT_NAMES = ["None", "Party hat", "Crown", "Flower pot"];

interface Op { name: string; args: unknown[]; fill: unknown }

/** A canvas context that logs every call with the fill in force, honouring save/restore. */
function recorder() {
  const log: Op[] = [];
  let style: Record<string | symbol, unknown> = {};
  const stack: typeof style[] = [];
  const context = new Proxy({}, {
    get: (_t, key) => key in style ? style[key] : (...args: unknown[]) => {
      if (key === "save") stack.push({ ...style });
      if (key === "restore") style = stack.pop() ?? style;
      log.push({ name: String(key), args, fill: style.fillStyle });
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

interface Modifiers { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; repeat?: boolean; target?: unknown }

/**
 * Boots the game on the shared harness. The harness only sends unmodified keys,
 * so this also keeps the listeners the game registers on its stub window.
 */
async function open(initial: Record<string, string> = {}) {
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  const stubGlobal = vi.stubGlobal.bind(vi);
  const spy = vi.spyOn(vi, "stubGlobal").mockImplementation((name, value) => {
    if (name === "window") {
      const page = value as { addEventListener(type: string, fn: (event: unknown) => void): void };
      const add = page.addEventListener;
      page.addEventListener = (type, fn) => { (listeners[type] ??= []).push(fn); add(type, fn); };
    }
    return stubGlobal(name, value);
  });
  const canvas = recorder();
  const game = await boot(initial, null, canvas.context);
  spy.mockRestore();

  function send(type: "keydown" | "keyup", key: string, modifiers: Modifiers = {}) {
    const event = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {}, ...modifiers };
    expect(listeners[type]?.length, `${type} listeners`).toBeGreaterThan(0);
    listeners[type].forEach((fn) => fn(event));
  }
  function press(key: string, modifiers: Modifiers = {}) {
    send("keydown", key, modifiers);
    game.tick();
    send("keyup", key, modifiers);
    game.tick();
  }

  /** What one picker frame says and paints. */
  function picker() {
    canvas.log.length = 0;
    game.tick();
    const frame = [...canvas.log];
    const texts = frame.filter((op) => op.name === "fillText").map((op) => String(op.args[0]));
    const label = (prefix: string) => texts.find((t) => t.startsWith(prefix))?.slice(prefix.length);
    const cards = frame.flatMap((op, i) => {
      if (op.name !== "scale" || op.args[0] !== 2.4) return [];
      const portrait = block(frame, i - 2);
      const bodyAt = portrait.findIndex((o, j) => j > 0 && o.name === "save");
      const body = block(portrait, bodyAt);
      const after = bodyAt + body.length;
      const hat = portrait[after]?.name === "save" ? block(portrait, after) : [];
      const used = new Set(hat.map((o) => o.fill));
      return [{
        cape: body.find((o) => o.name === "fill")!.fill,
        hat: hat.length === 0 ? "None" : HATS.find((h) => h.colors.length > 0 && h.colors.every((c) => used.has(c)))?.name,
      }];
    });
    return { player: texts.find((t) => t.startsWith("PLAYER ")), capeLabel: label("X Cape: "), hatLabel: label("Y Hat: "), cards };
  }

  const outfits = () => JSON.parse(game.stored()[CAPE_COLOUR_STORAGE_KEY] ?? "{}");

  return { game, send, press, picker, outfits };
}

async function openPicker(players: 1 | 2 = 1, initial: Record<string, string> = {}) {
  const page = await open(initial);
  page.press(String(players));
  page.press("Enter");
  expect(page.picker().cards).toHaveLength(CHARACTERS.length);
  return page;
}

/** Both labels and the highlighted card show this outfit. */
function expectShown(page: Awaited<ReturnType<typeof open>>, hero: number, cape: number, hat: number, when = "") {
  const shown = page.picker();
  expect(shown.capeLabel, `cape label ${when}`).toBe(CAPES[cape]);
  expect(shown.hatLabel, `hat label ${when}`).toBe(HAT_NAMES[hat]);
  expect(shown.cards[hero].cape, `painted cape ${when}`).toBe(cape === 0 ? CHARACTERS[hero].cape : CAPE_COLOURS[cape - 1].value);
  expect(shown.cards[hero].hat, `painted hat ${when}`).toBe(HAT_NAMES[hat]);
}

// Caps Lock decides the letter's case; only shiftKey decides the direction.
describe.each([["upper", "X", "Y"], ["lower", "x", "y"]])("Shift with a %s-case key", (_case, x, y) => {
  it("moves the cape back one item at a time, wrapping Original to Teal", async () => {
    const page = await openPicker();
    for (const cape of [6, 5, 4, 3, 2, 1, 0, 6]) {
      page.press(x, { shiftKey: true });
      expectShown(page, 0, cape, 0, `going back to ${CAPES[cape]}`);
      expect(page.outfits()["1"].cape).toBe(cape);
    }
  });

  it("moves the hat back one item at a time, wrapping None to Flower pot", async () => {
    const page = await openPicker();
    for (const hat of [3, 2, 1, 0, 3]) {
      page.press(y, { shiftKey: true });
      expectShown(page, 0, 0, hat, `going back to ${HAT_NAMES[hat]}`);
      expect(page.outfits()["1"].hat).toBe(hat);
    }
  });
});

describe.each([["without Caps Lock", "x", "y"], ["with Caps Lock", "X", "Y"]])("X and Y %s and no Shift", (_case, x, y) => {
  it("move the cape forward through the whole list and wrap", async () => {
    const page = await openPicker();
    for (const cape of [1, 2, 3, 4, 5, 6, 0, 1]) {
      page.press(x);
      expectShown(page, 0, cape, 0, `going on to ${CAPES[cape]}`);
      expect(page.outfits()["1"].cape).toBe(cape);
    }
  });

  it("move the hat forward through the whole list and wrap", async () => {
    const page = await openPicker();
    for (const hat of [1, 2, 3, 0, 1]) {
      page.press(y);
      expectShown(page, 0, 0, hat, `going on to ${HAT_NAMES[hat]}`);
      expect(page.outfits()["1"].hat).toBe(hat);
    }
  });
});

describe("one key action", () => {
  it("takes its direction from the keydown, even if Shift is released before the next frame", async () => {
    const page = await openPicker();
    page.send("keydown", "Y", { shiftKey: true });
    page.send("keyup", "y");
    page.game.tick();
    expectShown(page, 0, 0, 3);
    page.press("y");
    expectShown(page, 0, 0, 0, "after a plain Y that follows");
  });

  it("is one step, however long the key is held", async () => {
    const page = await openPicker();
    for (const key of ["X", "Y"]) {
      page.send("keydown", key, { shiftKey: true });
      page.game.tick();
      for (let i = 0; i < 3; i++) {
        page.send("keydown", key, { shiftKey: true, repeat: true });
        page.game.tick();
      }
      page.send("keyup", key, { shiftKey: true });
    }
    expectShown(page, 0, 6, 3);
  });
});

describe("Shift+X and Shift+Y leave the outfit alone", () => {
  it.each(["ctrlKey", "metaKey", "altKey"] as const)("when %s is down too", async (modifier) => {
    const page = await openPicker();
    page.press("X", { shiftKey: true, [modifier]: true });
    page.press("Y", { shiftKey: true, [modifier]: true });
    expectShown(page, 0, 0, 0);
    expect(page.outfits()).toEqual({});
  });

  it.each(["INPUT", "TEXTAREA", "SELECT"])("when typed into a %s", async (tagName) => {
    const page = await openPicker();
    const target = Object.assign(Object.create(HTMLElement.prototype), { tagName });
    page.press("X", { shiftKey: true, target });
    page.press("Y", { shiftKey: true, target });
    expectShown(page, 0, 0, 0);
    expect(page.outfits()).toEqual({});
  });

  it("while the picker guide is open", async () => {
    const page = await openPicker();
    page.press("h");
    page.press("X", { shiftKey: true });
    page.press("Y", { shiftKey: true });
    page.press("h");
    expectShown(page, 0, 0, 0);
    expect(page.outfits()).toEqual({});
  });
});

describe("two players", () => {
  it("change and remember their own capes and hats, also after a reload", async () => {
    // Different starting outfits, so that changing the wrong player's shows.
    const start = { "1": { cape: 2, hat: 2 }, "2": { cape: 4, hat: 1 } };
    const page = await openPicker(2, { [CAPE_COLOUR_STORAGE_KEY]: JSON.stringify(start) });
    expectShown(page, 0, 2, 2, "as stored for player 1");

    page.press("X", { shiftKey: true });
    expect(page.outfits()).toEqual({ "1": { cape: 1, hat: 2 }, "2": { cape: 4, hat: 1 } });
    page.press("Y", { shiftKey: true });
    expect(page.outfits()).toEqual({ "1": { cape: 1, hat: 1 }, "2": { cape: 4, hat: 1 } });
    expectShown(page, 0, 1, 1, "for player 1");

    page.press("Enter");
    expect(page.picker().player).toContain("PLAYER 2");
    // Player 2 is highlighting the second card.
    expectShown(page, 1, 4, 1, "as stored for player 2");
    page.press("X", { shiftKey: true });
    expect(page.outfits()).toEqual({ "1": { cape: 1, hat: 1 }, "2": { cape: 3, hat: 1 } });
    page.press("Y", { shiftKey: true });
    page.press("Y", { shiftKey: true });
    expect(page.outfits()).toEqual({ "1": { cape: 1, hat: 1 }, "2": { cape: 3, hat: 3 } });
    expectShown(page, 1, 3, 3, "for player 2");
    // Player 1's card keeps player 1's cape and hat.
    expect(page.picker().cards[0]).toEqual({ cape: CAPE_COLOURS[0].value, hat: "Party hat" });

    const saved = page.game.stored();
    restoreGame();
    const reloaded = await openPicker(2, saved);
    expectShown(reloaded, 0, 1, 1, "for player 1 after a reload");
    reloaded.press("Enter");
    expectShown(reloaded, 1, 3, 3, "for player 2 after a reload");
  });
});
