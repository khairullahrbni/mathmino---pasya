import React from 'react';
import { DominoSymbol, MoveOption, PlacedTile, TileData } from '../types';
import { DominoChain } from './DominoChain';

export type GameTableSeatPosition = 'top' | 'left' | 'right' | 'bottom';

export interface GameTablePlayer {
  id: number;
  name: string;
  score: number;
  handCount: number;
  avatarIndex: number;
}

interface GameTableProps<T extends GameTablePlayer> {
  players: T[];
  bottomPlayerId: number;
  activePlayerId: number;
  chain: PlacedTile[];
  leftEndSymbol: DominoSymbol;
  rightEndSymbol: DominoSymbol;
  selectedTile: TileData | null;
  selectedMoves: MoveOption[];
  onSelectEnd: (end: 'left' | 'right') => void;
  renderSeat: (player: T, index: number, position: GameTableSeatPosition, active: boolean) => React.ReactNode;
  boardDetails?: React.ReactNode;
  controls?: React.ReactNode;
  className?: string;
  /** "multiplayer" opts the chain into scrollable, marker-safe layout. */
  variant?: 'solo' | 'multiplayer';
}

export function GameTable<T extends GameTablePlayer>({
  players,
  bottomPlayerId,
  activePlayerId,
  chain,
  leftEndSymbol,
  rightEndSymbol,
  selectedTile,
  selectedMoves,
  onSelectEnd,
  renderSeat,
  boardDetails,
  controls,
  className = '',
  variant = 'solo',
}: GameTableProps<T>) {
  const topPlayerPositions: GameTableSeatPosition[] = players.length >= 4
    ? ['top', 'left', 'right']
    : players.length === 3
    ? ['top', 'left']
    : ['top'];
  const opponentPositions = [...topPlayerPositions];

  return (
    <div className={`game-board-area master-game-board-area${className ? ` ${className}` : ''}`}>
      <div className={`game-table-stage master-game-table-stage has-players-${players.length}${players.length >= 3 ? ' has-side-seats' : ''}`}>
        {players.map((player, index) => {
          const isBottomPlayer = player.id === bottomPlayerId;
          const position = isBottomPlayer ? 'bottom' : opponentPositions.shift() ?? 'top';
          const active = player.id === activePlayerId;
          return (
            <React.Fragment key={player.id}>
              {renderSeat(player, index, position, active)}
            </React.Fragment>
          );
        })}
        <div className="master-game-oval">
          {boardDetails ? <div className="master-game-board-details">{boardDetails}</div> : null}
          <div className="master-game-chain-viewport">
            <DominoChain
              chain={chain}
              leftEndSymbol={leftEndSymbol}
              rightEndSymbol={rightEndSymbol}
              selectedTile={selectedTile}
              selectedMoves={selectedMoves}
              onSelectEnd={onSelectEnd}
              variant={variant}
            />
          </div>
        </div>
      </div>
      {controls ? <div className="master-game-controls">{controls}</div> : null}
    </div>
  );
}
