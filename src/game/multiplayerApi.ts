import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { Difficulty, DominoSymbol, PlacedTile, PlayerStats, SetupTopic, TileData, TimerDuration } from '../types';

export type MultiplayerStatus = 'lobby' | 'playing' | 'answer_feedback' | 'finished';
export type MultiplayerEndReason = 'cards_exhausted' | 'blocked' | 'question_exhausted' | 'forfeit';

export interface MultiplayerQuestion {
  id: string;
  topic: string;
  subtopic: string;
  difficulty: string;
  question: string;
  options: string[];
  startedAt: number;
  expiresAt: number;
}

export interface MultiplayerPlayer {
  userId: number;
  name: string;
  avatarIndex: number;
  ready: boolean;
  connected: boolean;
  forfeited: boolean;
  disconnectedAt: number | null;
  forfeitAt: number | null;
  score: number;
  handCount: number;
  rank: number | null;
  hand?: TileData[];
  stats: PlayerStats;
}

export interface MultiplayerReward {
  rank: number;
  amount: number;
}

export interface MultiplayerRoomState {
  code: string;
  status: MultiplayerStatus;
  startedAt: number | null;
  finishedAt: number | null;
  hostUserId: number;
  settings: { topic: SetupTopic; difficulty: Difficulty; timerDuration: TimerDuration };
  players: MultiplayerPlayer[];
  isHost: boolean;
  ownUserId: number;
  matchId: string | null;
  reward: MultiplayerReward | null;
  currentPlayerUserId: number | null;
  currentPlayerName: string | null;
  chain: PlacedTile[];
  leftEndSymbol: DominoSymbol;
  rightEndSymbol: DominoSymbol;
  drawPileCount: number;
  hand: TileData[];
  hasPlayableTile: boolean;
  canDraw: boolean;
  canPass: boolean;
  activeQuestion: MultiplayerQuestion | null;
  questionOwnerName: string | null;
  questionExpiresAt: number | null;
  answerResult: {
    isCorrect: boolean;
    timeout: boolean;
    selectedIndex: number | null;
    correctIndex: number;
    explanation: string;
    playerUserId: number;
    questionId: string;
  } | null;
  usedQuestionIds: string[];
  totalQuestionCount: number;
  questionExhausted: boolean;
  endReason: MultiplayerEndReason | null;
  winnerUserId: number | null;
  isBlocked: boolean;
  feedbackUntil: number | null;
}

export interface MultiplayerActionResponse {
  ok: boolean;
  error?: string;
  code?: string;
}

const authApiUrl = import.meta.env.VITE_AUTH_API_URL?.trim();

export function createMultiplayerSocket(): Socket {
  if (!authApiUrl) throw new Error('Layanan multiplayer belum dikonfigurasi. Atur VITE_AUTH_API_URL.');

  let apiUrl: URL;
  try {
    apiUrl = new URL(authApiUrl, window.location.origin);
  } catch {
    throw new Error('Alamat server multiplayer tidak valid.');
  }
  if (!['http:', 'https:'].includes(apiUrl.protocol) || apiUrl.username || apiUrl.password) {
    throw new Error('Alamat server multiplayer tidak valid.');
  }

  return io(apiUrl.origin, { path: '/socket.io', withCredentials: true });
}

export function emitMultiplayerAction(
  socket: Socket,
  event: string,
  payload: unknown,
): Promise<MultiplayerActionResponse> {
  return new Promise(resolve => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, error: 'Server tidak merespons. Periksa koneksi lalu coba lagi.' });
    }, 10000);

    socket.emit(event, payload, (response: MultiplayerActionResponse) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(response);
    });
  });
}
