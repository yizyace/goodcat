export type LiveScoreState = {
  score: number;
  header: Pick<HTMLElement, "textContent">;
};

export function resetLiveScore(state: LiveScoreState): void {
  state.score = 0;
  state.header.textContent = "0";
}
