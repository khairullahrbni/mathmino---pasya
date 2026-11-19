/**
 * FIX-09: deck action availability.
 *
 * Solo keeps deriving the buttons from its local state. Multiplayer passes the
 * server-authoritative canDraw/canPass so the UI can never disagree with the
 * room projection (for example, an empty draw pile with no legal move must
 * still expose the manual Skip action).
 */
export interface DeckActionAvailabilityInput {
  hasPlayableTile: boolean;
  remainingCount: number;
  canDraw?: boolean;
  canSkip?: boolean;
}

export interface DeckActionAvailability {
  drawEnabled: boolean;
  skipEnabled: boolean;
}

export function resolveDeckActions({
  hasPlayableTile,
  remainingCount,
  canDraw,
  canSkip,
}: DeckActionAvailabilityInput): DeckActionAvailability {
  return {
    drawEnabled: canDraw ?? (!hasPlayableTile && remainingCount > 0),
    skipEnabled: canSkip ?? (!hasPlayableTile && remainingCount === 0),
  };
}
