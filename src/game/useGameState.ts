import { useState, useEffect, useCallback, useRef } from 'react';
import {
  ActiveQuestionContext,
  Difficulty,
  DominoSymbol,
  GameStatus,
  MoveOption,
  PlacedTile,
  Player,
  SetupTopic,
  TileData,
  TimerDuration,
  Topic,
} from '../types';
import {
  dealGame,
  generate28Tiles,
  getPlayableMoves,
  getPlayableTiles,
  placeTileOnChain,
  shuffleOptions,
} from './engine';
import { ApiError, getNextSoloQuestion } from './economyApi';
import {
  ANSWER_FEEDBACK_MS,
  LAST_SCORED_INDICATOR_MS,
  TIMEOUT_FEEDBACK_MS,
  createFeedbackTimerManager,
} from './feedbackTimers';
import type { FeedbackTimerManager } from './feedbackTimers';
import { playGameSound } from '../components/props/audioSystem';

export const DEFAULT_AVATARS = [
  { name: 'Pemain 1', color: 'var(--player-1)', icon: 'P1' },
  { name: 'Pemain 2', color: 'var(--player-2)', icon: 'P2' },
  { name: 'Pemain 3', color: 'var(--player-3)', icon: 'P3' },
  { name: 'Pemain 4', color: 'var(--player-4)', icon: 'P4' },
];

function selectWinner(players: Player[]) {
  return players.reduce((best, player) => (
    player.hand.length < best.hand.length
    || (player.hand.length === best.hand.length && player.score > best.score)
      ? player
      : best
  ));
}

export function useGameState() {
  const [status, setStatus] = useState<GameStatus>('home');

  // Setup options
  const [playerCount, setPlayerCount] = useState<2 | 3 | 4>(4);
  const [playerNames, setPlayerNames] = useState<string[]>([
    'Budi Santoso',
    'Aisyah Putri',
    'Fajar Pratama',
    'Dewi Lestari',
  ]);
  const [selectedTopic, setSelectedTopic] = useState<SetupTopic>('Campuran');
  const [selectedDifficulty, setSelectedDifficulty] = useState<Difficulty>('Sedang');
  const [timerDuration, setTimerDuration] = useState<TimerDuration>(60);

  // Active game state
  const [players, setPlayers] = useState<Player[]>([]);
  const [currentPlayerIndex, setCurrentPlayerIndex] = useState(0);
  const [chain, setChain] = useState<PlacedTile[]>([]);
  const [leftEndSymbol, setLeftEndSymbol] = useState<DominoSymbol>('▲');
  const [rightEndSymbol, setRightEndSymbol] = useState<DominoSymbol>('▲');
  const [drawPile, setDrawPile] = useState<TileData[]>([]);
  const [passCount, setPassCount] = useState(0);

  // Interactivity state
  const [selectedTile, setSelectedTile] = useState<TileData | null>(null);
  const [selectedMoves, setSelectedMoves] = useState<MoveOption[]>([]);
  const [activeQuestion, setActiveQuestion] = useState<ActiveQuestionContext | null>(null);
  const [questionError, setQuestionError] = useState('');
  const soloQuestionSessionIdRef = useRef<string | null>(null);
  const questionRequestPendingRef = useRef(false);
  const [answerResult, setAnswerResult] = useState<{
    isCorrect: boolean;
    timeout: boolean;
    explanation: string;
    selectedIndex: number | null;
  } | null>(null);
  const answerResolvedRef = useRef(false);

  const feedbackTimersRef = useRef<FeedbackTimerManager | null>(null);
  const feedbackTimers = feedbackTimersRef.current ?? createFeedbackTimerManager();
  feedbackTimersRef.current = feedbackTimers;
  const advanceTurnRef = useRef<(isSkip?: boolean) => void>(() => {});

  const [lastScoredPlayerId, setLastScoredPlayerId] = useState<number | null>(null);
  const [isBlocked, setIsBlocked] = useState(false);
  const [questionExhausted, setQuestionExhausted] = useState(false);
  const [winnerId, setWinnerId] = useState<number | null>(null);

  const cancelPendingFeedback = useCallback(() => {
    feedbackTimers.cancelAll();
    answerResolvedRef.current = false;
    questionRequestPendingRef.current = false;
    soloQuestionSessionIdRef.current = null;
    setLastScoredPlayerId(null);
  }, [feedbackTimers]);

  useEffect(() => () => {
    feedbackTimers.cancelAll();
  }, [feedbackTimers]);

  // Coach-mark tour state
  const [showCoachMarks, setShowCoachMarks] = useState(false);
  const [coachMarkStep, setCoachMarkStep] = useState(0);

  // Setup tour state
  const [showSetupTour, setShowSetupTour] = useState(false);
  const [setupTourStep, setSetupTourStep] = useState(0);

  // Check localStorage for first time tutorial
  useEffect(() => {
    try {
      const seen = localStorage.getItem('mathmino_tutorial_seen');
      if (!seen) {
        // Will show coach mark automatically on first game
      }
    } catch {
      // Ignore localStorage errors
    }
  }, []);

  const markTutorialSeen = useCallback(() => {
    try {
      localStorage.setItem('mathmino_tutorial_seen', 'true');
    } catch {
      // Ignore
    }
  }, []);

  // Initialize a new game
  const startGame = useCallback((questionSessionId: string) => {
    feedbackTimers.beginSession();
    soloQuestionSessionIdRef.current = questionSessionId;
    questionRequestPendingRef.current = false;
    setQuestionError('');
    answerResolvedRef.current = false;
    const allTiles = generate28Tiles(selectedTopic, selectedDifficulty);
    const deal = dealGame(allTiles, playerCount);

    const initialPlayers: Player[] = [];
    for (let i = 0; i < playerCount; i++) {
      const avatar = DEFAULT_AVATARS[i];
      const name = playerNames[i]?.trim() || `Pemain ${i + 1}`;
      initialPlayers.push({
        id: i + 1,
        name,
        avatarColor: avatar.color,
        avatarIcon: `P${i + 1}`,
        hand: deal.playerHands[i],
        score: 0,
        stats: {
          correct: 0,
          wrong: 0,
          timeouts: 0,
          totalTimeSeconds: 0,
          perTopic: {
            Geometri: { correct: 0, total: 0 },
            Bilangan: { correct: 0, total: 0 },
            Statistika: { correct: 0, total: 0 },
          },
        },
      });
    }

    setPlayers(initialPlayers);
    setCurrentPlayerIndex(0);
    setChain([deal.startingTile]);
    setLeftEndSymbol(deal.leftEndSymbol);
    setRightEndSymbol(deal.rightEndSymbol);
    setDrawPile(deal.drawPile);
    setPassCount(0);
    setSelectedTile(null);
    setSelectedMoves([]);
    setActiveQuestion(null);
    setAnswerResult(null);
    setLastScoredPlayerId(null);
    setIsBlocked(false);
    setQuestionExhausted(false);
    setWinnerId(null);

    // Check if tutorial was already seen
    let isFirstTime = false;
    try {
      isFirstTime = localStorage.getItem('mathmino_tutorial_seen') !== 'true';
    } catch {
      isFirstTime = false;
    }

    if (isFirstTime) {
      setShowCoachMarks(true);
      setCoachMarkStep(0);
    } else {
      setShowCoachMarks(false);
    }

    // Begin with handoff or direct play for Player 1
    // Player 1 starts immediately
    setStatus('playing');
  }, [feedbackTimers, playerCount, playerNames, selectedDifficulty, selectedTopic]);

  // Current active player object
  const currentPlayer = players[currentPlayerIndex] || null;

  const finishGameForExhaustedQuestions = useCallback(() => {
    if (players.length === 0) return;
    playGameSound('gameOver');
    setSelectedTile(null);
    setSelectedMoves([]);
    setActiveQuestion(null);
    setAnswerResult(null);
    setQuestionError('');
    setQuestionExhausted(true);

    // Reuse the blocked-game ranking rule: fewest cards, then higher score.
    const bestPlayer = selectWinner(players);
    setPlayers(prev =>
      prev.map(player =>
        player.id === bestPlayer.id ? { ...player, score: player.score + 20 } : player
      )
    );
    setWinnerId(bestPlayer.id);
    setStatus('game_over');
  }, [players]);

  // List of playable tiles for current player
  const playableList = currentPlayer
    ? getPlayableTiles(currentPlayer.hand, leftEndSymbol, rightEndSymbol)
    : [];

  const hasPlayableTile = playableList.length > 0;

  // Trigger question modal for a chosen move
  const triggerQuestion = useCallback((tile: TileData, move: MoveOption) => {
    const sessionId = soloQuestionSessionIdRef.current;
    const sessionToken = feedbackTimers.getSessionToken();
    const playerId = currentPlayer?.id;
    if (!feedbackTimers.isCurrent(sessionToken)) return;
    if (questionRequestPendingRef.current) return;
    if (!sessionId || !playerId) {
      setQuestionError('Riwayat soal belum tersambung ke server. Mulai ulang pertandingan untuk melanjutkan.');
      return;
    }

    const isSessionCurrent = () => (
      feedbackTimers.isCurrent(sessionToken) && soloQuestionSessionIdRef.current === sessionId
    );

    questionRequestPendingRef.current = true;
    setQuestionError('');
    void getNextSoloQuestion(sessionId, String(playerId))
      .then(({ question }) => {
        if (!isSessionCurrent()) return;
        answerResolvedRef.current = false;
        const { shuffled, newCorrectIndex } = shuffleOptions(
          question.options,
          question.answerIndex,
        );
        const matchedSymbol = move.tileHalf === 'left' ? tile.leftSymbol : tile.rightSymbol;

        setActiveQuestion({
          tile,
          question,
          end: move.end,
          matchedHalf: move.tileHalf,
          matchedSymbol,
          shuffledOptions: shuffled,
          correctShuffledIndex: newCorrectIndex,
        });
        setAnswerResult(null);
        setStatus('question');
      })
      .catch(error => {
        if (!isSessionCurrent()) return;
        if (error instanceof ApiError && error.code === 'QUESTION_POOL_EXHAUSTED') {
          finishGameForExhaustedQuestions();
          return;
        }
        setQuestionError(error instanceof Error ? error.message : 'Soal berikutnya gagal dimuat dari server.');
      })
      .finally(() => {
        if (isSessionCurrent()) questionRequestPendingRef.current = false;
      });
  }, [currentPlayer, feedbackTimers, finishGameForExhaustedQuestions]);

  // Handle tile selection in hand
  const handleSelectTile = useCallback(
    (tile: TileData) => {
      if (status !== 'playing') return;

      const moves = getPlayableMoves(tile, leftEndSymbol, rightEndSymbol);
      if (moves.length === 0) return; // Cannot select unplayable tiles

      setSelectedTile(tile);
      setSelectedMoves(moves);

      // If tile matches only one end, or is double matching the same symbol on both ends,
      // or unambiguous:
      if (moves.length === 1) {
        triggerQuestion(tile, moves[0]);
      }
      // If it matches both ends (different ends), let player tap the end they want!
    },
    [leftEndSymbol, rightEndSymbol, status, triggerQuestion]
  );

  // If user selected a tile that matches both ends, and clicks an open chain end
  const handleSelectChainEnd = useCallback(
    (end: 'left' | 'right') => {
      if (!selectedTile || status !== 'playing') return;
      const matchingMove = selectedMoves.find(m => m.end === end);
      if (matchingMove) {
        triggerQuestion(selectedTile, matchingMove);
      }
    },
    [selectedMoves, selectedTile, status, triggerQuestion]
  );

  // Answering the question
  const submitAnswer = useCallback(
    (optionIndex: number, elapsedSeconds: number) => {
      const sessionToken = feedbackTimers.getSessionToken();
      if (!feedbackTimers.isCurrent(sessionToken)
        || !activeQuestion || !currentPlayer || answerResult !== null || answerResolvedRef.current) return;
      answerResolvedRef.current = true;

      const isCorrect = optionIndex === activeQuestion.correctShuffledIndex;
      playGameSound(isCorrect ? 'correct' : 'wrong');
      const explanation = activeQuestion.question.explanation;
      const qTopic = activeQuestion.question.topic as Topic;

      setAnswerResult({
        isCorrect,
        timeout: false,
        explanation,
        selectedIndex: optionIndex,
      });

      // Update player stats
      setPlayers(prevPlayers =>
        prevPlayers.map(p => {
          if (p.id !== currentPlayer.id) return p;

          const newStats = { ...p.stats };
          newStats.totalTimeSeconds += elapsedSeconds;

          const topicStats = newStats.perTopic[qTopic] || { correct: 0, total: 0 };
          topicStats.total += 1;

          if (isCorrect) {
            newStats.correct += 1;
            topicStats.correct += 1;
          } else {
            newStats.wrong += 1;
          }

          newStats.perTopic[qTopic] = topicStats;

          return {
            ...p,
            score: isCorrect ? p.score + 10 : p.score,
            stats: newStats,
          };
        })
      );

      if (isCorrect) {
        setLastScoredPlayerId(currentPlayer.id);
        feedbackTimers.schedule('last-scored', sessionToken, LAST_SCORED_INDICATOR_MS, () => {
          setLastScoredPlayerId(null);
        });
      }

      // Allow viewing feedback then execute state transition
      feedbackTimers.schedule('turn-transition', sessionToken, ANSWER_FEEDBACK_MS, () => {
        if (isCorrect) {
          // Snap tile onto chain
          const { newChain, newLeftSymbol, newRightSymbol } = placeTileOnChain(
            chain,
            activeQuestion.tile,
            activeQuestion.end,
            activeQuestion.matchedHalf,
            leftEndSymbol,
            rightEndSymbol
          );

          setChain(newChain);
          setLeftEndSymbol(newLeftSymbol);
          setRightEndSymbol(newRightSymbol);

          // Remove tile from player's hand
          const newHand = currentPlayer.hand.filter(t => t.id !== activeQuestion.tile.id);

          setPlayers(prev =>
            prev.map(p => (p.id === currentPlayer.id ? { ...p, hand: newHand } : p))
          );

          // Reset selection
          setSelectedTile(null);
          setSelectedMoves([]);
          setActiveQuestion(null);
          setAnswerResult(null);
          setPassCount(0); // Reset consecutive passes

          // Check Win Condition: hand is empty!
          if (newHand.length === 0) {
            playGameSound('levelComplete');
            // Player won! Award +20 winner bonus
            setPlayers(prev =>
              prev.map(p =>
                p.id === currentPlayer.id ? { ...p, score: p.score + 20 } : p
              )
            );
            setWinnerId(currentPlayer.id);
            setStatus('game_over');
            return;
          }

          playGameSound('snap');
          // Advance turn with handoff
          advanceTurnRef.current(false);
        } else {
          // Wrong answer: tile stays in hand, no points, turn passes
          setSelectedTile(null);
          setSelectedMoves([]);
          setActiveQuestion(null);
          setAnswerResult(null);

          advanceTurnRef.current(false);
        }
      });
    },
    [activeQuestion, currentPlayer, answerResult, chain, feedbackTimers, leftEndSymbol, rightEndSymbol]
  );

  // Handle timeout
  const handleTimeout = useCallback(
    (elapsedSeconds: number) => {
      const sessionToken = feedbackTimers.getSessionToken();
      if (!feedbackTimers.isCurrent(sessionToken)
        || !activeQuestion || !currentPlayer || answerResult !== null || answerResolvedRef.current) return;
      answerResolvedRef.current = true;
      playGameSound('wrong');

      const qTopic = activeQuestion.question.topic as Topic;

      setAnswerResult({
        isCorrect: false,
        timeout: true,
        explanation: activeQuestion.question.explanation,
        selectedIndex: null,
      });

      setPlayers(prevPlayers =>
        prevPlayers.map(p => {
          if (p.id !== currentPlayer.id) return p;
          const newStats = { ...p.stats };
          newStats.timeouts += 1;
          newStats.wrong += 1;
          newStats.totalTimeSeconds += elapsedSeconds;

          const topicStats = newStats.perTopic[qTopic] || { correct: 0, total: 0 };
          topicStats.total += 1;
          newStats.perTopic[qTopic] = topicStats;

          return { ...p, stats: newStats };
        })
      );

      feedbackTimers.schedule('turn-transition', sessionToken, TIMEOUT_FEEDBACK_MS, () => {
        setSelectedTile(null);
        setSelectedMoves([]);
        setActiveQuestion(null);
        setAnswerResult(null);
        advanceTurnRef.current(false);
      });
    },
    [activeQuestion, currentPlayer, answerResult, feedbackTimers]
  );

  // Advance turn to next player
  const advanceTurn = useCallback(
    (isSkip: boolean = false) => {
      setSelectedTile(null);
      setSelectedMoves([]);

      const nextPass = isSkip ? passCount + 1 : 0;
      setPassCount(nextPass);

      // Check if BLOCKED: all players passed consecutively!
      if (nextPass >= players.length) {
        playGameSound('gameOver');
        setIsBlocked(true);

        // Winner = player with fewest remaining tiles; ties broken by higher score
        const bestPlayer = selectWinner(players);

        // Award winner bonus +20
        setPlayers(prev =>
          prev.map(p =>
            p.id === bestPlayer.id ? { ...p, score: p.score + 20 } : p
          )
        );
        setWinnerId(bestPlayer.id);
        setStatus('game_over');
        return;
      }

      // Next player index
      const nextIndex = (currentPlayerIndex + 1) % players.length;
      setCurrentPlayerIndex(nextIndex);
      setStatus('handoff');
    },
    [currentPlayerIndex, passCount, players]
  );

  useEffect(() => {
    advanceTurnRef.current = advanceTurn;
  }, [advanceTurn]);

  // Draw tile from deck
  const drawTile = useCallback(() => {
    if (status !== 'playing' || !currentPlayer) return;
    if (hasPlayableTile) return; // Prompt rule: tap to draw only when player has no playable tile
    if (drawPile.length === 0) return;

    const drawn = drawPile[0];
    const remainingPile = drawPile.slice(1);

    const updatedHand = [...currentPlayer.hand, drawn];
    setDrawPile(remainingPile);

    setPlayers(prev =>
      prev.map(p => (p.id === currentPlayer.id ? { ...p, hand: updatedHand } : p))
    );

    // Check if drawn tile is playable; if so, highlight it automatically
    const playableMoves = getPlayableMoves(drawn, leftEndSymbol, rightEndSymbol);
    if (playableMoves.length > 0) {
      setSelectedTile(drawn);
      setSelectedMoves(playableMoves);
      if (playableMoves.length === 1) {
        triggerQuestion(drawn, playableMoves[0]);
      }
    }
  }, [
    currentPlayer,
    drawPile,
    hasPlayableTile,
    leftEndSymbol,
    rightEndSymbol,
    status,
    triggerQuestion,
  ]);

  // Skip turn (enabled only when player has no playable tile and pile is empty)
  const skipTurn = useCallback(() => {
    if (status !== 'playing') return;
    if (hasPlayableTile) return;
    if (drawPile.length > 0) return;

    advanceTurn(true);
  }, [advanceTurn, drawPile.length, hasPlayableTile, status]);

  // Dismiss handoff screen and show next player's hand
  const readyNextPlayer = useCallback(() => {
    setStatus('playing');
  }, []);

  return {
    status,
    setStatus,
    playerCount,
    setPlayerCount,
    playerNames,
    setPlayerNames,
    selectedTopic,
    setSelectedTopic,
    selectedDifficulty,
    setSelectedDifficulty,
    timerDuration,
    setTimerDuration,

    players,
    currentPlayerIndex,
    currentPlayer,
    chain,
    leftEndSymbol,
    rightEndSymbol,
    drawPile,
    passCount,
    playableList,
    hasPlayableTile,

    selectedTile,
    selectedMoves,
    activeQuestion,
    questionError,
    answerResult,
    lastScoredPlayerId,
    isBlocked,
    questionExhausted,
    winnerId,

    showCoachMarks,
    setShowCoachMarks,
    coachMarkStep,
    setCoachMarkStep,
    markTutorialSeen,

    showSetupTour,
    setShowSetupTour,
    setupTourStep,
    setSetupTourStep,

    startGame,
    handleSelectTile,
    handleSelectChainEnd,
    submitAnswer,
    handleTimeout,
    drawTile,
    skipTurn,
    readyNextPlayer,
    cancelPendingFeedback,
  };
}
