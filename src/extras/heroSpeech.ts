export type HeroId = "sparks" | "ginny" | "buddy" | "bitsy" | "luna";

export const HERO_SPEECH_LINES: Readonly<Record<HeroId, string>> = {
  sparks: "Piggies, roll out!",
  ginny: "Claws out, manners on!",
  buddy: "Make room, big ball!",
  bitsy: "Catch up if you can!",
  luna: "The moon is on our side!",
};

export const BUBBLE_FILL: "#fff4bd" = "#fff4bd";
export const BUBBLE_EDGE: "#49366f" = "#49366f";
export const HERO_SPEECH_START_MS = 2400;
export const HERO_SPEECH_END_MS = 5000;

export function getHeroSpeech(heroId: HeroId): string {
  return HERO_SPEECH_LINES[heroId];
}

export function isHeroSpeechVisible(elapsedMs: number): boolean {
  return Number.isFinite(elapsedMs) && elapsedMs >= HERO_SPEECH_START_MS && elapsedMs < HERO_SPEECH_END_MS;
}

export type HeroSpeechBubble = { text: string; x: number; y: number; width: number; height: number; tailX: number; tailY: number };

export function getHeroSpeechBubble(
  hero: { id: HeroId; x: number; y: number },
  canvas: { width: number; height: number },
): HeroSpeechBubble | null {
  if (!hero || !canvas || !Object.hasOwn(HERO_SPEECH_LINES, hero.id) || !Number.isFinite(hero.x) || !Number.isFinite(hero.y) || !Number.isFinite(canvas.width) || !Number.isFinite(canvas.height)) return null;
  const text = getHeroSpeech(hero.id);
  const width = Math.max(164, Math.ceil(text.length * 8.2 + 24));
  const height = 38;
  const tailSize = 8;
  if (canvas.width < width || canvas.height < height + tailSize) return null;
  const gap = 12;
  const preferRight = hero.x + gap + width <= canvas.width;
  const rawX = preferRight ? hero.x + gap : hero.x - gap - width;
  const x = Math.max(0, Math.min(canvas.width - width, rawX));
  const y = Math.max(0, Math.min(canvas.height - height - tailSize, hero.y - height / 2));
  const tailX = Math.max(x + 12, Math.min(x + width - 12, preferRight ? hero.x + 2 : hero.x - 2));
  const tailY = preferRight ? y + height : y + height;
  return { text, x, y, width, height, tailX, tailY };
}
