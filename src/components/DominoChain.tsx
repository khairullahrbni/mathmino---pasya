import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { DominoSymbol, MoveOption, PlacedTile, TileData } from '../types';
import { DominoTile } from './DominoTile';
import { DominoSymbolIcon } from './DominoSymbolIcon';
import { calculateChainLayout } from './chainLayout';
import type { ChainLayoutOptions } from './chainLayout';

const SYMBOL_TINT: Record<DominoSymbol, string> = {
  '▲': 'var(--symbol-triangle)',
  '●': 'var(--symbol-circle)',
  '■': 'var(--symbol-square)',
  '★': 'var(--symbol-star)',
  '◆': 'var(--symbol-diamond)',
  '♥': 'var(--symbol-heart)',
  '✚': 'var(--symbol-cross)',
};

interface DominoChainProps {
  chain: PlacedTile[];
  leftEndSymbol: DominoSymbol;
  rightEndSymbol: DominoSymbol;
  selectedTile: TileData | null;
  selectedMoves: MoveOption[];
  onSelectEnd: (end: 'left' | 'right') => void;
  /**
   * "multiplayer" reserves room for the end markers and keeps tiles at a
   * readable floor, scrolling instead of clipping long chains. "solo" keeps
   * the original fitting behaviour untouched.
   */
  variant?: 'solo' | 'multiplayer';
}

export const DominoChain: React.FC<DominoChainProps> = ({
  chain,
  leftEndSymbol,
  rightEndSymbol,
  selectedTile: _selectedTile,
  selectedMoves,
  onSelectEnd,
  variant = 'solo',
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const previousChain = useRef({ length: chain.length, firstTileId: chain[0]?.tile.id });
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [impactEnd, setImpactEnd] = useState<'left' | 'right' | null>(null);
  const canAttachLeft = selectedMoves.some(move => move.end === 'left');
  const canAttachRight = selectedMoves.some(move => move.end === 'right');
  const [mobile, setMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches,
  );

  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px)');
    const handleChange = () => setMobile(query.matches);
    handleChange();
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  const layoutOptions = useMemo<ChainLayoutOptions>(
    () => variant === 'multiplayer'
      ? {
        endMarkerSpace: 50,
        minTileWidth: mobile ? 44 : 52,
        minTileHeight: mobile ? 22 : 26,
        baseTileWidth: mobile ? 80 : undefined,
        baseTileHeight: mobile ? 40 : undefined,
      }
      : {},
    [variant, mobile],
  );

  const layout = useMemo(
    () => calculateChainLayout(chain, viewportSize.width, viewportSize.height, mobile, layoutOptions),
    [chain, viewportSize.width, viewportSize.height, mobile, layoutOptions],
  );
  const scrollMode = variant === 'multiplayer' && layout.needsScroll;

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setViewportSize(current =>
        Math.abs(current.width - rect.width) < 1 && Math.abs(current.height - rect.height) < 1
          ? current
          : { width: rect.width, height: rect.height },
      );
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const previous = previousChain.current;
    const firstTileId = chain[0]?.tile.id;
    if (chain.length > previous.length) {
      const end = firstTileId !== previous.firstTileId ? 'left' : 'right';
      setImpactEnd(end);
      const timeout = window.setTimeout(() => setImpactEnd(null), 480);
      previousChain.current = { length: chain.length, firstTileId };
      return () => window.clearTimeout(timeout);
    }
    previousChain.current = { length: chain.length, firstTileId };
  }, [chain]);

  // Side of the end tile on which the "attach here" marker sits (always the free, outward side).

const getMarkerSide = (
  end: 'left' | 'right',
): 'left' | 'right' => {
  const index = end === 'left' ? 0 : chain.length - 1;
  const slot = layout.slots[index];

  if (!slot) return end;

  // Tombol berada di sisi luar ujung rangkaian.
  if (end === 'left') {
    return slot.dir === 1 ? 'left' : 'right';
  }

  return slot.dir === 1 ? 'right' : 'left';
};


  const renderEndSlot = (end: 'left' | 'right', symbol: DominoSymbol, active: boolean, isImpact: boolean) => {
    const side = getMarkerSide(end);
    const label = end === 'left' ? 'kiri' : 'kanan';
    return (
      <button
        type="button"
        data-chain-end={end}
        data-side={side}
        onClick={() => active && onSelectEnd(end)}
        disabled={!active}
        aria-label={active ? `Pasang di ujung ${label}` : `Ujung ${label}`}
        className={`chain-end-slot${active ? ' is-connectable' : ''}${isImpact ? ' is-impact' : ''}`}
        style={{ '--end-tint': SYMBOL_TINT[symbol] } as React.CSSProperties}
        title={active ? `Pasang di ujung ${label}` : undefined}
      >
        {side === 'left' ? <ArrowLeft size={13} aria-hidden="true" /> : null}
        <span className="chain-end-symbol"><DominoSymbolIcon symbol={symbol} size={18} /></span>
        {side === 'right' ? <ArrowRight size={13} aria-hidden="true" /> : null}
      </button>
    );
  };

  return (
    <div className="game-chain-board">
      <div className="chain-board-watermark" aria-hidden="true">π&nbsp; ∑&nbsp; √&nbsp; +&nbsp; ÷</div>
      <div className="chain-board-spotlight" aria-hidden="true" />
      <div className="chain-board-heading">
        <span>Rangkaian</span>
        <strong>{chain.length}</strong>
      </div>
      <div ref={viewportRef} className="chain-board-viewport">
        <div
          className={`chain-list${scrollMode ? ' chain-list--scroll' : ''}`}
          style={{
            '--chain-canvas-width': `${layout.contentWidth}px`,
            '--chain-canvas-height': `${layout.contentHeight}px`,
          } as React.CSSProperties}
        >
          {chain.map((placed, index) => {
            const slot = layout.slots[index];
            if (!slot) return null;
            const isLeftEnd = index === 0;
            const isRightEnd = index === chain.length - 1;
            const landsHere = (impactEnd === 'left' && isLeftEnd) || (impactEnd === 'right' && isRightEnd);
            const displayFlipped = slot.flip ? !placed.isFlipped : placed.isFlipped;

            return (
              <div
                key={`${placed.tile.id}-${placed.order}`}
                className={`chain-cell${landsHere ? ' chain-land' : ''}${isLeftEnd ? ' marker-left' : ''}${isRightEnd ? ' marker-right' : ''}`}
                style={{
  left: `${slot.x}px`,
  top: `${slot.y}px`,
  width: `${slot.width}px`,
  height: `${slot.height}px`,
  '--chain-tile-width': `${slot.width}px`,
  '--chain-tile-height': `${slot.height}px`,
  '--chain-item-width': `${slot.width}px`,
  '--chain-symbol-size': `${Math.max(
    12,
    Math.round(Math.min(slot.width, slot.height) * 0.55),
  )}px`,
  transform: 'translate(0, 0)',
} as React.CSSProperties}
              >
                {isLeftEnd && renderEndSlot('left', leftEndSymbol, canAttachLeft, impactEnd === 'left')}
                <DominoTile
                  tile={placed.tile}
                  orientation={slot.rotation === 90 ? 'perpendicular' : 'horizontal'}
                  state="chain"
                  isFlipped={displayFlipped}
                  size="md"
                  className={`chain-domino${placed.isDouble ? ' chain-domino--double' : ''}`}
                />
                {isRightEnd && renderEndSlot('right', rightEndSymbol, canAttachRight, impactEnd === 'right')}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
