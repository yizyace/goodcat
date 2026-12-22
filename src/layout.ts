export type LayoutInput = { viewportWidth: number; viewportHeight: number; canvasWidth: number; canvasHeight: number; spaceAbove: number; spaceBelow: number; desktopThreshold: number; };
export type LayoutResult = { scale: number; canvasCssWidth: number; canvasCssHeight: number; hintMode: 'inside'|'outside'; hintFontSize: number; };
export function computeLayout(input: LayoutInput): LayoutResult {
  const usableHeight = Math.max(0, input.viewportHeight - input.spaceAbove - input.spaceBelow);
  const scale = Math.min(1, input.viewportWidth / input.canvasWidth, usableHeight / input.canvasHeight);
  return { scale, canvasCssWidth: input.canvasWidth * scale, canvasCssHeight: input.canvasHeight * scale, hintMode: input.viewportWidth < input.desktopThreshold ? 'outside' : 'inside', hintFontSize: input.viewportWidth < input.desktopThreshold ? 13 : 18 };
}

export function needsScoreRow(scoreRight: number, nextLeft: number): boolean {
  return scoreRight + 4 > nextLeft;
}

export function scoreFooter(helpInset: number | null, resetHeight: number) {
  const resetBottom = helpInset === null ? 8 : Math.ceil(helpInset) + 6;
  return { resetBottom, spaceBelow: resetBottom + Math.ceil(resetHeight) + 8 };
}
