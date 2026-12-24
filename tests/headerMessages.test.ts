// Pictures, stickers and settings all write to the one line in the header.
// Each of them has tests of its own. These play the game to see them take turns.
import { afterEach, expect, it, vi } from "vitest";

const SAVED = "Picture saved to this device";
const WHITE = "#ffffff";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Accepts any property access or call, for canvas, audio and DOM stubs. */
function anything(own: Record<string | symbol, unknown> = {}): any {
  return new Proxy(function () {} as any, {
    get(_t, key) {
      if (key in own) return own[key];
      if (key === Symbol.toPrimitive) return () => 0;
      if (key === "then") return undefined;
      return (own[key] = anything());
    },
    set(_t, key, value) { own[key] = value; return true; },
    apply: () => anything(),
    construct: () => anything(),
  });
}

async function boot(saved: Record<string, string>) {
  vi.resetModules();
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => time);
  const data = new Map(Object.entries(saved));
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  const element = (own: Record<string, unknown> = {}) => anything({
    hidden: false, textContent: "", getBoundingClientRect: () => ({ top: 0, bottom: 20, height: 16, width: 100 }), ...own,
  });
  const header = element({ style: { color: "", fontSize: "" } });
  const canvas = element({ width: 960, height: 640 });
  // The filename of every picture that reaches the browser's download.
  const downloads: string[] = [];
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:picture");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  function created(tag: string) {
    if (tag === "canvas") return element({ toBlob: (done: (blob: Blob) => void) => done(new Blob(["picture"])) });
    if (tag !== "a") return element();
    const link = element({ download: "", click: () => { downloads.push(link.download); } });
    return link;
  }
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", {
    localStorage: storage,
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  vi.stubGlobal("document", {
    getElementById: (id: string) => id === "game" ? canvas : id === "title" ? header : element(),
    documentElement: element(),
    createElement: created,
    addEventListener() {},
  });
  vi.stubGlobal("innerWidth", 1200);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("location", { search: "", hash: "" });
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("Audio", function () { return anything({ play: () => Promise.resolve() }); });
  vi.stubGlobal("AudioContext", function () { return anything(); });
  let nextFrame: (time: number) => void = () => {};
  vi.stubGlobal("requestAnimationFrame", (fn: (time: number) => void) => { nextFrame = fn; return 1; });
  await import("../src/main");

  const shown: { text: string; color: string; fontSize: string; from: number }[] = [];
  function play(ms: number) {
    for (const end = time + ms; time < end;) {
      nextFrame((time += 20));
      const now = { text: header.textContent, color: header.style.color, fontSize: header.style.fontSize };
      const last = shown.at(-1);
      if (!last || last.text !== now.text || last.color !== now.color || last.fontSize !== now.fontSize) shown.push({ ...now, from: time });
    }
  }
  function press(key: string) {
    const event = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault() {} };
    listeners.keydown.forEach((fn) => fn(event));
    play(20);
    listeners.keyup.forEach((fn) => fn(event));
    play(20);
  }
  play(20);
  return { shown, play, press, downloads };
}

// Sparks and Ginny are the first two on the selection screen. With the other
// three already played, their first game together earns two stickers at once.
// The first sticker is there already, so a kitten that runs into a hero adds nothing.
const FIRST = { "goodcat.sticker.01": "yes" };
const PLAYED = { ...FIRST, "goodcat.heroesPlayed": JSON.stringify(["buddy", "bitsy", "luna"]) };
const TOGETHER = "New sticker: Teamwork Star";

it("shows a picture's message and two stickers one after another", async () => {
  const game = await boot(PLAYED);
  for (const key of ["2", "Enter", "l", "Enter", "Enter"]) game.press(key);
  game.play(12_000);

  const [title, picture, together, everyone, titleAgain, ...rest] = game.shown;
  expect([picture.text, together.text, everyone.text]).toEqual([SAVED, TOGETHER, "New sticker: Hero Buddy"]);
  expect([together.from - picture.from, everyone.from - together.from, titleAgain.from - everyone.from]).toEqual([3000, 4000, 4000]);
  expect([picture.color, together.color, everyone.color]).toEqual(["", WHITE, WHITE]);
  expect(titleAgain).toMatchObject({ text: title.text, color: "", fontSize: "" });
  expect(rest).toEqual([]);
});

it.each([["v", "High Contrast On", 1800], ["f", "Low Flash On", 1800], ["j", "Music 90%", 1400]])(
  "answers %s at once, then shows the sticker for the rest of its time",
  async (key, answer, duration) => {
    const game = await boot(FIRST);
    for (const k of ["2", "Enter", "Enter", "Enter"]) game.press(k);
    game.play(500);
    game.press(key);
    expect(game.shown.at(-1)).toMatchObject({ text: answer, color: "", fontSize: "" });
    game.play(8_000);

    const [title, sticker, setting, stickerAgain, titleAgain, ...rest] = game.shown;
    expect([sticker, setting, stickerAgain, titleAgain].map((m) => m.text)).toEqual([TOGETHER, answer, TOGETHER, title.text]);
    expect(stickerAgain.color).toBe(WHITE);
    expect(titleAgain.from - sticker.from).toBe(4000 + duration);
    expect(rest).toEqual([]);
  },
);

it("doesn't bring a setting back", async () => {
  const game = await boot(FIRST);
  for (const k of ["2", "Enter", "Enter", "Enter", "j", "v"]) game.press(k);
  game.play(8_000);
  expect(game.shown.slice(1, -1).map((m) => m.text)).toEqual([TOGETHER, "Music 90%", "High Contrast On", TOGETHER]);
});

// The same words twice in a row look like one longer message, so these check how
// long it stays as well as what it says.
const SCORES = [{ name: "Pip", score: 120, date: "2026-01-01" }];
const BOARD = { "goodcat.scoreboard.v1": JSON.stringify({ p1: SCORES, p2: SCORES }) };

function fiveTimes(game: Awaited<ReturnType<typeof boot>>, key: string) {
  for (let i = 0; i < 5; i++) game.press(key);
}

function expectFivePictures(downloads: string[]) {
  expect(downloads).toHaveLength(5);
  for (const name of downloads) expect(name).toMatch(/^keepsake-\d{8}\.png$/);
}

/** Every message after the opening title, with how long each one stayed. */
function timed(shown: { text: string; from: number }[]) {
  return shown.slice(1, -1).map((m, i) => [m.text, shown[i + 2].from - m.from]);
}

it.each<[string, Record<string, string>, string[], string]>([
  ["the hero's picture", {}, ["Enter"], "l"],
  ["the top scores picture", BOARD, [], "o"],
])("saves %s five times and says so once", async (_name, saved, way, key) => {
  const game = await boot(saved);
  for (const k of way) game.press(k);
  fiveTimes(game, key);
  game.play(20_000);

  expectFivePictures(game.downloads);
  expect(timed(game.shown)).toEqual([[SAVED, 3000]]);
  expect(game.shown.at(-1)?.text).toBe(game.shown[0].text);
});

it("saves the paused picture five times and queues one message behind a sticker", async () => {
  const game = await boot(FIRST);
  for (const k of ["2", "Enter", "Enter", "Enter", "p"]) game.press(k);
  fiveTimes(game, "n");
  game.play(20_000);

  expectFivePictures(game.downloads);
  expect(timed(game.shown)).toEqual([[TOGETHER, 4000], [SAVED, 3000]]);
});

it("says a paused picture was saved once while that message is showing", async () => {
  const game = await boot({ ...FIRST, "goodcat.sticker.02": "yes" });
  for (const k of ["1", "Enter", "Enter", "p"]) game.press(k);
  game.play(10_000);
  const before = game.shown.length;
  fiveTimes(game, "n");
  game.play(20_000);

  expectFivePictures(game.downloads);
  const [picture, title, ...rest] = game.shown.slice(before);
  expect([picture.text, title.text]).toEqual([SAVED, game.shown[0].text]);
  expect(title.from - picture.from).toBe(3000);
  expect(rest).toEqual([]);
});

it("keeps one hero picture message ahead of the stickers, whichever screen saves again", async () => {
  const game = await boot(PLAYED);
  for (const k of ["2", "Enter", "l", "l", "Enter", "Enter", "p", "n", "n"]) game.press(k);
  game.play(20_000);

  expect(game.downloads).toHaveLength(4);
  expect(timed(game.shown)).toEqual([[SAVED, 3000], [TOGETHER, 4000], ["New sticker: Hero Buddy", 4000]]);
});

it("doesn't queue another copy while a setting is interrupting the picture message", async () => {
  const game = await boot({});
  for (const k of ["Enter", "l", "v"]) game.press(k);
  fiveTimes(game, "l");
  game.play(20_000);

  expect(game.downloads).toHaveLength(6);
  const messages = timed(game.shown);
  expect(messages.map(([text]) => text)).toEqual([SAVED, "High Contrast On", SAVED]);
  // The picture's 3000 and the setting's 1800, with nothing extra.
  expect(messages.reduce((total, [, ms]) => total + (ms as number), 0)).toBe(4800);
});

it("says it again for a picture saved after the last message has gone", async () => {
  const game = await boot({});
  for (const k of ["Enter", "l"]) game.press(k);
  game.play(5_000);
  game.press("l");
  game.play(5_000);

  expect(game.downloads).toHaveLength(2);
  expect(timed(game.shown).filter(([text]) => text === SAVED)).toEqual([[SAVED, 3000], [SAVED, 3000]]);
});
