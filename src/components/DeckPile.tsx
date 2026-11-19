import React from 'react';
import { Layers, SkipForward } from 'lucide-react';
import { resolveDeckActions } from '../game/actionAvailability';

interface DeckPileProps {
  remainingCount: number;
  hasPlayableTile: boolean;
  /** Server-authoritative override. Omit to keep the Solo derivation. */
  canDraw?: boolean;
  /** Server-authoritative override. Omit to keep the Solo derivation. */
  canSkip?: boolean;
  onDraw: () => void;
  onSkip: () => void;
}

export const DeckPile: React.FC<DeckPileProps> = ({
  remainingCount,
  hasPlayableTile,
  canDraw,
  canSkip,
  onDraw,
  onSkip,
}) => {
  const { drawEnabled, skipEnabled } = resolveDeckActions({
    hasPlayableTile,
    remainingCount,
    canDraw,
    canSkip,
  });
  const drawTitle = drawEnabled
    ? 'Ambil kartu baru'
    : hasPlayableTile
    ? 'Kamu punya kartu yang bisa dipasang'
    : remainingCount === 0
    ? 'Tumpukan kartu kosong. Lewati giliran.'
    : 'Ambil hanya jika tidak ada kartu yang cocok';
  const skipTitle = skipEnabled
    ? 'Lewati giliran'
    : hasPlayableTile
    ? 'Kamu punya kartu yang bisa dipasang'
    : remainingCount > 0
    ? 'Ambil satu kartu dulu sebelum melewati giliran'
    : 'Lewati giliran jika tidak ada kartu yang cocok';

  return (
    <div className="game-action-bar pointer-events-auto">
      <button
        type="button"
        onClick={drawEnabled ? onDraw : undefined}
        disabled={!drawEnabled}
        className={`game-action-button game-action-draw${drawEnabled ? ' is-enabled' : ''}`}
        title={drawTitle}
      >
        <span className="game-action-icon"><Layers size={19} aria-hidden="true" /></span>
        <span>Ambil</span>
        <span className="game-action-count">{remainingCount}</span>
      </button>

      <button
        type="button"
        onClick={skipEnabled ? onSkip : undefined}
        disabled={!skipEnabled}
        className={`game-action-button game-action-skip${skipEnabled ? ' is-enabled' : ''}`}
        title={skipTitle}
      >
        <span className="game-action-icon"><SkipForward size={18} aria-hidden="true" /></span>
        <span>Lewati</span>
      </button>
    </div>
  );
};
