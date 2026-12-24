export type GuideBody = Readonly<{ x: number; y: number; width: number; height: number }>;

const SETTINGS_ROWS = [
  "M mute/unmute · V high contrast",
  "J/K music −/+10 · U/I effects −/+10",
  "F low flash · H hints in active play",
  "Reduced motion follows your system",
] as const;

/** Draws the current settings shortcuts inside the title guide's reserved body. */
export function drawSettings(context: CanvasRenderingContext2D, body: GuideBody): void {
  const narrow = body.width >= 800;
  const fontSize = narrow ? 34 : 20;
  const lineHeight = narrow ? 39 : 29;
  const totalHeight = lineHeight * (SETTINGS_ROWS.length - 1);
  const firstY = body.y + (body.height - totalHeight) / 2;

  context.save();
  context.beginPath();
  context.rect(body.x, body.y, body.width, body.height);
  context.clip();
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.fillStyle = "#fff";
  context.font = `bold ${fontSize}px system-ui`;
  SETTINGS_ROWS.forEach((row, index) => {
    context.fillText(row, body.x + 12, firstY + index * lineHeight);
  });
  context.restore();
}
