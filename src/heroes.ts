import { CHARACTERS, type Character } from "./gameplay";
import { getHeroPowerDescriptionById } from "./heroPowerDescription";

export type GuideBody = Readonly<{ x: number; y: number; width: number; height: number }>;

/** Paint the live game roster and its existing power descriptions in the title guide. */
export function drawHeroes(context: CanvasRenderingContext2D, body: GuideBody): void {
  context.save();
  context.beginPath();
  context.rect(body.x, body.y, body.width, body.height);
  context.clip();
  context.textAlign = "left";
  context.textBaseline = "middle";
  // The phone layout uses most of the 960px canvas width; the desktop body is 680px.
  const narrow = body.width > 700;
  const rowHeight = body.height / CHARACTERS.length;
  const fontSize = Math.min(narrow ? 25 : 18, rowHeight * 0.82);
  const nameColumn = narrow ? 170 : 132;
  context.font = `bold ${fontSize}px system-ui, sans-serif`;
  context.fillStyle = "#ffe08a";
  CHARACTERS.forEach((character: Character, index) => {
    const y = body.y + rowHeight * (index + 0.5);
    context.fillText(`${character.name}:`, body.x + 12, y);
    context.font = `${fontSize}px system-ui, sans-serif`;
    context.fillStyle = "#fff";
    context.fillText(getHeroPowerDescriptionById(character.id), body.x + nameColumn, y);
    context.font = `bold ${fontSize}px system-ui, sans-serif`;
    context.fillStyle = "#ffe08a";
  });
  context.restore();
}
