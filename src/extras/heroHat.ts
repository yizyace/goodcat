import type { Character } from "../gameplay";

export type DressUpPlayer = 1 | 2;

export const HATS: readonly { name: string; colors: readonly string[] }[] = [
  { name: "None", colors: [] },
  { name: "Party hat", colors: ["#e63946", "#f4a261"] },
  { name: "Crown", colors: ["#f4f1de", "#1d3557"] },
  { name: "Flower pot", colors: ["#2a9d8f", "#8d5fd3"] },
];

export const HAT_STORAGE_KEY = "goodcat.dressUp.v1";

type Outfit = { cape?: unknown; hat?: unknown; [key: string]: unknown };
type OutfitMap = Record<string, Outfit>;

function defaultStorage(): Pick<Storage, "getItem" | "setItem"> | undefined {
  try { return globalThis.localStorage; } catch { return undefined; }
}

function readOutfits(storage?: Pick<Storage, "getItem">): OutfitMap {
  try {
    const value: unknown = JSON.parse((storage ?? defaultStorage())?.getItem(HAT_STORAGE_KEY) ?? "{}");
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value as OutfitMap : {};
  } catch { return {}; }
}

export function readHatIndex(player: DressUpPlayer, storage?: Pick<Storage, "getItem">): number {
  const hat = readOutfits(storage)[String(player)]?.hat;
  return Number.isInteger(hat) && (hat as number) >= 0 && (hat as number) <= 3 ? hat as number : 0;
}

export function writeHatIndex(player: DressUpPlayer, index: number, storage?: Pick<Storage, "getItem" | "setItem">): void {
  try {
    const target = storage ?? defaultStorage();
    if (!target) return;
    const outfits = readOutfits(target);
    const key = String(player);
    const existing = outfits[key];
    outfits[key] = existing && typeof existing === "object" && !Array.isArray(existing) ? { ...existing, hat: Number.isInteger(index) && index >= 0 && index <= 3 ? index : 0 } : { hat: Number.isInteger(index) && index >= 0 && index <= 3 ? index : 0 };
    target.setItem(HAT_STORAGE_KEY, JSON.stringify(outfits));
  } catch { /* Storage may be blocked or full. */ }
}

export function nextHatIndex(currentIndex: number): number {
  return Number.isInteger(currentIndex) && currentIndex >= 0 && currentIndex <= 3 ? (currentIndex + 1) % 4 : 0;
}

export function drawHeroHat(ctx: CanvasRenderingContext2D, _character: Character, hatIndex: number, x: number, y: number, scale: number): void {
  if (!Number.isInteger(hatIndex) || hatIndex < 1 || hatIndex > 3) return;
  const colors = HATS[hatIndex].colors;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#29233b";
  if (hatIndex === 1) {
    ctx.fillStyle = colors[0];
    ctx.beginPath(); ctx.moveTo(-10, -25); ctx.lineTo(10, -25); ctx.lineTo(0, -48); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = colors[1]; ctx.beginPath(); ctx.arc(0, -48, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = colors[1]; ctx.fillRect(-11, -26, 22, 4);
  } else if (hatIndex === 2) {
    ctx.fillStyle = colors[0]; ctx.beginPath(); ctx.moveTo(-12, -25); ctx.lineTo(-12, -38); ctx.lineTo(-5, -33); ctx.lineTo(0, -42); ctx.lineTo(5, -33); ctx.lineTo(12, -38); ctx.lineTo(12, -25); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = colors[1]; ctx.fillRect(-12, -29, 24, 3);
  } else {
    ctx.fillStyle = colors[0]; ctx.fillRect(-12, -36, 24, 11); ctx.strokeRect(-12, -36, 24, 11);
    ctx.fillStyle = colors[1]; ctx.beginPath(); ctx.ellipse(0, -36, 12, 4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = colors[1]; ctx.beginPath(); ctx.arc(-14, -40, 3, 0, Math.PI * 2); ctx.arc(14, -40, 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
