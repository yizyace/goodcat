import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FILE_WORD,
  SAVED_TEXT,
  SAVE_TOP_SCORES_KEY,
  TOP_SCORES_HINT,
  TOP_SCORES_HINT_Y,
  saveTopScoresPicture,
  shouldSaveTopScoresPicture,
  type ScorePictureEntry,
} from "../src/extras/saveTopScoresPicture";

// Contract used: the plan's injected form, { entries, capture, download, now? }.
const press = (over: Partial<KeyboardEvent> = {}) => ({
  key: "o",
  repeat: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...over,
});

const rows = (n: number): ScorePictureEntry[] =>
  Array.from({ length: n }, (_, i) => ({ name: "P" + i, score: 1000 - i, date: "2026-01-01" }));

function run(entries: readonly ScorePictureEntry[], now = new Date(2026, 0, 5, 12)) {
  const canvas = {} as HTMLCanvasElement;
  const capture = vi.fn((_entries: readonly ScorePictureEntry[]) => canvas);
  const download = vi.fn((_canvas: HTMLCanvasElement, _filename: string) => {});
  const result = saveTopScoresPicture({ entries, capture, download, now });
  return { canvas, capture, download, result };
}

afterEach(() => vi.unstubAllGlobals());

describe("top scores picture: agreed values", () => {
  it("uses the key, words, message and hint from the plan", () => {
    expect(SAVE_TOP_SCORES_KEY).toBe("o");
    expect(FILE_WORD).toBe("keepsake");
    expect(SAVED_TEXT).toBe("Picture saved to this device");
    expect(TOP_SCORES_HINT).toBe("O save top scores");
    expect(TOP_SCORES_HINT_Y).toBe(622);
  });
});

describe("shouldSaveTopScoresPicture", () => {
  it.each(["o", "O"])("accepts %s on the title screen with scores", (key) => {
    expect(shouldSaveTopScoresPicture(press({ key }), "title", true)).toBe(true);
  });

  it("refuses when there are no scores", () => {
    expect(shouldSaveTopScoresPicture(press(), "title", false)).toBe(false);
  });

  it("refuses away from the title screen", () => {
    expect(shouldSaveTopScoresPicture(press(), "other", true)).toBe(false);
  });

  it.each([{ repeat: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }])(
    "refuses %j",
    (over) => {
      expect(shouldSaveTopScoresPicture(press(over), "title", true)).toBe(false);
    },
  );

  it.each(["n", "p", "0", "Enter", " "])("refuses other key %j", (key) => {
    expect(shouldSaveTopScoresPicture(press({ key }), "title", true)).toBe(false);
  });
});

describe("saveTopScoresPicture", () => {
  it("saves nothing without scores", () => {
    const { result, capture, download } = run([]);
    expect(result).toBeNull();
    expect(capture).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it.each([1, 4, 5])("renders all of %i entries", (n) => {
    const { capture } = run(rows(n));
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture.mock.calls[0][0]).toEqual(rows(n));
  });

  it("renders only the first five, in order, without changing the input", () => {
    const entries = Object.freeze(rows(10));
    const { capture } = run(entries);
    expect(capture.mock.calls[0][0]).toEqual(rows(5));
    expect(entries).toEqual(rows(10));
  });

  it("downloads the captured canvas once and returns its file name", () => {
    const { canvas, download, result } = run(rows(3));
    expect(download).toHaveBeenCalledTimes(1);
    expect(download.mock.calls[0][0]).toBe(canvas);
    expect(download.mock.calls[0][1]).toBe("keepsake-20260105.png");
    expect(result).toBe("keepsake-20260105.png");
  });

  it.each([
    [new Date(2026, 11, 31, 23, 59), "keepsake-20261231.png"],
    [new Date(2027, 0, 1, 0, 1), "keepsake-20270101.png"],
  ])("names the file by the local date %s", (now, name) => {
    expect(run(rows(1), now).result).toBe(name);
  });

  it("touches no network, storage or DOM global", () => {
    const touched: string[] = [];
    const trap = (name: string) =>
      new Proxy(function () {}, {
        get: () => { touched.push(name); throw new Error(name); },
        apply: () => { touched.push(name); throw new Error(name); },
        construct: () => { touched.push(name); throw new Error(name); },
      });
    for (const name of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "Image", "navigator", "localStorage", "sessionStorage", "document", "window"]) {
      vi.stubGlobal(name, trap(name));
    }
    expect(run(rows(5)).result).toBe("keepsake-20260105.png");
    expect(touched).toEqual([]);
  });
});
