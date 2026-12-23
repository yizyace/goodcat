import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FILE_WORD,
  SAVE_PICTURE_KEY,
  SAVED_TEXT,
  savePausedPicture,
  shouldSavePausedPicture,
} from "../src/extras/savePausedPicture";

type KeyInput = Parameters<typeof shouldSavePausedPicture>[0];

function key(k: string, modifiers: Partial<KeyInput> = {}): KeyInput {
  return { key: k, repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...modifiers };
}

// Holds the toBlob callback so each test decides when serialization finishes.
function harness(now = new Date(2026, 11, 23, 12, 0)) {
  const events: string[] = [];
  const types: (string | undefined)[] = [];
  const serialized: Blob[] = [];
  const downloads: { url: string; filename: string }[] = [];
  let finish: ((blob: Blob | null) => void) | undefined;
  const options = {
    canvas: {
      width: 960,
      height: 640,
      toBlob(callback: (blob: Blob | null) => void, type?: string) {
        types.push(type);
        finish = callback;
      },
    },
    now,
    createObjectURL(blob: Blob) {
      serialized.push(blob);
      events.push("create");
      return "blob:picture";
    },
    revokeObjectURL(url: string) {
      events.push("revoke:" + url);
    },
    download(url: string, filename: string) {
      downloads.push({ url, filename });
      events.push("download:" + url);
    },
  };
  return {
    options,
    events,
    types,
    serialized,
    downloads,
    finish(blob: Blob | null) {
      if (!finish) throw new Error("toBlob was not called");
      finish(blob);
    },
  };
}

const png = () => new Blob(["pixels"], { type: "image/png" });

afterEach(() => vi.unstubAllGlobals());

describe("picture constants", () => {
  it("uses the claimed key, file word and message", () => {
    expect(SAVE_PICTURE_KEY).toBe("n");
    expect(FILE_WORD).toBe("keepsake");
    expect(SAVED_TEXT).toBe("Picture saved to this device");
  });
});

describe("save picture shortcut", () => {
  it.each(["n", "N"])("accepts %s while paused and eligible", (k) => {
    expect(shouldSavePausedPicture(key(k), true, true)).toBe(true);
  });

  it.each([
    [false, true],
    [true, false],
    [false, false],
  ])("ignores N when paused=%s and eligible=%s", (paused, eligible) => {
    expect(shouldSavePausedPicture(key("n"), paused, eligible)).toBe(false);
  });

  it.each(["repeat", "ctrlKey", "metaKey", "altKey"] as const)("ignores N with %s", (flag) => {
    expect(shouldSavePausedPicture(key("n", { [flag]: true }), true, true)).toBe(false);
    expect(shouldSavePausedPicture(key("N", { [flag]: true }), true, true)).toBe(false);
  });

  it.each(["m", "p", "r", "b", "g", "o", "Enter", "Escape", " ", "Shift"])("ignores unrelated key %j", (k) => {
    expect(shouldSavePausedPicture(key(k), true, true)).toBe(false);
  });
});

describe("saving the picture", () => {
  it("asks the canvas for a PNG and waits for it before downloading", () => {
    const h = harness();
    savePausedPicture(h.options);
    expect(h.types).toEqual(["image/png"]);
    expect(h.events).toEqual([]);
  });

  it("downloads the serialized blob, then revokes its URL", async () => {
    const h = harness();
    const blob = png();
    expect(savePausedPicture(h.options)).toBe(true);
    h.finish(blob);
    await vi.waitFor(() => expect(h.events).toContain("revoke:blob:picture"));
    expect(h.serialized).toEqual([blob]);
    expect(h.serialized[0]).toBe(blob);
    expect(h.downloads).toEqual([{ url: "blob:picture", filename: "keepsake-20261223.png" }]);
    expect(h.events).toEqual(["create", "download:blob:picture", "revoke:blob:picture"]);
  });

  // Local-time constructor: the name must follow the player's calendar, not UTC.
  it.each([
    [new Date(2027, 0, 5, 0, 0), "keepsake-20270105.png"],
    [new Date(2026, 8, 9, 23, 59, 59), "keepsake-20260909.png"],
    [new Date(2026, 11, 31, 23, 59, 59), "keepsake-20261231.png"],
  ])("names the file from the local date of %s", async (now, filename) => {
    const h = harness(now);
    savePausedPicture(h.options);
    h.finish(png());
    await vi.waitFor(() => expect(h.downloads).toHaveLength(1));
    expect(h.downloads[0].filename).toBe(filename);
  });

  it("does nothing further when serialization yields no blob", () => {
    const h = harness();
    savePausedPicture(h.options);
    expect(() => h.finish(null)).not.toThrow();
    expect(h.events).toEqual([]);
  });

  it("sends nothing and stores nothing", async () => {
    const forbidden = vi.fn();
    const storage = { getItem: forbidden, setItem: forbidden, removeItem: forbidden };
    vi.stubGlobal("fetch", forbidden);
    vi.stubGlobal("XMLHttpRequest", forbidden);
    vi.stubGlobal("WebSocket", forbidden);
    vi.stubGlobal("navigator", { sendBeacon: forbidden });
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("sessionStorage", storage);
    const h = harness();
    savePausedPicture(h.options);
    h.finish(png());
    await vi.waitFor(() => expect(h.downloads).toHaveLength(1));
    expect(forbidden).not.toHaveBeenCalled();
  });
});
