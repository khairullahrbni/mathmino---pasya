import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, CircleCheck, CircleX, Copy, DoorOpen, LoaderCircle, Timer, Users } from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { Difficulty, MoveOption, SetupTopic, TileData, TimerDuration } from '../types';
import { getPlayableMoves } from '../game/engine';
import {
  createMultiplayerSocket,
  emitMultiplayerAction,
  MultiplayerPlayer,
  MultiplayerRoomState,
} from '../game/multiplayerApi';
import { DeckPile } from './DeckPile';
import { DominoMascot } from './props/DominoMascot';
import { PlayerAvatar, PLAYER_COLORS } from './PlayerAvatar';
import { PlayerHand } from './PlayerHand';
import { MultiplayerResultScreen } from './MultiplayerResultScreen';
import { GameTable, GameTableSeatPosition } from './GameTable';

interface MultiplayerScreenProps {
  username: string;
  onBack: () => void;
  onWalletRefresh?: () => void;
}

const TOPICS: SetupTopic[] = ['Campuran', 'Geometri', 'Bilangan', 'Statistika'];
const DIFFICULTIES: Difficulty[] = ['Mudah', 'Sedang', 'Sulit'];
const TIMER_DURATIONS: TimerDuration[] = [30, 60, 90];
const ROOM_STORAGE_KEY = 'mathmino.multiplayer.room';
const AVATAR_STORAGE_KEY = 'mathmino.multiplayer.avatar';
const MultiplayerSeat: React.FC<{
  player: MultiplayerPlayer;
  index: number;
  position: GameTableSeatPosition;
  active: boolean;
  isLocalPlayer: boolean;
  now: number;
}> = ({ player, index, position, active, isLocalPlayer, now }) => {
  const reconnectSeconds = player.forfeitAt
    ? Math.max(0, Math.ceil((player.forfeitAt - now) / 1000))
    : null;
  const statusText = player.forfeited
    ? 'Forfeit'
    : !player.connected
    ? reconnectSeconds !== null ? `${reconnectSeconds}s` : 'Terputus'
    : '';
  const connectionClass = player.forfeited ? ' is-forfeit' : player.connected ? ' is-connected' : '';
  const connectionTitle = player.forfeited
    ? 'Forfeit'
    : player.connected
    ? 'Terhubung'
    : reconnectSeconds !== null
    ? `Terputus · ${reconnectSeconds} detik untuk reconnect`
    : 'Terputus';
  return (
    <div
      className={`game-seat multiplayer-seat multiplayer-seat--${position}${active ? ' is-active' : ''}`}
      style={{ '--seat-color': PLAYER_COLORS[index % PLAYER_COLORS.length] } as React.CSSProperties}
    >
      <div className="game-seat-avatar-wrap">
        <PlayerAvatar playerIndex={index} character={player.avatarIndex} size={40} className="game-seat-avatar" />
      </div>
      <div className="game-seat-info">
        <span className="game-seat-name">{player.name}</span>
        <span className="game-seat-score">{player.score}</span>
        {statusText ? (
          <span className={`multiplayer-seat-status${player.forfeited ? ' is-forfeit' : ''}`}>{statusText}</span>
        ) : null}
      </div>
      <span
        className={`multiplayer-seat-connection${connectionClass}`}
        title={connectionTitle}
        aria-label={connectionTitle}
      />
      <span className="game-seat-tile-count" title={`${player.handCount} kartu`}>
        {player.handCount}
      </span>
      {!isLocalPlayer ? (
        <span className="game-seat-hand-fan" aria-hidden="true">
          {Array.from({ length: Math.min(5, Math.max(1, player.handCount)) }).map((_, tileIndex) => (
            <i key={tileIndex} style={{ '--fan-index': tileIndex } as React.CSSProperties} />
          ))}
        </span>
      ) : null}
    </div>
  );
};

function readStoredAvatar() {
  try {
    const stored = Number(window.localStorage.getItem(AVATAR_STORAGE_KEY));
    return Number.isInteger(stored) && stored >= 0 && stored <= 7 ? stored : 0;
  } catch {
    return 0;
  }
}

function writeStoredRoomCode(code: string | null) {
  try {
    if (code) window.localStorage.setItem(ROOM_STORAGE_KEY, code);
    else window.localStorage.removeItem(ROOM_STORAGE_KEY);
  } catch {
    // The active room still works for this page when browser storage is unavailable.
  }
}

function writeStoredAvatar(avatar: number) {
  try {
    window.localStorage.setItem(AVATAR_STORAGE_KEY, String(avatar));
  } catch {
    // Avatar selection is optional and is sent with every room request.
  }
}

export const MultiplayerScreen: React.FC<MultiplayerScreenProps> = ({ username, onBack, onWalletRefresh }) => {
  const socketRef = useRef<Socket | null>(null);
  const refreshedRewardKey = useRef<string | null>(null);
  const [room, setRoom] = useState<MultiplayerRoomState | null>(null);
  const [connection, setConnection] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [avatarIndex, setAvatarIndex] = useState(readStoredAvatar);
  const avatarRef = useRef(avatarIndex);
  avatarRef.current = avatarIndex;
  const [topic, setTopic] = useState<SetupTopic>('Campuran');
  const [difficulty, setDifficulty] = useState<Difficulty>('Sedang');
  const [timerDuration, setTimerDuration] = useState<TimerDuration>(60);
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState('');
  const [pendingAction, setPendingAction] = useState('');
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [clock, setClock] = useState(Date.now());

  useEffect(() => {
    let client: Socket;
    try {
      client = createMultiplayerSocket();
    } catch (reason) {
      setConnection('disconnected');
      setError(reason instanceof Error ? reason.message : 'Layanan multiplayer belum tersedia.');
      return;
    }

    socketRef.current = client;
    client.on('connect', () => {
      setConnection('connected');
      setError('');
      let savedCode: string | null = null;
      try {
        savedCode = window.localStorage.getItem(ROOM_STORAGE_KEY);
      } catch {
        savedCode = null;
      }
      if (savedCode) {
        void emitMultiplayerAction(client, 'room:reconnect', { code: savedCode, avatarIndex: avatarRef.current })
          .then(response => {
            if (!response.ok) {
              setError(response.error || 'Room sebelumnya belum dapat dipulihkan.');
              // FIX-08: a room that expired or was cleaned up must not be
              // retried forever on every mount.
              if (/tidak ditemukan|tidak berlaku|forfeit|ditutup|kadaluarsa/i.test(response.error || '')) {
                writeStoredRoomCode(null);
              }
            }
          });
      }
    });
    client.on('disconnect', () => setConnection('disconnected'));
    client.on('connect_error', reason => {
      setConnection('disconnected');
      setError(reason.message || 'Tidak dapat terhubung ke server multiplayer.');
    });
    client.on('room:closed', () => {
      writeStoredRoomCode(null);
      setRoom(null);
      setSelectedTileId(null);
      setError('Room telah ditutup karena tidak lagi aktif. Silakan buat atau gabung room baru.');
    });
    client.on('room:state', (nextRoom: MultiplayerRoomState) => {
      setRoom(nextRoom);
      writeStoredRoomCode(nextRoom.code);
    });

    return () => {
      client.removeAllListeners();
      client.disconnect();
      socketRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (room?.status !== 'finished' || !room.reward) return;
    const rewardKey = `${room.matchId ?? room.code}:${room.reward.rank}:${room.reward.amount}`;
    if (refreshedRewardKey.current === rewardKey) return;
    refreshedRewardKey.current = rewardKey;
    onWalletRefresh?.();
  }, [room?.status, room?.matchId, room?.code, room?.reward, onWalletRefresh]);

  useEffect(() => {
    if (!room?.questionExpiresAt || room.status !== 'playing') return;
    const timer = window.setInterval(() => setClock(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [room?.questionExpiresAt, room?.status]);

  // Keep reconnect countdowns live while someone is inside the 60-second grace window.
  useEffect(() => {
    if (!room || (room.status !== 'playing' && room.status !== 'answer_feedback')) return;
    if (!room.players.some(player => !player.connected && !player.forfeited)) return;
    const timer = window.setInterval(() => setClock(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [room?.status, room?.players]);

  useEffect(() => {
    if (!room || room.status !== 'playing' || room.currentPlayerUserId !== room.players.find(player => player.hand !== undefined)?.userId) {
      setSelectedTileId(null);
    }
  }, [room?.status, room?.currentPlayerUserId, room?.chain.length]);

  const sendAction = async (event: string, payload: unknown = {}) => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      setError('Koneksi terputus. Permainan akan tersambung kembali saat jaringan tersedia.');
      return false;
    }
    setPendingAction(event);
    setError('');
    try {
      const response = await emitMultiplayerAction(socket, event, payload);
      if (!response.ok) {
        setError(response.error || 'Langkah belum dapat diproses.');
        return false;
      }
      return true;
    } finally {
      setPendingAction('');
    }
  };

  const createRoom = async () => {
    const created = await sendAction('room:create', { topic, difficulty, timerDuration, avatarIndex });
    if (created) writeStoredAvatar(avatarIndex);
  };

  const joinRoom = async () => {
    const joined = await sendAction('room:join', { code: joinCode, avatarIndex });
    if (joined) writeStoredAvatar(avatarIndex);
  };

  const leaveRoom = async () => {
    await sendAction('room:leave');
    writeStoredRoomCode(null);
    setRoom(null);
    setSelectedTileId(null);
    onBack();
  };

  const playAgain = async () => {
    const leftRoom = await sendAction('room:leave');
    if (!leftRoom) return;
    writeStoredRoomCode(null);
    setRoom(null);
    setSelectedTileId(null);
    setError('');
  };

  const currentPlayer = room?.players.find(player => player.userId === room.currentPlayerUserId) ?? null;
  const ownPlayer = room?.players.find(player => player.hand !== undefined) ?? null;
  const isMyTurn = Boolean(room && ownPlayer && room.currentPlayerUserId === ownPlayer.userId);
  const disconnectedPlayers = room?.players.filter(player => !player.connected && !player.forfeited) ?? [];
  const forfeitedPlayers = room?.players.filter(player => player.forfeited) ?? [];
  const activePlayerCount = room ? room.players.length - forfeitedPlayers.length : 0;
  const currentPlayerDisconnected = Boolean(currentPlayer && !currentPlayer.connected && !currentPlayer.forfeited);
  const turnHint = !isMyTurn
    ? 'Menunggu giliran pemain.'
    : room?.hasPlayableTile
    ? 'Giliran kamu. Pilih kartu yang cocok.'
    : room?.canDraw && room?.canPass
    ? 'Tidak ada kartu yang cocok. Ambil kartu lain atau lewati giliran.'
    : room?.canDraw
    ? 'Tidak ada kartu yang cocok. Ambil satu kartu.'
    : room?.canPass
    ? 'Tidak ada kartu yang cocok dan tumpukan habis. Tekan Lewati untuk melanjutkan.'
    : 'Menunggu langkah berikutnya.';
  const selectedTile = room?.hand.find(tile => tile.id === selectedTileId) ?? null;
  const selectedMoves = selectedTile && room
    ? getPlayableMoves(selectedTile, room.leftEndSymbol, room.rightEndSymbol)
    : [];
  const playableMovesMap = useMemo(() => {
    const moves = new Map<string, MoveOption[]>();
    if (!room || !isMyTurn || room.status !== 'playing' || room.activeQuestion) return moves;
    for (const tile of room.hand) {
      const legalMoves = getPlayableMoves(tile, room.leftEndSymbol, room.rightEndSymbol);
      if (legalMoves.length > 0) moves.set(tile.id, legalMoves);
    }
    return moves;
  }, [room, isMyTurn]);

  // Mobile player strip: local player first, then the rest in room order.
  const mobileStripPlayers = room
    ? room.players
      .map((player, index) => ({ player, index }))
      .sort((a, b) => {
        const ownId = ownPlayer?.userId;
        if (a.player.userId === ownId) return -1;
        if (b.player.userId === ownId) return 1;
        return 0;
      })
    : [];

  const selectTile = (tile: TileData) => {
    if (!room || !isMyTurn || room.status !== 'playing' || room.activeQuestion) return;
    const legalMoves = getPlayableMoves(tile, room.leftEndSymbol, room.rightEndSymbol);
    if (legalMoves.length === 0) return;
    setSelectedTileId(tile.id);
    if (legalMoves.length === 1) {
      void sendAction('game:play', { tileId: tile.id, end: legalMoves[0].end });
      setSelectedTileId(null);
    }
  };

  const selectChainEnd = (end: 'left' | 'right') => {
    if (!selectedTile || !selectedMoves.some(move => move.end === end)) return;
    void sendAction('game:play', { tileId: selectedTile.id, end });
    setSelectedTileId(null);
  };

  const answerQuestion = (optionIndex: number) => {
    if (!room?.activeQuestion || room.status !== 'playing') return;
    void sendAction('game:answer', {
      questionId: room.activeQuestion.id,
      optionIndex,
    });
  };

  const copyRoomCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.code);
      setError('Kode room berhasil disalin.');
    } catch {
      setError('Kode room: ' + room.code);
    }
  };

  if (room?.status === 'finished') {
    return (
      <MultiplayerResultScreen room={room} onPlayAgain={() => void playAgain()} onHome={() => void leaveRoom()} />
    );
  }

  return (
    <main className={`blue-screen multiplayer-screen min-h-[100dvh] px-4 py-5 text-white sm:px-8 sm:py-7${room && (room.status === 'playing' || room.status === 'answer_feedback') ? ' is-playing' : ''}`}>
      <div className={`multiplayer-content mx-auto flex w-full max-w-5xl flex-col gap-5${room && (room.status === 'playing' || room.status === 'answer_feedback') ? ' is-game' : ''}`}>
        <header className="multiplayer-header">
          <button type="button" onClick={() => room ? void leaveRoom() : onBack()} className="home-glass-chip flex items-center gap-2 rounded-xl px-4 py-2 font-bold">
            <ArrowLeft size={18} /> <span>{room ? 'Keluar Room' : 'Kembali'}</span>
          </button>
          {room ? (
            <button type="button" onClick={() => void copyRoomCode()} className="home-glass-chip flex items-center justify-center gap-2 rounded-xl px-3 py-2 font-black tracking-widest" aria-label="Salin kode room">
              {room.code} <Copy size={16} />
            </button>
          ) : <span className="multiplayer-header-spacer" />}
          <span className={`home-glass-chip multiplayer-connection flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-bold ${connection === 'connected' ? 'text-emerald-100' : 'text-amber-100'}`}>
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${connection === 'connected' ? 'bg-emerald-300' : 'bg-amber-300'}`} />
              <span>{connection === 'connected' ? 'Terhubung' : connection === 'connecting' ? 'Menyambungkan' : 'Terputus'}</span>
            </span>
        </header>

        {error && (
          <div role="status" className="multiplayer-error-banner rounded-2xl border border-white/15 bg-[#0F2A6B]/70 px-4 py-3 text-sm text-white">
            {error}
          </div>
        )}

        {!room && (
          <section className="multiplayer-room-setup grid gap-5 lg:grid-cols-[1fr_0.85fr]">
            <div className="auth-panel multiplayer-room-panel rounded-3xl p-5 sm:p-7">
              <div className="multiplayer-player-identity mb-5 flex items-center gap-3">
                <PlayerAvatar playerIndex={0} character={avatarIndex} size={48} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-white/70">Siapkan identitas pemain</p>
                  <p className="truncate text-lg font-black">{username}</p>
                </div>
                <button type="button" className="multiplayer-avatar-button home-glass-chip rounded-xl px-3 py-2 text-sm font-bold" onClick={() => {
                  const next = (avatarIndex + 1) % 8;
                  setAvatarIndex(next);
                  writeStoredAvatar(next);
                }}>Ganti avatar</button>
              </div>
              <h1 className="text-2xl font-black sm:text-3xl">Buat Room</h1>
              <p className="mt-1 text-sm text-white/75">Atur permainan, lalu bagikan kode room kepada 1–3 pemain lain.</p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="grid gap-2 text-sm font-bold">
                  Materi
                  <select className="multiplayer-select" value={topic} onChange={event => setTopic(event.target.value as SetupTopic)}>
                    {TOPICS.map(value => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>
                <label className="grid gap-2 text-sm font-bold">
                  Kesulitan
                  <select className="multiplayer-select" value={difficulty} onChange={event => setDifficulty(event.target.value as Difficulty)}>
                    {DIFFICULTIES.map(value => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>
                <label className="grid gap-2 text-sm font-bold sm:col-span-2">
                  Timer per soal
                  <select className="multiplayer-select" value={timerDuration} onChange={event => setTimerDuration(Number(event.target.value) as TimerDuration)}>
                    {TIMER_DURATIONS.map(value => <option key={value} value={value}>{value} detik</option>)}
                  </select>
                </label>
              </div>
              <button type="button" className="auth-submit mt-6" disabled={connection !== 'connected' || Boolean(pendingAction)} onClick={() => void createRoom()}>
                {pendingAction === 'room:create' ? <LoaderCircle className="animate-spin" size={19} /> : <Users size={19} />}
                Buat room baru
              </button>
            </div>

            <div className="auth-panel multiplayer-room-panel rounded-3xl p-5 sm:p-7">
              <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[#FACC15] text-[#0F2A6B]"><DoorOpen size={24} /></div>
              <h2 className="text-2xl font-black">Gabung Room</h2>
              <p className="mt-1 text-sm text-white/75">Masukkan kode 6 karakter dari host.</p>
              <label className="mt-5 grid gap-2 text-sm font-bold">
                Kode room
                <input
                  value={joinCode}
                  onChange={event => setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                  className="rounded-xl bg-white px-4 py-3 text-center text-xl font-black tracking-[0.3em] text-[#0F2A6B]"
                  maxLength={6}
                  autoComplete="off"
                  aria-label="Kode room"
                />
              </label>
              <button type="button" className="auth-submit mt-6" disabled={connection !== 'connected' || joinCode.length !== 6 || Boolean(pendingAction)} onClick={() => void joinRoom()}>
                {pendingAction === 'room:join' ? <LoaderCircle className="animate-spin" size={19} /> : <ArrowLeft className="rotate-180" size={19} />}
                Gabung
              </button>
            </div>
          </section>
        )}

        {room?.status === 'lobby' && (
          <section className="auth-panel rounded-3xl p-5 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <span className="text-sm font-bold uppercase tracking-[0.2em] text-[#FACC15]">Lobby permainan</span>
                <h1 className="mt-1 text-3xl font-black">Room {room.code}</h1>
                <p className="mt-1 text-sm text-white/75">{room.settings.topic} · {room.settings.difficulty} · {room.settings.timerDuration} detik per soal</p>
              </div>
              <button type="button" className="home-glass-chip flex items-center gap-2 rounded-xl px-4 py-2 font-bold" onClick={() => void copyRoomCode()}>
                <Copy size={17} /> Salin kode
              </button>
            </div>
            <div className="mt-6 flex items-center justify-between gap-3">
              <h2 className="text-lg font-black">Pemain</h2>
              <span className="rounded-full bg-white/10 px-3 py-1 text-sm font-bold">{room.players.length}/4 bergabung</span>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {room.players.map((player, index) => (
                <div key={player.userId} className="flex items-center gap-3 rounded-2xl bg-white/10 p-4">
                  <PlayerAvatar playerIndex={index} character={player.avatarIndex} size={46} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-black">{player.name}{player.userId === room.hostUserId ? ' · Host' : ''}</p>
                    <p className="text-sm text-white/70">{player.connected ? 'Terhubung' : 'Terputus'}</p>
                  </div>
                  <span className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black ${player.ready ? 'bg-emerald-300/15 text-emerald-100' : 'bg-white/10 text-white/75'}`}>
                    {player.ready ? <Check size={14} /> : null}{player.ready ? 'Siap' : 'Belum siap'}
                  </span>
                </div>
              ))}
              {Array.from({ length: 4 - room.players.length }).map((_, index) => (
                <div key={`open-${index}`} className="flex items-center gap-3 rounded-2xl border border-dashed border-white/25 p-4 text-white/55">
                  <span className="grid h-[46px] w-[46px] place-items-center rounded-full bg-white/10"><Users size={20} /></span>
                  Menunggu pemain bergabung...
                </div>
              ))}
            </div>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              {!room.isHost && (
                <button type="button" className="auth-submit flex-1" disabled={Boolean(pendingAction)} onClick={() => void sendAction('room:ready')}>
                  <Check size={18} />
                  {room.players.find(player => player.hand !== undefined)?.ready ? 'Batalkan kesiapan' : 'Tandai saya siap'}
                </button>
              )}
              {room.isHost ? (
                <button
                  type="button"
                  className="auth-submit flex-1"
                  disabled={room.players.length < 2 || room.players.some(player => !player.ready || !player.connected) || Boolean(pendingAction)}
                  onClick={() => void sendAction('room:start')}
                >
                  {pendingAction === 'room:start' ? <LoaderCircle className="animate-spin" size={19} /> : <Check size={19} />}
                  Mulai permainan
                </button>
              ) : null}
            </div>
            {room.players.length < 2 && <p className="mt-3 text-center text-sm text-white/65">Permainan dimulai setelah setidaknya satu pemain bergabung.</p>}
          </section>
        )}

        {room && (room.status === 'playing' || room.status === 'answer_feedback') && (
          <section className="multiplayer-game flex flex-col gap-4">
            <div className="multiplayer-game-heading flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-sm font-bold uppercase tracking-[0.2em] text-[#FACC15]">Permainan multiplayer</span>
                <h1 className="text-2xl font-black">Giliran {room.currentPlayerName}</h1>
              </div>
              <div
                className="home-glass-chip multiplayer-count-chip rounded-xl px-4 py-2 text-sm font-bold"
                title={`${room.drawPileCount} kartu tersisa · soal kamu ${room.usedQuestionIds.length}/${room.totalQuestionCount}`}
              >
                <span className="multiplayer-count-full">{room.drawPileCount} kartu tersisa · soal kamu {room.usedQuestionIds.length}/{room.totalQuestionCount}</span>
                <span className="multiplayer-count-short">{room.drawPileCount} tersisa · soal {room.usedQuestionIds.length}/{room.totalQuestionCount}</span>
              </div>
            </div>

            <div className="multiplayer-mobile-players" aria-label="Daftar pemain">
              {mobileStripPlayers.map(({ player, index }) => {
                const active = player.userId === room.currentPlayerUserId;
                const isLocal = player.userId === ownPlayer?.userId;
                const status = player.forfeited ? ' · forfeit' : !player.connected ? ' · terputus' : '';
                return (
                  <div
                    key={player.userId}
                    className={`multiplayer-mobile-player${active ? ' is-active' : ''}${isLocal ? ' is-local' : ''}${!player.connected && !player.forfeited ? ' is-offline' : ''}${player.forfeited ? ' is-forfeit' : ''}`}
                    style={{ '--seat-color': PLAYER_COLORS[index % PLAYER_COLORS.length] } as React.CSSProperties}
                    title={`${player.name}${status} · ${player.handCount} kartu`}
                  >
                    <PlayerAvatar playerIndex={index} character={player.avatarIndex} size={24} />
                    <span className="multiplayer-mobile-player-name">{isLocal ? 'Kamu' : player.name}</span>
                    <span className="multiplayer-mobile-player-count">{player.handCount}</span>
                  </div>
                );
              })}
            </div>

            <GameTable
              className="multiplayer-board-area"
              variant="multiplayer"
              players={room.players.map(player => ({ ...player, id: player.userId }))}
              bottomPlayerId={ownPlayer?.userId ?? room.players[0].userId}
              activePlayerId={room.currentPlayerUserId ?? -1}
              chain={room.chain}
              leftEndSymbol={room.leftEndSymbol}
              rightEndSymbol={room.rightEndSymbol}
              selectedTile={selectedTile}
              selectedMoves={selectedMoves}
              onSelectEnd={selectChainEnd}
              renderSeat={(player, index, position, active) => (
                  <MultiplayerSeat
                    player={player}
                    index={index}
                    position={position}
                    active={active}
                    isLocalPlayer={player.userId === (ownPlayer?.userId ?? room.players[0].userId)}
                    now={clock}
                  />
              )}
              boardDetails={(
                <div className="multiplayer-board-heading">
                    <span>Rangkaian <strong>{room.chain.length}</strong></span>
                    <span aria-hidden="true">·</span>
                    <span>Ujung kiri <strong>{room.leftEndSymbol}</strong></span>
                    <span aria-hidden="true">·</span>
                    <span>Ujung kanan <strong>{room.rightEndSymbol}</strong></span>
                    {selectedTile && selectedMoves.length > 1 && <span className="text-[#FACC15]">Pilih ujung</span>}
                    {room.questionExpiresAt && <QuestionCountdown expiresAt={room.questionExpiresAt} now={clock} />}
                </div>
              )}
              controls={(
                <DeckPile
                  remainingCount={room.drawPileCount}
                  hasPlayableTile={room.hasPlayableTile}
                  canDraw={room.canDraw}
                  canSkip={room.canPass}
                  onDraw={() => { if (room.canDraw) void sendAction('game:draw'); }}
                  onSkip={() => { if (room.canPass) void sendAction('game:skip'); }}
                />
              )}
            />

            <div className="multiplayer-status-stack">
              <div className="multiplayer-turn-status" role="status">
                <DominoMascot mood="thinking" size={36} />
                <span>{room.questionOwnerName
                  ? `${room.questionOwnerName} sedang menjawab soal.`
                  : currentPlayerDisconnected
                  ? `${currentPlayer?.name} terputus. Menunggu reconnect sebelum giliran berlanjut.`
                  : turnHint}</span>
              </div>

              {(disconnectedPlayers.length > 0 || forfeitedPlayers.length > 0) && (
                <div role="status" className="multiplayer-status-banner">
                  {disconnectedPlayers.length > 0 && (
                    <p>
                      {disconnectedPlayers.map(player => (
                        `${player.name} terputus (${Math.max(0, Math.ceil(((player.forfeitAt ?? clock) - clock) / 1000))} detik untuk reconnect)`
                      )).join(' · ')}
                    </p>
                  )}
                  {forfeitedPlayers.length > 0 && (
                    <p>
                      {forfeitedPlayers.map(player => player.name).join(', ')} forfeited. Pertandingan berlanjut dengan {activePlayerCount} pemain aktif.
                    </p>
                  )}
                </div>
              )}

              {room.questionExhausted && (
                <div role="alert" className="multiplayer-status-banner is-alert">
                  Semua soal baru untukmu sudah habis. Permainan diakhiri dengan aturan hasil yang berlaku.
                </div>
              )}
            </div>

            <div className="multiplayer-hand-panel">
              <div className="multiplayer-hand-heading">
                <h2>Kartu kamu</h2>
                <span>{room.hand.length} kartu · kartu pemain lain tersembunyi</span>
              </div>
              <PlayerHand
                hand={room.hand}
                leftEndSymbol={room.leftEndSymbol}
                rightEndSymbol={room.rightEndSymbol}
                selectedTile={selectedTile}
                selectedMoves={selectedMoves}
                onSelectTile={selectTile}
                onSelectChainEnd={selectChainEnd}
                playableMovesMap={playableMovesMap}
              />
            </div>
          </section>
        )}

        {room?.activeQuestion && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#0F2A6B]/80 p-3 backdrop-blur-sm sm:p-5">
            <section className="w-full max-w-xl rounded-3xl border border-white/15 bg-[#1B3FA6] p-5 text-white shadow-2xl sm:p-7" role="dialog" aria-modal="true" aria-labelledby="multiplayer-question">
              <div className="flex items-center justify-between gap-3">
                <span className="rounded-full bg-white/10 px-3 py-1 text-sm font-bold">{room.activeQuestion.topic} · {room.activeQuestion.subtopic}</span>
                <QuestionCountdown expiresAt={room.activeQuestion.expiresAt} now={clock} />
              </div>
              <h2 id="multiplayer-question" className="mt-5 text-xl font-black leading-snug sm:text-2xl">{room.activeQuestion.question}</h2>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {room.activeQuestion.options.map((option, index) => {
                  const result = room.answerResult?.questionId === room.activeQuestion?.id ? room.answerResult : null;
                  const isCorrectOption = result?.correctIndex === index;
                  const isSelectedWrong = result?.selectedIndex === index && !result.isCorrect;
                  return (
                    <button
                      key={`${room.activeQuestion?.id}-${index}`}
                      type="button"
                      disabled={!isMyTurn || room.status !== 'playing'}
                      onClick={() => answerQuestion(index)}
                      className={`flex min-h-[58px] items-center gap-3 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-left font-bold transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-70 ${isCorrectOption ? 'border-emerald-200 bg-emerald-300/20' : ''} ${isSelectedWrong ? 'border-rose-200 bg-rose-300/20' : ''}`}
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#FACC15] font-black text-[#0F2A6B]">{String.fromCharCode(65 + index)}</span>
                      <span className="min-w-0 flex-1">{option}</span>
                      {isCorrectOption && <CircleCheck size={20} className="text-emerald-200" />}
                      {isSelectedWrong && <CircleX size={20} className="text-rose-200" />}
                    </button>
                  );
                })}
              </div>
              {room.answerResult?.questionId === room.activeQuestion.id && (
                <div className={`mt-4 rounded-2xl p-4 ${room.answerResult.isCorrect ? 'bg-emerald-200/15' : 'bg-rose-200/15'}`}>
                  <p className="font-black">{room.answerResult.isCorrect ? 'Benar! +10 poin' : room.answerResult.timeout ? 'Waktu habis!' : 'Jawaban belum tepat'}</p>
                  <p className="mt-1 text-sm text-white/80">{room.answerResult.explanation}</p>
                </div>
              )}
              {!isMyTurn && <p className="mt-4 text-center text-sm text-white/70">Soal ini hanya ditampilkan kepada pemain yang sedang mendapat giliran.</p>}
            </section>
          </div>
        )}
      </div>
    </main>
  );
};

const QuestionCountdown: React.FC<{ expiresAt: number | null; now: number }> = ({ expiresAt, now }) => {
  const seconds = expiresAt ? Math.max(0, Math.ceil((expiresAt - now) / 1000)) : 0;
  return (
    <span className="flex items-center gap-1.5 rounded-xl bg-[#FACC15] px-3 py-2 font-black text-[#0F2A6B]" aria-live="polite">
      <Timer size={16} /> {seconds}s
    </span>
  );
};
