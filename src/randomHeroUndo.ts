export interface RandomHeroUndoState { player: number; index: number }

/** Keeps the highlight from before the first random roll until Escape or another action. */
export class RandomHeroUndo {
  private saved: RandomHeroUndoState | null = null;

  roll(player: number, index: number): number {
    if (this.saved?.player !== player) this.saved = { player, index };
    return this.saved.index;
  }

  undo(player: number): number | null {
    if (!this.saved || this.saved.player !== player) return null;
    const index = this.saved.index;
    this.saved = null;
    return index;
  }

  clear(): void { this.saved = null; }
}
