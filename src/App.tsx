import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGameState } from './game/useGameState';
import { HomeScreen } from './components/HomeScreen';
import { SetupScreen } from './components/SetupScreen';
import { GameBoard } from './components/GameBoard';
import { HandoffScreen } from './components/HandoffScreen';
import { ResultScreen } from './components/ResultScreen';
import { TutorialCarousel } from './components/TutorialCarousel';
import { EconomyScreen } from './components/EconomyScreen';
import { AppBackground } from './components/AppBackground';
import { MoveOption } from './types';
import { getPlayableMoves } from './game/engine';
import {
  EconomyProfile,
  EconomyView,
  createTopupOrder,
  equipTheme,
  getEconomyProfile,
  getPaymentConfig,
  getTopupOrders,
  purchaseTheme,
  refreshTopupOrder,
  startSoloQuestionSession,
  PaymentConfig,
  TopupOrder,
} from './game/economyApi';
import { AuthScreen } from './components/AuthScreen';
import { AuthUser, authErrorMessage, getCurrentUser, logout } from './auth/authApi';
import { initializeAudioManager, MusicScene, setMusicScene } from './components/props/audioSystem';
import { MultiplayerScreen } from './components/MultiplayerScreen';

interface AppContentProps {
  authUser: AuthUser;
  economyProfile: EconomyProfile | null;
  economyLoading: boolean;
  economyLoadError: string;
  refreshEconomy: () => Promise<EconomyProfile>;
  paymentConfig: PaymentConfig | null;
  paymentOrders: TopupOrder[];
  paymentLoadError: string;
  initialEconomyView: EconomyView | null;
  refreshPayments: () => Promise<void>;
  onLogout: () => void;
  logoutPending: boolean;
}

function AppContent({
  authUser,
  economyProfile,
  economyLoading,
  economyLoadError,
  refreshEconomy,
  paymentConfig,
  paymentOrders,
  paymentLoadError,
  initialEconomyView,
  refreshPayments,
  onLogout,
  logoutPending,
}: AppContentProps) {
  const {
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
    markTutorialSeen,

    startGame,
    handleSelectTile,
    handleSelectChainEnd,
    submitAnswer,
    handleTimeout,
    drawTile,
    skipTurn,
    readyNextPlayer,
    cancelPendingFeedback,
  } = useGameState();

  const previousStats = useRef(new Map<number, { correct: number; wrong: number }>());
  const comboCounts = useRef(new Map<number, number>());
  const comboTimeout = useRef<number | null>(null);
  const [combo, setCombo] = useState<{ playerId: number; count: number } | null>(null);
  const [avatarChoices, setAvatarChoices] = useState([0, 1, 2, 3]);
  const [economyView, setEconomyView] = useState<EconomyView>('shop');
  const [showEconomy, setShowEconomy] = useState(false);
  const [showMultiplayer, setShowMultiplayer] = useState(false);
  const [economyError, setEconomyError] = useState('');
  const [pendingItem, setPendingItem] = useState<string | null>(null);

  useEffect(() => {
    if (!initialEconomyView) return;
    setEconomyView(initialEconomyView);
    setShowEconomy(true);
  }, [initialEconomyView]);

  useEffect(() => {
    if (!showEconomy || economyView !== 'topup') return;
    const timer = window.setInterval(() => {
      void refreshPayments().catch(error => {
        setEconomyError(error instanceof Error ? error.message : 'Riwayat top up gagal diperbarui.');
      });
    }, 10000);
    return () => window.clearInterval(timer);
  }, [showEconomy, economyView, refreshPayments]);

  useEffect(() => {
    setPlayerNames(previous => [authUser.username, ...previous.slice(1)]);
  }, [authUser.username, setPlayerNames]);

  const changeEconomyScreen = (view: EconomyView) => {
    setEconomyView(view);
    setEconomyError('');
    setShowEconomy(true);
  };

  const leaveGame = () => {
    cancelPendingFeedback();
    setStatus('home');
  };

  const handleCreateTopup = async (packageId: string) => {
    setPendingItem(packageId);
    setEconomyError('');
    try {
      const checkout = await createTopupOrder(packageId);
      await refreshPayments();
      window.location.assign(checkout.checkoutUrl);
    } catch (error) {
      setEconomyError(error instanceof Error ? error.message : 'Pembayaran belum dapat dimulai.');
      setPendingItem(null);
    }
  };

  const handleRefreshTopup = async (orderId: string) => {
    setPendingItem(orderId);
    setEconomyError('');
    try {
      await refreshTopupOrder(orderId);
      await Promise.all([refreshPayments(), refreshEconomy()]);
    } catch (error) {
      setEconomyError(error instanceof Error ? error.message : 'Status pembayaran gagal diperbarui.');
    } finally {
      setPendingItem(null);
    }
  };

  const handlePurchase = async (itemId: string) => {
    setPendingItem(itemId);
    setEconomyError('');
    try {
      await purchaseTheme(itemId);
    } catch (error) {
      setEconomyError(error instanceof Error ? error.message : 'Pembelian gagal.');
      setPendingItem(null);
      throw error;
    }
    try {
      await refreshEconomy();
    } catch (error) {
      setEconomyError(`Pembelian berhasil, tetapi inventaris gagal dimuat ulang. ${error instanceof Error ? error.message : ''}`.trim());
    } finally {
      setPendingItem(null);
    }
  };

  const handleEquip = async (itemId: string) => {
    setPendingItem(itemId);
    setEconomyError('');
    try {
      await equipTheme(itemId);
    } catch (error) {
      setEconomyError(error instanceof Error ? error.message : 'Tema gagal digunakan.');
      setPendingItem(null);
      return;
    }
    try {
      await refreshEconomy();
    } catch (error) {
      setEconomyError(`Tema berhasil digunakan, tetapi inventaris gagal dimuat ulang. ${error instanceof Error ? error.message : ''}`.trim());
    } finally {
      setPendingItem(null);
    }
  };

  useEffect(() => {
    const scene: MusicScene = status === 'home'
      ? 'home'
      : status === 'playing' || status === 'question'
      ? showCoachMarks ? 'menu' : 'game'
      : status === 'handoff'
      ? 'handoff'
      : status === 'game_over'
      ? 'result'
      : 'menu';
    setMusicScene(scene);
  }, [status, showCoachMarks]);

  useEffect(() => {
    let latestCombo: { playerId: number; count: number } | null = null;
    let resetPlayerId: number | null = null;

    players.forEach(player => {
      const previous = previousStats.current.get(player.id) ?? {
        correct: player.stats.correct,
        wrong: player.stats.wrong,
      };
      if (player.stats.correct > previous.correct) {
        const count = (comboCounts.current.get(player.id) ?? 0) + player.stats.correct - previous.correct;
        comboCounts.current.set(player.id, count);
        latestCombo = { playerId: player.id, count };
      }
      if (player.stats.wrong > previous.wrong) {
        comboCounts.current.set(player.id, 0);
        resetPlayerId = player.id;
      }
      previousStats.current.set(player.id, {
        correct: player.stats.correct,
        wrong: player.stats.wrong,
      });
    });

    if (latestCombo) {
      setCombo(latestCombo);
      if (comboTimeout.current !== null) window.clearTimeout(comboTimeout.current);
      comboTimeout.current = window.setTimeout(() => setCombo(null), 2100);
    } else if (resetPlayerId !== null) {
      setCombo(current => current?.playerId === resetPlayerId ? null : current);
    }
  }, [players]);

  useEffect(() => () => {
    if (comboTimeout.current !== null) window.clearTimeout(comboTimeout.current);
  }, []);

  // Compute playable moves map for the current player's hand
  const playableMovesMap = useMemo(() => {
    const map = new Map<string, MoveOption[]>();
    if (!currentPlayer) return map;

    for (const tile of currentPlayer.hand) {
      const moves = getPlayableMoves(tile, leftEndSymbol, rightEndSymbol);
      if (moves.length > 0) {
        map.set(tile.id, moves);
      }
    }
    return map;
  }, [currentPlayer, leftEndSymbol, rightEndSymbol]);

  const startGameWithSharedTile = async () => {
    setEconomyError('');

    let questionSessionId: string;
    try {
      const questionSession = await startSoloQuestionSession(selectedTopic, selectedDifficulty);
      questionSessionId = questionSession.sessionId;
    } catch (error) {
      setEconomyError(error instanceof Error ? error.message : 'Riwayat soal gagal disiapkan di server.');
      return;
    }

    const transitionDocument = document as Document & {
      startViewTransition?: (update: () => void) => unknown;
    };
    if (transitionDocument.startViewTransition) {
      transitionDocument.startViewTransition(() => startGame(questionSessionId));
    } else {
      startGame(questionSessionId);
    }
  };

  if (showEconomy && economyProfile) {
    return (
      <EconomyScreen
        view={economyView}
        profile={economyProfile}
        paymentConfig={paymentConfig}
        paymentOrders={paymentOrders}
        paymentLoadError={paymentLoadError}
        actionError={economyError || economyLoadError}
        pendingItem={pendingItem}
        onChangeView={setEconomyView}
        onBack={() => setShowEconomy(false)}
        onBackToShop={() => setEconomyView('shop')}
        onPurchase={handlePurchase}
        onEquip={handleEquip}
        onCreateTopup={handleCreateTopup}
        onRefreshTopup={handleRefreshTopup}
      />
    );
  }

  if (showEconomy && !economyProfile) {
    return (
      <main className="economy-page blue-screen flex min-h-[100dvh] flex-col items-center justify-center gap-4 px-4 text-center text-white">
        <p>{economyLoading ? 'Memuat dompet dan inventaris...' : economyLoadError || 'Dompet belum tersedia.'}</p>
        {!economyLoading && <button type="button" className="economy-action max-w-xs" onClick={() => void refreshEconomy().catch(error => setEconomyError(error instanceof Error ? error.message : 'Dompet gagal dimuat.'))}>Coba Muat Ulang</button>}
        <button type="button" className="economy-back" onClick={() => setShowEconomy(false)}>Kembali</button>
      </main>
    );
  }

  if (showMultiplayer) {
    return (
      <MultiplayerScreen
        username={authUser.username}
        onBack={() => setShowMultiplayer(false)}
        onWalletRefresh={() => {
          void refreshEconomy().catch(error => {
            setEconomyError(error instanceof Error ? error.message : 'Saldo hadiah gagal dimuat ulang.');
          });
        }}
      />
    );
  }

  // Handle Home Screen navigation
  if (status === 'home') {
    return (
      <HomeScreen
        onPlay={() => setStatus('setup')}
        onMultiplayer={() => setShowMultiplayer(true)}
        onTutorial={() => setStatus('tutorial_carousel')}
        onLogout={onLogout}
        logoutPending={logoutPending}
        username={authUser.username}
        coinBalance={economyProfile?.balance ?? 0}
        onShop={() => changeEconomyScreen('shop')}
        onInventory={() => changeEconomyScreen('inventory')}
      />
    );
  }

  // Handle Setup Screen navigation
  if (status === 'setup') {
    return (
      <>
        {economyError && <p className="auth-home-error" role="alert">{economyError}</p>}
        <SetupScreen
          playerCount={playerCount}
          setPlayerCount={setPlayerCount}
          playerNames={playerNames}
          setPlayerNames={setPlayerNames}
          accountName={authUser.username}
          avatarChoices={avatarChoices}
          setAvatarChoices={setAvatarChoices}
          selectedTopic={selectedTopic}
          setSelectedTopic={setSelectedTopic}
          selectedDifficulty={selectedDifficulty}
          setSelectedDifficulty={setSelectedDifficulty}
          timerDuration={timerDuration}
          setTimerDuration={setTimerDuration}
          onStartGame={startGameWithSharedTile}
          onBack={() => setStatus('home')}
        />
      </>
    );
  }

  // Handle Full-Screen Tutorial Carousel
  if (status === 'tutorial_carousel') {
    return (
      <TutorialCarousel
        onBack={() => setStatus('home')}
        onPlay={() => setStatus('setup')}
      />
    );
  }

  // Handle Hot-Seat Handoff Screen
  if (status === 'handoff' && currentPlayer) {
    return (
      <HandoffScreen
        nextPlayer={currentPlayer}
        combo={combo}
        onReady={readyNextPlayer}
      />
    );
  }

  // Handle Game Over / Result Screen
  if (status === 'game_over') {
    return (
      <ResultScreen
        players={players}
        isBlocked={isBlocked}
        questionExhausted={questionExhausted}
        winnerId={winnerId}
        onPlayAgain={() => void startGameWithSharedTile()}
        onHome={leaveGame}
      />
    );
  }

  // Handle Main Game Board (when status === 'playing' or status === 'question')
  if (currentPlayer) {
    return (
      <GameBoard
        players={players}
        currentPlayerIndex={currentPlayerIndex}
        currentPlayer={currentPlayer}
        chain={chain}
        leftEndSymbol={leftEndSymbol}
        rightEndSymbol={rightEndSymbol}
        drawPile={drawPile}
        selectedTile={selectedTile}
        selectedMoves={selectedMoves}
        hasPlayableTile={hasPlayableTile}
        playableMovesMap={playableMovesMap}
        activeQuestion={activeQuestion}
        questionError={questionError}
        answerResult={answerResult}
        timerDuration={timerDuration}
        lastScoredPlayerId={lastScoredPlayerId}
        combo={combo}
        showCoachMarks={showCoachMarks}
        avatarChoices={avatarChoices}
        onSelectTile={handleSelectTile}
        onSelectChainEnd={handleSelectChainEnd}
        onSubmitAnswer={submitAnswer}
        onTimeout={handleTimeout}
        onDraw={drawTile}
        onSkip={skipTurn}
        onOpenTutorial={() => setShowCoachMarks(true)}
        onCloseCoachMarks={() => {
          setShowCoachMarks(false);
          markTutorialSeen();
        }}
        onExitGame={leaveGame}
      />
    );
  }

  return (
    <HomeScreen
      onPlay={() => setStatus('setup')}
      onMultiplayer={() => setShowMultiplayer(true)}
      onTutorial={() => setStatus('tutorial_carousel')}
      onLogout={onLogout}
      logoutPending={logoutPending}
      username={authUser.username}
      coinBalance={economyProfile?.balance ?? 0}
      onShop={() => changeEconomyScreen('shop')}
      onInventory={() => changeEconomyScreen('inventory')}
    />
  );
}

export default function App() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authPending, setAuthPending] = useState(true);
  const [authMessage, setAuthMessage] = useState('');
  const [logoutPending, setLogoutPending] = useState(false);
  const [economyProfile, setEconomyProfile] = useState<EconomyProfile | null>(null);
  const [economyLoading, setEconomyLoading] = useState(false);
  const [economyLoadError, setEconomyLoadError] = useState('');
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);
  const [paymentOrders, setPaymentOrders] = useState<TopupOrder[]>([]);
  const [paymentLoadError, setPaymentLoadError] = useState('');
  const [paymentReturn, setPaymentReturn] = useState(
    () => new URLSearchParams(window.location.search).get('topup') === 'return',
  );

  const refreshEconomy = React.useCallback(async () => {
    const profile = await getEconomyProfile();
    setEconomyProfile(profile);
    setEconomyLoadError('');
    return profile;
  }, []);

  const refreshPayments = useCallback(async () => {
    try {
      const [config, initialOrders] = await Promise.all([getPaymentConfig(), getTopupOrders()]);
      const pendingOrders = config.enabled
        ? initialOrders.filter(order => order.status === 'pending').slice(0, 3)
        : [];
      const checks = await Promise.allSettled(
        pendingOrders.map(order => refreshTopupOrder(order.orderId)),
      );
      const hasSuccessfulPayment = checks.some(result =>
        result.status === 'fulfilled' && result.value.status === 'success',
      );
      const hasStatusError = checks.some(result => result.status === 'rejected');
      const orders = pendingOrders.length ? await getTopupOrders() : initialOrders;
      setPaymentConfig(config);
      setPaymentOrders(orders);
      setPaymentLoadError(hasStatusError ? 'Sebagian status pembayaran belum dapat diperiksa. Coba lagi.' : '');
      if (hasSuccessfulPayment) {
        await refreshEconomy().catch(error => {
          setEconomyLoadError(error instanceof Error ? error.message : 'Saldo top up berhasil, tetapi dompet gagal dimuat ulang.');
        });
      }
    } catch (error) {
      setPaymentLoadError(error instanceof Error ? error.message : 'Riwayat top up gagal dimuat.');
      throw error;
    }
  }, [refreshEconomy]);

  useEffect(() => initializeAudioManager(), []);

  useEffect(() => {
    if (!authUser) setMusicScene('off');
  }, [authUser]);

  useEffect(() => {
    if (!authUser) {
      setEconomyProfile(null);
      setEconomyLoadError('');
      setEconomyLoading(false);
      setPaymentConfig(null);
      setPaymentOrders([]);
      setPaymentLoadError('');
      return;
    }

    let active = true;
    setEconomyLoading(true);
    Promise.all([
      refreshEconomy().catch(error => {
        if (active) setEconomyLoadError(error instanceof Error ? error.message : 'Dompet gagal dimuat.');
      }),
      refreshPayments().catch(() => undefined),
    ])
      .finally(() => {
        if (active) setEconomyLoading(false);
      });
    return () => { active = false; };
  }, [authUser, refreshEconomy, refreshPayments]);

  useEffect(() => {
    if (!authUser || !paymentReturn) return;
    window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`);
    setPaymentReturn(false);
  }, [authUser, paymentReturn]);

  useEffect(() => {
    let active = true;
    getCurrentUser()
      .then(user => {
        if (!active) return;
        setAuthUser(user);
        setAuthPending(false);
      })
      .catch(error => {
        if (!active) return;
        setAuthMessage(authErrorMessage(error));
        setAuthPending(false);
      });
    return () => { active = false; };
  }, []);

  const handleLogout = async () => {
    if (logoutPending) return;
    setLogoutPending(true);
    setAuthMessage('');
    try {
      await logout();
      setAuthUser(null);
    } catch (error) {
      setAuthMessage(authErrorMessage(error));
    } finally {
      setLogoutPending(false);
    }
  };

  return (
    <div className="app-shell" data-card-theme={economyProfile?.activeThemes.card} data-board-theme={economyProfile?.activeThemes.board}>
      <AppBackground />
      <div className="app-content">
        {authPending ? (
          <main className="blue-screen auth-checking flex min-h-[100dvh] items-center justify-center px-4 text-center text-white" aria-live="polite">
            <span className="auth-spinner auth-spinner--large" aria-hidden="true" />
            <span className="sr-only">Memeriksa sesi...</span>
          </main>
        ) : authUser ? (
          <>
            {authMessage && <p className="auth-home-error" role="alert">{authMessage}</p>}
            {economyLoadError && <p className="auth-home-error" role="alert">{economyLoadError}</p>}
            <AppContent
              authUser={authUser}
              economyProfile={economyProfile}
              economyLoading={economyLoading}
              economyLoadError={economyLoadError}
              refreshEconomy={refreshEconomy}
              paymentConfig={paymentConfig}
              paymentOrders={paymentOrders}
              paymentLoadError={paymentLoadError}
              initialEconomyView={paymentReturn ? 'topup' : null}
              refreshPayments={refreshPayments}
              onLogout={handleLogout}
              logoutPending={logoutPending}
            />
          </>
        ) : (
          <AuthScreen
            initialMessage={authMessage}
            onAuthenticated={username => {
              setAuthUser({ username });
              setAuthMessage('');
            }}
          />
        )}
      </div>
    </div>
  );
}
