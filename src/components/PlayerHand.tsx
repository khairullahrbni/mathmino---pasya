import React, { useEffect, useRef, useState } from 'react';
import { DominoSymbol, MoveOption, TileData } from '../types';
import { DominoTile } from './DominoTile';
import { DominoSymbolIcon } from './DominoSymbolIcon';
import { playGameSound } from './props/audioSystem';

interface PlayerHandProps {
  hand: TileData[];
  leftEndSymbol: DominoSymbol;
  rightEndSymbol: DominoSymbol;
  selectedTile: TileData | null;
  selectedMoves: MoveOption[];
  onSelectTile: (tile: TileData) => void;
  onSelectChainEnd: (end: 'left' | 'right') => void;
  playableMovesMap: Map<string, MoveOption[]>;
}

export const PlayerHand: React.FC<PlayerHandProps> = ({
  hand,
  leftEndSymbol,
  rightEndSymbol,
  selectedTile,
  selectedMoves,
  onSelectTile,
  onSelectChainEnd,
  playableMovesMap,
}) => {
  const activePointer = useRef<{
    pointerId: number;
    tile: TileData;
    moves: MoveOption[];
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const [newTileIds, setNewTileIds] = useState<Set<string>>(() => new Set(hand.map(tile => tile.id)));
  const previousTileIds = useRef(new Set<string>());

  const selectTile = (tile: TileData) => {
    playGameSound('tile');
    onSelectTile(tile);
  };

  useEffect(() => {
    const currentIds = new Set(hand.map(tile => tile.id));
    const addedIds = new Set([...currentIds].filter(id => !previousTileIds.current.has(id)));
    setNewTileIds(addedIds);
    previousTileIds.current = currentIds;
    if (addedIds.size > 0) {
      const timeout = window.setTimeout(() => setNewTileIds(new Set()), 620);
      return () => window.clearTimeout(timeout);
    }
  }, [hand]);

  const nearestDropTarget = (x: number, y: number, moves: MoveOption[]) => {
    const validEnds = new Set(moves.map(move => move.end));
    const markerElements = Array.from(document.querySelectorAll<HTMLElement>('[data-chain-end]'));
    markerElements.forEach(element => element.classList.remove('drag-magnet-target'));
    const candidates = markerElements
      .map(element => {
        const end = element.dataset.chainEnd as 'left' | 'right';
        const rect = element.getBoundingClientRect();
        return { end, element, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      })
      .filter(candidate => validEnds.has(candidate.end));

    let nearest: (typeof candidates)[number] | null = null;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const candidate of candidates) {
      const distance = Math.hypot(x - candidate.x, y - candidate.y);
      if (distance < nearestDistance) {
        nearest = candidate;
        nearestDistance = distance;
      }
    }

    if (!nearest || nearestDistance >= 112) return null;
    nearest.element.classList.add('drag-magnet-target');
    return { ...nearest, distance: nearestDistance };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>, tile: TileData, moves: MoveOption[]) => {
    if (!moves.length || event.button !== 0) return;
    activePointer.current = {
      pointerId: event.pointerId,
      tile,
      moves,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const pointer = activePointer.current;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    if (!pointer.moved && Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) < 7) return;

    pointer.moved = true;
    event.preventDefault();
    nearestDropTarget(event.clientX, event.clientY, pointer.moves);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const pointer = activePointer.current;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    activePointer.current = null;
    if (!pointer.moved) {
      suppressClick.current = true;
      selectTile(pointer.tile);
      window.setTimeout(() => { suppressClick.current = false; }, 120);
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    suppressClick.current = true;
    const target = nearestDropTarget(event.clientX, event.clientY, pointer.moves);
    if (target) {
      playGameSound('tile');
      onSelectTile(pointer.tile);
      window.requestAnimationFrame(() => onSelectChainEnd(target.end));
    }
    window.setTimeout(() => {
      suppressClick.current = false;
      document.querySelectorAll('.drag-magnet-target').forEach(element => element.classList.remove('drag-magnet-target'));
    }, target ? 200 : 260);
  };

  const handlePointerCancel = () => {
    activePointer.current = null;
    suppressClick.current = false;
    document.querySelectorAll('.drag-magnet-target').forEach(element => element.classList.remove('drag-magnet-target'));
  };

  const handleLostPointerCapture = () => {
    activePointer.current = null;
    document.querySelectorAll('.drag-magnet-target').forEach(element => element.classList.remove('drag-magnet-target'));
  };

  return (
    <>
    <div className="player-hand-panel pointer-events-auto w-full">
      <div className="hand-tile-row flex items-end justify-start overflow-x-auto scrollbar-none">
        {hand.map((tile, tileIndex) => {
          const isSelected = selectedTile?.id === tile.id;
          const moves = playableMovesMap.get(tile.id) || [];
          const isPlayable = moves.length > 0;

          // Determine which half is matched for highlighting
          let highlightHalf: 'left' | 'right' | 'both' | null = null;
          let matchBadgeText: React.ReactNode = null;

          if (isPlayable) {
            const hasLeftMatch =
              tile.leftSymbol === leftEndSymbol || tile.leftSymbol === rightEndSymbol;
            const hasRightMatch =
              tile.rightSymbol === leftEndSymbol || tile.rightSymbol === rightEndSymbol;

            if (hasLeftMatch && hasRightMatch) {
              highlightHalf = 'both';
              matchBadgeText = (
                <span className="flex items-center gap-1">
                  <DominoSymbolIcon symbol={tile.leftSymbol} size={12} />
                  <span>&amp;</span>
                  <DominoSymbolIcon symbol={tile.rightSymbol} size={12} />
                </span>
              );
            } else if (hasLeftMatch) {
              highlightHalf = 'left';
              matchBadgeText = (
                <span className="flex items-center gap-1">
                  <DominoSymbolIcon symbol={tile.leftSymbol} size={12} />
                  <span>Pas!</span>
                </span>
              );
            } else if (hasRightMatch) {
              highlightHalf = 'right';
              matchBadgeText = (
                <span className="flex items-center gap-1">
                  <DominoSymbolIcon symbol={tile.rightSymbol} size={12} />
                  <span>Pas!</span>
                </span>
              );
            }
          }

          const tileState = isSelected
            ? 'selected'
            : isPlayable
            ? 'playable'
            : 'disabled';

          return (
            <div
              key={tile.id}
              className={`flex-shrink-0 transition-transform touch-none ${newTileIds.has(tile.id) ? 'hand-card-deal' : ''}`}
              onPointerDown={event => handlePointerDown(event, tile, moves)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              onLostPointerCapture={handleLostPointerCapture}
              style={{
                animationDelay: `${Math.min(6, tileIndex) * 24}ms`,
                '--hand-index': tileIndex,
                '--hand-count': hand.length,
              } as React.CSSProperties}
            >
              <DominoTile
                tile={tile}
                orientation="vertical"
                state={tileState}
                highlightHalf={highlightHalf}
                matchBadgeText={matchBadgeText}
                onClick={() => {
                  if (suppressClick.current) {
                    suppressClick.current = false;
                    return;
                  }
                  if (isPlayable) selectTile(tile);
                }}
                size="md"
              />
            </div>
          );
        })}
      </div>
    </div>
    </>
  );
};
