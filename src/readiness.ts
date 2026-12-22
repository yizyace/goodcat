export function readinessLabel(playerCount: 1 | 2, currentPicker: number): string {
  return `PLAYER ${currentPicker + 1} to pick · ${currentPicker} of ${playerCount} confirmed`;
}
