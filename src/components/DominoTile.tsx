import React from 'react';
import { DominoSymbol, TileData } from '../types';
import { DominoSymbolIcon } from './DominoSymbolIcon';

export interface DominoTileProps {
  tile: TileData;
  orientation?: 'vertical' | 'horizontal' | 'perpendicular';
  state?: 'default' | 'playable' | 'selected' | 'disabled' | 'correct' | 'wrong' | 'chain';
  highlightHalf?: 'left' | 'right' | 'both' | null;
  matchBadgeText?: React.ReactNode;
  onClick?: () => void;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  isFlipped?: boolean;
}

export const DominoTile: React.FC<DominoTileProps> = ({
  tile,
  orientation = 'vertical',
  state = 'default',
  highlightHalf = null,
  matchBadgeText = null,
  onClick,
  size = 'md',
  className = '',
  isFlipped = false,
}) => {
  const sym1 = isFlipped ? tile.rightSymbol : tile.leftSymbol;
  const sym2 = isFlipped ? tile.leftSymbol : tile.rightSymbol;
  const isDouble = tile.leftSymbol === tile.rightSymbol;
  const tileSeed = [...tile.id].reduce((seed, character, index) => seed + character.charCodeAt(0) * (index + 1), 0);
  const tilt = ((tileSeed % 5) - 2) * 0.7;
  const offsetX = (Math.floor(tileSeed / 5) % 5) - 2;
  const offsetY = (Math.floor(tileSeed / 25) % 5) - 2;

  // Determine highlight for visual halves considering flip
  const highlightFirst = isFlipped
    ? highlightHalf === 'right' || highlightHalf === 'both'
    : highlightHalf === 'left' || highlightHalf === 'both';
  const highlightSecond = isFlipped
    ? highlightHalf === 'left' || highlightHalf === 'both'
    : highlightHalf === 'right' || highlightHalf === 'both';

  // Base dimensions
  let widthClass = 'w-14';
  let heightClass = 'h-28';
  let iconSize = 22;

  if (size === 'sm') {
    if (orientation === 'vertical' || orientation === 'perpendicular') {
      widthClass = 'w-10';
      heightClass = 'h-20';
      iconSize = 16;
    } else {
      widthClass = 'w-20';
      heightClass = 'h-10';
      iconSize = 16;
    }
  } else if (size === 'lg') {
    if (orientation === 'vertical' || orientation === 'perpendicular') {
      widthClass = 'w-16';
      heightClass = 'h-32';
      iconSize = 26;
    } else {
      widthClass = 'w-32';
      heightClass = 'h-16';
      iconSize = 26;
    }
  } else {
    // md
    if (orientation === 'vertical') {
      widthClass = 'w-14';
      heightClass = 'h-28';
      iconSize = 22;
    } else if (orientation === 'perpendicular') {
      widthClass = 'w-12';
      heightClass = 'h-24';
      iconSize = 19;
    } else {
      widthClass = 'w-24';
      heightClass = 'h-12';
      iconSize = 19;
    }
  }

  // State-specific styling
  let stateClasses = 'bg-white shadow-sm border border-[#DBEAFE]';
  let transformClasses = 'transition-all duration-200';

  if (state === 'playable') {
    stateClasses =
      'bg-white shadow-[0_8px_18px_-2px_rgba(37,99,235,0.25)] border-2 border-[#2563EB]/80 cursor-pointer';
    transformClasses += ' -translate-y-2 hover:-translate-y-3 hover:scale-[1.02]';
  } else if (state === 'selected') {
    stateClasses =
      'bg-white shadow-[0_14px_28px_-4px_rgba(37,99,235,0.4)] border-[3px] border-[#2563EB] cursor-pointer ring-4 ring-[#2563EB]/20';
    transformClasses += ' -translate-y-3.5 scale-105';
  } else if (state === 'disabled') {
    stateClasses = 'bg-[#F8FAFC] shadow-none border border-slate-200 opacity-40 cursor-not-allowed';
    transformClasses += ' grayscale-[30%]';
  } else if (state === 'correct') {
    stateClasses =
      'bg-[#CFFAFE] shadow-[0_8px_20px_rgba(34,211,238,0.35)] border-2 border-[#22D3EE]';
    transformClasses += ' scale-105';
  } else if (state === 'wrong') {
    stateClasses =
      'bg-rose-50 shadow-[0_8px_20px_rgba(239,68,68,0.35)] border-2 border-rose-500 animate-shake';
  } else if (state === 'chain') {
    stateClasses = 'bg-white shadow-md border border-[#DBEAFE]/80';
  }

  const isVertical = orientation === 'vertical' || orientation === 'perpendicular';
  const isChainTile = state === 'chain';

  return (
    <div
      onClick={state !== 'disabled' ? onClick : undefined}
      style={{
  rotate: isChainTile
    ? '0deg'
    : `calc(${tilt}deg + var(--tile-pointer-tilt, 0deg))`,
  translate: isChainTile
    ? '0px 0px'
    : `${offsetX}px calc(${offsetY + (state === 'disabled' ? 5 : 0)}px + var(--tile-pointer-y, 0px))`,
  scale: isChainTile ? '1' : 'var(--tile-press-scale, 1)',
}}
      onPointerMove={event => {
        if (state !== 'playable' || event.pointerType !== 'mouse') return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const tiltToPointer = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2.4;
        const lift = ((event.clientY - bounds.top) / bounds.height - 0.5) * -2;
        event.currentTarget.style.setProperty('--tile-pointer-tilt', `${tiltToPointer}deg`);
        event.currentTarget.style.setProperty('--tile-pointer-y', `${lift}px`);
      }}
      onPointerLeave={event => {
        event.currentTarget.style.removeProperty('--tile-pointer-tilt');
        event.currentTarget.style.removeProperty('--tile-pointer-y');
        event.currentTarget.style.removeProperty('--tile-press-scale');
      }}
      onPointerDown={event => {
        if (state === 'playable') {
          event.currentTarget.style.setProperty('--tile-press-scale', '0.94');
        }
      }}
      onPointerUp={event => event.currentTarget.style.removeProperty('--tile-press-scale')}
      onPointerCancel={event => event.currentTarget.style.removeProperty('--tile-press-scale')}
        className={`domino-tile relative select-none flex-shrink-0 ${widthClass} ${heightClass} ${stateClasses} ${transformClasses} ${state === 'playable' ? 'tile-playable tile-playable-breathe' : ''} ${state === 'selected' ? 'tile-selected' : ''} ${
        isVertical ? 'flex flex-col' : 'flex flex-row'
      } items-center justify-between p-1.5 ${className}`}
      role={onClick && state !== 'disabled' ? 'button' : undefined}
      tabIndex={onClick && state !== 'disabled' ? 0 : undefined}
      onKeyDown={e => {
        if ((e.key === 'Enter' || e.key === ' ') && onClick && state !== 'disabled') {
          e.preventDefault();
          onClick();
        }
      }}
    >
      {/* Floating match badge if playable/selected */}
      {matchBadgeText && (state === 'playable' || state === 'selected') && (
        <div className="absolute -top-3 inset-x-0 mx-auto w-max px-2 py-0.5 rounded-full bg-[#2563EB] text-white text-[10px] font-extrabold shadow-sm flex items-center gap-0.5 z-20 pointer-events-none">
          <span>{matchBadgeText}</span>
        </div>
      )}

      {/* Half 1 */}
      <div
        className={`flex-1 w-full h-full rounded-xl flex items-center justify-center transition-colors ${
          highlightFirst
            ? 'bg-[#FACC15]/35 shadow-inner'
            : state === 'playable'
            ? 'bg-[#EFF6FF]'
            : 'bg-[#F8FAFC]'
        }`}
      >
        <DominoSymbolIcon symbol={sym1} size={iconSize} highlighted={highlightFirst} />
      </div>

      {/* Recessed Divider Bar with Center Pin Accent */}
      {isVertical ? (
        <div className="w-full py-0.5 flex items-center justify-center">
          <div className="w-full h-0.5 bg-[#CBD5E1] rounded-full relative">
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-slate-400 border border-white" />
          </div>
        </div>
      ) : (
        <div className="h-full px-0.5 flex items-center justify-center">
          <div className="h-full w-0.5 bg-[#CBD5E1] rounded-full relative">
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-slate-400 border border-white" />
          </div>
        </div>
      )}

      {/* Half 2 */}
      <div
        className={`flex-1 w-full h-full rounded-xl flex items-center justify-center transition-colors ${
          highlightSecond
            ? 'bg-[#FACC15]/35 shadow-inner'
            : state === 'playable'
            ? 'bg-[#EFF6FF]'
            : 'bg-[#F8FAFC]'
        }`}
      >
        <DominoSymbolIcon symbol={sym2} size={iconSize} highlighted={highlightSecond} />
      </div>
    </div>
  );
};
