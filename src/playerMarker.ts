export type PlayerSlot = 1 | 2;
export type PlayerMarker = Readonly<{ label: 'P1' | 'P2'; shape: 'circle' | 'triangle'; fill: string; outline: string }>;
export const PLAYER_MARKERS: Readonly<Record<PlayerSlot, PlayerMarker>> = {
  1: { label: 'P1', shape: 'circle', fill: '#ffdf00', outline: '#111111' },
  2: { label: 'P2', shape: 'triangle', fill: '#00e5ff', outline: '#111111' },
};
export type MarkerPlacementInput = Readonly<{ playerX: number; playerY: number; playerWidth: number; playerHeight: number; viewportWidth: number; viewportHeight: number; labelWidth: number; markerSize: number; gap: number; margin: number }>;
export type MarkerPlacement = Readonly<{ x: number; y: number; width: number; height: number; side: 'left' | 'right' }>;
export function placePlayerMarker(i: MarkerPlacementInput): MarkerPlacement | null {
  const vals = Object.values(i);
  if (!vals.every(Number.isFinite) || i.playerWidth <= 0 || i.playerHeight <= 0 || i.viewportWidth <= 0 || i.viewportHeight <= 0 || i.labelWidth <= 0 || i.markerSize <= 0 || i.gap < 0 || i.margin < 0) return null;
  const width = i.labelWidth + i.gap + i.markerSize, height = i.markerSize;
  if (i.viewportWidth < 2 * i.margin + width || i.viewportHeight < 2 * i.margin + height) return null;
  const right = i.playerX + i.playerWidth + i.gap, left = i.playerX - i.gap - width;
  let x: number, side: 'left' | 'right';
  if (right >= i.margin && right + width <= i.viewportWidth - i.margin) { x = right; side = 'right'; }
  else if (left >= i.margin && left + width <= i.viewportWidth - i.margin) { x = left; side = 'left'; }
  else {
    const rightSpace = i.viewportWidth - i.margin - (i.playerX + i.playerWidth), leftSpace = i.playerX - i.margin;
    side = rightSpace >= leftSpace ? 'right' : 'left';
    x = side === 'right' ? Math.max(i.margin, Math.min(right, i.viewportWidth - i.margin - width)) : Math.max(i.margin, Math.min(left, i.viewportWidth - i.margin - width));
  }
  if (side === 'right' ? x < i.playerX + i.playerWidth + i.gap : x + width > i.playerX - i.gap) return null;
  return { x, y: Math.max(i.margin, Math.min(i.playerY + (i.playerHeight - height) / 2, i.viewportHeight - i.margin - height)), width, height, side };
}
