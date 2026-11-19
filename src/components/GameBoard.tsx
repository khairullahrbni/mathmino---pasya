import React, { useEffect, useRef, useState } from 'react';
import {
  ActiveQuestionContext,
  DominoSymbol,
  MoveOption,
  PlacedTile,
  Player,
  TileData,
  TimerDuration,
} from '../types';
import { ScoreBoard } from './ScoreBoard';
import { PlayerHand } from './PlayerHand';
import { DeckPile } from './DeckPile';
import { QuestionModal } from './QuestionModal';
import { TutorialOverlay } from './TutorialOverlay';
import { DominoTile } from './DominoTile';
import { CircularTimer } from './CircularTimer';
import { PlayerAvatar, PLAYER_COLORS } from './PlayerAvatar';
import { GameTable, GameTableSeatPosition } from './GameTable';

interface GameBoardProps {
  players: Player[];
  currentPlayerIndex: number;
  currentPlayer: Player;
  chain: PlacedTile[];
  leftEndSymbol: DominoSymbol;
  rightEndSymbol: DominoSymbol;
  drawPile: TileData[];
  selectedTile: TileData | null;
  selectedMoves: MoveOption[];
  hasPlayableTile: boolean;
  playableMovesMap: Map<string, MoveOption[]>;
  activeQuestion: ActiveQuestionContext | null;
  questionError: string;
  answerResult: {
    isCorrect: boolean;
    timeout: boolean;
    explanation: string;
    selectedIndex: number | null;
  } | null;
  timerDuration: TimerDuration;
  lastScoredPlayerId: number | null;
  combo: { playerId: number; count: number } | null;
  showCoachMarks: boolean;
  avatarChoices: number[];
  onSelectTile: (tile: TileData) => void;
  onSelectChainEnd: (end: 'left' | 'right') => void;
  onSubmitAnswer: (index: number, elapsedSeconds: number) => void;
  onTimeout: (elapsedSeconds: number) => void;
  onDraw: () => void;
  onSkip: () => void;
  onOpenTutorial: () => void;
  onCloseCoachMarks: () => void;
  onExitGame: () => void;
}

interface PlayerSeatProps {
  player: Player;
  index: number;
  active: boolean;
  character: number;
  timerDuration: number;
  isTiming: boolean;
  reaction: 'thinking' | 'happy' | 'sad' | 'timeout' | null;
  showScore: boolean;
  position: GameTableSeatPosition;
}

const PlayerSeat: React.FC<PlayerSeatProps> = ({
  player,
  index,
  active,
  character,
  timerDuration,
  isTiming,
  reaction,
  showScore,
  position,
}) => (
  <div className={`game-seat game-seat--${position}${active ? ' is-active' : ''}${reaction ? ` is-${reaction}` : ''}`}>
    <div className="game-seat-avatar-wrap" style={{ '--seat-color': PLAYER_COLORS[index % PLAYER_COLORS.length] } as React.CSSProperties}>
      {active && isTiming ? (
        <svg className="game-seat-timer-arc" viewBox="0 0 64 64" aria-hidden="true" style={{ '--seat-timer-duration': `${timerDuration}s` } as React.CSSProperties}>
          <circle cx="32" cy="32" r="29" pathLength="100" />
        </svg>
      ) : null}
      <PlayerAvatar playerIndex={index} character={character} size={40} className="game-seat-avatar" />
      {reaction === 'timeout' ? <span className="game-seat-reaction">⏱</span> : null}
      {showScore ? <span className="game-seat-score-pop">+10</span> : null}
    </div>
    <div className="game-seat-info">
      <span className="game-seat-name">{player.name}</span>
      <span className="game-seat-score">{player.score}</span>
    </div>
    <span className="game-seat-tile-count" title={`${player.hand.length} kartu`}>
      {player.hand.length}
    </span>
    {!active ? (
      <span className="game-seat-hand-fan" aria-hidden="true">
        {Array.from({ length: Math.min(5, Math.max(1, player.hand.length)) }).map((_, tileIndex) => (
          <i key={tileIndex} style={{ '--fan-index': tileIndex } as React.CSSProperties} />
        ))}
      </span>
    ) : null}
  </div>
);

export const GameBoard: React.FC<GameBoardProps> = ({
  players,
  currentPlayerIndex,
  currentPlayer,
  chain,
  leftEndSymbol,
  rightEndSymbol,
  drawPile,
  selectedTile,
  selectedMoves,
  hasPlayableTile,
  playableMovesMap,
  activeQuestion,
  questionError,
  answerResult,
  timerDuration,
  lastScoredPlayerId,
  combo,
  showCoachMarks,
  avatarChoices,
  onSelectTile,
  onSelectChainEnd,
  onSubmitAnswer,
  onTimeout,
  onDraw,
  onSkip,
  onOpenTutorial,
  onCloseCoachMarks,
  onExitGame,
}) => {
  const previousPlayerIndex = useRef(currentPlayerIndex);
  const bannerTimeout = useRef<number | null>(null);
  const [turnBannerPlayer, setTurnBannerPlayer] = useState<Player | null>(null);
  const reaction: PlayerSeatProps['reaction'] = answerResult
    ? answerResult.timeout
      ? 'timeout'
      : answerResult.isCorrect
      ? 'happy'
      : 'sad'
    : activeQuestion
    ? 'thinking'
    : null;

  useEffect(() => {
    if (previousPlayerIndex.current === currentPlayerIndex) return;
    previousPlayerIndex.current = currentPlayerIndex;
    setTurnBannerPlayer(currentPlayer);
    if (bannerTimeout.current !== null) window.clearTimeout(bannerTimeout.current);
    bannerTimeout.current = window.setTimeout(() => setTurnBannerPlayer(null), 850);
  }, [currentPlayerIndex, currentPlayer]);

  useEffect(() => () => {
    if (bannerTimeout.current !== null) window.clearTimeout(bannerTimeout.current);
  }, []);

  const tablePlayers = players.map((player, index) => ({
    ...player,
    handCount: player.hand.length,
    avatarIndex: avatarChoices[index] ?? index,
  }));

  const renderSeat = (player: typeof tablePlayers[number], index: number, position: GameTableSeatPosition, active: boolean) => {
    const seatReaction = active ? reaction : null;
    return (
      <PlayerSeat
        key={player.id}
        player={player}
        index={index}
        active={active}
        character={player.avatarIndex}
        timerDuration={timerDuration}
        isTiming={Boolean(active && activeQuestion && !answerResult)}
        reaction={seatReaction}
        showScore={player.id === lastScoredPlayerId}
        position={position}
      />
    );
  };

  return (
    <div className="blue-screen game-layout relative z-10 pointer-events-none select-none animate-fade-in">
      {chain[0] ? (
        <div className="board-transition-tile" style={{ viewTransitionName: 'mathmino-deal-tile' } as React.CSSProperties}>
          <DominoTile tile={chain[0].tile} orientation="horizontal" state="chain" size="sm" />
        </div>
      ) : null}

      <ScoreBoard
        remainingCount={drawPile.length}
        timer={activeQuestion ? (
          <CircularTimer
            durationSeconds={timerDuration}
            onTimeout={onTimeout}
            isPaused={answerResult !== null}
          />
        ) : null}
        onOpenTutorial={onOpenTutorial}
        onExitGame={onExitGame}
      />

      <GameTable
        players={tablePlayers}
        bottomPlayerId={currentPlayer.id}
        activePlayerId={currentPlayer.id}
        chain={chain}
        leftEndSymbol={leftEndSymbol}
        rightEndSymbol={rightEndSymbol}
        selectedTile={selectedTile}
        selectedMoves={selectedMoves}
        onSelectEnd={onSelectChainEnd}
        renderSeat={renderSeat}
        boardDetails={<span>Giliran <strong>{currentPlayer.name}</strong></span>}
        controls={(
          <DeckPile
            remainingCount={drawPile.length}
            hasPlayableTile={hasPlayableTile}
            onDraw={onDraw}
            onSkip={onSkip}
          />
        )}
      />

      {turnBannerPlayer ? (
        <div className="game-turn-banner" role="status">
          <PlayerAvatar
            playerIndex={turnBannerPlayer.id - 1}
            character={avatarChoices[turnBannerPlayer.id - 1] ?? turnBannerPlayer.id - 1}
            size={34}
          />
          <span>Giliran <strong>{turnBannerPlayer.name}</strong></span>
        </div>
      ) : null}

      <div className="game-hand-dock">
        <PlayerHand
          hand={currentPlayer.hand}
          leftEndSymbol={leftEndSymbol}
          rightEndSymbol={rightEndSymbol}
          selectedTile={selectedTile}
          selectedMoves={selectedMoves}
          onSelectTile={onSelectTile}
          onSelectChainEnd={onSelectChainEnd}
          playableMovesMap={playableMovesMap}
        />
      </div>

      {questionError ? (
        <div className="solo-question-error" role="alert">{questionError}</div>
      ) : null}

      {activeQuestion ? (
        <QuestionModal
          context={activeQuestion}
          answerResult={answerResult}
          comboCount={combo?.playerId === currentPlayer.id ? combo.count : 0}
          onSubmitAnswer={onSubmitAnswer}
        />
      ) : null}

      {showCoachMarks ? <TutorialOverlay onClose={onCloseCoachMarks} /> : null}
    </div>
  );
};
