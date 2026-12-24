import { describe, expect, it, vi } from "vitest";
import {
  TIPS,
  TIP_INK,
  TIP_STORAGE_KEY,
  TITLE_TIP_Y,
  drawTitleTip,
  getTitleTip,
} from "../src/extras/titleTip";

const EXPECTED_TIPS = [
  "Heroes walk through houses, kittens do not.",
  "A kitten in your beam stands still.",
  "The sooner the rescue, the higher the score.",
  "The boss gives up after three hits.",
];

function fakeStorage(data = new Map<string, string>()) {
  return {
    data,
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value);
    }),
  };
}

const denied = (): never => {
  throw new Error("denied");
};

describe("title tip values", () => {
  it("uses the planned key, tips, ink and row", () => {
    expect(TIP_STORAGE_KEY).toBe("goodcat.nextTip");
    expect(TIPS).toEqual(EXPECTED_TIPS);
    expect(TIP_INK).toBe("#ffdc75");
    expect(TITLE_TIP_Y).toBe(281);
  });
});

describe("getTitleTip rotation", () => {
  it("starts with the first tip and remembers the second as next", () => {
    const storage = fakeStorage();
    expect(getTitleTip(storage)).toBe(EXPECTED_TIPS[0]);
    expect(storage.data.get("goodcat.nextTip")).toBe("1");
  });

  it("shows every tip in order, then starts again", () => {
    const storage = fakeStorage();
    const shown: string[] = [];
    const saved: (string | undefined)[] = [];
    for (let visit = 0; visit < 9; visit++) {
      shown.push(getTitleTip(storage));
      saved.push(storage.data.get(TIP_STORAGE_KEY));
    }
    expect(shown).toEqual([...EXPECTED_TIPS, ...EXPECTED_TIPS, EXPECTED_TIPS[0]]);
    expect(saved).toEqual(["1", "2", "3", "0", "1", "2", "3", "0", "1"]);
  });

  it.each([0, 1, 2, 3])("resumes from stored index %i", (index) => {
    const storage = fakeStorage(new Map([[TIP_STORAGE_KEY, String(index)]]));
    expect(getTitleTip(storage)).toBe(EXPECTED_TIPS[index]);
    expect(storage.data.get(TIP_STORAGE_KEY)).toBe(String((index + 1) % 4));
  });

  it("remembers the next tip across separate storage objects", () => {
    const data = new Map<string, string>();
    expect(getTitleTip(fakeStorage(data))).toBe(EXPECTED_TIPS[0]);
    expect(getTitleTip(fakeStorage(data))).toBe(EXPECTED_TIPS[1]);
    expect(getTitleTip(fakeStorage(data))).toBe(EXPECTED_TIPS[2]);
  });

  it("reads once and writes once per visit, only under its own key", () => {
    const storage = fakeStorage(new Map([["goodcat.scoreboard.v1", "[]"]]));
    getTitleTip(storage);
    expect(storage.getItem.mock.calls).toEqual([["goodcat.nextTip"]]);
    expect(storage.setItem.mock.calls).toEqual([["goodcat.nextTip", "1"]]);
    expect(storage.data.get("goodcat.scoreboard.v1")).toBe("[]");
  });

  it.each(["", "abc", "1abc", "1.5", "-1", "4", "99", "NaN", "Infinity"])(
    "treats stored value %j as missing",
    (raw) => {
      const storage = fakeStorage(new Map([[TIP_STORAGE_KEY, raw]]));
      expect(getTitleTip(storage)).toBe(EXPECTED_TIPS[0]);
      expect(storage.data.get(TIP_STORAGE_KEY)).toBe("1");
    },
  );
});

describe("getTitleTip with unusable storage", () => {
  it("still returns a tip without storage", () => {
    expect(EXPECTED_TIPS).toContain(getTitleTip(null));
  });

  it("still returns a tip when reading throws", () => {
    expect(EXPECTED_TIPS).toContain(getTitleTip({ getItem: denied, setItem: vi.fn() }));
  });

  it("returns the stored tip when writing throws", () => {
    expect(getTitleTip({ getItem: () => "2", setItem: denied })).toBe(EXPECTED_TIPS[2]);
  });

  it("still returns a tip when reading and writing throw", () => {
    expect(EXPECTED_TIPS).toContain(getTitleTip({ getItem: denied, setItem: denied }));
  });
});

describe("drawTitleTip", () => {
  it("draws the given text once, centred on its row, in the welcome style", () => {
    const drawn: unknown[] = [];
    const ctx = {
      fillStyle: "",
      font: "",
      textAlign: "start",
      save: vi.fn(),
      restore: vi.fn(),
      fillText: vi.fn((text: string, x: number, y: number) => {
        drawn.push({ text, x, y, ink: ctx.fillStyle, font: ctx.font, align: ctx.textAlign });
      }),
    };
    drawTitleTip(ctx as unknown as CanvasRenderingContext2D, EXPECTED_TIPS[1], 960);
    expect(drawn).toEqual([
      {
        text: EXPECTED_TIPS[1],
        x: 480,
        y: 281,
        ink: "#ffdc75",
        font: expect.stringMatching(/^(bold|700) 18px system-ui/),
        align: "center",
      },
    ]);
  });

  it("can redraw every frame without touching storage", () => {
    const storage = fakeStorage();
    vi.stubGlobal("localStorage", storage);
    const ctx = { save: vi.fn(), restore: vi.fn(), fillText: vi.fn() };
    for (let frame = 0; frame < 5; frame++) {
      drawTitleTip(ctx as unknown as CanvasRenderingContext2D, EXPECTED_TIPS[0], 960);
    }
    expect(ctx.fillText).toHaveBeenCalledTimes(5);
    expect(storage.getItem).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
