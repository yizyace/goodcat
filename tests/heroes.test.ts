import { describe, expect, it, vi } from "vitest";
import { CHARACTERS } from "../src/gameplay";
import { getHeroPowerDescriptionById } from "../src/heroPowerDescription";
import { drawHeroes } from "../src/heroes";

describe("heroes guide section", () => {
  it("draws every current hero beside its own existing power", () => {
    const rows: Array<{ text: string; x: number; y: number; font: string }> = [];
    let font = "";
    const context = {
      save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(),
      textAlign: "start", textBaseline: "alphabetic", fillStyle: "",
      set font(value: string) { font = value; }, get font() { return font; },
      fillText(text: string, x: number, y: number) { rows.push({ text, x, y, font }); },
    } as unknown as CanvasRenderingContext2D;
    drawHeroes(context, { x: 48, y: 390, width: 864, height: 165 });

    expect(context.save).toHaveBeenCalledOnce();
    expect(context.restore).toHaveBeenCalledOnce();
    expect(context.rect).toHaveBeenCalledWith(48, 390, 864, 165);
    expect(rows).toHaveLength(CHARACTERS.length * 2);
    for (const [index, hero] of CHARACTERS.entries()) {
      const name = rows[index * 2];
      const power = rows[index * 2 + 1];
      expect(name.text).toBe(`${hero.name}:`);
      expect(power.text).toBe(getHeroPowerDescriptionById(hero.id));
      expect(name.y).toBe(power.y);
      expect(name.x).toBeLessThan(power.x);
      expect(Number(name.font.match(/\d+/)?.[0])).toBeGreaterThanOrEqual(25);
      if (index > 0) expect(name.y).toBeGreaterThan(rows[(index - 1) * 2].y);
    }
  });
});
