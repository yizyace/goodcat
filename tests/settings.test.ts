import { describe, expect, it, vi } from "vitest";
import { drawSettings, type GuideBody } from "../src/settings";

const SETTINGS_ROWS = [
  "M mute/unmute · V high contrast",
  "J/K music −/+10 · U/I effects −/+10",
  "F low flash · H hints in active play",
  "Reduced motion follows your system",
];

function render(body: GuideBody) {
  const rows: Array<{ text: string; x: number; y: number; font: string }> = [];
  const context = {
    save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), clip: vi.fn(),
    rect: vi.fn(), fillText: vi.fn((text: string, x: number, y: number) => rows.push({ text, x, y, font: context.font })),
    font: "10px system-ui", fillStyle: "", textAlign: "start", textBaseline: "alphabetic",
  } as unknown as CanvasRenderingContext2D & { font: string };
  drawSettings(context, body);
  return { context, rows };
}

describe("Settings guide section", () => {
  it.each([
    [{ x: 140, y: 365, width: 680, height: 145 }, 20, 29],
    [{ x: 48, y: 390, width: 864, height: 165 }, 34, 39],
  ] as const)("describes current settings in the reserved body at %o", (body, fontSize, lineHeight) => {
    const { context, rows } = render(body);
    expect(rows.map(row => row.text)).toEqual(SETTINGS_ROWS);
    expect(rows.every(row => row.font.includes(`${fontSize}px`))).toBe(true);
    expect(rows.map(row => row.y)).toEqual(rows.map((_, index) => rows[0].y + index * lineHeight));
    expect(rows.every(row => row.x >= body.x && row.y >= body.y && row.y <= body.y + body.height)).toBe(true);
    expect(context.rect).toHaveBeenCalledWith(body.x, body.y, body.width, body.height);
    expect(context.clip).toHaveBeenCalledOnce();
    expect(context.save).toHaveBeenCalledOnce();
    expect(context.restore).toHaveBeenCalledOnce();
  });

  it("does not access storage or mutate preferences", () => {
    const setItem = vi.fn();
    const removeItem = vi.fn();
    const storage = { getItem: vi.fn(() => null), setItem, removeItem };
    vi.stubGlobal("localStorage", storage);
    try {
      render({ x: 140, y: 365, width: 680, height: 145 });
      expect(storage.getItem).not.toHaveBeenCalled();
      expect(setItem).not.toHaveBeenCalled();
      expect(removeItem).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
