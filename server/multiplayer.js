import { randomInt, randomBytes } from 'node:crypto';
import { dealGame, generate28Tiles, getPlayableMoves, placeTileOnChain } from '../src/game/engine.ts';
import { DOMINO_SYMBOLS } from '../src/types.ts';
import { filterQuestions } from '../src/data/questions.ts';
import { pickUnusedQuestion, questionKey } from '../src/data/questionIdentity.ts';
import { COIN_REWARDS } from './app.js';

const ROOM_CODE_CHARACTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const FEEDBACK_DELAY_MS = 1600;
const ROOM_CODE_LENGTH = 6;
const ROOM_CODE_MAX_ATTEMPTS = 20;
const RECONNECT_GRACE_MS = 60_000;

// FIX-08 lifecycle defaults. Every value can be overridden through the
// environment (or through attachMultiplayer options in tests).
const DEFAULT_ROOM_SWEEP_INTERVAL_MS = 60_000;
const DEFAULT_LOBBY_SEAT_TTL_MS = 120_000;
const DEFAULT_LOBBY_IDLE_TTL_MS = 30 * 60_000;
const DEFAULT_LOBBY_MAX_AGE_MS = 120 * 60_000;
const DEFAULT_FINISHED_MEMORY_TTL_MS = 10 * 60_000;
const DEFAULT_ACTIVE_ABANDONED_TTL_MS = 10 * 60_000;
const DEFAULT_MAX_ROOMS = 200;
const DEFAULT_MAX_ACTIVE_ROOMS = 100;
const DEFAULT_MAX_ROOMS_PER_USER = 1;
const DEFAULT_CREATE_LIMIT = 5;
const DEFAULT_CREATE_WINDOW_MS = 10 * 60_000;

class RoomError extends Error {}

function envNumber(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function isActiveStatus(status) {
  return status === 'lobby' || status === 'playing' || status === 'answer_feedback';
}

function randomRoomCode() {
  return Array.from({ length: ROOM_CODE_LENGTH }, () => (
    ROOM_CODE_CHARACTERS[randomInt(ROOM_CODE_CHARACTERS.length)]
  )).join('');
}

function isAvatarIndex(value) {
  return Number.isInteger(value) && value >= 0 && value <= 7;
}

function emptyStats() {
  return {
    correct: 0,
    wrong: 0,
    timeouts: 0,
    totalTimeSeconds: 0,
    perTopic: {
      Geometri: { correct: 0, total: 0 },
      Bilangan: { correct: 0, total: 0 },
      Statistika: { correct: 0, total: 0 },
    },
  };
}

function shuffleOptions(options) {
  const shuffled = [...options];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function playerHistory(player) {
  if (!Array.isArray(player.questionHistory)) player.questionHistory = [];
  return player.questionHistory;
}

function usedQuestionKeys(player) {
  return new Set(playerHistory(player).map(entry => entry.key));
}

function questionView(activeQuestion) {
  return {
    id: activeQuestion.id,
    topic: activeQuestion.topic,
    subtopic: activeQuestion.subtopic,
    difficulty: activeQuestion.difficulty,
    question: activeQuestion.question,
    options: activeQuestion.options,
  };
}

export function attachMultiplayer(io, {
  db,
  authenticate,
  questionPoolProvider = filterQuestions,
  reconnectGraceMs = RECONNECT_GRACE_MS,
  sweepIntervalMs = envNumber('ROOM_SWEEP_INTERVAL_MS', DEFAULT_ROOM_SWEEP_INTERVAL_MS),
  lobbySeatTtlMs = envNumber('LOBBY_SEAT_TTL_MS', DEFAULT_LOBBY_SEAT_TTL_MS),
  lobbyIdleTtlMs = envNumber('LOBBY_IDLE_TTL_MS', DEFAULT_LOBBY_IDLE_TTL_MS),
  lobbyMaxAgeMs = envNumber('LOBBY_MAX_AGE_MS', DEFAULT_LOBBY_MAX_AGE_MS),
  finishedMemoryTtlMs = envNumber('FINISHED_MEMORY_TTL_MS', DEFAULT_FINISHED_MEMORY_TTL_MS),
  activeAbandonedTtlMs = envNumber('ACTIVE_ABANDONED_TTL_MS', DEFAULT_ACTIVE_ABANDONED_TTL_MS),
  maxRooms = envNumber('MULTIPLAYER_MAX_ROOMS', DEFAULT_MAX_ROOMS),
  maxActiveRooms = envNumber('MULTIPLAYER_MAX_ACTIVE_ROOMS', DEFAULT_MAX_ACTIVE_ROOMS),
  maxRoomsPerUser = envNumber('MULTIPLAYER_MAX_ROOMS_PER_USER', DEFAULT_MAX_ROOMS_PER_USER),
  createLimit = envNumber('MULTIPLAYER_CREATE_LIMIT', DEFAULT_CREATE_LIMIT),
  createWindowMs = envNumber('MULTIPLAYER_CREATE_WINDOW_MS', DEFAULT_CREATE_WINDOW_MS),
}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS multiplayer_rooms (
      code TEXT PRIMARY KEY,
      host_user_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      state_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS multiplayer_rooms_updated_at
      ON multiplayer_rooms(updated_at);
    CREATE TABLE IF NOT EXISTS multiplayer_match_rewards (
      match_id TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rank INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 4),
      amount INTEGER NOT NULL CHECK (amount > 0),
      awarded_at INTEGER NOT NULL,
      PRIMARY KEY (match_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS multiplayer_match_rewards_user_created
      ON multiplayer_match_rewards(user_id, awarded_at DESC);
    CREATE TABLE IF NOT EXISTS multiplayer_match_archives (
      archive_key TEXT PRIMARY KEY,
      match_id TEXT,
      room_code TEXT NOT NULL,
      finished_at INTEGER NOT NULL,
      end_reason TEXT,
      winner_user_id INTEGER,
      player_count INTEGER NOT NULL,
      summary_json TEXT NOT NULL,
      archived_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS multiplayer_match_archives_finished_at
      ON multiplayer_match_archives(finished_at DESC);
  `);

  const rooms = new Map();
  const roomTimers = new Map();
  const forfeitTimers = new Map();
  const createAttempts = new Map();
  const statements = {
    getRoomRow: db.prepare(`
      SELECT code, state_json, created_at, updated_at
      FROM multiplayer_rooms WHERE code = ?
    `),
    listRooms: db.prepare(`
      SELECT code, status, state_json, created_at, updated_at
      FROM multiplayer_rooms
    `),
    saveRoom: db.prepare(`
      INSERT INTO multiplayer_rooms (code, host_user_id, status, state_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET
        host_user_id = excluded.host_user_id,
        status = excluded.status,
        state_json = excluded.state_json,
        updated_at = excluded.updated_at
    `),
    deleteRoom: db.prepare('DELETE FROM multiplayer_rooms WHERE code = ?'),
    insertReward: db.prepare(`
      INSERT OR IGNORE INTO multiplayer_match_rewards (match_id, user_id, rank, amount, awarded_at)
      VALUES (?, ?, ?, ?, ?)
    `),
    getRewardsByMatch: db.prepare(`
      SELECT user_id, rank, amount FROM multiplayer_match_rewards WHERE match_id = ?
    `),
    getArchive: db.prepare('SELECT archive_key FROM multiplayer_match_archives WHERE archive_key = ?'),
    insertArchive: db.prepare(`
      INSERT OR IGNORE INTO multiplayer_match_archives
        (archive_key, match_id, room_code, finished_at, end_reason, winner_user_id, player_count, summary_json, archived_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `),
    ensureWallet: db.prepare('INSERT OR IGNORE INTO wallets (user_id, coins) VALUES (?, 0)'),
    creditWallet: db.prepare('UPDATE wallets SET coins = coins + ? WHERE user_id = ?'),
    insertTransaction: db.prepare(`
      INSERT INTO coin_transactions (user_id, game_id, payment_order_id, kind, amount, detail, created_at)
      VALUES (?, NULL, NULL, 'reward', ?, ?, ?)
    `),
  };

  function getRoom(code) {
    const normalizedCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    let room = rooms.get(normalizedCode);
    if (!room && normalizedCode) room = loadRoomFromDb(normalizedCode);
    if (!room) throw new RoomError('Room tidak ditemukan atau kode sudah tidak berlaku.');
    return room;
  }

  function getPlayer(room, userId) {
    const player = room.players.find(candidate => candidate.userId === userId);
    if (!player) throw new RoomError('Akun ini bukan anggota room.');
    return player;
  }

  function getTurnPlayer(room, userId) {
    if (room.status !== 'playing') throw new RoomError('Permainan sedang tidak menerima langkah.');
    const player = room.players[room.turnIndex];
    if (!player || player.userId !== userId) throw new RoomError('Belum giliran kamu.');
    if (player.forfeited) throw new RoomError('Pemain ini sudah forfeited dan tidak mendapat giliran.');
    return player;
  }

  function getLegalMoves(room, player) {
    return player.hand.flatMap(tile => getPlayableMoves(tile, room.leftEndSymbol, room.rightEndSymbol));
  }

  function compareRankedPlayers(room, a, b) {
    const aWinner = a.player.userId === room.winnerUserId;
    const bWinner = b.player.userId === room.winnerUserId;
    if (aWinner !== bWinner) return aWinner ? -1 : 1;
    if (b.player.score !== a.player.score) return b.player.score - a.player.score;
    const aHand = Array.isArray(a.player.hand) ? a.player.hand.length : 0;
    const bHand = Array.isArray(b.player.hand) ? b.player.hand.length : 0;
    if (aHand !== bHand) return aHand - bHand;
    return a.index - b.index;
  }

  function rankPlayerEntries(room, entries) {
    return entries
      .sort((a, b) => compareRankedPlayers(room, a, b))
      .map(({ player }, index) => ({ userId: player.userId, rank: index + 1 }));
  }

  /**
   * Match ranking for the result screen: every seated player is ranked, including
   * players who forfeited, so their score, statistics, and position stay visible.
   */
  function rankRoomPlayers(room) {
    return rankPlayerEntries(room, room.players.map((player, index) => ({ player, index })));
  }

  /**
   * FIX-07A reward ranking: forfeited players are excluded and the remaining
   * players are renumbered from 1, so the FIX-03 payout table (20/12/8/5) applies
   * to the players who actually finished the match, without rank gaps.
   */
  function rankRewardPlayers(room) {
    return rankPlayerEntries(
      room,
      room.players
        .map((player, index) => ({ player, index }))
        .filter(({ player }) => !player.forfeited),
    );
  }

  function isRewardEligible(room) {
    return room.status === 'finished'
      && Boolean(room.matchId)
      && (room.endReason === 'cards_exhausted' || room.endReason === 'blocked');
  }

  function playerAccuracy(stats) {
    const correct = Number(stats?.correct) || 0;
    const wrong = Number(stats?.wrong) || 0;
    const attempts = correct + wrong;
    return attempts > 0 ? Math.round((correct / attempts) * 100) : null;
  }

  /**
   * FIX-08 result archive. It keeps only the information needed to preserve
   * match history (identity, timing, end reason, ranks, scores, answer stats,
   * forfeit status, and rewards) and intentionally drops the large transient
   * state: questionPool, chain, hands, timers, and pending questions.
   */
  function buildMatchArchive(room, rewardMap = new Map()) {
    const ranks = new Map(rankRoomPlayers(room).map(({ userId, rank }) => [userId, rank]));
    const roomRewards = room.rewards && typeof room.rewards === 'object' ? room.rewards : {};
    return {
      matchId: room.matchId ?? null,
      code: room.code,
      hostUserId: room.hostUserId ?? null,
      settings: room.settings ?? null,
      createdAt: room.createdAt ?? null,
      startedAt: room.startedAt ?? null,
      finishedAt: room.finishedAt ?? null,
      endReason: room.endReason ?? null,
      isBlocked: Boolean(room.isBlocked),
      winnerUserId: room.winnerUserId ?? null,
      playerCount: room.players.length,
      players: room.players.map(player => {
        const reward = roomRewards[player.userId] ?? rewardMap.get(player.userId) ?? null;
        return {
          userId: player.userId,
          name: player.name,
          avatarIndex: player.avatarIndex,
          rank: ranks.get(player.userId) ?? null,
          score: player.score ?? 0,
          forfeited: Boolean(player.forfeited),
          handCount: Array.isArray(player.hand) ? player.hand.length : 0,
          stats: player.stats ?? emptyStats(),
          accuracy: playerAccuracy(player.stats),
          reward: reward ? { rank: reward.rank, amount: reward.amount } : null,
        };
      }),
    };
  }

  /**
   * Idempotent by match id (legacy rooms without one fall back to the room
   * code). Returns true only when the archive row exists after the call, so
   * callers never delete the only copy of a result that failed to archive.
   */
  function archiveMatch(room, fallbackFinishedAt = null) {
    if (!room || room.status !== 'finished') return false;
    const archiveKey = room.matchId ? `match:${room.matchId}` : `legacy:${room.code}`;
    if (statements.getArchive.get(archiveKey)) return true;

    const rewardRows = room.matchId
      ? statements.getRewardsByMatch.all(room.matchId)
      : [];
    const rewardMap = new Map(rewardRows.map(row => [
      Number(row.user_id),
      { rank: Number(row.rank), amount: Number(row.amount) },
    ]));
    const archivedAt = Date.now();
    // Legacy finished rooms predate finishedAt/matchId. Their best available
    // finish time is the last persisted updated_at, so keep that instead of
    // pretending the match ended when the archive ran.
    const finishedAt = Number(room.finishedAt) || Number(fallbackFinishedAt) || archivedAt;
    const summary = buildMatchArchive(room, rewardMap);
    if (summary.finishedAt === null || summary.finishedAt === undefined) {
      summary.finishedAt = finishedAt;
    }

    try {
      statements.insertArchive.run(
        archiveKey,
        room.matchId ?? null,
        room.code,
        finishedAt,
        room.endReason ?? null,
        room.winnerUserId ?? null,
        room.players.length,
        JSON.stringify(summary),
        archivedAt,
      );
    } catch (error) {
      console.error(`Unable to archive multiplayer result ${room.code}:`, error);
      return false;
    }
    return Boolean(statements.getArchive.get(archiveKey));
  }

  /**
   * Awards coins exactly once per (match, account). The reward row is the
   * idempotency key: the wallet is only credited when that row was newly inserted.
   * FIX-07A: rewards are ranked among non-forfeited players only, and the client
   * never supplies ranks or amounts.
   */
  function awardMultiplayerRewards(room) {
    if (!isRewardEligible(room)) return null;
    const rankings = rankRewardPlayers(room);
    const rewards = {};
    const awardedAt = Date.now();

    try {
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const { userId, rank } of rankings) {
          const amount = COIN_REWARDS[rank];
          if (!amount) continue;
          rewards[userId] = { rank, amount };
          const inserted = statements.insertReward.run(room.matchId, userId, rank, amount, awardedAt);
          if (inserted.changes !== 1) continue;
          statements.ensureWallet.run(userId);
          statements.creditWallet.run(amount, userId);
          statements.insertTransaction.run(userId, amount, `Hadiah multiplayer Juara ${rank}`, awardedAt);
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    } catch (error) {
      console.error('Unable to award multiplayer rewards:', error);
      return null;
    }

    room.rewards = rewards;
    return rewards;
  }

  function projectRoom(room, userId) {
    const player = room.players.find(candidate => candidate.userId === userId);
    if (!player) return null;
    const turnPlayer = room.players[room.turnIndex] ?? null;
    const currentPlayerMoves = room.status === 'playing' && turnPlayer?.userId === userId
      ? getLegalMoves(room, turnPlayer)
      : [];
    const ownActiveQuestion = room.activeQuestion?.userId === userId
      ? {
          ...questionView(room.activeQuestion),
          startedAt: room.activeQuestion.startedAt,
          expiresAt: room.activeQuestion.expiresAt,
        }
      : null;
    const ranks = room.status === 'finished'
      ? new Map(rankRoomPlayers(room).map(({ userId: rankedUserId, rank }) => [rankedUserId, rank]))
      : null;

    return {
      code: room.code,
      status: room.status,
      startedAt: room.startedAt ?? null,
      finishedAt: room.finishedAt ?? null,
      hostUserId: room.hostUserId,
      settings: room.settings,
      players: room.players.map(candidate => ({
        userId: candidate.userId,
        name: candidate.name,
        avatarIndex: candidate.avatarIndex,
        ready: candidate.ready,
        connected: candidate.connected,
        forfeited: candidate.forfeited,
        disconnectedAt: candidate.disconnectedAt ?? null,
        forfeitAt: candidate.forfeitAt ?? null,
        score: candidate.score,
        handCount: candidate.hand.length,
        rank: ranks?.get(candidate.userId) ?? null,
        ...(candidate.userId === userId ? { hand: candidate.hand } : {}),
        stats: candidate.stats,
      })),
      ownUserId: player.userId,
      matchId: room.matchId ?? null,
      reward: room.rewards?.[userId] ?? null,
      isHost: room.hostUserId === userId,
      currentPlayerUserId: turnPlayer?.userId ?? null,
      currentPlayerName: turnPlayer?.name ?? null,
      chain: room.chain,
      leftEndSymbol: room.leftEndSymbol,
      rightEndSymbol: room.rightEndSymbol,
      drawPileCount: room.drawPile.length,
      hand: player.hand,
      hasPlayableTile: currentPlayerMoves.length > 0,
      canDraw: room.status === 'playing'
        && turnPlayer?.userId === userId
        && currentPlayerMoves.length === 0
        && room.drawPile.length > 0
        && !room.activeQuestion,
      canPass: room.status === 'playing'
        && turnPlayer?.userId === userId
        && currentPlayerMoves.length === 0
        && !room.activeQuestion
        && (player.drewThisTurn || room.drawPile.length === 0),
      activeQuestion: ownActiveQuestion,
      questionOwnerName: room.activeQuestion
        ? room.players.find(candidate => candidate.userId === room.activeQuestion.userId)?.name ?? null
        : null,
      questionExpiresAt: room.activeQuestion?.expiresAt ?? null,
      answerResult: room.answerResult,
      usedQuestionIds: playerHistory(player).map(entry => entry.id),
      totalQuestionCount: room.questionPool.length,
      questionExhausted: room.questionExhausted,
      endReason: room.endReason ?? null,
      winnerUserId: room.winnerUserId,
      isBlocked: room.isBlocked,
      feedbackUntil: room.feedbackUntil,
    };
  }

  function broadcastRoom(room) {
    const socketIds = io.sockets.adapter.rooms.get(room.code);
    if (!socketIds) return;
    for (const socketId of socketIds) {
      const socket = io.sockets.sockets.get(socketId);
      if (!socket) continue;
      const view = projectRoom(room, socket.data.authUser.id);
      if (view) socket.emit('room:state', view);
    }
  }

  function clearRoomTimer(code) {
    const timer = roomTimers.get(code);
    if (timer) clearTimeout(timer);
    roomTimers.delete(code);
  }

  function clearForfeitTimer(code) {
    const timer = forfeitTimers.get(code);
    if (timer) clearTimeout(timer);
    forfeitTimers.delete(code);
  }

  function socketRoomSize(code) {
    const socketIds = io.sockets.adapter.rooms.get(code);
    return socketIds ? socketIds.size : 0;
  }

  /**
   * FIX-08 central removal path. It always clears both timers, detaches live
   * sockets, drops the in-memory room, and (by default) deletes the state row.
   * Reward, wallet, and ledger tables are never touched here.
   */
  function destroyRoom(code, reason, { force = false, deleteRow = true } = {}) {
    const room = rooms.get(code);
    if (!room) {
      if (deleteRow) statements.deleteRoom.run(code);
      return false;
    }
    if (!force && socketRoomSize(code) > 0) return false;

    clearRoomTimer(code);
    clearForfeitTimer(code);

    const socketIds = io.sockets.adapter.rooms.get(code);
    if (socketIds) {
      for (const socketId of Array.from(socketIds)) {
        const socket = io.sockets.sockets.get(socketId);
        if (!socket) continue;
        if (socket.data.roomCode === code) socket.data.roomCode = null;
        socket.emit('room:closed', { code, reason });
        socket.leave(code);
      }
    }

    rooms.delete(code);
    if (deleteRow) statements.deleteRoom.run(code);
    return true;
  }

  function activePlayers(room) {
    return room.players.filter(player => !player.forfeited);
  }

  /** Next seat that can still play, skipping players who forfeited. */
  function nextActiveIndex(room, fromIndex) {
    for (let step = 1; step <= room.players.length; step += 1) {
      const index = (fromIndex + step) % room.players.length;
      if (!room.players[index].forfeited) return index;
    }
    return fromIndex;
  }

  function isActiveMatch(room) {
    return room.status === 'playing' || room.status === 'answer_feedback';
  }

  function clearPlayerForfeitDeadlines(room) {
    room.players.forEach(player => {
      player.forfeitAt = null;
    });
  }

  function setPlayerDisconnected(room, player) {
    if (player.forfeited) return;
    player.connected = false;
    player.disconnectedAt = Date.now();
    player.forfeitAt = isActiveMatch(room) ? player.disconnectedAt + reconnectGraceMs : null;
  }

  function scheduleForfeit(room) {
    clearForfeitTimer(room.code);
    if (!isActiveMatch(room)) return;
    let nextDeadline = null;
    for (const player of room.players) {
      if (player.forfeited || player.connected || !Number.isFinite(player.forfeitAt)) continue;
      nextDeadline = nextDeadline === null ? player.forfeitAt : Math.min(nextDeadline, player.forfeitAt);
    }
    if (nextDeadline === null) return;

    const matchId = room.matchId;
    const timer = setTimeout(() => {
      if (forfeitTimers.get(room.code) === timer) forfeitTimers.delete(room.code);
      processForfeits(room, matchId);
    }, Math.max(0, nextDeadline - Date.now()));
    timer.unref?.();
    forfeitTimers.set(room.code, timer);
  }

  /**
   * Ends the game once fewer than two players can still take turns. With one
   * remaining player that player wins; with none there is no winner. Forfeit
   * endings intentionally reuse the existing reward eligibility rules, so they
   * do not mint new coins.
   */
  function finishForForfeits(room) {
    const remaining = activePlayers(room);
    room.activeQuestion = null;
    room.answerResult = null;
    room.feedbackUntil = null;
    room.questionExhausted = false;
    clearRoomTimer(room.code);
    if (remaining.length === 1) {
      finishGame(room, remaining[0], false, 'forfeit');
      return;
    }
    finishGameWithoutWinner(room);
  }

  function applyForfeits(room, now) {
    let changed = false;
    for (const player of room.players) {
      if (player.forfeited || player.connected) continue;
      if (!Number.isFinite(player.forfeitAt) || player.forfeitAt > now) continue;
      player.forfeited = true;
      player.forfeitAt = null;
      changed = true;
    }
    if (!changed) return false;

    const remaining = activePlayers(room);
    if (remaining.length < 2) {
      finishForForfeits(room);
      return true;
    }

    // If the player who forfeited was holding the turn (or its question), the
    // match continues with the next active seat.
    const current = room.players[room.turnIndex];
    if (current?.forfeited) {
      room.activeQuestion = null;
      room.answerResult = null;
      room.feedbackUntil = null;
      room.questionExhausted = false;
      room.status = 'playing';
      room.turnIndex = nextActiveIndex(room, room.turnIndex);
      clearRoomTimer(room.code);
    }
    return true;
  }

  function processForfeits(room, matchId) {
    if (rooms.get(room.code) !== room) return;
    if (!isActiveMatch(room)) return;
    if (matchId && room.matchId !== matchId) return;

    if (!applyForfeits(room, Date.now())) {
      scheduleForfeit(room);
      return;
    }
    persistRoom(room);
  }

  function refreshRoom(room) {
    if (rooms.get(room.code) !== room) return;
    scheduleRoom(room);
    scheduleForfeit(room);
    broadcastRoom(room);
  }

  function writeRoomRow(room, updatedAt) {
    statements.saveRoom.run(
      room.code,
      room.hostUserId,
      room.status,
      JSON.stringify(room),
      room.createdAt,
      updatedAt,
    );
  }

  /**
   * FIX-08 persistence guard: a deleted room must never be resurrected by a
   * late timer callback or a stale socket handler. Restores can also pass
   * `touch: false` to keep the original `updated_at` used by the TTL sweeper.
   */
  function persistRoom(room, { touch = true, updatedAt = null } = {}) {
    if (rooms.get(room.code) !== room) return;
    const now = Date.now();
    const stamp = touch ? now : (updatedAt ?? room.updatedAt ?? now);
    room.updatedAt = stamp;
    writeRoomRow(room, stamp);
    refreshRoom(room);
  }

  function finishGame(room, winner, isBlocked, endReason) {
    if (room.status === 'finished') return;
    room.finishedAt = Date.now();
    room.status = 'finished';
    room.isBlocked = isBlocked;
    room.endReason = endReason ?? (isBlocked ? 'blocked' : 'cards_exhausted');
    room.winnerUserId = winner.userId;
    winner.score += 20;
    room.feedbackUntil = null;
    room.rewards = null;
    clearRoomTimer(room.code);
    clearForfeitTimer(room.code);
    clearPlayerForfeitDeadlines(room);
    awardMultiplayerRewards(room);
    archiveMatch(room);
  }

  function finishGameWithoutWinner(room) {
    if (room.status === 'finished') return;
    room.finishedAt = Date.now();
    room.status = 'finished';
    room.isBlocked = false;
    room.endReason = 'forfeit';
    room.winnerUserId = null;
    room.feedbackUntil = null;
    room.rewards = null;
    clearRoomTimer(room.code);
    clearForfeitTimer(room.code);
    clearPlayerForfeitDeadlines(room);
    archiveMatch(room);
  }

  function selectWinner(room) {
    const candidates = activePlayers(room);
    const pool = candidates.length > 0 ? candidates : room.players;
    return pool.reduce((best, candidate) => (
      candidate.hand.length < best.hand.length
        || (candidate.hand.length === best.hand.length && candidate.score > best.score)
        ? candidate
        : best
    ));
  }

  function hasUnusedQuestion(room, player) {
    const usedKeys = usedQuestionKeys(player);
    return room.questionPool.some(question => !usedKeys.has(questionKey(question)));
  }

  function finishForExhaustedQuestions(room) {
    room.questionExhausted = true;
    room.activeQuestion = null;
    room.answerResult = null;
    finishGame(room, selectWinner(room), true, 'question_exhausted');
  }

  function completeFeedback(room) {
    if (rooms.get(room.code) !== room) return;
    if (room.status === 'finished') {
      room.feedbackUntil = null;
      persistRoom(room);
      return;
    }
    room.status = 'playing';
    room.activeQuestion = null;
    room.answerResult = null;
    room.feedbackUntil = null;
    room.questionExhausted = false;
    room.players[room.turnIndex].drewThisTurn = false;

    room.turnIndex = nextActiveIndex(room, room.turnIndex);
    persistRoom(room);
  }

  function resolveAnswer(room, selectedIndex, timedOut = false) {
    if (rooms.get(room.code) !== room) return;
    if (room.status !== 'playing' || !room.activeQuestion) return;
    const active = room.activeQuestion;
    const player = room.players.find(candidate => candidate.userId === active.userId);
    if (!player) throw new RoomError('Pemain yang sedang menjawab tidak ditemukan.');
    if (player.forfeited) return;
    const isCorrect = !timedOut && selectedIndex === active.correctIndex;
    const topicStats = player.stats.perTopic[active.topic];
    const elapsedSeconds = Math.max(0, Math.min(
      room.settings.timerDuration,
      Math.floor((Date.now() - active.startedAt) / 1000),
    ));

    player.stats.totalTimeSeconds += elapsedSeconds;
    topicStats.total += 1;
    if (isCorrect) {
      player.stats.correct += 1;
      topicStats.correct += 1;
      player.score += 10;

      const tile = player.hand.find(candidate => candidate.id === active.tileId);
      if (!tile) throw new RoomError('Kartu yang dipilih tidak lagi tersedia.');
      const placed = placeTileOnChain(
        room.chain,
        tile,
        active.end,
        active.matchedHalf,
        room.leftEndSymbol,
        room.rightEndSymbol,
      );
      room.chain = placed.newChain;
      room.leftEndSymbol = placed.newLeftSymbol;
      room.rightEndSymbol = placed.newRightSymbol;
      player.hand = player.hand.filter(candidate => candidate.id !== tile.id);
      room.passCount = 0;
    } else {
      player.stats.wrong += 1;
      if (timedOut) player.stats.timeouts += 1;
    }

    room.answerResult = {
      isCorrect,
      timeout: timedOut,
      selectedIndex: timedOut ? null : selectedIndex,
      correctIndex: active.correctIndex,
      explanation: active.explanation,
      playerUserId: player.userId,
      questionId: active.id,
    };
    if (isCorrect && player.hand.length === 0) {
      finishGame(room, player, false);
    } else {
      room.status = 'answer_feedback';
      room.feedbackUntil = Date.now() + FEEDBACK_DELAY_MS;
    }
    persistRoom(room);
  }

  function scheduleRoom(room) {
    clearRoomTimer(room.code);
    if (rooms.get(room.code) !== room) return;
    let callback;
    let delay;
    if (room.status === 'playing' && room.activeQuestion) {
      delay = Math.max(0, room.activeQuestion.expiresAt - Date.now());
      callback = () => {
        if (rooms.get(room.code) !== room) return;
        resolveAnswer(room, null, true);
      };
    } else if (room.status === 'answer_feedback' && room.feedbackUntil) {
      delay = Math.max(0, room.feedbackUntil - Date.now());
      callback = () => {
        if (rooms.get(room.code) !== room) return;
        completeFeedback(room);
      };
    } else {
      return;
    }

    const timer = setTimeout(callback, delay);
    timer.unref?.();
    roomTimers.set(room.code, timer);
  }

  function askQuestion(room, player, tile, move) {
    const question = pickUnusedQuestion(room.questionPool, usedQuestionKeys(player), randomInt);
    if (!question) {
      room.questionExhausted = true;
      return false;
    }

    const shuffledOptions = shuffleOptions(question.options);
    const startedAt = Date.now();
    playerHistory(player).push({ id: question.id, key: questionKey(question) });
    room.questionExhausted = false;
    room.activeQuestion = {
      id: question.id,
      userId: player.userId,
      tileId: tile.id,
      end: move.end,
      matchedHalf: move.tileHalf,
      topic: question.topic,
      subtopic: question.subtopic,
      difficulty: question.difficulty,
      question: question.question,
      options: shuffledOptions,
      correctIndex: shuffledOptions.indexOf(question.options[question.answerIndex]),
      explanation: question.explanation,
      startedAt,
      expiresAt: startedAt + room.settings.timerDuration * 1000,
    };
    return true;
  }

  function startGame(room) {
    room.matchId = randomBytes(24).toString('hex');
    room.rewards = null;
    room.startedAt = Date.now();
    room.finishedAt = null;
    const questionPool = questionPoolProvider(room.settings.topic, room.settings.difficulty);
    const tiles = generate28Tiles(room.settings.topic, room.settings.difficulty);
    const deal = dealGame(tiles, room.players.length);
    room.questionPool = questionPool;
    room.questionExhausted = false;
    room.endReason = null;
    room.chain = [deal.startingTile];
    room.leftEndSymbol = deal.leftEndSymbol;
    room.rightEndSymbol = deal.rightEndSymbol;
    room.drawPile = deal.drawPile;
    room.turnIndex = 0;
    room.passCount = 0;
    room.players.forEach((player, index) => {
      player.hand = deal.playerHands[index];
      player.score = 0;
      player.stats = emptyStats();
      player.drewThisTurn = false;
      player.questionHistory = [];
      player.forfeited = false;
      player.disconnectedAt = null;
      player.forfeitAt = null;
    });
    room.status = 'playing';
    room.activeQuestion = null;
    room.answerResult = null;
    room.winnerUserId = null;
    room.isBlocked = false;
    room.feedbackUntil = null;
  }

  function createRoom(user, payload = {}) {
    const topic = payload.topic;
    const difficulty = payload.difficulty;
    const timerDuration = payload.timerDuration;
    if (!['Campuran', ...['Geometri', 'Bilangan', 'Statistika']].includes(topic)
      || !['Mudah', 'Sedang', 'Sulit'].includes(difficulty)
      || ![30, 60, 90].includes(timerDuration)) {
      throw new RoomError('Materi, tingkat kesulitan, atau timer room tidak valid.');
    }

    let code;
    let attempts = 0;
    do {
      code = randomRoomCode();
      attempts += 1;
      if (attempts >= ROOM_CODE_MAX_ATTEMPTS && rooms.has(code)) {
        throw new RoomError('Tidak dapat membuat kode room baru. Coba lagi.');
      }
    } while (rooms.has(code));

    const room = {
      code,
      hostUserId: user.id,
      status: 'lobby',
      settings: { topic, difficulty, timerDuration },
      players: [{
        userId: user.id,
        name: user.username,
        avatarIndex: isAvatarIndex(payload.avatarIndex) ? payload.avatarIndex : 0,
        ready: true,
        connected: true,
        forfeited: false,
        disconnectedAt: null,
        forfeitAt: null,
        hand: [],
        score: 0,
        stats: emptyStats(),
        drewThisTurn: false,
        questionHistory: [],
      }],
      chain: [],
      leftEndSymbol: DOMINO_SYMBOLS[0],
      rightEndSymbol: DOMINO_SYMBOLS[0],
      drawPile: [],
      turnIndex: 0,
      passCount: 0,
      questionPool: [],
      questionExhausted: false,
      endReason: null,
      activeQuestion: null,
      answerResult: null,
      winnerUserId: null,
      isBlocked: false,
      feedbackUntil: null,
      matchId: null,
      rewards: null,
      createdAt: Date.now(),
      startedAt: null,
      finishedAt: null,
    };
    rooms.set(code, room);
    persistRoom(room);
    return room;
  }

  function joinRoom(code, user, payload = {}, reconnectOnly = false) {
    const room = getRoom(code);
    let player = room.players.find(candidate => candidate.userId === user.id);
    if (reconnectOnly && !player) throw new RoomError('Akun ini bukan anggota room yang dapat dipulihkan.');
    if (!player) {
      if (room.status !== 'lobby') throw new RoomError('Permainan sudah dimulai; hanya anggota room yang dapat kembali.');
      if (room.players.length >= 4) throw new RoomError('Room sudah mencapai batas 4 pemain.');
      player = {
        userId: user.id,
        name: user.username,
        avatarIndex: isAvatarIndex(payload.avatarIndex) ? payload.avatarIndex : room.players.length % 8,
        ready: false,
        connected: true,
        forfeited: false,
        disconnectedAt: null,
        forfeitAt: null,
        hand: [],
        score: 0,
        stats: emptyStats(),
        drewThisTurn: false,
        questionHistory: [],
      };
      room.players.push(player);
    } else {
      if (player.forfeited && room.status !== 'finished') {
        throw new RoomError('Batas waktu reconnect sudah berakhir; pemain ini forfeited.');
      }
      player.connected = true;
      player.disconnectedAt = null;
      player.forfeitAt = null;
      if (isAvatarIndex(payload.avatarIndex)) player.avatarIndex = payload.avatarIndex;
    }
    return room;
  }

  function toggleReady(room, userId) {
    if (room.status !== 'lobby') throw new RoomError('Status siap hanya dapat diubah di lobby.');
    const player = getPlayer(room, userId);
    if (room.hostUserId !== userId) player.ready = !player.ready;
  }

  function beginGame(room, userId) {
    if (room.hostUserId !== userId) throw new RoomError('Hanya host yang dapat memulai permainan.');
    if (room.status !== 'lobby') throw new RoomError('Room sudah dimulai.');
    if (room.players.length < 2 || room.players.length > 4) throw new RoomError('Permainan membutuhkan 2 sampai 4 pemain.');
    if (room.players.some(player => !player.connected || !player.ready)) {
      throw new RoomError('Semua pemain harus terhubung dan siap sebelum mulai.');
    }
    startGame(room);
  }

  function chooseTile(room, userId, payload) {
    const player = getTurnPlayer(room, userId);
    if (room.activeQuestion) throw new RoomError('Soal untuk giliran ini sedang dijawab.');
    const tile = player.hand.find(candidate => candidate.id === payload.tileId);
    if (!tile) throw new RoomError('Kartu tidak ada di tangan pemain ini.');
    const end = payload.end;
    if (end !== 'left' && end !== 'right') throw new RoomError('Ujung papan tidak valid.');
    const move = getPlayableMoves(tile, room.leftEndSymbol, room.rightEndSymbol)
      .find(candidate => candidate.end === end);
    if (!move) throw new RoomError('Simbol kartu tidak cocok dengan ujung papan tersebut.');
    if (!askQuestion(room, player, tile, move)) {
      finishForExhaustedQuestions(room);
    }
  }

  function drawTile(room, userId) {
    const player = getTurnPlayer(room, userId);
    if (room.activeQuestion) throw new RoomError('Selesaikan soal sebelum mengambil kartu.');
    if (getLegalMoves(room, player).length > 0) throw new RoomError('Kartu hanya dapat diambil jika tidak ada kartu yang bisa dimainkan.');
    if (room.drawPile.length === 0) throw new RoomError('Tumpukan kartu sudah habis; lewati giliran.');
    const tile = room.drawPile[0];
    const moves = getPlayableMoves(tile, room.leftEndSymbol, room.rightEndSymbol);
    if (moves.length === 1 && !hasUnusedQuestion(room, player)) {
      finishForExhaustedQuestions(room);
      return;
    }
    room.drawPile.shift();
    player.hand.push(tile);
    player.drewThisTurn = true;
    if (moves.length === 1 && !askQuestion(room, player, tile, moves[0])) {
      finishForExhaustedQuestions(room);
    }
  }

  function skipTurn(room, userId) {
    const player = getTurnPlayer(room, userId);
    if (room.activeQuestion) throw new RoomError('Selesaikan soal sebelum melewati giliran.');
    if (getLegalMoves(room, player).length > 0) throw new RoomError('Pemain masih memiliki kartu yang dapat dimainkan.');
    if (room.drawPile.length > 0 && !player.drewThisTurn) {
      throw new RoomError('Ambil satu kartu terlebih dahulu sebelum melewati giliran.');
    }
    room.passCount += 1;
    if (room.passCount >= activePlayers(room).length) {
      finishGame(room, selectWinner(room), true);
      return;
    }
    player.drewThisTurn = false;
    room.turnIndex = nextActiveIndex(room, room.turnIndex);
  }

  function migrateLobbyHost(room) {
    if (room.players.some(player => player.userId === room.hostUserId)) return false;
    const next = room.players[0];
    if (!next) return false;
    room.hostUserId = next.userId;
    next.ready = true;
    return true;
  }

  function removeLobbyPlayer(room, userId) {
    if (room.status !== 'lobby') throw new RoomError('Pemain tidak dapat dihapus setelah permainan dimulai.');
    room.players = room.players.filter(player => player.userId !== userId);
    if (room.players.length === 0) {
      destroyRoom(room.code, 'lobby_empty', { force: true });
      return;
    }
    migrateLobbyHost(room);
    persistRoom(room);
  }

  function activeRoomsForUser(userId) {
    const result = [];
    for (const room of rooms.values()) {
      if (!isActiveStatus(room.status)) continue;
      const player = room.players.find(candidate => candidate.userId === userId);
      if (player && !player.forfeited) result.push(room);
    }
    return result;
  }

  function activeRoomCount() {
    let count = 0;
    for (const room of rooms.values()) {
      if (isActiveStatus(room.status)) count += 1;
    }
    return count;
  }

  function enforceCreateLimits(userId) {
    if (maxRoomsPerUser > 0 && activeRoomsForUser(userId).length >= maxRoomsPerUser) {
      throw new RoomError('Kamu masih berada di room aktif lain. Keluar dari room tersebut sebelum membuat room baru.');
    }
    if (maxRooms > 0 && rooms.size >= maxRooms) {
      throw new RoomError('Server sedang penuh karena terlalu banyak room. Coba lagi nanti.');
    }
    if (maxActiveRooms > 0 && activeRoomCount() >= maxActiveRooms) {
      throw new RoomError('Terlalu banyak room aktif saat ini. Coba lagi nanti.');
    }
  }

  function pruneCreateAttempts(now) {
    if (createAttempts.size < 256) return;
    for (const [userId, record] of createAttempts) {
      if (record.resetAt <= now) createAttempts.delete(userId);
    }
  }

  function consumeCreateQuota(userId) {
    const now = Date.now();
    pruneCreateAttempts(now);
    const record = createAttempts.get(userId);
    if (!record || record.resetAt <= now) {
      createAttempts.set(userId, { count: 1, resetAt: now + createWindowMs });
      return;
    }
    if (record.count >= createLimit) {
      throw new RoomError('Terlalu banyak membuat room. Coba lagi beberapa saat lagi.');
    }
    record.count += 1;
  }

  function userHasOtherSocketInRoom(code, userId, exceptSocketId) {
    for (const candidate of io.sockets.sockets.values()) {
      if (candidate.id === exceptSocketId) continue;
      if (candidate.data.roomCode === code && candidate.data.authUser?.id === userId) return true;
    }
    return false;
  }

  /**
   * FIX-08 room switching: leave the previous lobby seat (with host migration),
   * apply the FIX-07 disconnect grace for active matches, and only mark the
   * connection for a finished room. Never leaves a ghost `connected` player.
   */
  function detachFromRoom(socket, userId, code) {
    const room = rooms.get(code);
    socket.leave(code);
    if (!room) return;
    const player = room.players.find(candidate => candidate.userId === userId);
    if (!player) return;
    if (userHasOtherSocketInRoom(code, userId, socket.id)) return;
    if (room.status === 'lobby') {
      removeLobbyPlayer(room, userId);
      return;
    }
    if (room.status === 'finished') {
      player.connected = false;
      player.disconnectedAt = null;
      player.forfeitAt = null;
      persistRoom(room);
      return;
    }
    setPlayerDisconnected(room, player);
    persistRoom(room);
  }

  /**
   * Shared restore normalization. It converts persisted players back to a
   * disconnected state, rebuilds legacy question history, and refreshes the
   * reconnect deadlines. Returns true when the state needed a write.
   */
  function hydrateRestoredRoom(room, row) {
    let changed = false;
    const now = Date.now();
    if (!Array.isArray(room.players)) {
      room.players = [];
      changed = true;
    }
    if (room.updatedAt === undefined) {
      room.updatedAt = row.updated_at;
      changed = true;
    }
    const legacyIds = new Set(Array.isArray(room.usedQuestionIds) ? room.usedQuestionIds : []);
    for (const player of room.players) {
      if (player.connected !== false) {
        player.connected = false;
        changed = true;
      }
      if (typeof player.forfeited !== 'boolean') {
        player.forfeited = false;
        changed = true;
      }
      if (room.status === 'lobby') {
        // A restarted server has no sockets: start a fresh lobby seat grace so
        // reconnecting clients are not evicted immediately.
        player.disconnectedAt = now;
        player.forfeitAt = null;
        changed = true;
      } else if (player.forfeited || !isActiveStatus(room.status)) {
        player.disconnectedAt = null;
        player.forfeitAt = null;
      } else {
        player.disconnectedAt = now;
        player.forfeitAt = now + reconnectGraceMs;
        changed = true;
      }
      if (!Array.isArray(player.questionHistory)) {
        player.questionHistory = (room.questionPool ?? [])
          .filter(question => legacyIds.has(question.id))
          .map(question => ({ id: question.id, key: questionKey(question) }));
        changed = true;
      }
    }
    if (room.endReason === undefined) {
      room.endReason = null;
      changed = true;
    }
    if (!room.matchId) {
      // Finished legacy rooms are never rewarded retroactively: without a
      // stable identity we cannot guarantee idempotency for their players.
      room.matchId = room.status === 'finished' ? null : randomBytes(24).toString('hex');
      changed = true;
    }
    if (room.rewards === undefined) {
      room.rewards = null;
      changed = true;
    }
    if (room.status === 'finished' && room.emptySince !== undefined) {
      delete room.emptySince;
    }
    return changed;
  }

  function lobbySeatExpired(player, now) {
    return !player.connected
      && !player.forfeited
      && Number.isFinite(player.disconnectedAt)
      && now - player.disconnectedAt >= lobbySeatTtlMs;
  }

  function sweepLobbySeats(room, now) {
    if (room.status !== 'lobby') return false;
    const expired = room.players.filter(player => lobbySeatExpired(player, now));
    if (expired.length === 0) return false;
    room.players = room.players.filter(player => !expired.includes(player));
    if (room.players.length === 0) {
      destroyRoom(room.code, 'lobby_seat_expired', { force: true });
      return true;
    }
    migrateLobbyHost(room);
    persistRoom(room);
    return true;
  }

  function sweepOrphanRows(now) {
    for (const row of statements.listRooms.all()) {
      if (rooms.has(row.code)) continue;
      try {
        if (row.status === 'lobby') {
          if (now - row.updated_at >= lobbyIdleTtlMs || now - row.created_at >= lobbyMaxAgeMs) {
            statements.deleteRoom.run(row.code);
          }
          continue;
        }
        if (row.status !== 'finished') continue;
        if (now - row.updated_at < finishedMemoryTtlMs) continue;
        const room = JSON.parse(row.state_json);
        if (!archiveMatch(room, row.updated_at)) continue;
        statements.deleteRoom.run(row.code);
      } catch (error) {
        console.error(`Unable to sweep multiplayer room ${row.code}:`, error);
      }
    }
  }

  /**
   * FIX-08 periodic sweeper. It never uses the lobby TTL for a match, never
   * removes a room with live sockets, and never removes an active match that
   * still has a valid FIX-07 reconnect deadline.
   */
  function sweepRooms(now = Date.now()) {
    for (const room of Array.from(rooms.values())) {
      if (rooms.get(room.code) !== room) continue;
      try {
        const sockets = socketRoomSize(room.code);

        if (room.status === 'lobby') {
          sweepLobbySeats(room, now);
          if (rooms.get(room.code) !== room) continue;
          if (now - room.createdAt >= lobbyMaxAgeMs) {
            destroyRoom(room.code, 'lobby_expired', { force: true });
            continue;
          }
          if (sockets === 0 && now - (room.updatedAt ?? room.createdAt) >= lobbyIdleTtlMs) {
            destroyRoom(room.code, 'lobby_idle');
          }
          continue;
        }

        if (room.status === 'finished') {
          if (sockets > 0) {
            room.emptySince = null;
            continue;
          }
          if (!Number.isFinite(room.emptySince)) {
            room.emptySince = now;
            continue;
          }
          if (now - room.emptySince < finishedMemoryTtlMs) continue;
          if (!archiveMatch(room)) {
            console.error(`Unable to archive finished room ${room.code}; keeping it for now.`);
            continue;
          }
          destroyRoom(room.code, 'finished_expired');
          continue;
        }

        // playing / answer_feedback
        if (sockets > 0) continue;
        const pendingGrace = room.players.some(player => (
          !player.forfeited
          && Number.isFinite(player.forfeitAt)
          && player.forfeitAt > now
        ));
        if (pendingGrace) continue;
        if (now - (room.updatedAt ?? now) >= activeAbandonedTtlMs) {
          destroyRoom(room.code, 'match_abandoned');
        }
      } catch (error) {
        console.error(`Unable to sweep multiplayer room ${room.code}:`, error);
      }
    }

    sweepOrphanRows(now);
    pruneCreateAttempts(now);
  }

  function loadRoomFromDb(code) {
    const row = statements.getRoomRow.get(code);
    if (!row) return null;
    let room;
    try {
      room = JSON.parse(row.state_json);
    } catch (error) {
      console.error(`Unable to load multiplayer room ${code}:`, error);
      return null;
    }
    if (!room || room.code !== code) return null;

    const now = Date.now();
    if (room.status === 'lobby'
      && (now - row.updated_at >= lobbyIdleTtlMs || now - row.created_at >= lobbyMaxAgeMs)) {
      statements.deleteRoom.run(code);
      return null;
    }

    const changed = hydrateRestoredRoom(room, row);
    if (room.status === 'finished') {
      // Finished history is never hydrated into memory. Archive it first (safe
      // copy), then drop an expired state row so a stale reconnect code cannot
      // resurrect a room that is past its retention window.
      const hadRewards = Boolean(room.rewards);
      if (isRewardEligible(room) && !hadRewards) awardMultiplayerRewards(room);
      const archived = archiveMatch(room, row.updated_at);
      const finishedAt = Number(room.finishedAt) || row.updated_at;
      if (archived && now - finishedAt >= finishedMemoryTtlMs) {
        statements.deleteRoom.run(code);
        return null;
      }
      rooms.set(code, room);
      if (!hadRewards) {
        room.updatedAt = row.updated_at;
        writeRoomRow(room, row.updated_at);
      }
      return room;
    }

    rooms.set(code, room);
    if (changed) {
      persistRoom(room, { touch: false, updatedAt: row.updated_at });
    } else {
      refreshRoom(room);
    }
    return room;
  }

  function perform(socket, acknowledgement, operation) {
    if (typeof acknowledgement !== 'function') return;
    try {
      const user = authenticate(socket.handshake.headers.cookie);
      if (!user || user.id !== socket.data.authUser.id) {
        socket.disconnect(true);
        acknowledgement({ ok: false, error: 'Sesi login tidak valid. Masuk kembali untuk melanjutkan.' });
        return;
      }
      const result = operation(user);
      acknowledgement({ ok: true, ...result });
    } catch (error) {
      if (error instanceof RoomError) {
        acknowledgement({ ok: false, error: error.message });
        return;
      }
      console.error('Multiplayer action failed:', error);
      acknowledgement({ ok: false, error: 'Server multiplayer gagal memproses langkah.' });
    }
  }

  function attachSocketToRoom(socket, room, user) {
    const previousCode = socket.data.roomCode;
    if (previousCode && previousCode !== room.code) {
      detachFromRoom(socket, user.id, previousCode);
    }
    socket.data.roomCode = room.code;
    socket.join(room.code);
    const player = room.players.find(candidate => candidate.userId === user.id);
    if (player) {
      player.connected = true;
      player.disconnectedAt = null;
      player.forfeitAt = null;
    }
    persistRoom(room);
    return { code: room.code };
  }

  io.use((socket, next) => {
    const user = authenticate(socket.handshake.headers.cookie);
    if (!user) {
      next(new Error('Sesi login tidak valid.'));
      return;
    }
    socket.data.authUser = user;
    next();
  });

  io.on('connection', socket => {
    socket.on('room:create', (payload, acknowledgement) => perform(socket, acknowledgement, user => {
      consumeCreateQuota(user.id);
      enforceCreateLimits(user.id);
      const room = createRoom(user, payload);
      return attachSocketToRoom(socket, room, user);
    }));

    socket.on('room:join', (payload, acknowledgement) => perform(socket, acknowledgement, user => {
      if (!payload || typeof payload.code !== 'string') throw new RoomError('Masukkan kode room yang valid.');
      const room = joinRoom(payload.code, user, payload);
      return attachSocketToRoom(socket, room, user);
    }));

    socket.on('room:reconnect', (payload, acknowledgement) => perform(socket, acknowledgement, user => {
      if (!payload || typeof payload.code !== 'string') throw new RoomError('Kode room untuk reconnect tidak valid.');
      const room = joinRoom(payload.code, user, payload, true);
      return attachSocketToRoom(socket, room, user);
    }));

    socket.on('room:ready', (_payload, acknowledgement) => perform(socket, acknowledgement, user => {
      const room = getRoom(socket.data.roomCode);
      toggleReady(room, user.id);
      persistRoom(room);
      return {};
    }));

    socket.on('room:start', (_payload, acknowledgement) => perform(socket, acknowledgement, user => {
      const room = getRoom(socket.data.roomCode);
      beginGame(room, user.id);
      persistRoom(room);
      return {};
    }));

    socket.on('game:play', (payload, acknowledgement) => perform(socket, acknowledgement, user => {
      const room = getRoom(socket.data.roomCode);
      if (!payload || typeof payload.tileId !== 'string') throw new RoomError('Kartu yang dipilih tidak valid.');
      chooseTile(room, user.id, payload);
      persistRoom(room);
      return {};
    }));

    socket.on('game:answer', (payload, acknowledgement) => perform(socket, acknowledgement, user => {
      const room = getRoom(socket.data.roomCode);
      getTurnPlayer(room, user.id);
      if (!room.activeQuestion || room.activeQuestion.userId !== user.id) {
        throw new RoomError('Tidak ada soal aktif untuk pemain ini.');
      }
      if (Date.now() >= room.activeQuestion.expiresAt) {
        resolveAnswer(room, null, true);
        throw new RoomError('Waktu menjawab telah habis.');
      }
      if (!payload || payload.questionId !== room.activeQuestion.id
        || !Number.isInteger(payload.optionIndex)
        || payload.optionIndex < 0
        || payload.optionIndex > 3) {
        throw new RoomError('Jawaban tidak valid atau soal sudah tidak aktif.');
      }
      resolveAnswer(room, payload.optionIndex);
      return {};
    }));

    socket.on('game:draw', (_payload, acknowledgement) => perform(socket, acknowledgement, user => {
      const room = getRoom(socket.data.roomCode);
      drawTile(room, user.id);
      persistRoom(room);
      return {};
    }));

    socket.on('game:skip', (_payload, acknowledgement) => perform(socket, acknowledgement, user => {
      const room = getRoom(socket.data.roomCode);
      skipTurn(room, user.id);
      persistRoom(room);
      return {};
    }));

    socket.on('room:leave', (_payload, acknowledgement) => perform(socket, acknowledgement, user => {
      const room = getRoom(socket.data.roomCode);
      const socketRoomCode = room.code;
      socket.leave(socketRoomCode);
      socket.data.roomCode = null;
      const player = getPlayer(room, user.id);
      setPlayerDisconnected(room, player);
      if (room.status === 'lobby') removeLobbyPlayer(room, user.id);
      else persistRoom(room);
      return { left: true };
    }));

    socket.on('disconnect', () => {
      const code = socket.data.roomCode;
      if (!code) return;
      const room = rooms.get(code);
      if (!room) return;
      const userId = socket.data.authUser.id;
      const anotherConnection = [...io.sockets.sockets.values()].some(candidate => (
        candidate.id !== socket.id
        && candidate.data.roomCode === code
        && candidate.data.authUser.id === userId
      ));
      if (anotherConnection) return;
      const player = room.players.find(candidate => candidate.userId === userId);
      if (!player) return;
      setPlayerDisconnected(room, player);
      persistRoom(room);
    });
  });

  for (const row of statements.listRooms.all()) {
    const now = Date.now();
    let room;
    try {
      room = JSON.parse(row.state_json);
    } catch (error) {
      // A corrupt row is quarantined by being skipped: it must never block the
      // restore of every other room.
      console.error(`Unable to restore multiplayer room ${row.code}:`, error);
      continue;
    }

    try {
      if (!room || room.code !== row.code) {
        console.error(`Unable to restore multiplayer room ${row.code}: state does not match the row.`);
        continue;
      }
      const changed = hydrateRestoredRoom(room, row);

      if (room.status === 'finished') {
        // Finished history is archived and kept out of memory. The state row is
        // retained for a short reconnect window, then removed by the sweeper.
        const hadRewards = Boolean(room.rewards);
        if (isRewardEligible(room) && !hadRewards) awardMultiplayerRewards(room);
        const archived = archiveMatch(room, row.updated_at);
        const finishedAt = Number(room.finishedAt) || row.updated_at;
        if (archived && now - finishedAt >= finishedMemoryTtlMs) {
          statements.deleteRoom.run(row.code);
          continue;
        }
        if (changed || !hadRewards) {
          room.updatedAt = row.updated_at;
          writeRoomRow(room, row.updated_at);
        }
        continue;
      }

      if (room.status === 'lobby'
        && (now - row.updated_at >= lobbyIdleTtlMs || now - row.created_at >= lobbyMaxAgeMs)) {
        statements.deleteRoom.run(row.code);
        continue;
      }

      rooms.set(row.code, room);
      if (changed) persistRoom(room, { touch: false, updatedAt: row.updated_at });
      else refreshRoom(room);
    } catch (error) {
      console.error(`Unable to restore multiplayer room ${row.code}:`, error);
      rooms.delete(row.code);
    }
  }

  const sessionSweep = setInterval(() => {
    for (const socket of io.sockets.sockets.values()) {
      if (!authenticate(socket.handshake.headers.cookie)) socket.disconnect(true);
    }
  }, 30000);
  sessionSweep.unref?.();

  let roomSweep = null;
  if (sweepIntervalMs > 0) {
    roomSweep = setInterval(() => sweepRooms(), sweepIntervalMs);
    roomSweep.unref?.();
  }

  return {
    close() {
      clearInterval(sessionSweep);
      if (roomSweep) clearInterval(roomSweep);
      for (const timer of roomTimers.values()) clearTimeout(timer);
      roomTimers.clear();
      for (const timer of forfeitTimers.values()) clearTimeout(timer);
      forfeitTimers.clear();
      createAttempts.clear();
    },
    /** Test/operations hook: run one deterministic TTL pass. */
    sweep(now = Date.now()) {
      sweepRooms(now);
    },
    stats() {
      const byStatus = { lobby: 0, playing: 0, answer_feedback: 0, finished: 0 };
      for (const room of rooms.values()) {
        byStatus[room.status] = (byStatus[room.status] ?? 0) + 1;
      }
      return { rooms: rooms.size, byStatus };
    },
    /** Close a room immediately (used by tests and administrative tooling). */
    closeRoom(code, reason = 'closed_by_server') {
      const normalized = typeof code === 'string' ? code.trim().toUpperCase() : '';
      return destroyRoom(normalized, reason, { force: true });
    },
  };
}
