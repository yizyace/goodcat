import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FILE_WORD,
  HERO_PICTURE_HINT,
  HERO_PICTURE_HINT_Y,
  SAVED_TEXT,
  SAVE_HERO_PICTURE_KEY,
  isSaveHeroPictureKey,
  saveHeroPicture,
  type HeroPictureCanvas,
} from "../src/extras/saveHeroPicture";

const PNG = new Blob(["png"], { type: "image/png" });
type Text = { text: string; x: number; y: number; font: string; color: string; align: string };

function setup() {
  const events: string[] = [];
  const texts: Text[] = [];
  const fills: { color: string; rect: number[] }[] = [];
  const ctx = {
    fillStyle: "", font: "", textAlign: "start", textBaseline: "alphabetic",
    save: vi.fn(), restore: vi.fn(),
    fillRect: vi.fn((...rect: number[]) => {
      fills.push({ color: ctx.fillStyle, rect });
      events.push("fill");
    }),
    fillText: vi.fn((text: string, x: number, y: number) => {
      texts.push({ text, x, y, font: ctx.font, color: ctx.fillStyle, align: ctx.textAlign });
    }),
  };
  const output = {
    width: 0, height: 0,
    getContext: vi.fn((): unknown => ctx),
    toBlob: vi.fn((done: BlobCallback, _type?: string) => done(PNG)),
  };
  const source = { width: 960, height: 640, getContext: vi.fn(() => null), toBlob: vi.fn() };
  const link = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
  const createElement = vi.fn((tag: string): unknown => (tag === "canvas" ? output : link));
  vi.stubGlobal("document", { createElement, body: { appendChild: vi.fn(), append: vi.fn(), removeChild: vi.fn() } });
  const drawHero = vi.fn((_ctx: CanvasRenderingContext2D) => { events.push("hero"); });
  const options = {
    canvas: source as HeroPictureCanvas,
    heroName: "GINNY",
    drawHero,
    now: new Date(2026, 0, 5, 12),
    createLink: () => link as unknown as HTMLAnchorElement,
  };
  return { events, texts, fills, ctx, output, source, link, createElement, drawHero, options };
}

beforeEach(() => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:hero");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("hero picture card constants", () => {
  it("matches the approved key, words and hint row", () => {
    expect({ SAVE_HERO_PICTURE_KEY, FILE_WORD, SAVED_TEXT, HERO_PICTURE_HINT, HERO_PICTURE_HINT_Y }).toEqual({
      SAVE_HERO_PICTURE_KEY: "l",
      FILE_WORD: "keepsake",
      SAVED_TEXT: "Picture saved to this device",
      HERO_PICTURE_HINT: "L save hero picture",
      HERO_PICTURE_HINT_Y: 622,
    });
  });
});

describe("isSaveHeroPictureKey", () => {
  it.each(["l", "L"])("accepts a plain %s press", (key) => {
    expect(isSaveHeroPictureKey(key, false, false, false, false)).toBe(true);
  });

  it.each([
    ["repeat", true, false, false, false],
    ["Ctrl", false, true, false, false],
    ["Cmd", false, false, true, false],
    ["Alt", false, false, false, true],
  ])("rejects L with %s", (_name, repeat, ctrl, meta, alt) => {
    expect(isSaveHeroPictureKey("l", repeat, ctrl, meta, alt)).toBe(false);
    expect(isSaveHeroPictureKey("L", repeat, ctrl, meta, alt)).toBe(false);
  });

  it.each(["n", "o", "k", "Enter", " ", "ArrowLeft", "", "ll"])("rejects the key %j", (key) => {
    expect(isSaveHeroPictureKey(key, false, false, false, false)).toBe(false);
  });
});

describe("saveHeroPicture", () => {
  it("draws on a new canvas of the same size, leaving the game canvas alone", async () => {
    const t = setup();
    await saveHeroPicture(t.options);
    expect(t.createElement).toHaveBeenCalledWith("canvas");
    expect([t.output.width, t.output.height]).toEqual([960, 640]);
    expect([t.source.width, t.source.height]).toEqual([960, 640]);
    expect(t.source.getContext).not.toHaveBeenCalled();
    expect(t.source.toBlob).not.toHaveBeenCalled();
  });

  it("fills the background before drawing the hero on the card", async () => {
    const t = setup();
    await saveHeroPicture(t.options);
    expect(t.fills[0]).toEqual({ color: "#171b45", rect: [0, 0, 960, 640] });
    expect(t.drawHero).toHaveBeenCalledTimes(1);
    expect(t.drawHero).toHaveBeenCalledWith(t.ctx);
    expect(t.events.indexOf("fill")).toBeLessThan(t.events.indexOf("hero"));
  });

  it.each(["GINNY", "BUDDY"])("writes the name %s in white bold 30px, centred at y 70", async (heroName) => {
    const t = setup();
    await saveHeroPicture({ ...t.options, heroName });
    expect(t.texts).toHaveLength(1);
    expect(t.texts[0]).toMatchObject({ text: heroName, x: 480, y: 70, font: "bold 30px system-ui", align: "center" });
    expect(t.texts[0].color.toLowerCase()).toMatch(/^(#fff|#ffffff|white)$/);
  });

  it("downloads the PNG blob under the dated file name", async () => {
    const t = setup();
    await expect(saveHeroPicture(t.options)).resolves.toBe("keepsake-20260105.png");
    expect(t.output.toBlob).toHaveBeenCalledWith(expect.any(Function), "image/png");
    expect(URL.createObjectURL).toHaveBeenCalledWith(PNG);
    expect(t.link.href).toBe("blob:hero");
    expect(t.link.download).toBe("keepsake-20260105.png");
    expect(t.link.click).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["America/New_York", 23],
    ["Pacific/Auckland", 0],
  ])("dates the file by the local day in %s", async (zone, hour) => {
    vi.stubEnv("TZ", zone);
    const t = setup();
    await expect(saveHeroPicture({ ...t.options, now: new Date(2026, 8, 9, hour, 30) })).resolves.toBe(
      "keepsake-20260909.png",
    );
  });

  it("uses today and a document anchor when neither is supplied", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 10, 30, 12));
    const t = setup();
    const { canvas, heroName, drawHero } = t.options;
    await expect(saveHeroPicture({ canvas, heroName, drawHero })).resolves.toBe("keepsake-20271130.png");
    expect(t.createElement).toHaveBeenCalledWith("a");
    expect(t.link.click).toHaveBeenCalledTimes(1);
  });

  it("returns null without downloading when there is no drawing context", async () => {
    const t = setup();
    t.output.getContext.mockReturnValue(null);
    await expect(saveHeroPicture(t.options)).resolves.toBeNull();
    expect(t.drawHero).not.toHaveBeenCalled();
    expect(t.link.click).not.toHaveBeenCalled();
  });

  it("returns null without downloading when no blob is produced", async () => {
    const t = setup();
    t.output.toBlob.mockImplementation((done) => done(null));
    await expect(saveHeroPicture(t.options)).resolves.toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(t.link.click).not.toHaveBeenCalled();
  });

  it("returns null when blob creation throws", async () => {
    const t = setup();
    t.output.toBlob.mockImplementation(() => { throw new Error("tainted"); });
    await expect(saveHeroPicture(t.options)).resolves.toBeNull();
    expect(t.link.click).not.toHaveBeenCalled();
  });

  it("returns null when the canvas cannot be created", async () => {
    const t = setup();
    t.createElement.mockImplementation((tag) => {
      if (tag === "canvas") throw new Error("no canvas");
      return t.link;
    });
    await expect(saveHeroPicture(t.options)).resolves.toBeNull();
    expect(t.link.click).not.toHaveBeenCalled();
  });

  it("leaves the caller's options unchanged", async () => {
    const t = setup();
    const before = { ...t.options };
    await saveHeroPicture(t.options);
    expect(t.options).toEqual(before);
  });

  it("sends nothing and stores nothing", async () => {
    const send = vi.fn();
    const storage = { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() };
    for (const name of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "Image"]) vi.stubGlobal(name, send);
    vi.stubGlobal("navigator", { sendBeacon: send, share: send });
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("sessionStorage", storage);
    const t = setup();
    await expect(saveHeroPicture(t.options)).resolves.not.toBeNull();
    expect(send).not.toHaveBeenCalled();
    for (const method of Object.values(storage)) expect(method).not.toHaveBeenCalled();
  });
});
