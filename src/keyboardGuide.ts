export type PlayerCount = 1 | 2;
export type GuideAction = "open" | "close" | "ignore" | "none";
export interface GuideState { screen: "title" | "guide" | "playing" | "paused"; playerCount: PlayerCount; highlightedPlayerCount: PlayerCount }
export function handleGuideKey(state: GuideState, key: string, repeat: boolean): { action: GuideAction; state: GuideState } {
  const k = key.toLowerCase();
  if (state.screen === "guide") {
    if (!repeat && (k === "h" || k === "escape")) return { action: "close", state: { ...state, screen: "title" } };
    return { action: "ignore", state };
  }
  if (state.screen === "title" && k === "h" && !repeat) return { action: "open", state: { ...state, screen: "guide" } };
  return { action: "none", state };
}
