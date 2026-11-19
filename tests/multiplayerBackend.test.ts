import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { Server } from 'socket.io';
import { io as createClient } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import test from 'node:test';
import { authenticateSocketSession, createAuthApp } from '../server/app.js';
import { attachMultiplayer } from '../server/multiplayer.js';
import { getPlayableMoves } from '../src/game/engine.ts';
import type { MultiplayerActionResponse, MultiplayerRoomState } from '../src/game/multiplayerApi';
import type { MathQuestion } from '../src/types';
import { DOMINO_SYMBOLS } from '../src/types';

const origin = 'http://localhost:3000';

function seedUser(db: DatabaseSync, username: string) {
  const result = db.prepare(`
    INSERT INTO users (username, username_norm, email, email_norm, password_salt, password_hash, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(username, username.toLowerCase(), `${username}@example.com`, `${username}@example.com`, randomBytes(16), randomBytes(64), Date.now());
  const sessionId = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (id_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .run(createHash('sha256').update(sessionId).digest('hex'), result.lastInsertRowid, Date.now() + 60000, Date.now());
  return {
    cookie: `mathmino.sid=${sessionId}`,
    userId: Number(result.lastInsertRowid),
  };
}

function connectClient(url: string, cookie: string): Promise<Socket> {
  const client = createClient(url, {
    extraHeaders: { Cookie: cookie },
    transports: ['websocket'],
    reconnection: false,
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Socket connection timed out')), 5000);
    client.once('connect', () => {
      clearTimeout(timer);
      resolve(client);
    });
    client.once('connect_error', error => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

async function disconnectClients(clients: Socket[]) {
  clients.forEach(client => client.disconnect());
  // Let the server process disconnect handlers before statements are finalized.
  await new Promise(resolve => setTimeout(resolve, 50));
}

function nextRoomState(socket: Socket, predicate: (state: MultiplayerRoomState) => boolean) {
  return new Promise<MultiplayerRoomState>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('room:state', listener);
      reject(new Error('Room state update timed out'));
    }, 5000);
    const listener = (state: MultiplayerRoomState) => {
      if (!predicate(state)) return;
      clearTimeout(timer);
      socket.off('room:state', listener);
      resolve(state);
    };
    socket.on('room:state', listener);
  });
}

function action(socket: Socket, event: string, payload: unknown = {}) {
  return new Promise<MultiplayerActionResponse>((resolve, reject) => {
    socket.timeout(5000).emit(event, payload, (error: Error | null, response: MultiplayerActionResponse) => {
      if (error) reject(error);
      else resolve(response);
    });
  });
}

test('multiplayer rooms authenticate players, keep hands private, validate turns, and restore progress', async () => {
  const db = new DatabaseSync(':memory:');
  const app = createAuthApp({ db, allowedOrigins: [origin] });
  const server = createServer(app);
  const io = new Server(server, { cors: { origin, credentials: true } });
  const multiplayer = attachMultiplayer(io, {
    db,
    authenticate: (cookie: string | undefined) => authenticateSocketSession(db, cookie),
  });
  const hostIdentity = seedUser(db, 'host_user');
  const guestIdentity = seedUser(db, 'guest_user');
  const clients: Socket[] = [];

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}`;

  try {
    const host = await connectClient(url, hostIdentity.cookie);
    clients.push(host);
    const guest = await connectClient(url, guestIdentity.cookie);
    clients.push(guest);

    const hostRoomUpdate = nextRoomState(host, state => state.status === 'lobby');
    const created = await action(host, 'room:create', {
      topic: 'Campuran',
      difficulty: 'Sedang',
      timerDuration: 30,
      avatarIndex: 1,
    });
    assert.equal(created.ok, true);
    const initialLobby = await hostRoomUpdate;
    assert.equal(initialLobby.players.length, 1);
    assert.equal(initialLobby.isHost, true);

    const guestRoomUpdate = nextRoomState(guest, state => state.players.length === 2);
    const joined = await action(guest, 'room:join', { code: initialLobby.code, avatarIndex: 2 });
    assert.equal(joined.ok, true);
    await guestRoomUpdate;

    const hostLobbyUpdate = nextRoomState(host, state => state.players.length === 2);
    const ready = await action(guest, 'room:ready');
    assert.equal(ready.ok, true);
    const readyLobby = await hostLobbyUpdate;
    assert.equal(readyLobby.players.every(player => player.ready && player.connected), true);

    const hostStartUpdate = nextRoomState(host, state => state.status === 'playing');
    const guestStartUpdate = nextRoomState(guest, state => state.status === 'playing');
    const started = await action(host, 'room:start');
    assert.equal(started.ok, true);
    let hostState = await hostStartUpdate;
    let guestState = await guestStartUpdate;
    assert.ok(hostState.startedAt);
    assert.equal(hostState.finishedAt, null);
    assert.equal(guestState.startedAt, hostState.startedAt);
    assert.equal(hostState.players.reduce((sum, player) => sum + player.handCount, 0) + hostState.drawPileCount + hostState.chain.length, 28);
    assert.equal(hostState.hand.length, 7);
    assert.equal(guestState.hand.length, 7);
    assert.equal(hostState.players.find(player => player.userId === guestIdentity.userId)?.hand, undefined);
    assert.equal(guestState.players.find(player => player.userId === hostIdentity.userId)?.hand, undefined);

    const rejectedOutOfTurn = await action(guest, 'game:play', { tileId: guestState.hand[0].id, end: 'left' });
    assert.equal(rejectedOutOfTurn.ok, false);
    assert.match(rejectedOutOfTurn.error || '', /giliran/i);

    while (!hostState.hasPlayableTile && hostState.canDraw) {
      const stateUpdate = nextRoomState(host, state => state.drawPileCount < hostState.drawPileCount);
      const drawn = await action(host, 'game:draw');
      assert.equal(drawn.ok, true);
      hostState = await stateUpdate;
    }

    if (!hostState.activeQuestion) {
      const selectedTile = hostState.hand.find(tile => getPlayableMoves(tile, hostState.leftEndSymbol, hostState.rightEndSymbol).length > 0);
      assert(selectedTile, 'The starting player should have a playable tile after drawing from the remaining deck.');
      const move = getPlayableMoves(selectedTile, hostState.leftEndSymbol, hostState.rightEndSymbol)[0];
      const questionUpdate = nextRoomState(host, state => Boolean(state.activeQuestion));
      const guestQuestionUpdate = nextRoomState(guest, state => state.questionExpiresAt !== null);
      const competingRequest = action(host, 'game:play', { tileId: selectedTile.id, end: move.end });
      const acceptedRequest = action(host, 'game:play', { tileId: selectedTile.id, end: move.end });
      const responses = await Promise.all([competingRequest, acceptedRequest]);
      assert.equal(responses.filter(response => response.ok).length, 1);
      assert.equal(responses.filter(response => !response.ok).length, 1);
      hostState = await questionUpdate;
      guestState = await guestQuestionUpdate;
    }

    assert(hostState.activeQuestion);
    assert.equal(hostState.usedQuestionIds.length, 1);
    assert.equal(Object.hasOwn(hostState.activeQuestion, 'correctIndex'), false);
    assert.equal(guestState.activeQuestion, null);
    assert.equal(guestState.usedQuestionIds.length, 0);
    assert.equal(guestState.questionOwnerName, 'host_user');

    const storedRoom = db.prepare('SELECT state_json FROM multiplayer_rooms WHERE code = ?').get(hostState.code) as { state_json: string };
    const persistedState = JSON.parse(storedRoom.state_json) as {
      activeQuestion: { correctIndex: number; id: string };
    };
    assert.equal(persistedState.activeQuestion.id, hostState.activeQuestion.id);
    const wrongIndex = (persistedState.activeQuestion.correctIndex + 1) % 4;
    const answerUpdate = nextRoomState(host, state => state.status === 'answer_feedback');
    const answer = await action(host, 'game:answer', {
      questionId: hostState.activeQuestion.id,
      optionIndex: wrongIndex,
    });
    assert.equal(answer.ok, true);
    hostState = await answerUpdate;
    assert.equal(hostState.answerResult?.isCorrect, false);
    assert.equal(hostState.usedQuestionIds.length, 1);

    const turnUpdate = nextRoomState(host, state => state.status === 'playing' && state.currentPlayerUserId === guestIdentity.userId);
    await turnUpdate;
    const guestHandBeforeDisconnect = guestState.hand.map(tile => tile.id);
    const disconnectedUpdate = nextRoomState(host, state => state.players.find(player => player.userId === guestIdentity.userId)?.connected === false);
    guest.disconnect();
    await disconnectedUpdate;

    const reconnectedGuest = await connectClient(url, guestIdentity.cookie);
    clients.push(reconnectedGuest);
    const restoredState = nextRoomState(reconnectedGuest, state => state.status === 'playing' && state.players.some(player => player.userId === guestIdentity.userId && player.connected));
    const reconnect = await action(reconnectedGuest, 'room:reconnect', { code: hostState.code, avatarIndex: 2 });
    assert.equal(reconnect.ok, true);
    const restored = await restoredState;
    assert.deepEqual(restored.hand.map(tile => tile.id), guestHandBeforeDisconnect);
    assert.equal(restored.currentPlayerUserId, guestIdentity.userId);

    let guestTurnState = restored;
    while (!guestTurnState.hasPlayableTile && guestTurnState.canDraw) {
      const drawUpdate = nextRoomState(reconnectedGuest, state => state.drawPileCount < guestTurnState.drawPileCount);
      assert.equal((await action(reconnectedGuest, 'game:draw')).ok, true);
      guestTurnState = await drawUpdate;
    }
    if (!guestTurnState.activeQuestion) {
      const playableTile = guestTurnState.hand.find(tile => getPlayableMoves(tile, guestTurnState.leftEndSymbol, guestTurnState.rightEndSymbol).length > 0);
      assert(playableTile, 'The next player should have a playable tile after drawing from the remaining deck.');
      const move = getPlayableMoves(playableTile, guestTurnState.leftEndSymbol, guestTurnState.rightEndSymbol)[0];
      const questionUpdate = nextRoomState(reconnectedGuest, state => Boolean(state.activeQuestion));
      assert.equal((await action(reconnectedGuest, 'game:play', { tileId: playableTile.id, end: move.end })).ok, true);
      guestTurnState = await questionUpdate;
    }
    assert(guestTurnState.activeQuestion);
    assert.equal(guestTurnState.usedQuestionIds.length, 1);
    assert.equal(new Set(guestTurnState.usedQuestionIds).size, 1);

    const activeGuestQuestion = guestTurnState.activeQuestion;
    const hostPlacementUpdate = nextRoomState(host, state => (
      state.status === 'answer_feedback'
      && state.answerResult?.questionId === activeGuestQuestion.id
    ));
    const guestPlacementUpdate = nextRoomState(reconnectedGuest, state => (
      state.status === 'answer_feedback'
      && state.answerResult?.questionId === activeGuestQuestion.id
    ));
    const storedGuestRoom = db.prepare('SELECT state_json FROM multiplayer_rooms WHERE code = ?').get(hostState.code) as { state_json: string };
    const guestCorrectIndex = (JSON.parse(storedGuestRoom.state_json) as {
      activeQuestion: { correctIndex: number };
    }).activeQuestion.correctIndex;
    const guestHandCountBefore = guestTurnState.hand.length;
    const guestScoreBefore = guestTurnState.players.find(player => player.userId === guestIdentity.userId)?.score;
    assert.equal((await action(reconnectedGuest, 'game:answer', {
      questionId: activeGuestQuestion.id,
      optionIndex: guestCorrectIndex,
    })).ok, true);

    const [hostAfterPlacement, guestAfterPlacement] = await Promise.all([
      hostPlacementUpdate,
      guestPlacementUpdate,
    ]);
    assert.equal(hostAfterPlacement.chain.length, guestAfterPlacement.chain.length);
    assert.equal(hostAfterPlacement.chain.length, guestTurnState.chain.length + 1);
    assert.equal(hostAfterPlacement.players.find(player => player.userId === guestIdentity.userId)?.score, (guestScoreBefore ?? 0) + 10);
    assert.equal(hostAfterPlacement.usedQuestionIds.length, 1);
    assert.equal(guestAfterPlacement.usedQuestionIds.length, 1);
    assert.equal(guestAfterPlacement.hand.length, guestHandCountBefore - 1);
    assert.equal(hostAfterPlacement.players.find(player => player.userId === guestIdentity.userId)?.hand, undefined);
  } finally {
    await disconnectClients(clients);
    multiplayer.close();
    await new Promise<void>(resolve => io.close(() => resolve()));
    db.close();
  }
});

test('a three-player room synchronizes its shared board and turn state to every player', async () => {
  const db = new DatabaseSync(':memory:');
  const app = createAuthApp({ db, allowedOrigins: [origin] });
  const server = createServer(app);
  const io = new Server(server, { cors: { origin, credentials: true } });
  const multiplayer = attachMultiplayer(io, {
    db,
    authenticate: (cookie: string | undefined) => authenticateSocketSession(db, cookie),
  });
  const identities = ['host_three', 'guest_three_a', 'guest_three_b'].map(username => seedUser(db, username));
  const clients: Socket[] = [];

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}`;

  try {
    for (const identity of identities) clients.push(await connectClient(url, identity.cookie));
    const [host, second, third] = clients;
    const lobbyUpdate = nextRoomState(host, state => state.status === 'lobby');
    assert.equal((await action(host, 'room:create', {
      topic: 'Campuran',
      difficulty: 'Sedang',
      timerDuration: 30,
      avatarIndex: 0,
    })).ok, true);
    const lobby = await lobbyUpdate;

    for (const [index, player] of [second, third].entries()) {
      const stateUpdate = nextRoomState(host, state => state.players.length === index + 2);
      assert.equal((await action(player, 'room:join', { code: lobby.code, avatarIndex: index + 1 })).ok, true);
      await stateUpdate;
      assert.equal((await action(player, 'room:ready')).ok, true);
    }

    const gameStates = clients.map(client => nextRoomState(client, state => state.status === 'playing'));
    assert.equal((await action(host, 'room:start')).ok, true);
    const states = await Promise.all(gameStates);
    for (const state of states) {
      assert.equal(state.players.length, 3);
      assert.ok(state.startedAt);
      assert.equal(state.finishedAt, null);
      assert.equal(state.players.reduce((sum, player) => sum + player.handCount, 0), 15);
      assert.equal(state.drawPileCount + state.chain.length, 13);
      assert.equal(state.hand.length, 5);
      assert.equal(state.players.filter(player => player.hand !== undefined).length, 1);
      assert.equal(state.currentPlayerUserId, states[0].currentPlayerUserId);
      assert.deepEqual(state.chain, states[0].chain);
    }
  } finally {
    await disconnectClients(clients);
    multiplayer.close();
    await new Promise<void>(resolve => io.close(() => resolve()));
    db.close();
  }
});

test('a room starts with four players and rejects a fifth player', async () => {
  const db = new DatabaseSync(':memory:');
  const app = createAuthApp({ db, allowedOrigins: [origin] });
  const server = createServer(app);
  const io = new Server(server, { cors: { origin, credentials: true } });
  const multiplayer = attachMultiplayer(io, {
    db,
    authenticate: (cookie: string | undefined) => authenticateSocketSession(db, cookie),
  });
  const identities = ['host_four', 'guest_two', 'guest_three', 'guest_four', 'guest_five']
    .map(username => seedUser(db, username));
  const clients: Socket[] = [];

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}`;

  try {
    for (const identity of identities) clients.push(await connectClient(url, identity.cookie));
    const [host, second, third, fourth, fifth] = clients;
    const initialUpdate = nextRoomState(host, state => state.status === 'lobby');
    assert.equal((await action(host, 'room:create', {
      topic: 'Geometri',
      difficulty: 'Mudah',
      timerDuration: 30,
      avatarIndex: 0,
    })).ok, true);
    const initialRoom = await initialUpdate;

    for (const [index, player] of [second, third, fourth].entries()) {
      const stateUpdate = nextRoomState(host, state => state.players.length === index + 2);
      assert.equal((await action(player, 'room:join', { code: initialRoom.code, avatarIndex: index + 1 })).ok, true);
      await stateUpdate;
    }

    const overCapacity = await action(fifth, 'room:join', { code: initialRoom.code, avatarIndex: 4 });
    assert.equal(overCapacity.ok, false);
    assert.match(overCapacity.error || '', /batas 4/i);

    for (const player of [second, third, fourth]) {
      assert.equal((await action(player, 'room:ready')).ok, true);
    }
    const gameStates = clients.slice(0, 4).map(client => nextRoomState(client, state => state.status === 'playing'));
    assert.equal((await action(host, 'room:start')).ok, true);
    const states = await Promise.all(gameStates);
    for (const state of states) {
      assert.equal(state.players.length, 4);
      assert.ok(state.startedAt);
      assert.equal(state.finishedAt, null);
      assert.equal(state.startedAt, states[0].startedAt);
      assert.equal(state.players.reduce((sum, player) => sum + player.handCount, 0), 20);
      assert.equal(state.drawPileCount + state.chain.length, 8);
      assert.equal(state.hand.length, 5);
      assert.equal(state.players.filter(player => player.hand !== undefined).length, 1);
    }
  } finally {
    await disconnectClients(clients);
    multiplayer.close();
    await new Promise<void>(resolve => io.close(() => resolve()));
    db.close();
  }
});

function makeQuestion(id: string, question: string): MathQuestion {
  return {
    id,
    topic: 'Geometri',
    subtopic: 'sudut',
    difficulty: 'Mudah',
    question,
    options: ['1', '2', '3', '4'],
    answerIndex: 0,
    explanation: 'Jawaban contoh.',
  };
}

interface PoolRoomContext {
  host: Socket;
  guest: Socket;
  hostId: number;
  guestId: number;
  code: string;
  db: DatabaseSync;
  hostState: MultiplayerRoomState;
  guestState: MultiplayerRoomState;
  close: () => Promise<void>;
}

async function openPoolRoom(pool: MathQuestion[]): Promise<PoolRoomContext> {
  const db = new DatabaseSync(':memory:');
  const app = createAuthApp({ db, allowedOrigins: [origin] });
  const server = createServer(app);
  const io = new Server(server, { cors: { origin, credentials: true } });
  const multiplayer = attachMultiplayer(io, {
    db,
    authenticate: (cookie: string | undefined) => authenticateSocketSession(db, cookie),
    questionPoolProvider: () => pool,
  });
  const hostIdentity = seedUser(db, 'pool_host');
  const guestIdentity = seedUser(db, 'pool_guest');
  let host: Socket | null = null;
  let guest: Socket | null = null;

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}`;

  try {
    host = await connectClient(url, hostIdentity.cookie);
    guest = await connectClient(url, guestIdentity.cookie);

    const lobbyUpdate = nextRoomState(host, state => state.status === 'lobby');
    assert.equal((await action(host, 'room:create', {
      topic: 'Geometri',
      difficulty: 'Mudah',
      timerDuration: 90,
      avatarIndex: 0,
    })).ok, true);
    const lobby = await lobbyUpdate;

    const joinedUpdates = [host, guest].map(client => nextRoomState(client, state => state.players.length === 2));
    assert.equal((await action(guest, 'room:join', { code: lobby.code, avatarIndex: 1 })).ok, true);
    await Promise.all(joinedUpdates);

    const readyUpdate = nextRoomState(host, state => state.players.every(player => player.ready && player.connected));
    assert.equal((await action(guest, 'room:ready')).ok, true);
    await readyUpdate;

    const startUpdates = [host, guest].map(client => nextRoomState(client, state => state.status === 'playing'));
    assert.equal((await action(host, 'room:start')).ok, true);
    const [hostState, guestState] = await Promise.all(startUpdates);

    return {
      host,
      guest,
      hostId: hostIdentity.userId,
      guestId: guestIdentity.userId,
      code: lobby.code,
      db,
      hostState,
      guestState,
      close: async () => {
        await disconnectClients([host, guest].filter((client): client is Socket => Boolean(client)));
        multiplayer.close();
        await new Promise<void>(resolve => io.close(() => resolve()));
        db.close();
      },
    };
  } catch (error) {
    await disconnectClients([host, guest].filter((client): client is Socket => Boolean(client)));
    multiplayer.close();
    await new Promise<void>(resolve => io.close(() => resolve()));
    db.close();
    throw error;
  }
}

function findPlayable(state: MultiplayerRoomState) {
  for (const tile of state.hand) {
    const move = getPlayableMoves(tile, state.leftEndSymbol, state.rightEndSymbol)[0];
    if (move) return { tile, move };
  }
  return null;
}

async function playTurnToQuestion(socket: Socket, initialState: MultiplayerRoomState) {
  let state = initialState;
  while (state.status === 'playing' && !state.activeQuestion) {
    const playable = findPlayable(state);
    if (playable) {
      const update = nextRoomState(socket, next => Boolean(next.activeQuestion) || next.status === 'finished');
      const response = await action(socket, 'game:play', {
        tileId: playable.tile.id,
        end: playable.move.end,
      });
      assert.equal(response.ok, true);
      return { state: await update, tileId: playable.tile.id, end: playable.move.end };
    }
    if (state.canDraw) {
      const previousCount = state.drawPileCount;
      const update = nextRoomState(socket, next => (
        next.activeQuestion !== null || next.drawPileCount < previousCount || next.status === 'finished'
      ));
      assert.equal((await action(socket, 'game:draw')).ok, true);
      state = await update;
      continue;
    }
    throw new Error('The current player cannot reach a question from this state.');
  }
  return { state, tileId: null, end: null };
}

function correctIndexFor(db: DatabaseSync, code: string) {
  const row = db.prepare('SELECT state_json FROM multiplayer_rooms WHERE code = ?').get(code) as {
    state_json: string;
  };
  return (JSON.parse(row.state_json) as {
    activeQuestion: { correctIndex: number };
  }).activeQuestion.correctIndex;
}

async function answerQuestion(
  socket: Socket,
  state: MultiplayerRoomState,
  code: string,
  db: DatabaseSync,
  correctly: boolean,
) {
  assert(state.activeQuestion);
  const activeQuestion = state.activeQuestion;
  const correctIndex = correctIndexFor(db, code);
  const update = nextRoomState(socket, next => (
    next.status === 'answer_feedback' && next.answerResult?.questionId === activeQuestion.id
  ));
  const response = await action(socket, 'game:answer', {
    questionId: activeQuestion.id,
    optionIndex: correctly ? correctIndex : (correctIndex + 1) % 4,
  });
  assert.equal(response.ok, true);
  return update;
}

test('multiplayer keeps per-player question histories, allows the same card, and varies questions across cards', async () => {
  const context = await openPoolRoom([
    makeQuestion('mp-a', 'Soal multiplayer A'),
    makeQuestion('mp-b', 'Soal multiplayer B'),
    makeQuestion('mp-c', 'Soal multiplayer C'),
  ]);

  try {
    const { host, guest, hostId, guestId, db } = context;
    let hostState = context.hostState;
    let guestState = context.guestState;

    const hostFirst = await playTurnToQuestion(host, hostState);
    assert(hostFirst.state.activeQuestion);
    const hostFirstQuestionId = hostFirst.state.activeQuestion.id;
    assert.equal(hostFirst.state.usedQuestionIds.length, 1);
    await answerQuestion(host, hostFirst.state, context.code, db, false);

    hostState = await nextRoomState(host, state => (
      state.status === 'playing' && state.currentPlayerUserId === guestId
    ));
    guestState = await nextRoomState(guest, state => (
      state.status === 'playing' && state.currentPlayerUserId === guestId
    ));

    const guestFirst = await playTurnToQuestion(guest, guestState);
    assert(guestFirst.state.activeQuestion);
    const guestFirstQuestionId = guestFirst.state.activeQuestion.id;
    assert.equal(guestFirst.state.usedQuestionIds.length, 1);
    await answerQuestion(guest, guestFirst.state, context.code, db, false);

    hostState = await nextRoomState(host, state => (
      state.status === 'playing' && state.currentPlayerUserId === hostId
    ));
    guestState = await nextRoomState(guest, state => (
      state.status === 'playing' && state.currentPlayerUserId === hostId
    ));

    // Same domino card as the first attempt, but a different question for the same player.
    const hostSecondUpdate = nextRoomState(host, state => Boolean(state.activeQuestion));
    const hostSecondResponse = await action(host, 'game:play', {
      tileId: hostFirst.tileId,
      end: hostFirst.end,
    });
    assert.equal(hostSecondResponse.ok, true);
    hostState = await hostSecondUpdate;
    assert(hostState.activeQuestion);
    const hostSecondQuestionId = hostState.activeQuestion.id;
    assert.notEqual(hostSecondQuestionId, hostFirstQuestionId);
    assert.equal(hostState.usedQuestionIds.length, 2);
    await answerQuestion(host, hostState, context.code, db, true);

    hostState = await nextRoomState(host, state => (
      state.status === 'playing' && state.currentPlayerUserId === guestId
    ));
    guestState = await nextRoomState(guest, state => (
      state.status === 'playing' && state.currentPlayerUserId === guestId
    ));

    const guestSecond = await playTurnToQuestion(guest, guestState);
    assert(guestSecond.state.activeQuestion);
    assert.notEqual(guestSecond.state.activeQuestion.id, guestFirstQuestionId);
    assert.equal(guestSecond.state.usedQuestionIds.length, 2);
    await answerQuestion(guest, guestSecond.state, context.code, db, false);

    hostState = await nextRoomState(host, state => (
      state.status === 'playing' && state.currentPlayerUserId === hostId
    ));
    guestState = await nextRoomState(guest, state => (
      state.status === 'playing' && state.currentPlayerUserId === hostId
    ));

    // The first card was placed, so this turn necessarily uses a different card.
    const hostThird = await playTurnToQuestion(host, hostState);
    assert(hostThird.state.activeQuestion);
    const hostThirdQuestionId = hostThird.state.activeQuestion.id;
    assert.notEqual(hostThird.tileId, hostFirst.tileId);
    assert.notEqual(hostThirdQuestionId, hostFirstQuestionId);
    assert.notEqual(hostThirdQuestionId, hostSecondQuestionId);
    assert.equal(hostThird.state.usedQuestionIds.length, 3);
    assert.equal(hostThird.state.totalQuestionCount, 3);
    await answerQuestion(host, hostThird.state, context.code, db, false);

    hostState = await nextRoomState(host, state => (
      state.status === 'playing' && state.currentPlayerUserId === guestId
    ));
    guestState = await nextRoomState(guest, state => (
      state.status === 'playing' && state.currentPlayerUserId === guestId
    ));

    const guestThird = await playTurnToQuestion(guest, guestState);
    assert(guestThird.state.activeQuestion);
    assert.notEqual(guestThird.state.activeQuestion.id, guestFirstQuestionId);
    assert.notEqual(guestThird.state.activeQuestion.id, guestSecond.state.activeQuestion.id);
    assert.equal(guestThird.state.usedQuestionIds.length, 3);
    await answerQuestion(guest, guestThird.state, context.code, db, false);

    hostState = await nextRoomState(host, state => (
      state.status === 'playing' && state.currentPlayerUserId === hostId
    ));
    guestState = await nextRoomState(guest, state => (
      state.status === 'playing' && state.currentPlayerUserId === hostId
    ));

    // Both players have consumed the whole pool, and neither history repeats.
    assert.equal(hostState.usedQuestionIds.length, 3);
    assert.equal(guestState.usedQuestionIds.length, 3);
    assert.equal(hostState.totalQuestionCount, 3);
  } finally {
    await context.close();
  }
});

test('multiplayer lets player B receive a question already seen by player A, ends explicitly on exhaustion, and resets history in a new game', async () => {
  const context = await openPoolRoom([makeQuestion('only-question', 'Satu-satunya soal untuk room ini')]);

  try {
    const { host, guest, hostId, guestId, db } = context;

    const hostFirst = await playTurnToQuestion(host, context.hostState);
    assert.equal(hostFirst.state.activeQuestion?.id, 'only-question');
    await answerQuestion(host, hostFirst.state, context.code, db, false);

    await nextRoomState(host, state => state.status === 'playing' && state.currentPlayerUserId === guestId);
    const guestTurn = await nextRoomState(guest, state => (
      state.status === 'playing' && state.currentPlayerUserId === guestId
    ));

    // Player B is allowed to receive the same question that player A already saw.
    const guestFirst = await playTurnToQuestion(guest, guestTurn);
    assert.equal(guestFirst.state.activeQuestion?.id, 'only-question');
    assert.equal(guestFirst.state.usedQuestionIds.length, 1);
    await answerQuestion(guest, guestFirst.state, context.code, db, false);

    const hostTurn = await nextRoomState(host, state => (
      state.status === 'playing' && state.currentPlayerUserId === hostId
    ));
    assert.equal(hostTurn.usedQuestionIds.length, 1);

    const finishedUpdate = nextRoomState(host, state => state.status === 'finished');
    const exhaustedResponse = await action(host, 'game:play', {
      tileId: hostFirst.tileId,
      end: hostFirst.end,
    });
    assert.equal(exhaustedResponse.ok, true);
    const finished = await finishedUpdate;
    assert.equal(finished.endReason, 'question_exhausted');
    assert.equal(finished.activeQuestion, null);
    assert.equal(finished.usedQuestionIds.length, 1);
    assert.equal(finished.reward, null);
    assert.equal(finished.players.every(player => player.rank !== null), true);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM multiplayer_match_rewards')
      .get() as { count: number }).count, 0);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM wallets')
      .get() as { count: number }).count, 0);

    // A new room/game starts a new history for every player.
    const lobbyUpdate = nextRoomState(host, state => state.status === 'lobby');
    assert.equal((await action(host, 'room:create', {
      topic: 'Geometri',
      difficulty: 'Mudah',
      timerDuration: 90,
      avatarIndex: 0,
    })).ok, true);
    const lobby = await lobbyUpdate;
    const joinedUpdates = [host, guest].map(client => nextRoomState(client, state => state.players.length === 2));
    assert.equal((await action(guest, 'room:join', { code: lobby.code, avatarIndex: 1 })).ok, true);
    await Promise.all(joinedUpdates);
    const readyUpdate = nextRoomState(host, state => state.players.every(player => player.ready && player.connected));
    assert.equal((await action(guest, 'room:ready')).ok, true);
    await readyUpdate;

    const startUpdates = [host, guest].map(client => nextRoomState(client, state => state.status === 'playing'));
    assert.equal((await action(host, 'room:start')).ok, true);
    const [newHostState] = await Promise.all(startUpdates);
    assert.equal(newHostState.usedQuestionIds.length, 0);

    const hostRestarted = await playTurnToQuestion(host, newHostState);
    assert.equal(hostRestarted.state.activeQuestion?.id, 'only-question');
    assert.equal(hostRestarted.state.usedQuestionIds.length, 1);
  } finally {
    await context.close();
  }
});
// ---------------------------------------------------------------------------
// Reward integration harness: rooms are seeded in a real SQLite database and
// driven through the real socket server so finishGame() and persistence run.
// ---------------------------------------------------------------------------
interface RewardSeatSpec {
  username: string;
  score: number;
  handSize: number;
  forfeited?: boolean;
}

interface RewardRoomSpec {
  code: string;
  players: RewardSeatSpec[];
  status?: 'lobby' | 'playing';
  mode?: 'blocked' | 'correct';
  /** FIX-09: optional seeded turn state for draw/skip regression tests. */
  passCount?: number;
  drawPileSize?: number;
  drewThisTurn?: boolean;
  currentPlayerIndex?: number;
}

interface RewardIdentity {
  cookie: string;
  userId: number;
}

interface RewardServerContext {
  db: DatabaseSync;
  baseUrl: string;
  identities: Map<string, RewardIdentity>;
  connect: (username: string) => Promise<Socket>;
  multiplayer: ReturnType<typeof attachMultiplayer>;
  close: () => Promise<void>;
}

function emptyPlayerStats() {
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

function rewardTile(code: string, playerIndex: number, cardIndex: number, symbolIndex: number) {
  return {
    id: `${code}-p${playerIndex}-c${cardIndex}`,
    leftSymbol: DOMINO_SYMBOLS[symbolIndex],
    rightSymbol: DOMINO_SYMBOLS[symbolIndex],
    leftQuestionId: '',
    rightQuestionId: '',
  };
}

async function openRewardServer(
  specs: RewardRoomSpec[],
  attachOptions: Record<string, unknown> = {},
): Promise<RewardServerContext> {
  const db = new DatabaseSync(':memory:');
  const app = createAuthApp({ db, allowedOrigins: [origin] });
  const identities = new Map<string, RewardIdentity>();

  for (const spec of specs) {
    for (const seat of spec.players) {
      if (identities.has(seat.username)) continue;
      const identity = seedUser(db, seat.username);
      identities.set(seat.username, { cookie: identity.cookie, userId: identity.userId });
    }
  }

  // attachMultiplayer() owns this schema; create it first so seeded rooms are
  // present when the server starts and restores them.
  db.exec(`
    CREATE TABLE IF NOT EXISTS multiplayer_rooms (
      code TEXT PRIMARY KEY,
      host_user_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      state_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  for (const spec of specs) {
    const startedAt = Date.now() - 5000;
    const players = spec.players.map((seat, index) => {
      const identity = identities.get(seat.username);
      assert(identity);
      const playableSymbol = spec.mode === 'correct' && index === 0 ? 0 : 1;
      return {
        userId: identity.userId,
        name: seat.username,
        avatarIndex: index,
        ready: true,
        connected: false,
        forfeited: seat.forfeited === true,
        disconnectedAt: null,
        forfeitAt: null,
        hand: Array.from({ length: seat.handSize }, (_, cardIndex) => (
          rewardTile(spec.code, index, cardIndex, playableSymbol)
        )),
        score: seat.score,
        stats: emptyPlayerStats(),
        drewThisTurn: false,
        questionHistory: [],
      };
    });

    const activePlayers = players.filter(player => !player.forfeited);
    const firstActiveIndex = players.findIndex(player => !player.forfeited);
    const turnIndex = spec.currentPlayerIndex ?? (spec.mode === 'correct' ? 0 : Math.max(0, firstActiveIndex));
    if (spec.drewThisTurn) players[turnIndex].drewThisTurn = true;
    const drawPile = Array.from({ length: spec.drawPileSize ?? 0 }, (_, cardIndex) => (
      rewardTile(`${spec.code}-pile`, -1, cardIndex, 1)
    ));

    const activeQuestion = spec.mode === 'correct' ? {
      id: 'normal-win-question',
      userId: players[0].userId,
      tileId: players[0].hand[0].id,
      end: 'right',
      matchedHalf: 'left',
      topic: 'Geometri',
      subtopic: 'sudut',
      difficulty: 'Mudah',
      question: 'Soal kemenangan normal',
      options: ['1', '2', '3', '4'],
      correctIndex: 0,
      explanation: 'Jawaban benar.',
      startedAt,
      expiresAt: startedAt + 60000,
    } : null;

    const room = {
      code: spec.code,
      hostUserId: players[0].userId,
      status: spec.status ?? 'playing',
      settings: { topic: 'Campuran', difficulty: 'Sedang', timerDuration: 90 },
      players,
      chain: [],
      leftEndSymbol: DOMINO_SYMBOLS[0],
      rightEndSymbol: DOMINO_SYMBOLS[0],
      drawPile,
      turnIndex,
      passCount: spec.passCount ?? (spec.mode === 'correct' ? 0 : Math.max(0, activePlayers.length - 1)),
      questionPool: activeQuestion ? [activeQuestion] : [],
      questionExhausted: false,
      endReason: null,
      activeQuestion,
      answerResult: null,
      winnerUserId: null,
      isBlocked: false,
      feedbackUntil: null,
      matchId: randomBytes(24).toString('hex'),
      rewards: null,
      createdAt: startedAt,
      startedAt,
      finishedAt: null,
    };

    db.prepare(`
      INSERT INTO multiplayer_rooms (code, host_user_id, status, state_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(room.code, room.hostUserId, room.status, JSON.stringify(room), startedAt, startedAt);
  }

  const server = createServer(app);
  const io = new Server(server, { cors: { origin, credentials: true } });
  const multiplayer = attachMultiplayer(io, {
    db,
    authenticate: (cookie: string | undefined) => authenticateSocketSession(db, cookie),
    ...attachOptions,
  });
  const clients: Socket[] = [];

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}/api`;
  const socketUrl = `http://127.0.0.1:${address.port}`;

  return {
    db,
    baseUrl,
    identities,
    multiplayer,
    connect: async (username: string) => {
      const identity = identities.get(username);
      assert(identity, `Unknown reward test user ${username}`);
      const client = await connectClient(socketUrl, identity.cookie);
      clients.push(client);
      return client;
    },
    close: async () => {
      await disconnectClients(clients);
      multiplayer.close();
      await new Promise<void>(resolve => io.close(() => resolve()));
      db.close();
    },
  };
}

async function reconnectTo(socket: Socket, code: string, status: 'lobby' | 'playing' | 'finished' = 'playing') {
  const update = nextRoomState(socket, state => state.code === code && state.status === status);
  const response = await action(socket, 'room:reconnect', { code });
  assert.equal(response.ok, true);
  return update;
}

async function finishSeededRoom(socket: Socket, code: string, payload: Record<string, unknown> = {}) {
  const update = nextRoomState(socket, state => state.code === code && state.status === 'finished');
  const response = await action(socket, 'game:skip', payload);
  assert.equal(response.ok, true);
  return update;
}

async function rewardProfile(baseUrl: string, cookie: string) {
  const response = await fetch(`${baseUrl}/game/profile`, {
    headers: { Cookie: cookie, Origin: origin },
  });
  assert.equal(response.status, 200);
  return response.json() as Promise<{
    balance: number;
    inventory: string[];
    transactions: { kind: string; amount: number; gameId: string | null }[];
  }>;
}

function walletBalance(db: DatabaseSync, userId: number) {
  const row = db.prepare('SELECT coins FROM wallets WHERE user_id = ?').get(userId) as { coins: number } | undefined;
  return row?.coins ?? 0;
}

test('multiplayer awards 20/12/8/5 from server ranks once and only to each owner', async () => {
  const code = 'RWD001';
  const context = await openRewardServer([{
    code,
    players: [
      { username: 'rank_host', score: 0, handSize: 1 },
      { username: 'rank_second', score: 30, handSize: 3 },
      { username: 'rank_third', score: 20, handSize: 3 },
      { username: 'rank_fourth', score: 10, handSize: 3 },
    ],
  }]);
  const usernames = ['rank_host', 'rank_second', 'rank_third', 'rank_fourth'];

  try {
    const clients = await Promise.all(usernames.map(context.connect));
    const playingStates = await Promise.all(clients.map(client => reconnectTo(client, code)));
    for (const state of playingStates) assert.equal(state.reward, null);

    // A client-supplied rank is ignored: the server derives every rank itself.
    const finishUpdates = clients.map(client => nextRoomState(client, state => state.status === 'finished'));
    const finish = await action(clients[0], 'game:skip', { rank: 1, reward: 999 });
    assert.equal(finish.ok, true);
    const finished = await Promise.all(finishUpdates);

    const expected = [
      { rank: 1, amount: 20 },
      { rank: 2, amount: 12 },
      { rank: 3, amount: 8 },
      { rank: 4, amount: 5 },
    ];
    for (const state of finished) {
      assert.equal(state.endReason, 'blocked');
      assert.equal(state.winnerUserId, context.identities.get('rank_host')?.userId);
      const own = state.players.find(player => player.userId === state.ownUserId);
      assert(own);
      assert.deepEqual(state.reward, expected[own.rank! - 1]);
      const ranks = state.players.map(player => ({ name: player.name, rank: player.rank }));
      assert.deepEqual(ranks, [
        { name: 'rank_host', rank: 1 },
        { name: 'rank_second', rank: 2 },
        { name: 'rank_third', rank: 3 },
        { name: 'rank_fourth', rank: 4 },
      ]);
    }

    const rewards = context.db.prepare(`
      SELECT user_id, rank, amount FROM multiplayer_match_rewards ORDER BY rank
    `).all() as { user_id: number; rank: number; amount: number }[];
    assert.equal(rewards.length, 4);
    assert.deepEqual(rewards.map(row => ({ rank: row.rank, amount: row.amount })), expected);

    const balances = usernames.map(username => {
      const identity = context.identities.get(username);
      assert(identity);
      return walletBalance(context.db, identity.userId);
    });
    assert.deepEqual(balances, [20, 12, 8, 5]);

    for (const [index, username] of usernames.entries()) {
      const identity = context.identities.get(username);
      assert(identity);
      const profile = await rewardProfile(context.baseUrl, identity.cookie);
      assert.equal(profile.balance, expected[index].amount);
      assert.equal(profile.transactions.filter(transaction => transaction.kind === 'reward').length, 1);
      assert.equal(profile.transactions[0].amount, expected[index].amount);
    }

    // Repeating the finish event does not pay twice.
    const duplicateFinish = await action(clients[0], 'game:skip', { rank: 1 });
    assert.equal(duplicateFinish.ok, false);
    assert.equal((context.db.prepare('SELECT COUNT(*) AS count FROM multiplayer_match_rewards')
      .get() as { count: number }).count, 4);
    assert.deepEqual(usernames.map(username => {
      const identity = context.identities.get(username);
      assert(identity);
      return walletBalance(context.db, identity.userId);
    }), [20, 12, 8, 5]);

    // Reconnecting after the result is stable and keeps the same own reward.
    const reconnected = await reconnectTo(clients[1], code, 'finished');
    assert.equal(reconnected.status, 'finished');
    assert.deepEqual(reconnected.reward, { rank: 2, amount: 12 });
    const secondIdentity = context.identities.get('rank_second');
    assert(secondIdentity);
    const secondProfile = await rewardProfile(context.baseUrl, secondIdentity.cookie);
    assert.equal(secondProfile.balance, 12);
    assert.equal(secondProfile.transactions.filter(transaction => transaction.kind === 'reward').length, 1);
  } finally {
    await context.close();
  }
});

test('multiplayer scales payouts to player count and rewards a normal server win', async () => {
  const context = await openRewardServer([
    {
      code: 'RWD010',
      players: [
        { username: 'three_winner', score: 0, handSize: 1 },
        { username: 'three_second', score: 25, handSize: 2 },
        { username: 'three_third', score: 15, handSize: 3 },
      ],
    },
    {
      code: 'RWD011',
      players: [
        { username: 'two_winner', score: 0, handSize: 1 },
        { username: 'two_second', score: 10, handSize: 2 },
      ],
    },
    {
      code: 'RWD012',
      mode: 'correct',
      players: [
        { username: 'normal_winner', score: 0, handSize: 1 },
        { username: 'normal_second', score: 0, handSize: 2 },
      ],
    },
  ]);

  try {
    const threeWinner = await context.connect('three_winner');
    const threeState = await reconnectTo(threeWinner, 'RWD010');
    const threeFinished = await finishSeededRoom(threeWinner, 'RWD010');
    assert.equal(threeState.status, 'playing');
    assert.deepEqual(threeFinished.players.map(player => player.rank), [1, 2, 3]);
    assert.deepEqual(threeFinished.reward, { rank: 1, amount: 20 });

    const twoWinner = await context.connect('two_winner');
    await reconnectTo(twoWinner, 'RWD011');
    const twoFinished = await finishSeededRoom(twoWinner, 'RWD011');
    assert.deepEqual(twoFinished.players.map(player => player.rank), [1, 2]);
    assert.deepEqual(twoFinished.reward, { rank: 1, amount: 20 });

    const normalWinner = await context.connect('normal_winner');
    const normalState = await reconnectTo(normalWinner, 'RWD012');
    assert(normalState.activeQuestion);
    const normalUpdate = nextRoomState(normalWinner, state => state.status === 'finished');
    const answer = await action(normalWinner, 'game:answer', {
      questionId: normalState.activeQuestion.id,
      optionIndex: 0,
    });
    assert.equal(answer.ok, true);
    const normalFinished = await normalUpdate;
    assert.equal(normalFinished.endReason, 'cards_exhausted');
    assert.equal(normalFinished.isBlocked, false);
    assert.deepEqual(normalFinished.reward, { rank: 1, amount: 20 });
    assert.deepEqual(normalFinished.players.map(player => player.rank), [1, 2]);

    const balances: Record<string, number> = {};
    for (const [username, identity] of context.identities) {
      balances[username] = walletBalance(context.db, identity.userId);
    }
    assert.equal(balances.three_winner, 20);
    assert.equal(balances.three_second, 12);
    assert.equal(balances.three_third, 8);
    assert.equal(balances.two_winner, 20);
    assert.equal(balances.two_second, 12);
    assert.equal(balances.normal_winner, 20);
    assert.equal(balances.normal_second, 12);

    const secondProfile = await rewardProfile(
      context.baseUrl,
      context.identities.get('three_second')!.cookie,
    );
    assert.equal(secondProfile.balance, 12);
    assert.equal(secondProfile.transactions[0].amount, 12);
  } finally {
    await context.close();
  }
});

test('an unstarted multiplayer room cannot pay rewards', async () => {
  const context = await openRewardServer([{
    code: 'RWD020',
    status: 'lobby',
    players: [
      { username: 'lobby_host', score: 0, handSize: 1 },
      { username: 'lobby_guest', score: 0, handSize: 2 },
    ],
  }]);

  try {
    const host = await context.connect('lobby_host');
    const lobby = await reconnectTo(host, 'RWD020', 'lobby');
    assert.equal(lobby.status, 'lobby');

    const skip = await action(host, 'game:skip', { rank: 1 });
    assert.equal(skip.ok, false);
    assert.match(skip.error || '', /tidak menerima langkah|belum dimulai|dijalankan/i);

    assert.equal((context.db.prepare('SELECT COUNT(*) AS count FROM multiplayer_match_rewards')
      .get() as { count: number }).count, 0);
    assert.equal((context.db.prepare('SELECT COUNT(*) AS count FROM wallets')
      .get() as { count: number }).count, 0);

    const stored = context.db.prepare('SELECT status FROM multiplayer_rooms WHERE code = ?')
      .get('RWD020') as { status: string };
    assert.equal(stored.status, 'lobby');
  } finally {
    await context.close();
  }
});

test('shop purchases and inventory work with multiplayer reward balance', async () => {
  const rooms: RewardRoomSpec[] = Array.from({ length: 8 }, (_, index) => ({
    code: `RWD1${String(index).padStart(2, '0')}`,
    players: [
      { username: 'shop_reward_winner', score: 0, handSize: 1 },
      { username: `shop_reward_guest_${index}`, score: 10, handSize: 2 },
    ],
  }));
  const context = await openRewardServer(rooms);

  try {
    const winner = await context.connect('shop_reward_winner');
    for (const room of rooms) {
      await reconnectTo(winner, room.code);
      const finished = await finishSeededRoom(winner, room.code);
      assert.deepEqual(finished.reward, { rank: 1, amount: 20 });
    }

    const before = await rewardProfile(
      context.baseUrl,
      context.identities.get('shop_reward_winner')!.cookie,
    );
    assert.equal(before.balance, 160);
    assert.equal(before.transactions.filter(transaction => transaction.kind === 'reward').length, 8);

    const purchase = await fetch(`${context.baseUrl}/game/shop/purchase`, {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        Cookie: context.identities.get('shop_reward_winner')!.cookie,
      },
      body: JSON.stringify({ itemId: 'card-neon-cyber' }),
    });
    assert.equal(purchase.status, 200);
    assert.equal((await purchase.json()).balance, 10);

    const after = await rewardProfile(
      context.baseUrl,
      context.identities.get('shop_reward_winner')!.cookie,
    );
    assert.equal(after.balance, 10);
    assert(after.inventory.includes('card-neon-cyber'));
    assert.equal(after.transactions.filter(transaction => transaction.kind === 'purchase').length, 1);

    const guest = await rewardProfile(
      context.baseUrl,
      context.identities.get('shop_reward_guest_0')!.cookie,
    );
    assert.equal(guest.balance, 12);
    assert(!guest.inventory.includes('card-neon-cyber'));
  } finally {
    await context.close();
  }
});

function makeRestoreStubIo() {
  return {
    use() { return this; },
    on() { return this; },
    sockets: { adapter: { rooms: new Map() }, sockets: new Map() },
  } as unknown as Server;
}

test('restarting the server never pays a finished match twice and recovers missing rewards once', async () => {
  const db = new DatabaseSync(':memory:');
  createAuthApp({ db, allowedOrigins: [origin] });
  const host = seedUser(db, 'restart_host');
  const guest = seedUser(db, 'restart_guest');
  db.exec(`
    CREATE TABLE IF NOT EXISTS multiplayer_rooms (
      code TEXT PRIMARY KEY,
      host_user_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      state_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  function finishedRoom(code: string, matchId: string) {
    const players = [
      {
        userId: host.userId,
        name: 'restart_host',
        avatarIndex: 0,
        ready: true,
        connected: false,
        hand: [],
        score: 20,
        stats: emptyPlayerStats(),
        drewThisTurn: false,
        questionHistory: [],
      },
      {
        userId: guest.userId,
        name: 'restart_guest',
        avatarIndex: 1,
        ready: true,
        connected: false,
        hand: [rewardTile(code, 1, 0, 1)],
        score: 0,
        stats: emptyPlayerStats(),
        drewThisTurn: false,
        questionHistory: [],
      },
    ];
    return {
      code,
      hostUserId: host.userId,
      status: 'finished',
      settings: { topic: 'Campuran', difficulty: 'Sedang', timerDuration: 90 },
      players,
      chain: [],
      leftEndSymbol: DOMINO_SYMBOLS[0],
      rightEndSymbol: DOMINO_SYMBOLS[0],
      drawPile: [],
      turnIndex: 0,
      passCount: 2,
      questionPool: [],
      questionExhausted: false,
      endReason: 'blocked',
      activeQuestion: null,
      answerResult: null,
      winnerUserId: host.userId,
      isBlocked: true,
      feedbackUntil: null,
      matchId,
      rewards: null as Record<number, { rank: number; amount: number }> | null,
      createdAt: Date.now() - 5000,
      startedAt: Date.now() - 5000,
      finishedAt: Date.now() - 1000,
    };
  }

  const alreadyPaidId = 'c'.repeat(48);
  const missingId = 'd'.repeat(48);
  const alreadyPaid = finishedRoom('RST001', alreadyPaidId);
  const missing = finishedRoom('RST002', missingId);
  alreadyPaid.rewards = {
    [host.userId]: { rank: 1, amount: 20 },
    [guest.userId]: { rank: 2, amount: 12 },
  };

  for (const room of [alreadyPaid, missing]) {
    db.prepare(`
      INSERT INTO multiplayer_rooms (code, host_user_id, status, state_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(room.code, room.hostUserId, room.status, JSON.stringify(room), room.createdAt, room.createdAt);
  }

  const now = Date.now();
  for (const [userId, rank, amount] of [[host.userId, 1, 20], [guest.userId, 2, 12]] as const) {
    db.prepare(`
      INSERT INTO multiplayer_match_rewards (match_id, user_id, rank, amount, awarded_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(alreadyPaidId, userId, rank, amount, now);
    db.prepare('INSERT OR IGNORE INTO wallets (user_id, coins) VALUES (?, 0)').run(userId);
    db.prepare('UPDATE wallets SET coins = coins + ? WHERE user_id = ?').run(amount, userId);
    db.prepare(`
      INSERT INTO coin_transactions (user_id, game_id, payment_order_id, kind, amount, detail, created_at)
      VALUES (?, NULL, NULL, 'reward', ?, ?, ?)
    `).run(userId, amount, `Hadiah multiplayer Juara ${rank}`, now);
  }

  let multiplayer = attachMultiplayer(makeRestoreStubIo(), { db, authenticate: () => null });
  assert.equal(walletBalance(db, host.userId), 40);
  assert.equal(walletBalance(db, guest.userId), 24);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM multiplayer_match_rewards')
    .get() as { count: number }).count, 4);
  multiplayer.close();

  // A second start restores the same rooms and must not credit anything again.
  multiplayer = attachMultiplayer(makeRestoreStubIo(), { db, authenticate: () => null });
  assert.equal(walletBalance(db, host.userId), 40);
  assert.equal(walletBalance(db, guest.userId), 24);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM multiplayer_match_rewards')
    .get() as { count: number }).count, 4);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM coin_transactions WHERE kind = \'reward\'')
    .get() as { count: number }).count, 4);
  multiplayer.close();
  db.close();
});

// ---------------------------------------------------------------------------
// FIX-07: disconnect grace period, reconnect, and forfeit lifecycle.
// Seeded rooms use blocked-only hands and an empty deck so turn advancement is
// deterministic without depending on generated domino/question pools.
// ---------------------------------------------------------------------------
interface SeededMatchOptions {
  graceMs?: number;
  turnIndex?: number;
  passCount?: number;
  activeQuestion?: boolean;
  questionExpiresInMs?: number;
  attachOptions?: Record<string, unknown>;
}

interface PersistedMatchRoom {
  code: string;
  status: string;
  turnIndex: number;
  winnerUserId: number | null;
  endReason: string | null;
  players: {
    userId: number;
    name: string;
    connected: boolean;
    forfeited: boolean;
    disconnectedAt: number | null;
    forfeitAt: number | null;
    hand: { id: string }[];
  }[];
}

interface SeededMatchContext {
  db: DatabaseSync;
  code: string;
  url: string;
  identities: Map<string, { cookie: string; userId: number }>;
  clients: Socket[];
  clientsByUser: Map<string, Socket>;
  states: MultiplayerRoomState[];
  multiplayer: ReturnType<typeof attachMultiplayer>;
  readRoom: () => PersistedMatchRoom;
  connect: (username: string) => Promise<Socket>;
  close: () => Promise<void>;
}

function sleep(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms));
}

function countRewardRows(db: DatabaseSync) {
  return (db.prepare('SELECT COUNT(*) AS count FROM multiplayer_match_rewards')
    .get() as { count: number }).count;
}

async function openSeededMatch(
  usernames: string[],
  code: string,
  options: SeededMatchOptions = {},
): Promise<SeededMatchContext> {
  const { graceMs = 60_000, turnIndex = 0, passCount = 0, activeQuestion = false } = options;
  const { questionExpiresInMs = 60_000, attachOptions = {} } = options;
  const db = new DatabaseSync(':memory:');
  const app = createAuthApp({ db, allowedOrigins: [origin] });
  const identities = new Map<string, { cookie: string; userId: number }>();
  for (const username of usernames) identities.set(username, seedUser(db, username));

  db.exec(`
    CREATE TABLE IF NOT EXISTS multiplayer_rooms (
      code TEXT PRIMARY KEY,
      host_user_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      state_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  const startedAt = Date.now() - 1000;
  const players = usernames.map((username, index) => {
    const identity = identities.get(username);
    assert(identity);
    return {
      userId: identity.userId,
      name: username,
      avatarIndex: index,
      ready: true,
      connected: false,
      forfeited: false,
      disconnectedAt: null,
      forfeitAt: null,
      hand: Array.from({ length: 2 }, (_, cardIndex) => rewardTile(code, index, cardIndex, 1)),
      score: 0,
      stats: emptyPlayerStats(),
      drewThisTurn: false,
      questionHistory: [],
    };
  });
  const current = players[turnIndex];
  assert(current);
  const question = activeQuestion ? {
    id: 'fix07-question',
    userId: current.userId,
    tileId: current.hand[0].id,
    end: 'right',
    matchedHalf: 'left',
    topic: 'Geometri',
    subtopic: 'sudut',
    difficulty: 'Mudah',
    question: 'Soal simulasi disconnect',
    options: ['1', '2', '3', '4'],
    correctIndex: 0,
    explanation: 'Jawaban contoh.',
    startedAt,
    expiresAt: Date.now() + questionExpiresInMs,
  } : null;

  const room = {
    code,
    hostUserId: players[0].userId,
    status: 'playing',
    settings: { topic: 'Campuran', difficulty: 'Sedang', timerDuration: 90 },
    players,
    chain: [],
    leftEndSymbol: DOMINO_SYMBOLS[0],
    rightEndSymbol: DOMINO_SYMBOLS[0],
    drawPile: [],
    turnIndex,
    passCount,
    questionPool: question ? [question] : [],
    questionExhausted: false,
    endReason: null,
    activeQuestion: question,
    answerResult: null,
    winnerUserId: null,
    isBlocked: false,
    feedbackUntil: null,
    matchId: randomBytes(24).toString('hex'),
    rewards: null,
    createdAt: startedAt,
    startedAt,
    finishedAt: null,
  };
  db.prepare(`
    INSERT INTO multiplayer_rooms (code, host_user_id, status, state_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(room.code, room.hostUserId, room.status, JSON.stringify(room), startedAt, startedAt);

  const server = createServer(app);
  const io = new Server(server, { cors: { origin, credentials: true } });
  const multiplayer = attachMultiplayer(io, {
    db,
    authenticate: (cookie: string | undefined) => authenticateSocketSession(db, cookie),
    reconnectGraceMs: graceMs,
    ...attachOptions,
  });
  const clients: Socket[] = [];
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}`;
  const clientsByUser = new Map<string, Socket>();

  const context: SeededMatchContext = {
    db,
    code,
    url,
    identities,
    clients,
    clientsByUser,
    states: [],
    multiplayer,
    readRoom: () => {
      const row = db.prepare('SELECT state_json FROM multiplayer_rooms WHERE code = ?').get(code) as {
        state_json: string;
      };
      return JSON.parse(row.state_json) as PersistedMatchRoom;
    },
    connect: async (username: string) => {
      const identity = identities.get(username);
      assert(identity);
      const client = await connectClient(url, identity.cookie);
      clients.push(client);
      clientsByUser.set(username, client);
      return client;
    },
    close: async () => {
      await disconnectClients(clients);
      multiplayer.close();
      await new Promise<void>(resolve => io.close(() => resolve()));
      db.close();
    },
  };

  try {
    for (const username of usernames) await context.connect(username);
    context.states = await Promise.all(usernames.map(async username => {
      const client = clientsByUser.get(username);
      assert(client);
      return reconnectTo(client, code);
    }));
  } catch (error) {
    await context.close();
    throw error;
  }
  return context;
}

test('multiplayer reconnect inside the grace window restores the match and cancels forfeit', async () => {
  const context = await openSeededMatch(['fix07_host', 'fix07_guest'], 'GRC001', { graceMs: 700 });
  try {
    const hostId = context.identities.get('fix07_host')!.userId;
    const guestId = context.identities.get('fix07_guest')!.userId;
    const host = context.clientsByUser.get('fix07_host')!;
    const guest = context.clientsByUser.get('fix07_guest')!;
    const originalHand = context.states[0].hand.map(tile => tile.id);

    const offlineUpdate = nextRoomState(guest, state => (
      state.players.find(player => player.userId === hostId)?.connected === false
    ));
    host.disconnect();
    const offline = await offlineUpdate;
    const offlinePlayer = offline.players.find(player => player.userId === hostId)!;
    assert.equal(offlinePlayer.forfeited, false);
    assert.ok(offlinePlayer.forfeitAt && offlinePlayer.forfeitAt > Date.now());
    assert.equal(offline.status, 'playing');

    const reconnected = await context.connect('fix07_host');
    const restored = await reconnectTo(reconnected, context.code);
    const restoredPlayer = restored.players.find(player => player.userId === hostId)!;
    assert.equal(restoredPlayer.connected, true);
    assert.equal(restoredPlayer.forfeited, false);
    assert.equal(restoredPlayer.forfeitAt, null);
    assert.equal(restored.currentPlayerUserId, hostId);
    assert.deepEqual(restored.hand.map(tile => tile.id), originalHand);
    assert.equal(restored.players.length, 2);

    // A second live connection for the same account must not duplicate the seat.
    const duplicate = await context.connect('fix07_host');
    const duplicateState = await reconnectTo(duplicate, context.code);
    assert.equal(duplicateState.players.length, 2);
    assert.equal(duplicateState.players.filter(player => player.userId === hostId).length, 1);

    // Past the original deadline, the cancelled timer must not forfeit the seat.
    await sleep(900);
    const persisted = context.readRoom();
    const persistedHost = persisted.players.find(player => player.userId === hostId)!;
    assert.equal(persistedHost.connected, true);
    assert.equal(persistedHost.forfeited, false);
    assert.equal(persisted.status, 'playing');

    // The restored turn is still playable.
    const turnUpdate = nextRoomState(reconnected, state => state.currentPlayerUserId === guestId);
    assert.equal((await action(reconnected, 'game:skip')).ok, true);
    const afterSkip = await turnUpdate;
    assert.equal(afterSkip.currentPlayerUserId, guestId);
  } finally {
    await context.close();
  }
});

test('multiplayer forfeits an absent player after grace and skips their future turns', async () => {
  const usernames = ['fix07_turn_a', 'fix07_turn_b', 'fix07_turn_c'];
  const context = await openSeededMatch(usernames, 'GRC002', { graceMs: 500 });
  try {
    const [aId, bId, cId] = usernames.map(name => context.identities.get(name)!.userId);
    const host = context.clientsByUser.get(usernames[0])!;
    const guestB = context.clientsByUser.get(usernames[1])!;
    const guestC = context.clientsByUser.get(usernames[2])!;

    const forfeitUpdate = nextRoomState(guestB, state => (
      state.players.find(player => player.userId === aId)?.forfeited === true
    ));
    host.disconnect();
    const afterForfeit = await forfeitUpdate;
    const forfeited = afterForfeit.players.find(player => player.userId === aId)!;
    assert.equal(forfeited.connected, false);
    assert.equal(forfeited.forfeited, true);
    assert.equal(forfeited.forfeitAt, null);
    assert.equal(afterForfeit.status, 'playing');
    assert.equal(afterForfeit.currentPlayerUserId, bId);

    const turnUpdate = nextRoomState(guestB, state => state.currentPlayerUserId === cId);
    assert.equal((await action(guestB, 'game:skip')).ok, true);
    assert.equal((await turnUpdate).currentPlayerUserId, cId);

    const finishUpdate = nextRoomState(guestB, state => state.status === 'finished');
    assert.equal((await action(guestC, 'game:skip')).ok, true);
    const finished = await finishUpdate;
    assert.equal(finished.endReason, 'blocked');
    assert.equal(finished.winnerUserId, bId);
    assert.equal(finished.players.find(player => player.userId === aId)?.forfeited, true);
    assert.notEqual(finished.currentPlayerUserId, aId);
  } finally {
    await context.close();
  }
});

test('multiplayer clears the active question and moves on when the answerer forfeits', async () => {
  const usernames = ['fix07_q_a', 'fix07_q_b', 'fix07_q_c'];
  const context = await openSeededMatch(usernames, 'GRC003', { graceMs: 500, activeQuestion: true });
  try {
    const [aId, bId] = usernames.map(name => context.identities.get(name)!.userId);
    const host = context.clientsByUser.get(usernames[0])!;
    const guestB = context.clientsByUser.get(usernames[1])!;
    assert(context.states[0].activeQuestion);

    const forfeitUpdate = nextRoomState(guestB, state => (
      state.players.find(player => player.userId === aId)?.forfeited === true
    ));
    host.disconnect();
    const afterForfeit = await forfeitUpdate;
    assert.equal(afterForfeit.status, 'playing');
    assert.equal(afterForfeit.activeQuestion, null);
    assert.equal(afterForfeit.questionOwnerName, null);
    assert.equal(afterForfeit.currentPlayerUserId, bId);
    assert.equal(afterForfeit.players.find(player => player.userId === aId)?.forfeited, true);
  } finally {
    await context.close();
  }
});

test('multiplayer handles two simultaneous disconnects without stalling the match', async () => {
  const usernames = ['fix07_two_a', 'fix07_two_b', 'fix07_two_c', 'fix07_two_d'];
  const context = await openSeededMatch(usernames, 'GRC004', { graceMs: 500 });
  try {
    const [aId, bId, cId, dId] = usernames.map(name => context.identities.get(name)!.userId);
    const host = context.clientsByUser.get(usernames[0])!;
    const guestB = context.clientsByUser.get(usernames[1])!;
    const guestC = context.clientsByUser.get(usernames[2])!;
    const guestD = context.clientsByUser.get(usernames[3])!;

    const forfeitUpdate = nextRoomState(host, state => (
      state.players.find(player => player.userId === bId)?.forfeited === true
      && state.players.find(player => player.userId === cId)?.forfeited === true
    ));
    guestB.disconnect();
    guestC.disconnect();
    const afterForfeits = await forfeitUpdate;
    assert.equal(afterForfeits.status, 'playing');
    assert.equal(afterForfeits.currentPlayerUserId, aId);

    const nextTurnUpdate = nextRoomState(host, state => state.currentPlayerUserId === dId);
    assert.equal((await action(host, 'game:skip')).ok, true);
    assert.equal((await nextTurnUpdate).currentPlayerUserId, dId);

    const finishUpdate = nextRoomState(host, state => state.status === 'finished');
    assert.equal((await action(guestD, 'game:skip')).ok, true);
    const finished = await finishUpdate;
    assert.equal(finished.endReason, 'blocked');
    assert.equal(finished.winnerUserId, aId);
    assert.equal(finished.players.filter(player => player.forfeited).length, 2);
  } finally {
    await context.close();
  }
});

test('multiplayer resolves reconnects racing the end of the grace window', async () => {
  const usernames = ['fix07_race_a', 'fix07_race_b', 'fix07_race_c'];
  const context = await openSeededMatch(usernames, 'GRC005', { graceMs: 800 });
  try {
    const [aId, bId] = usernames.map(name => context.identities.get(name)!.userId);
    const host = context.clientsByUser.get(usernames[0])!;
    const guestB = context.clientsByUser.get(usernames[1])!;

    // Reconnect just before the deadline: the seat is restored and the timer dropped.
    const offlineUpdate = nextRoomState(guestB, state => (
      state.players.find(player => player.userId === aId)?.connected === false
    ));
    host.disconnect();
    const offline = await offlineUpdate;
    assert.ok(offline.players.find(player => player.userId === aId)?.forfeitAt);
    await sleep(300);
    const early = await context.connect('fix07_race_a');
    const earlyState = await reconnectTo(early, context.code);
    assert.equal(earlyState.players.find(player => player.userId === aId)?.connected, true);
    assert.equal(earlyState.players.find(player => player.userId === aId)?.forfeited, false);

    await sleep(900);
    let persisted = context.readRoom();
    assert.equal(persisted.players.find(player => player.userId === aId)?.forfeited, false);
    assert.equal(persisted.status, 'playing');

    // Reconnecting after the deadline is rejected and cannot revive the seat.
    const forfeitUpdate = nextRoomState(guestB, state => (
      state.players.find(player => player.userId === aId)?.forfeited === true
    ));
    early.disconnect();
    const afterForfeit = await forfeitUpdate;
    assert.equal(afterForfeit.players.find(player => player.userId === aId)?.forfeited, true);
    assert.equal(afterForfeit.status, 'playing');

    const late = await context.connect('fix07_race_a');
    const lateReconnect = await action(late, 'room:reconnect', { code: context.code });
    assert.equal(lateReconnect.ok, false);
    assert.match(lateReconnect.error || '', /reconnect|forfeit|batas/i);

    persisted = context.readRoom();
    assert.equal(persisted.players.find(player => player.userId === aId)?.forfeited, true);
    assert.equal(persisted.status, 'playing');
    assert.equal(persisted.turnIndex, 1);
    assert.equal(persisted.players[persisted.turnIndex].userId, bId);
  } finally {
    await context.close();
  }
});

test('multiplayer clears pending forfeits when the room finishes first', async () => {
  const usernames = ['fix07_end_a', 'fix07_end_b'];
  const context = await openSeededMatch(usernames, 'GRC006', { graceMs: 600, passCount: 1 });
  try {
    const [aId, bId] = usernames.map(name => context.identities.get(name)!.userId);
    const host = context.clientsByUser.get(usernames[0])!;
    const guest = context.clientsByUser.get(usernames[1])!;

    const offlineUpdate = nextRoomState(host, state => (
      state.players.find(player => player.userId === bId)?.connected === false
    ));
    guest.disconnect();
    await offlineUpdate;
    assert.ok(context.readRoom().players.find(player => player.userId === bId)?.forfeitAt);

    const finishUpdate = nextRoomState(host, state => state.status === 'finished');
    assert.equal((await action(host, 'game:skip')).ok, true);
    const finished = await finishUpdate;
    assert.equal(finished.endReason, 'blocked');
    assert.equal(finished.winnerUserId, aId);
    assert.equal(countRewardRows(context.db), 2);

    await sleep(900);
    const persisted = context.readRoom();
    assert.equal(persisted.status, 'finished');
    assert.equal(persisted.winnerUserId, aId);
    assert.equal(persisted.players.find(player => player.userId === bId)?.forfeited, false);
    assert.equal(persisted.players.find(player => player.userId === bId)?.forfeitAt, null);
    assert.equal(countRewardRows(context.db), 2);

    // Reconnecting to a finished room only views the result; it never restarts play.
    const viewer = await context.connect('fix07_end_b');
    const viewed = await reconnectTo(viewer, context.code, 'finished');
    assert.equal(viewed.status, 'finished');
    assert.deepEqual(viewed.reward, { rank: 2, amount: 12 });
    await sleep(100);
    assert.equal(context.readRoom().status, 'finished');
  } finally {
    await context.close();
  }
});

test('multiplayer forfeit timers never mutate a newer room after the old match ends', async () => {
  const usernames = ['fix07_old_a', 'fix07_old_b', 'fix07_old_c'];
  const context = await openSeededMatch(usernames, 'GRC007', { graceMs: 600 });
  try {
    const [aId, bId, cId] = usernames.map(name => context.identities.get(name)!.userId);
    const host = context.clientsByUser.get(usernames[0])!;
    const guestB = context.clientsByUser.get(usernames[1])!;
    const guestC = context.clientsByUser.get(usernames[2])!;

    assert.equal((await action(host, 'game:skip')).ok, true);
    const offlineUpdate = nextRoomState(guestB, state => (
      state.players.find(player => player.userId === aId)?.connected === false
    ));
    host.disconnect();
    await offlineUpdate;

    const turnUpdate = nextRoomState(guestB, state => state.currentPlayerUserId === cId);
    assert.equal((await action(guestB, 'game:skip')).ok, true);
    await turnUpdate;
    const finishUpdate = nextRoomState(guestB, state => state.status === 'finished');
    assert.equal((await action(guestC, 'game:skip')).ok, true);
    const oldFinished = await finishUpdate;
    assert.equal(oldFinished.endReason, 'blocked');
    const rewardsAfterFinish = countRewardRows(context.db);

    const lobbyUpdate = nextRoomState(guestB, state => state.code !== context.code && state.status === 'lobby');
    assert.equal((await action(guestB, 'room:create', {
      topic: 'Campuran',
      difficulty: 'Sedang',
      timerDuration: 90,
      avatarIndex: 1,
    })).ok, true);
    const newRoom = await lobbyUpdate;
    assert.notEqual(newRoom.code, context.code);

    await sleep(900);
    const oldPersisted = context.readRoom();
    assert.equal(oldPersisted.status, 'finished');
    assert.equal(oldPersisted.players.find(player => player.userId === aId)?.forfeited, false);
    assert.equal(oldPersisted.players.find(player => player.userId === aId)?.forfeitAt, null);
    assert.equal(countRewardRows(context.db), rewardsAfterFinish);

    const newRooms = context.db.prepare('SELECT code, status FROM multiplayer_rooms WHERE code != ?').all(context.code) as {
      code: string;
      status: string;
    }[];
    assert.deepEqual(newRooms.map(row => ({ code: row.code, status: row.status })), [
      { code: newRoom.code, status: 'lobby' },
    ]);
    assert.equal(context.readRoom().code, context.code);
  } finally {
    await context.close();
  }
});

test('multiplayer forfeit endings never pay rewards and cannot pay twice', async () => {
  const usernames = ['fix07_pay_a', 'fix07_pay_b'];
  const context = await openSeededMatch(usernames, 'GRC008', { graceMs: 500 });
  try {
    const [aId, bId] = usernames.map(name => context.identities.get(name)!.userId);
    const guest = context.clientsByUser.get(usernames[1])!;

    const finishUpdate = nextRoomState(guest, state => state.status === 'finished');
    context.clientsByUser.get(usernames[0])!.disconnect();
    const finished = await finishUpdate;
    assert.equal(finished.endReason, 'forfeit');
    assert.equal(finished.winnerUserId, bId);
    assert.equal(finished.reward, null);
    assert.equal(countRewardRows(context.db), 0);
    assert.equal(walletBalance(context.db, aId), 0);
    assert.equal(walletBalance(context.db, bId), 0);

    // Viewing the finished room again must not materialise a payout.
    const viewer = await context.connect('fix07_pay_a');
    const viewed = await reconnectTo(viewer, context.code, 'finished');
    assert.equal(viewed.status, 'finished');
    assert.equal(viewed.reward, null);
    await sleep(700);
    assert.equal(countRewardRows(context.db), 0);
    assert.equal(walletBalance(context.db, aId), 0);
    assert.equal(walletBalance(context.db, bId), 0);
  } finally {
    await context.close();
  }
});

// ---------------------------------------------------------------------------
// FIX-07A: forfeited players are excluded from multiplayer coin rewards.
// ---------------------------------------------------------------------------
test('multiplayer excludes forfeited players from cards_exhausted rewards', async () => {
  const code = 'F7A001';
  const context = await openRewardServer([{
    code,
    mode: 'correct',
    players: [
      { username: 'f7a_cards_winner', score: 0, handSize: 1 },
      { username: 'f7a_cards_runner', score: 30, handSize: 3 },
      { username: 'f7a_cards_forfeit', score: 99, handSize: 2, forfeited: true },
    ],
  }]);
  try {
    const winnerIdentity = context.identities.get('f7a_cards_winner');
    const runnerIdentity = context.identities.get('f7a_cards_runner');
    const forfeitIdentity = context.identities.get('f7a_cards_forfeit');
    assert(winnerIdentity && runnerIdentity && forfeitIdentity);

    const winner = await context.connect('f7a_cards_winner');
    const runner = await context.connect('f7a_cards_runner');
    const winnerState = await reconnectTo(winner, code);
    await reconnectTo(runner, code);
    const question = winnerState.activeQuestion;
    assert(question);

    // A forfeited seat cannot rejoin an active match or force a paid finish.
    const forbidden = await context.connect('f7a_cards_forfeit');
    const denied = await action(forbidden, 'room:reconnect', { code });
    assert.equal(denied.ok, false);
    assert.match(denied.error || '', /forfeit|reconnect|batas/i);
    const manipulatedFinish = await action(forbidden, 'game:skip', { rank: 1, reward: 999 });
    assert.equal(manipulatedFinish.ok, false);

    const finishedUpdate = nextRoomState(winner, state => state.status === 'finished');
    const answer = await action(winner, 'game:answer', {
      questionId: question.id,
      optionIndex: correctIndexFor(context.db, code),
      rank: 1,
      reward: 999,
    });
    assert.equal(answer.ok, true);
    const finished = await finishedUpdate;
    assert.equal(finished.endReason, 'cards_exhausted');
    assert.equal(finished.players.length, 3);

    // Forfeited seats stay in the result with their score, stats, and rank.
    const forfeitedSeat = finished.players.find(player => player.userId === forfeitIdentity.userId);
    assert(forfeitedSeat);
    assert.equal(forfeitedSeat.forfeited, true);
    assert.equal(forfeitedSeat.score, 99);
    assert.ok(forfeitedSeat.rank !== null);
    assert.equal(forfeitedSeat.handCount, 2);
    assert.equal(forfeitedSeat.stats.perTopic.Geometri.total, 0);

    // Reward ranks are recomputed among active players only: 20, then 12.
    assert.deepEqual(finished.reward, { rank: 1, amount: 20 });
    const runnerFinished = await reconnectTo(runner, code, 'finished');
    assert.deepEqual(runnerFinished.reward, { rank: 2, amount: 12 });
    const forfeitedView = await reconnectTo(forbidden, code, 'finished');
    assert.equal(forfeitedView.status, 'finished');
    assert.equal(forfeitedView.reward, null);

    const matchId = finished.matchId;
    assert(matchId);
    const stored = context.db.prepare(`
      SELECT user_id, rank, amount FROM multiplayer_match_rewards WHERE match_id = ? ORDER BY rank
    `).all(matchId) as { user_id: number; rank: number; amount: number }[];
    assert.deepEqual(stored.map(row => ({ userId: row.user_id, rank: row.rank, amount: row.amount })), [
      { userId: winnerIdentity.userId, rank: 1, amount: 20 },
      { userId: runnerIdentity.userId, rank: 2, amount: 12 },
    ]);
    assert.equal(walletBalance(context.db, winnerIdentity.userId), 20);
    assert.equal(walletBalance(context.db, runnerIdentity.userId), 12);
    assert.equal(walletBalance(context.db, forfeitIdentity.userId), 0);
    const forfeitRewardTransactions = context.db.prepare(`
      SELECT COUNT(*) AS count FROM coin_transactions WHERE user_id = ? AND kind = 'reward'
    `).get(forfeitIdentity.userId) as { count: number };
    assert.equal(forfeitRewardTransactions.count, 0);

    // Idempotency: repeating the finish never pays again.
    const duplicateFinish = await action(winner, 'game:skip', { rank: 1, reward: 999 });
    assert.equal(duplicateFinish.ok, false);
    assert.equal((context.db.prepare('SELECT COUNT(*) AS count FROM multiplayer_match_rewards')
      .get() as { count: number }).count, 2);
    assert.equal(walletBalance(context.db, winnerIdentity.userId), 20);
    assert.equal(walletBalance(context.db, runnerIdentity.userId), 12);
    assert.equal(walletBalance(context.db, forfeitIdentity.userId), 0);
  } finally {
    await context.close();
  }
});

test('multiplayer excludes forfeited players from blocked rewards and re-ranks active players', async () => {
  const code = 'F7A002';
  const context = await openRewardServer([{
    code,
    players: [
      { username: 'f7a_blocked_winner', score: 10, handSize: 1 },
      { username: 'f7a_blocked_runner', score: 40, handSize: 3 },
      { username: 'f7a_blocked_forfeit', score: 80, handSize: 1, forfeited: true },
    ],
  }]);
  try {
    const winnerIdentity = context.identities.get('f7a_blocked_winner');
    const runnerIdentity = context.identities.get('f7a_blocked_runner');
    const forfeitIdentity = context.identities.get('f7a_blocked_forfeit');
    assert(winnerIdentity && runnerIdentity && forfeitIdentity);

    const winner = await context.connect('f7a_blocked_winner');
    const runner = await context.connect('f7a_blocked_runner');
    await reconnectTo(winner, code);
    await reconnectTo(runner, code);

    const forbidden = await context.connect('f7a_blocked_forfeit');
    const denied = await action(forbidden, 'room:reconnect', { code });
    assert.equal(denied.ok, false);
    const manipulatedFinish = await action(forbidden, 'game:skip', { rank: 1, reward: 999 });
    assert.equal(manipulatedFinish.ok, false);

    const finishedUpdate = nextRoomState(winner, state => state.status === 'finished');
    const skip = await action(winner, 'game:skip', { rank: 1, reward: 999 });
    assert.equal(skip.ok, true);
    const finished = await finishedUpdate;
    assert.equal(finished.endReason, 'blocked');

    // The forfeited seat outranks the runner in the displayed match table...
    const forfeitedSeat = finished.players.find(player => player.userId === forfeitIdentity.userId);
    assert(forfeitedSeat);
    assert.equal(forfeitedSeat.forfeited, true);
    assert.equal(forfeitedSeat.score, 80);
    assert.equal(forfeitedSeat.rank, 2);
    assert.equal(finished.players.find(player => player.userId === runnerIdentity.userId)?.rank, 3);

    // ...but the runner receives the second-place payout because ranks are
    // recomputed among non-forfeited players only.
    assert.deepEqual(finished.reward, { rank: 1, amount: 20 });
    const runnerFinished = await reconnectTo(runner, code, 'finished');
    assert.deepEqual(runnerFinished.reward, { rank: 2, amount: 12 });
    const forfeitedView = await reconnectTo(forbidden, code, 'finished');
    assert.equal(forfeitedView.reward, null);

    const matchId = finished.matchId;
    assert(matchId);
    const stored = context.db.prepare(`
      SELECT user_id, rank, amount FROM multiplayer_match_rewards WHERE match_id = ? ORDER BY rank
    `).all(matchId) as { user_id: number; rank: number; amount: number }[];
    assert.deepEqual(stored.map(row => ({ userId: row.user_id, rank: row.rank, amount: row.amount })), [
      { userId: winnerIdentity.userId, rank: 1, amount: 20 },
      { userId: runnerIdentity.userId, rank: 2, amount: 12 },
    ]);
    assert.equal(walletBalance(context.db, winnerIdentity.userId), 20);
    assert.equal(walletBalance(context.db, runnerIdentity.userId), 12);
    assert.equal(walletBalance(context.db, forfeitIdentity.userId), 0);
  } finally {
    await context.close();
  }
});

test('FIX-09 exposes skip and reaches a blocked finish when the draw pile is empty', async () => {
  const code = 'FIX0901';
  const context = await openRewardServer([{
    code,
    passCount: 0,
    players: [
      { username: 'fix09_empty_a', score: 0, handSize: 2 },
      { username: 'fix09_empty_b', score: 0, handSize: 2 },
    ],
  }]);
  try {
    const aIdentity = context.identities.get('fix09_empty_a');
    const bIdentity = context.identities.get('fix09_empty_b');
    assert(aIdentity && bIdentity);
    const a = await context.connect('fix09_empty_a');
    const b = await context.connect('fix09_empty_b');
    const aState = await reconnectTo(a, code);
    const bState = await reconnectTo(b, code);

    // The reported deadlock state: no legal move and an empty draw pile.
    assert.equal(aState.drawPileCount, 0);
    assert.equal(aState.hasPlayableTile, false);
    assert.equal(aState.canDraw, false);
    assert.equal(aState.canPass, true);
    for (const tile of aState.hand) {
      assert.equal(getPlayableMoves(tile, aState.leftEndSymbol, aState.rightEndSymbol).length, 0);
    }
    // Waiting players never receive turn actions.
    assert.equal(bState.canDraw, false);
    assert.equal(bState.canPass, false);

    // Skip must move the turn exactly one seat instead of finishing the match.
    const bTurn = nextRoomState(a, state => state.currentPlayerUserId === bIdentity.userId);
    assert.equal((await action(a, 'game:skip')).ok, true);
    assert.equal((await bTurn).currentPlayerUserId, bIdentity.userId);

    // A stale skip from the previous seat cannot advance the turn twice.
    const staleSkip = await action(a, 'game:skip');
    assert.equal(staleSkip.ok, false);
    assert.match(staleSkip.error ?? '', /Belum giliran/);

    const finishUpdates = [a, b].map(socket => nextRoomState(socket, state => state.status === 'finished'));
    assert.equal((await action(b, 'game:skip')).ok, true);
    const [aFinished, bFinished] = await Promise.all(finishUpdates);
    assert.equal(aFinished.endReason, 'blocked');
    assert.equal(aFinished.isBlocked, true);
    assert.equal(aFinished.winnerUserId, aIdentity.userId);
    assert.deepEqual(aFinished.reward, { rank: 1, amount: 20 });
    assert.deepEqual(bFinished.reward, { rank: 2, amount: 12 });

    // FIX-08 archive keeps the blocked result.
    const matchId = aFinished.matchId;
    assert(matchId);
    const archive = context.db.prepare(`
      SELECT room_code, end_reason, winner_user_id
      FROM multiplayer_match_archives WHERE match_id = ?
    `).get(matchId) as {
      room_code: string;
      end_reason: string;
      winner_user_id: number;
    } | undefined;
    assert(archive);
    assert.equal(archive.room_code, code);
    assert.equal(archive.end_reason, 'blocked');
    assert.equal(archive.winner_user_id, aIdentity.userId);

    // Blocked rewards stay idempotent after the match is finished.
    const rewardCount = () => (context.db.prepare(
      'SELECT COUNT(*) AS count FROM multiplayer_match_rewards WHERE match_id = ?',
    ).get(matchId) as { count: number }).count;
    const rewardsBefore = rewardCount();
    assert.equal(rewardsBefore, 2);
    assert.equal((await action(a, 'game:skip')).ok, false);
    assert.equal(rewardCount(), rewardsBefore);
    assert.equal(walletBalance(context.db, aIdentity.userId), 20);
    assert.equal(walletBalance(context.db, bIdentity.userId), 12);
  } finally {
    await context.close();
  }
});

test('FIX-09 allows a skip after one dead draw while the draw pile still has cards', async () => {
  const code = 'FIX0902';
  const context = await openRewardServer([{
    code,
    passCount: 0,
    drawPileSize: 2,
    players: [
      { username: 'fix09_draw_a', score: 0, handSize: 2 },
      { username: 'fix09_draw_b', score: 0, handSize: 2 },
    ],
  }]);
  try {
    const aIdentity = context.identities.get('fix09_draw_a');
    const bIdentity = context.identities.get('fix09_draw_b');
    assert(aIdentity && bIdentity);
    const a = await context.connect('fix09_draw_a');
    const b = await context.connect('fix09_draw_b');
    const aState = await reconnectTo(a, code);
    await reconnectTo(b, code);

    assert.equal(aState.drawPileCount, 2);
    assert.equal(aState.hasPlayableTile, false);
    assert.equal(aState.canDraw, true);
    assert.equal(aState.canPass, false);

    // The existing rule is preserved: draw first, then skip is allowed.
    const earlySkip = await action(a, 'game:skip');
    assert.equal(earlySkip.ok, false);
    assert.match(earlySkip.error ?? '', /Ambil satu kartu terlebih dahulu/);

    const drawUpdate = nextRoomState(a, state => (
      state.drawPileCount === 1 && state.currentPlayerUserId === aIdentity.userId
    ));
    assert.equal((await action(a, 'game:draw')).ok, true);
    const afterDraw = await drawUpdate;
    assert.equal(afterDraw.activeQuestion, null);
    assert.equal(afterDraw.hasPlayableTile, false);
    assert.equal(afterDraw.canDraw, true);
    assert.equal(afterDraw.canPass, true);

    const bTurn = nextRoomState(a, state => state.currentPlayerUserId === bIdentity.userId);
    assert.equal((await action(a, 'game:skip')).ok, true);
    assert.equal((await bTurn).currentPlayerUserId, bIdentity.userId);
  } finally {
    await context.close();
  }
});

test('FIX-09 keeps both deck actions disabled while a question is active', async () => {
  const code = 'FIX0903';
  const context = await openRewardServer([{
    code,
    mode: 'correct',
    players: [
      { username: 'fix09_question_a', score: 0, handSize: 1 },
      { username: 'fix09_question_b', score: 0, handSize: 2 },
    ],
  }]);
  try {
    const a = await context.connect('fix09_question_a');
    const state = await reconnectTo(a, code);
    assert(state.activeQuestion);
    assert.equal(state.currentPlayerUserId, context.identities.get('fix09_question_a')?.userId);
    assert.equal(state.canDraw, false);
    assert.equal(state.canPass, false);
  } finally {
    await context.close();
  }
});

test('multiplayer pays the sole eligible player at rank one and skips ineligible endings', async () => {
  const db = new DatabaseSync(':memory:');
  createAuthApp({ db, allowedOrigins: [origin] });
  const identities = new Map<string, { cookie: string; userId: number }>();
  for (const username of [
    'f7a_restore_active',
    'f7a_restore_forfeit',
    'f7a_restore_q1',
    'f7a_restore_q2',
    'f7a_restore_f1',
    'f7a_restore_f2',
  ]) {
    identities.set(username, seedUser(db, username));
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS multiplayer_rooms (
      code TEXT PRIMARY KEY,
      host_user_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      state_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  function finishedRoom(
    code: string,
    matchId: string,
    endReason: 'blocked' | 'question_exhausted' | 'forfeit',
    seats: { username: string; score: number; handSize: number; forfeited?: boolean }[],
    winnerName: string | null,
  ) {
    const players = seats.map((seat, index) => {
      const identity = identities.get(seat.username);
      assert(identity);
      return {
        userId: identity.userId,
        name: seat.username,
        avatarIndex: index,
        ready: true,
        connected: false,
        forfeited: seat.forfeited === true,
        disconnectedAt: null,
        forfeitAt: null,
        hand: Array.from({ length: seat.handSize }, (_, cardIndex) => (
          rewardTile(code, index, cardIndex, 1)
        )),
        score: seat.score,
        stats: emptyPlayerStats(),
        drewThisTurn: false,
        questionHistory: [],
      };
    });
    const winner = winnerName ? players.find(player => player.name === winnerName) : null;
    assert(winnerName ? Boolean(winner) : true);
    return {
      code,
      hostUserId: players[0].userId,
      status: 'finished',
      settings: { topic: 'Campuran', difficulty: 'Sedang', timerDuration: 90 },
      players,
      chain: [],
      leftEndSymbol: DOMINO_SYMBOLS[0],
      rightEndSymbol: DOMINO_SYMBOLS[0],
      drawPile: [],
      turnIndex: 0,
      passCount: 0,
      questionPool: [],
      questionExhausted: endReason === 'question_exhausted',
      endReason,
      activeQuestion: null,
      answerResult: null,
      winnerUserId: winner?.userId ?? null,
      isBlocked: endReason === 'blocked',
      feedbackUntil: null,
      matchId,
      rewards: null as Record<number, { rank: number; amount: number }> | null,
      createdAt: Date.now() - 5000,
      startedAt: Date.now() - 5000,
      finishedAt: Date.now() - 1000,
    };
  }

  const soleEligible = finishedRoom('F7AR01', 'a'.repeat(48), 'blocked', [
    { username: 'f7a_restore_active', score: 20, handSize: 1 },
    { username: 'f7a_restore_forfeit', score: 50, handSize: 2, forfeited: true },
  ], 'f7a_restore_active');
  const questionEnded = finishedRoom('F7AR02', 'b'.repeat(48), 'question_exhausted', [
    { username: 'f7a_restore_q1', score: 10, handSize: 2 },
    { username: 'f7a_restore_q2', score: 0, handSize: 3 },
  ], 'f7a_restore_q1');
  const forfeitEnded = finishedRoom('F7AR03', 'c'.repeat(48), 'forfeit', [
    { username: 'f7a_restore_f1', score: 20, handSize: 2 },
    { username: 'f7a_restore_f2', score: 0, handSize: 3, forfeited: true },
  ], 'f7a_restore_f1');

  for (const room of [soleEligible, questionEnded, forfeitEnded]) {
    db.prepare(`
      INSERT INTO multiplayer_rooms (code, host_user_id, status, state_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(room.code, room.hostUserId, room.status, JSON.stringify(room), room.createdAt, room.createdAt);
  }

  const activeId = identities.get('f7a_restore_active')!.userId;
  const forfeitId = identities.get('f7a_restore_forfeit')!.userId;
  const q1Id = identities.get('f7a_restore_q1')!.userId;
  const f1Id = identities.get('f7a_restore_f1')!.userId;

  let multiplayer = attachMultiplayer(makeRestoreStubIo(), { db, authenticate: () => null });
  try {
    // Only one eligible player remains, so that player receives rank one.
    assert.equal(walletBalance(db, activeId), 20);
    assert.equal(walletBalance(db, forfeitId), 0);
    assert.equal(walletBalance(db, q1Id), 0);
    assert.equal(walletBalance(db, f1Id), 0);

    const stored = db.prepare(`
      SELECT match_id, user_id, rank, amount FROM multiplayer_match_rewards
    `).all() as { match_id: string; user_id: number; rank: number; amount: number }[];
    assert.deepEqual(stored.map(row => ({
      matchId: row.match_id,
      userId: row.user_id,
      rank: row.rank,
      amount: row.amount,
    })), [{
      matchId: 'a'.repeat(48),
      userId: activeId,
      rank: 1,
      amount: 20,
    }]);

    // Forfeited seats are still persisted in the result data.
    const persistedRow = db.prepare('SELECT state_json FROM multiplayer_rooms WHERE code = ?')
      .get('F7AR01') as { state_json: string };
    const persisted = JSON.parse(persistedRow.state_json) as {
      players: { userId: number; forfeited: boolean }[];
    };
    assert.equal(persisted.players.length, 2);
    assert.equal(persisted.players.find(player => player.userId === forfeitId)?.forfeited, true);

    // Restarting the server restores the same rooms and never pays again.
    multiplayer.close();
    multiplayer = attachMultiplayer(makeRestoreStubIo(), { db, authenticate: () => null });
    assert.equal(walletBalance(db, activeId), 20);
    assert.equal(walletBalance(db, forfeitId), 0);
    assert.equal(walletBalance(db, q1Id), 0);
    assert.equal(walletBalance(db, f1Id), 0);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM multiplayer_match_rewards')
      .get() as { count: number }).count, 1);
  } finally {
    multiplayer.close();
    db.close();
  }
});

// ---------------------------------------------------------------------------
// FIX-08: room lifecycle, TTL sweeping, room limits, restore hygiene, and the
// archived match result that survives state cleanup.
// ---------------------------------------------------------------------------
interface LifecycleContext {
  db: DatabaseSync;
  url: string;
  identities: Map<string, RewardIdentity>;
  multiplayer: ReturnType<typeof attachMultiplayer>;
  clients: Socket[];
  connect: (cookie: string) => Promise<Socket>;
  close: () => Promise<void>;
}

async function openLifecycleServer(
  usernames: string[],
  options: Record<string, unknown> = {},
): Promise<LifecycleContext> {
  const db = new DatabaseSync(':memory:');
  const app = createAuthApp({ db, allowedOrigins: [origin] });
  const identities = new Map<string, RewardIdentity>();
  for (const username of usernames) identities.set(username, seedUser(db, username));

  const server = createServer(app);
  const io = new Server(server, { cors: { origin, credentials: true } });
  const multiplayer = attachMultiplayer(io, {
    db,
    authenticate: (cookie: string | undefined) => authenticateSocketSession(db, cookie),
    sweepIntervalMs: 0,
    ...options,
  });
  const clients: Socket[] = [];

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}`;

  return {
    db,
    url,
    identities,
    multiplayer,
    clients,
    connect: async (cookie: string) => {
      const client = await connectClient(url, cookie);
      clients.push(client);
      return client;
    },
    close: async () => {
      await disconnectClients(clients);
      multiplayer.close();
      await new Promise<void>(resolve => io.close(() => resolve()));
      db.close();
    },
  };
}

async function createLobby(socket: Socket) {
  const update = nextRoomState(socket, state => state.status === 'lobby');
  const response = await action(socket, 'room:create', {
    topic: 'Campuran',
    difficulty: 'Sedang',
    timerDuration: 30,
    avatarIndex: 0,
  });
  assert.equal(response.ok, true, response.error);
  return update;
}

function roomRowCount(db: DatabaseSync) {
  return (db.prepare('SELECT COUNT(*) AS count FROM multiplayer_rooms')
    .get() as { count: number }).count;
}

function archiveCount(db: DatabaseSync, code: string) {
  return (db.prepare('SELECT COUNT(*) AS count FROM multiplayer_match_archives WHERE room_code = ?')
    .get(code) as { count: number }).count;
}

function readPersistedRoom(db: DatabaseSync, code: string) {
  const row = db.prepare('SELECT state_json FROM multiplayer_rooms WHERE code = ?').get(code) as
    | { state_json: string }
    | undefined;
  assert(row, `Expected a persisted room for ${code}`);
  return JSON.parse(row.state_json) as {
    code: string;
    status: string;
    players: { userId: number; connected: boolean; forfeitAt: number | null; forfeited: boolean }[];
  };
}

test('FIX-08 deletes a lobby row when the last player leaves', async () => {
  const context = await openLifecycleServer(['fix08_leave_host']);
  try {
    const identity = context.identities.get('fix08_leave_host')!;
    const host = await context.connect(identity.cookie);
    const lobby = await createLobby(host);
    assert.equal(roomRowCount(context.db), 1);

    const left = await action(host, 'room:leave');
    assert.equal(left.ok, true);
    assert.equal(context.multiplayer.stats().rooms, 0);
    assert.equal(roomRowCount(context.db), 0);
    assert.equal(
      (context.db.prepare('SELECT COUNT(*) AS count FROM multiplayer_rooms WHERE code = ?')
        .get(lobby.code) as { count: number }).count,
      0,
    );
  } finally {
    await context.close();
  }
});

test('FIX-08 expires disconnected lobby seats and removes the empty lobby', async () => {
  const context = await openLifecycleServer(
    ['fix08_seat_host', 'fix08_seat_guest'],
    { lobbySeatTtlMs: 1000 },
  );
  try {
    const host = await context.connect(context.identities.get('fix08_seat_host')!.cookie);
    const guest = await context.connect(context.identities.get('fix08_seat_guest')!.cookie);
    const lobby = await createLobby(host);

    const joined = nextRoomState(host, state => state.players.length === 2);
    assert.equal((await action(guest, 'room:join', { code: lobby.code })).ok, true);
    await joined;

    host.disconnect();
    guest.disconnect();
    await sleep(100);
    assert.equal(context.multiplayer.stats().rooms, 1);

    context.multiplayer.sweep(Date.now());
    assert.equal(context.multiplayer.stats().rooms, 1);

    context.multiplayer.sweep(Date.now() + 1500);
    assert.equal(context.multiplayer.stats().rooms, 0);
    assert.equal(roomRowCount(context.db), 0);
  } finally {
    await context.close();
  }
});

test('FIX-08 restores a lobby seat that reconnects inside the seat grace', async () => {
  const context = await openLifecycleServer(
    ['fix08_reconnect_host', 'fix08_reconnect_guest'],
    { lobbySeatTtlMs: 1000 },
  );
  try {
    const guestIdentity = context.identities.get('fix08_reconnect_guest')!;
    const host = await context.connect(context.identities.get('fix08_reconnect_host')!.cookie);
    const guest = await context.connect(guestIdentity.cookie);
    const lobby = await createLobby(host);
    const joined = nextRoomState(host, state => state.players.length === 2);
    assert.equal((await action(guest, 'room:join', { code: lobby.code })).ok, true);
    await joined;

    guest.disconnect();
    await sleep(100);

    const reconnected = await context.connect(guestIdentity.cookie);
    const restoredUpdate = nextRoomState(reconnected, state => (
      state.code === lobby.code && state.status === 'lobby'
    ));
    const restored = await action(reconnected, 'room:reconnect', { code: lobby.code });
    assert.equal(restored.ok, true);
    const state = await restoredUpdate;
    const ownSeat = state.players.find(player => player.userId === guestIdentity.userId);
    assert(ownSeat);
    assert.equal(ownSeat.connected, true);

    context.multiplayer.sweep(Date.now() + 2000);
    assert.equal(context.multiplayer.stats().rooms, 1);
    const persisted = readPersistedRoom(context.db, lobby.code);
    assert.equal(persisted.players.some(player => player.userId === guestIdentity.userId), true);
  } finally {
    await context.close();
  }
});

test('FIX-08 migrates the host when the disconnected host seat expires', async () => {
  const context = await openLifecycleServer(
    ['fix08_migrate_host', 'fix08_migrate_guest'],
    { lobbySeatTtlMs: 500 },
  );
  try {
    const guestIdentity = context.identities.get('fix08_migrate_guest')!;
    const host = await context.connect(context.identities.get('fix08_migrate_host')!.cookie);
    const guest = await context.connect(guestIdentity.cookie);
    const lobby = await createLobby(host);
    const joined = nextRoomState(host, state => state.players.length === 2);
    assert.equal((await action(guest, 'room:join', { code: lobby.code })).ok, true);
    await joined;

    host.disconnect();
    await sleep(100);

    const migratedUpdate = nextRoomState(guest, state => state.hostUserId === guestIdentity.userId);
    context.multiplayer.sweep(Date.now() + 800);
    const migrated = await migratedUpdate;
    assert.equal(migrated.players.length, 1);
    assert.equal(migrated.players[0].userId, guestIdentity.userId);
    assert.equal(migrated.isHost, true);
    assert.equal(migrated.players[0].ready, true);
  } finally {
    await context.close();
  }
});

test('FIX-08 switching rooms removes the old lobby seat instead of leaving a ghost', async () => {
  const context = await openLifecycleServer([
    'fix08_switch_host',
    'fix08_switch_guest',
    'fix08_switch_other',
  ]);
  try {
    const host = await context.connect(context.identities.get('fix08_switch_host')!.cookie);
    const guest = await context.connect(context.identities.get('fix08_switch_guest')!.cookie);
    const other = await context.connect(context.identities.get('fix08_switch_other')!.cookie);

    const roomA = await createLobby(host);
    const joinedA = nextRoomState(host, state => state.players.length === 2);
    assert.equal((await action(guest, 'room:join', { code: roomA.code })).ok, true);
    await joinedA;
    const roomB = await createLobby(other);

    const hostSeesLeave = nextRoomState(host, state => state.players.length === 1);
    const guestInB = nextRoomState(guest, state => state.code === roomB.code && state.status === 'lobby');
    assert.equal((await action(guest, 'room:join', { code: roomB.code })).ok, true);
    await Promise.all([hostSeesLeave, guestInB]);

    const persistedA = readPersistedRoom(context.db, roomA.code);
    assert.equal(persistedA.players.length, 1);
    assert.equal(
      persistedA.players.some(player => player.userId === context.identities.get('fix08_switch_guest')!.userId),
      false,
    );
    assert.equal(readPersistedRoom(context.db, roomB.code).players.length, 2);
  } finally {
    await context.close();
  }
});

test('FIX-08 switching away from an active match disconnects the old seat', async () => {
  const context = await openSeededMatch(
    ['fix08_active_switch_a', 'fix08_active_switch_b'],
    'F8SW01',
    { graceMs: 60_000, attachOptions: { sweepIntervalMs: 0 } },
  );
  try {
    const guestIdentity = context.identities.get('fix08_active_switch_b')!;
    const guest = context.clientsByUser.get('fix08_active_switch_b')!;
    const otherIdentity = seedUser(context.db, 'fix08_active_switch_host');
    const other = await connectClient(context.url, otherIdentity.cookie);
    context.clients.push(other);
    const newLobby = await createLobby(other);

    assert.equal((await action(guest, 'room:join', { code: newLobby.code })).ok, true);
    await sleep(100);

    const persisted = context.readRoom();
    const oldSeat = persisted.players.find(player => player.userId === guestIdentity.userId);
    assert(oldSeat);
    assert.equal(oldSeat.connected, false);
    assert.ok(oldSeat.forfeitAt && oldSeat.forfeitAt > Date.now());
  } finally {
    await context.close();
  }
});

test('FIX-08 rejects a second room from the same user until the first is released', async () => {
  const context = await openLifecycleServer(
    ['fix08_user_limit_host'],
    { maxRoomsPerUser: 1, createLimit: 10 },
  );
  try {
    const host = await context.connect(context.identities.get('fix08_user_limit_host')!.cookie);
    await createLobby(host);

    const second = await action(host, 'room:create', {
      topic: 'Campuran',
      difficulty: 'Sedang',
      timerDuration: 30,
      avatarIndex: 0,
    });
    assert.equal(second.ok, false);
    assert.match(second.error || '', /room aktif/i);
    assert.equal(roomRowCount(context.db), 1);

    assert.equal((await action(host, 'room:leave')).ok, true);
    assert.equal(roomRowCount(context.db), 0);

    await createLobby(host);
    assert.equal(roomRowCount(context.db), 1);
  } finally {
    await context.close();
  }
});

test('FIX-08 rejects room creation when the server reaches its room caps', async () => {
  const context = await openLifecycleServer(
    ['fix08_cap_a', 'fix08_cap_b', 'fix08_cap_c'],
    { maxRooms: 2, maxActiveRooms: 10, maxRoomsPerUser: 1, createLimit: 10 },
  );
  try {
    const [first, second, third] = await Promise.all(
      ['fix08_cap_a', 'fix08_cap_b', 'fix08_cap_c'].map(async username => (
        context.connect(context.identities.get(username)!.cookie)
      )),
    );
    await createLobby(first);
    await createLobby(second);

    const rejected = await action(third, 'room:create', {
      topic: 'Campuran',
      difficulty: 'Sedang',
      timerDuration: 30,
      avatarIndex: 0,
    });
    assert.equal(rejected.ok, false);
    assert.match(rejected.error || '', /penuh|banyak/i);
    assert.equal(roomRowCount(context.db), 2);
  } finally {
    await context.close();
  }
});

test('FIX-08 rate limits room creation per user and resets after the window', async () => {
  const context = await openLifecycleServer(
    ['fix08_rate_host'],
    { createLimit: 2, createWindowMs: 300, maxRoomsPerUser: 1 },
  );
  try {
    const host = await context.connect(context.identities.get('fix08_rate_host')!.cookie);
    await createLobby(host);
    assert.equal((await action(host, 'room:leave')).ok, true);
    await createLobby(host);
    assert.equal((await action(host, 'room:leave')).ok, true);

    const rejected = await action(host, 'room:create', {
      topic: 'Campuran',
      difficulty: 'Sedang',
      timerDuration: 30,
      avatarIndex: 0,
    });
    assert.equal(rejected.ok, false);
    assert.match(rejected.error || '', /terlalu banyak/i);
    assert.equal(roomRowCount(context.db), 0);

    await sleep(400);
    await createLobby(host);
    assert.equal(roomRowCount(context.db), 1);
  } finally {
    await context.close();
  }
});

test('FIX-08 removes an idle lobby but never applies the lobby TTL to a match', async () => {
  const context = await openLifecycleServer(
    ['fix08_idle_host'],
    { lobbySeatTtlMs: 600_000, lobbyIdleTtlMs: 1000 },
  );
  try {
    const host = await context.connect(context.identities.get('fix08_idle_host')!.cookie);
    await createLobby(host);
    host.disconnect();
    await sleep(100);

    context.multiplayer.sweep(Date.now());
    assert.equal(context.multiplayer.stats().rooms, 1);

    context.multiplayer.sweep(Date.now() + 1500);
    assert.equal(context.multiplayer.stats().rooms, 0);
    assert.equal(roomRowCount(context.db), 0);
  } finally {
    await context.close();
  }
});

test('FIX-08 evicts a finished room from memory after the completion window and keeps its archive', async () => {
  const code = 'F8EV01';
  const context = await openRewardServer([{
    code,
    players: [
      { username: 'f8_evict_a', score: 0, handSize: 1 },
      { username: 'f8_evict_b', score: 10, handSize: 2 },
    ],
  }], { sweepIntervalMs: 0, finishedMemoryTtlMs: 1000 });

  try {
    const first = await context.connect('f8_evict_a');
    const second = await context.connect('f8_evict_b');
    await reconnectTo(first, code);
    await reconnectTo(second, code);
    const finished = await finishSeededRoom(first, code);
    assert.equal(finished.status, 'finished');
    assert.equal(archiveCount(context.db, code), 1);

    first.disconnect();
    second.disconnect();
    await sleep(100);

    const now = Date.now();
    context.multiplayer.sweep(now);
    assert.equal(context.multiplayer.stats().rooms, 1);

    context.multiplayer.sweep(now + 1500);
    assert.equal(context.multiplayer.stats().rooms, 0);
    assert.equal(roomRowCount(context.db), 0);
    assert.equal(archiveCount(context.db, code), 1);
  } finally {
    await context.close();
  }
});

test('FIX-08 archives match identity, ranks, scores, stats, and rewards without transient state', async () => {
  const code = 'F8AR01';
  const context = await openRewardServer([{
    code,
    players: [
      { username: 'f8_archive_a', score: 0, handSize: 1 },
      { username: 'f8_archive_b', score: 20, handSize: 3 },
    ],
  }], { sweepIntervalMs: 0 });

  try {
    const first = await context.connect('f8_archive_a');
    const second = await context.connect('f8_archive_b');
    await reconnectTo(first, code);
    await reconnectTo(second, code);
    const finished = await finishSeededRoom(first, code);

    const row = context.db.prepare(`
      SELECT archive_key, match_id, room_code, finished_at, end_reason, winner_user_id, player_count, summary_json
      FROM multiplayer_match_archives WHERE room_code = ?
    `).get(code) as {
      archive_key: string;
      match_id: string;
      room_code: string;
      finished_at: number;
      end_reason: string;
      winner_user_id: number;
      player_count: number;
      summary_json: string;
    };
    assert(row);
    assert.equal(row.archive_key, `match:${finished.matchId}`);
    assert.equal(row.match_id, finished.matchId);
    assert.equal(row.room_code, code);
    assert.equal(row.end_reason, 'blocked');
    assert.equal(row.player_count, 2);

    const summary = JSON.parse(row.summary_json) as {
      matchId: string;
      code: string;
      endReason: string;
      playerCount: number;
      questionPool?: unknown;
      chain?: unknown;
      drawPile?: unknown;
      players: {
        userId: number;
        name: string;
        rank: number;
        score: number;
        forfeited: boolean;
        accuracy: number | null;
        stats: { correct: number; wrong: number };
        reward: { rank: number; amount: number } | null;
        hand?: unknown;
      }[];
    };
    assert.equal(summary.matchId, finished.matchId);
    assert.equal(summary.code, code);
    assert.equal(summary.endReason, 'blocked');
    assert.equal(summary.playerCount, 2);
    assert.equal(summary.questionPool, undefined);
    assert.equal(summary.chain, undefined);
    assert.equal(summary.drawPile, undefined);
    assert.equal(summary.players.length, 2);
    for (const player of summary.players) {
      assert.equal(player.hand, undefined);
      assert.ok(player.rank >= 1 && player.rank <= 2);
      assert.equal(typeof player.score, 'number');
      assert.equal(typeof player.forfeited, 'boolean');
      assert.equal(player.accuracy, null);
    }
    assert.deepEqual(
      summary.players.map(player => player.reward),
      [{ rank: 1, amount: 20 }, { rank: 2, amount: 12 }],
    );
  } finally {
    await context.close();
  }
});

test('FIX-08 archives a finished match only once across cleanup and restarts', async () => {
  const code = 'F8AR02';
  const context = await openRewardServer([{
    code,
    players: [
      { username: 'f8_once_a', score: 0, handSize: 1 },
      { username: 'f8_once_b', score: 10, handSize: 2 },
    ],
  }], { sweepIntervalMs: 0, finishedMemoryTtlMs: 1000 });

  try {
    const winner = await context.connect('f8_once_a');
    await reconnectTo(winner, code);
    await finishSeededRoom(winner, code);
    assert.equal(archiveCount(context.db, code), 1);

    context.multiplayer.sweep(Date.now());
    context.multiplayer.sweep(Date.now() + 1500);
    assert.equal(archiveCount(context.db, code), 1);

    const restarted = attachMultiplayer(makeRestoreStubIo(), {
      db: context.db,
      authenticate: () => null,
      sweepIntervalMs: 0,
    });
    assert.equal(archiveCount(context.db, code), 1);
    restarted.close();
  } finally {
    await context.close();
  }
});

test('FIX-08 never deletes an active match that still has a FIX-07 reconnect grace', async () => {
  const context = await openSeededMatch(
    ['fix08_grace_a', 'fix08_grace_b'],
    'F8GR01',
    {
      graceMs: 60_000,
      attachOptions: { sweepIntervalMs: 0, activeAbandonedTtlMs: 1000 },
    },
  );
  try {
    const hostId = context.identities.get('fix08_grace_a')!.userId;
    const host = context.clientsByUser.get('fix08_grace_a')!;
    const guest = context.clientsByUser.get('fix08_grace_b')!;

    const offline = nextRoomState(guest, state => (
      state.players.find(player => player.userId === hostId)?.connected === false
    ));
    host.disconnect();
    const offlineState = await offline;
    assert.ok(offlineState.players.find(player => player.userId === hostId)?.forfeitAt);

    guest.disconnect();
    await sleep(100);

    context.multiplayer.sweep(Date.now() + 5000);
    assert.equal(context.multiplayer.stats().rooms, 1);
    assert.equal(readPersistedRoom(context.db, context.code).status, 'playing');

    const reconnected = await context.connect('fix08_grace_a');
    const restored = await reconnectTo(reconnected, context.code);
    assert.equal(restored.players.find(player => player.userId === hostId)?.connected, true);
  } finally {
    await context.close();
  }
});

test('FIX-08 clears pending question timers and never resurrects a removed room', async () => {
  const context = await openSeededMatch(
    ['fix08_timer_a', 'fix08_timer_b'],
    'F8TM01',
    {
      graceMs: 60_000,
      activeQuestion: true,
      questionExpiresInMs: 300,
      attachOptions: { sweepIntervalMs: 0 },
    },
  );
  try {
    assert(context.states[0].activeQuestion);
    assert.equal(context.multiplayer.closeRoom(context.code), true);
    assert.equal(context.multiplayer.stats().rooms, 0);
    assert.equal(
      (context.db.prepare('SELECT COUNT(*) AS count FROM multiplayer_rooms WHERE code = ?')
        .get(context.code) as { count: number }).count,
      0,
    );

    await sleep(500);
    assert.equal(context.multiplayer.stats().rooms, 0);
    assert.equal(
      (context.db.prepare('SELECT COUNT(*) AS count FROM multiplayer_rooms WHERE code = ?')
        .get(context.code) as { count: number }).count,
      0,
    );

    const lateAction = await action(context.clientsByUser.get('fix08_timer_b')!, 'game:skip');
    assert.equal(lateAction.ok, false);
    assert.equal(
      (context.db.prepare('SELECT COUNT(*) AS count FROM multiplayer_rooms WHERE code = ?')
        .get(context.code) as { count: number }).count,
      0,
    );
  } finally {
    await context.close();
  }
});

interface SeedRoomOptions {
  status: 'lobby' | 'playing' | 'finished';
  updatedAt: number;
  createdAt?: number;
  finishedAt?: number | null;
  matchId?: string | null;
  endReason?: string | null;
  playerUserId?: number;
}

function seedRoomState(code: string, options: SeedRoomOptions) {
  const createdAt = options.createdAt ?? options.updatedAt - 1000;
  return {
    code,
    hostUserId: options.playerUserId ?? 1,
    status: options.status,
    settings: { topic: 'Campuran', difficulty: 'Sedang', timerDuration: 90 },
    players: [{
      userId: options.playerUserId ?? 1,
      name: 'seed_player',
      avatarIndex: 0,
      ready: true,
      connected: false,
      forfeited: false,
      disconnectedAt: null,
      forfeitAt: null,
      hand: [],
      score: 0,
      stats: emptyPlayerStats(),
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
    endReason: options.endReason ?? (options.status === 'finished' ? 'forfeit' : null),
    activeQuestion: null,
    answerResult: null,
    winnerUserId: null,
    isBlocked: false,
    feedbackUntil: null,
    matchId: options.matchId ?? (options.status === 'finished' ? null : 'm'.repeat(48)),
    rewards: null,
    createdAt,
    updatedAt: options.updatedAt,
    startedAt: options.status === 'lobby' ? null : createdAt,
    finishedAt: options.status === 'finished'
      ? (options.finishedAt === undefined ? options.updatedAt : options.finishedAt)
      : null,
  };
}

test('FIX-08 restore keeps the original updated_at and does not load finished history', async () => {
  const db = new DatabaseSync(':memory:');
  createAuthApp({ db, allowedOrigins: [origin] });
  db.exec(`
    CREATE TABLE IF NOT EXISTS multiplayer_rooms (
      code TEXT PRIMARY KEY,
      host_user_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      state_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  const now = Date.now();
  const seeded = [
    { code: 'F8LOBBY', status: 'lobby' as const, updatedAt: now - 1000 },
    { code: 'F8PLAY1', status: 'playing' as const, updatedAt: now - 2000 },
    {
      code: 'F8FIN01',
      status: 'finished' as const,
      updatedAt: now - 3000,
      finishedAt: now - 1000,
    },
  ];
  for (const room of seeded) {
    const state = seedRoomState(room.code, room);
    db.prepare(`
      INSERT INTO multiplayer_rooms (code, host_user_id, status, state_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(room.code, 1, room.status, JSON.stringify(state), state.createdAt, room.updatedAt);
  }

  const multiplayer = attachMultiplayer(makeRestoreStubIo(), {
    db,
    authenticate: () => null,
    sweepIntervalMs: 0,
  });
  try {
    const rows = db.prepare('SELECT code, updated_at FROM multiplayer_rooms ORDER BY code').all() as {
      code: string;
      updated_at: number;
    }[];
    const byCode = new Map(rows.map(row => [row.code, row.updated_at]));
    for (const room of seeded) {
      assert.equal(byCode.get(room.code), room.updatedAt);
    }
    assert.equal(multiplayer.stats().rooms, 2);
  } finally {
    multiplayer.close();
    db.close();
  }
});

test('FIX-08 restore skips expired lobbies and archives then removes old finished rooms', async () => {
  const db = new DatabaseSync(':memory:');
  createAuthApp({ db, allowedOrigins: [origin] });
  db.exec(`
    CREATE TABLE IF NOT EXISTS multiplayer_rooms (
      code TEXT PRIMARY KEY,
      host_user_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      state_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  const now = Date.now();
  const expiredLobby = seedRoomState('F8OLDLO', {
    status: 'lobby',
    updatedAt: now - 2 * 60 * 60_000,
  });
  const oldFinished = seedRoomState('F8OLDFN', {
    status: 'finished',
    updatedAt: now - 60 * 60_000,
    // Legacy rooms persisted before FIX-08 have no finishedAt or matchId.
    finishedAt: null,
    matchId: null,
  });
  for (const room of [expiredLobby, oldFinished]) {
    db.prepare(`
      INSERT INTO multiplayer_rooms (code, host_user_id, status, state_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(room.code, room.hostUserId, room.status, JSON.stringify(room), room.createdAt, room.updatedAt);
  }

  const multiplayer = attachMultiplayer(makeRestoreStubIo(), {
    db,
    authenticate: () => null,
    sweepIntervalMs: 0,
  });
  try {
    assert.equal(multiplayer.stats().rooms, 0);
    assert.equal(
      (db.prepare('SELECT COUNT(*) AS count FROM multiplayer_rooms')
        .get() as { count: number }).count,
      0,
    );
    assert.equal(archiveCount(db, 'F8OLDFN'), 1);
    const archive = db.prepare(`
      SELECT archive_key, match_id, finished_at, summary_json
      FROM multiplayer_match_archives WHERE room_code = 'F8OLDFN'
    `).get() as {
      archive_key: string;
      match_id: string | null;
      finished_at: number;
      summary_json: string;
    };
    assert.equal(archive.archive_key, 'legacy:F8OLDFN');
    assert.equal(archive.match_id, null);
    // The legacy state has no finishedAt, so the last persisted updated_at is
    // kept instead of the time the archive happened to run.
    assert.equal(archive.finished_at, now - 60 * 60_000);
    const summary = JSON.parse(archive.summary_json) as {
      matchId: string | null;
      code: string;
      finishedAt: number;
      players: { rank: number; score: number; forfeited: boolean }[];
    };
    assert.equal(summary.matchId, null);
    assert.equal(summary.code, 'F8OLDFN');
    assert.equal(summary.finishedAt, now - 60 * 60_000);
    assert.equal(summary.players.length, 1);
    assert.equal(summary.players[0].rank, 1);
  } finally {
    multiplayer.close();
    db.close();
  }
});

test('FIX-08 handles a corrupt state row without failing other restores', async () => {
  const db = new DatabaseSync(':memory:');
  createAuthApp({ db, allowedOrigins: [origin] });
  const identity = seedUser(db, 'fix08_corrupt_host');
  db.exec(`
    CREATE TABLE IF NOT EXISTS multiplayer_rooms (
      code TEXT PRIMARY KEY,
      host_user_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      state_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  const now = Date.now();
  const valid = seedRoomState('F8VALID', {
    status: 'lobby',
    updatedAt: now - 1000,
    playerUserId: identity.userId,
  });
  db.prepare(`
    INSERT INTO multiplayer_rooms (code, host_user_id, status, state_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(valid.code, valid.hostUserId, valid.status, JSON.stringify(valid), valid.createdAt, valid.updatedAt);
  db.prepare(`
    INSERT INTO multiplayer_rooms (code, host_user_id, status, state_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run('F8BROKE', 1, 'lobby', '{not-json', now, now);

  const server = createServer();
  const io = new Server(server, { cors: { origin, credentials: true } });
  const multiplayer = attachMultiplayer(io, {
    db,
    authenticate: (cookie: string | undefined) => authenticateSocketSession(db, cookie),
    sweepIntervalMs: 0,
  });

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}`;
  let client: Socket | null = null;
  try {
    assert.equal(multiplayer.stats().rooms, 1);
    client = await connectClient(url, identity.cookie);
    const restored = await reconnectTo(client, 'F8VALID', 'lobby');
    assert.equal(restored.code, 'F8VALID');
    assert.equal(
      (db.prepare('SELECT COUNT(*) AS count FROM multiplayer_rooms WHERE code = ?')
        .get('F8BROKE') as { count: number }).count,
      1,
    );
  } finally {
    await disconnectClients(client ? [client] : []);
    multiplayer.close();
    await new Promise<void>(resolve => io.close(() => resolve()));
    db.close();
  }
});



