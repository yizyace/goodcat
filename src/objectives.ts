export type GuideBody = Readonly<{ x: number; y: number; width: number; height: number }>;

const ROWS = [
  "Touch kittens to rescue them.",
  "Collect glowing orbs for powers.",
  "Hit boss 3 times; wait 5 seconds between hits.",
  "Clear 7 levels: save all kittens + catch boss.",
] as const;

const layers = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

function sectionLayer(destination: HTMLCanvasElement): HTMLCanvasElement {
  let layer = layers.get(destination);
  if (!layer) {
    const ownerDocument = destination.ownerDocument;
    layer = ownerDocument.createElement("canvas");
    layers.set(destination, layer);
  }
  return layer;
}

/** Paint the current objectives and gameplay rules inside the guide's reserved body. */
export function drawObjectives(context: CanvasRenderingContext2D, body: GuideBody): void {
  const layer = sectionLayer(context.canvas);
  const width = Math.max(1, Math.round(body.width));
  const height = Math.max(1, Math.round(body.height));
  if (layer.width !== width) layer.width = width;
  if (layer.height !== height) layer.height = height;

  const layerContext = layer.getContext("2d");
  if (!layerContext) throw new Error("Unable to create objectives guide canvas context");
  layerContext.clearRect(0, 0, width, height);
  layerContext.save();
  layerContext.beginPath();
  layerContext.rect(0, 0, width, height);
  layerContext.clip();
  layerContext.textAlign = "center";
  layerContext.textBaseline = "middle";
  layerContext.fillStyle = "#fff";
  // The game canvas keeps its 960px backing width at phone sizes, so the
  // reserved phone body is wider in canvas pixels than the desktop body.
  const narrow = body.width > 700;
  const fontSize = narrow ? 34 : 20;
  layerContext.font = `bold ${fontSize}px system-ui`;
  const rowGap = narrow ? 39 : 29;
  const firstY = (height - rowGap * (ROWS.length - 1)) / 2;
  ROWS.forEach((row, index) => layerContext.fillText(row, width / 2, firstY + index * rowGap));
  layerContext.restore();

  context.drawImage(layer, body.x, body.y, body.width, body.height);
}

export { ROWS as OBJECTIVES_GUIDE_ROWS };
