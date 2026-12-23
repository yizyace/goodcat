export const SAVE_HERO_PICTURE_KEY = "l" as const;
export const FILE_WORD = "keepsake" as const;
export const SAVED_TEXT = "Picture saved to this device" as const;
export const HERO_PICTURE_HINT = "L save hero picture" as const;
export const HERO_PICTURE_HINT_Y = 622 as const;

export type HeroPictureCanvas = {
  width: number;
  height: number;
  getContext(contextId: "2d"): CanvasRenderingContext2D | null;
  toBlob(callback: BlobCallback, type?: string): void;
};

export type HeroPictureOptions = {
  canvas: HeroPictureCanvas;
  heroName: string;
  drawHero: (ctx: CanvasRenderingContext2D) => void;
  now?: Date;
  createLink?: () => HTMLAnchorElement;
};

export function isSaveHeroPictureKey(key: string, repeat: boolean, ctrlKey: boolean, metaKey: boolean, altKey: boolean): boolean {
  return key.toLowerCase() === SAVE_HERO_PICTURE_KEY && !repeat && !ctrlKey && !metaKey && !altKey;
}

function localDate(now: Date): string {
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
}

export function saveHeroPicture(options: HeroPictureOptions): Promise<string | null> {
  try {
    const { canvas, heroName } = options;
    const output = document.createElement("canvas");
    output.width = canvas.width;
    output.height = canvas.height;
    const ctx = output.getContext("2d");
    if (!ctx) return Promise.resolve(null);

    ctx.fillStyle = "#171b45";
    ctx.fillRect(0, 0, output.width, output.height);
    options.drawHero(ctx);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 30px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(heroName, output.width / 2, 70);

    const filename = `${FILE_WORD}-${localDate(options.now ?? new Date())}.png`;
    return new Promise((resolve) => {
      try {
        output.toBlob((blob) => {
          if (!blob) { resolve(null); return; }
          try {
            const link = options.createLink?.() ?? document.createElement("a");
            const url = URL.createObjectURL(blob);
            link.href = url;
            link.download = filename;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 0);
            resolve(filename);
          } catch {
            resolve(null);
          }
        }, "image/png");
      } catch {
        resolve(null);
      }
    });
  } catch {
    return Promise.resolve(null);
  }
}
