import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createAuthApp } from '../server/app.js';
import type { MathQuestion } from '../src/types';

const origin = 'http://localhost:3000';

async function withQuestionServer(
  run: (baseUrl: string, db: DatabaseSync, cookie: string) => Promise<void>,
) {
  const db = new DatabaseSync(':memory:');
  const server = createServer(createAuthApp({ db, allowedOrigins: [origin] }));
  const result = db.prepare(`
    INSERT INTO users (username, username_norm, email, email_norm, password_salt, password_hash, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run('solo_player', 'solo_player', 'solo@example.com', 'solo@example.com', randomBytes(16), randomBytes(64), Date.now());
  const sessionId = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (id_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .run(createHash('sha256').update(sessionId).digest('hex'), result.lastInsertRowid, Date.now() + 60000, Date.now());

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');

  try {
    await run(`http://127.0.0.1:${address.port}/api/game`, db, `mathmino.sid=${sessionId}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    db.close();
  }
}

function request(url: string, cookie: string, body?: unknown) {
  return fetch(url, {
    method: 'POST',
    headers: {
      Origin: origin,
      Cookie: cookie,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function makeQuestion(
  id: string,
  question: string,
  options: [string, string, string, string] = ['1', '2', '3', '4'],
): MathQuestion {
  return {
    id,
    topic: 'Geometri',
    subtopic: 'sudut',
    difficulty: 'Mudah',
    question,
    options,
    answerIndex: 0,
    explanation: 'Jawaban contoh.',
  };
}

async function createSession(baseUrl: string, cookie: string) {
  const created = await request(`${baseUrl}/question-sessions`, cookie, {
    topic: 'Geometri',
    difficulty: 'Mudah',
  });
  assert.equal(created.status, 201);
  return (await created.json() as { sessionId: string }).sessionId;
}

function setQuestionPool(db: DatabaseSync, sessionId: string, questions: MathQuestion[]) {
  db.prepare('UPDATE solo_question_sessions SET question_pool_json = ? WHERE id = ?')
    .run(JSON.stringify(questions), sessionId);
}

function nextQuestion(baseUrl: string, cookie: string, sessionId: string, playerKey: string) {
  return request(`${baseUrl}/question-sessions/${sessionId}/next`, cookie, { playerKey });
}

test('solo question sessions reserve unique questions atomically and persist displayed-question history per player', async () => {
  await withQuestionServer(async (baseUrl, db, cookie) => {
    const created = await request(`${baseUrl}/question-sessions`, cookie, {
      topic: 'Campuran',
      difficulty: 'Sedang',
    });
    assert.equal(created.status, 201);
    const { sessionId } = await created.json() as { sessionId: string };

    const answers = await Promise.all(Array.from({ length: 10 }, () => (
      nextQuestion(baseUrl, cookie, sessionId, '1')
    )));
    assert(answers.every(response => response.status === 200));
    const questions = await Promise.all(answers.map(async response => (
      (await response.json() as { question: { id: string; question: string } }).question
    )));
    assert.equal(new Set(questions.map(question => question.id)).size, questions.length);
    assert.equal(new Set(questions.map(question => question.question.trim().toLocaleLowerCase())).size, questions.length);

    const historyCount = db.prepare(`
      SELECT COUNT(*) AS count FROM solo_player_question_history
      WHERE session_id = ? AND player_key = ?
    `).get(sessionId, '1') as { count: number };
    assert.equal(historyCount.count, questions.length);

    const otherPlayer = await nextQuestion(baseUrl, cookie, sessionId, '2');
    assert.equal(otherPlayer.status, 200);
    const otherHistory = db.prepare(`
      SELECT COUNT(*) AS count FROM solo_player_question_history
      WHERE session_id = ? AND player_key = ?
    `).get(sessionId, '2') as { count: number };
    assert.equal(otherHistory.count, 1);
  });
});

test('solo keeps one history per local player, allows another player to reuse a question, and never silently reuses an exhausted history', async () => {
  await withQuestionServer(async (baseUrl, db, cookie) => {
    const sessionId = await createSession(baseUrl, cookie);
    const questionA = makeQuestion('solo-a', 'Berapakah 2 + 2?');
    const questionB = makeQuestion('solo-b', 'Berapakah 3 + 3?');
    setQuestionPool(db, sessionId, [questionA, questionB]);

    const first = await nextQuestion(baseUrl, cookie, sessionId, '1');
    const second = await nextQuestion(baseUrl, cookie, sessionId, '1');
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    const firstQuestion = (await first.json() as { question: MathQuestion }).question;
    const secondQuestion = (await second.json() as { question: MathQuestion }).question;
    assert.notEqual(firstQuestion.id, secondQuestion.id);
    assert.deepEqual(new Set([firstQuestion.id, secondQuestion.id]), new Set(['solo-a', 'solo-b']));

    const exhausted = await nextQuestion(baseUrl, cookie, sessionId, '1');
    assert.equal(exhausted.status, 409);
    const exhaustedBody = await exhausted.json() as { error: string; code?: string };
    assert.equal(exhaustedBody.code, 'QUESTION_POOL_EXHAUSTED');
    assert.match(exhaustedBody.error, /sudah digunakan/i);
    const playerOneHistory = db.prepare(`
      SELECT COUNT(*) AS count FROM solo_player_question_history
      WHERE session_id = ? AND player_key = ?
    `).get(sessionId, '1') as { count: number };
    assert.equal(playerOneHistory.count, 2);

    // Player 2 has an independent history and may receive the same questions.
    const otherFirst = await nextQuestion(baseUrl, cookie, sessionId, '2');
    const otherSecond = await nextQuestion(baseUrl, cookie, sessionId, '2');
    assert.equal(otherFirst.status, 200);
    assert.equal(otherSecond.status, 200);
    const otherQuestion = (await otherFirst.json() as { question: MathQuestion }).question;
    assert.ok(['solo-a', 'solo-b'].includes(otherQuestion.id));
    const otherExhausted = await nextQuestion(baseUrl, cookie, sessionId, '2');
    assert.equal(otherExhausted.status, 409);
    const playerTwoHistory = db.prepare(`
      SELECT COUNT(*) AS count FROM solo_player_question_history
      WHERE session_id = ? AND player_key = ?
    `).get(sessionId, '2') as { count: number };
    assert.equal(playerTwoHistory.count, 2);

    // A new game/session starts a fresh history, so player 1 may see solo-a again.
    const newSessionId = await createSession(baseUrl, cookie);
    setQuestionPool(db, newSessionId, [questionA]);
    const reset = await nextQuestion(baseUrl, cookie, newSessionId, '1');
    assert.equal(reset.status, 200);
    assert.equal((await reset.json() as { question: MathQuestion }).question.id, 'solo-a');
  });
});

test('solo treats questions with identical normalized content as the same question even when generated ids differ', async () => {
  await withQuestionServer(async (baseUrl, db, cookie) => {
    const sessionId = await createSession(baseUrl, cookie);
    setQuestionPool(db, sessionId, [
      makeQuestion('generated-1', 'Sudut  segitiga  adalah 60° dan 60°.', ['30°', '60°', '90°', '120°']),
      makeQuestion('generated-2', 'Sudut segitiga adalah 60° dan 60°.', ['120°', '90°', '60°', '30°']),
    ]);

    const first = await nextQuestion(baseUrl, cookie, sessionId, '1');
    assert.equal(first.status, 200);
    const exhausted = await nextQuestion(baseUrl, cookie, sessionId, '1');
    assert.equal(exhausted.status, 409);
    assert.equal((await exhausted.json() as { code?: string }).code, 'QUESTION_POOL_EXHAUSTED');
  });
});

test('solo applies legacy global history to every local player when a session predates per-player history', async () => {
  await withQuestionServer(async (baseUrl, db, cookie) => {
    const sessionId = await createSession(baseUrl, cookie);
    const legacyQuestion = makeQuestion('legacy-a', 'Soal lama yang sudah tampil.');
    const remainingQuestion = makeQuestion('legacy-b', 'Soal baru yang belum tampil.');
    setQuestionPool(db, sessionId, [legacyQuestion, remainingQuestion]);
    db.prepare(`
      INSERT INTO solo_question_history (session_id, question_id, question_json, used_at)
      VALUES (?, ?, ?, ?)
    `).run(sessionId, legacyQuestion.id, JSON.stringify(legacyQuestion), Date.now());

    const first = await nextQuestion(baseUrl, cookie, sessionId, '1');
    assert.equal(first.status, 200);
    assert.equal((await first.json() as { question: MathQuestion }).question.id, 'legacy-b');

    const second = await nextQuestion(baseUrl, cookie, sessionId, '1');
    assert.equal(second.status, 409);

    // Legacy history was global, so every local player starts protected from it,
    // while a question that was never displayed remains available.
    const otherPlayer = await nextQuestion(baseUrl, cookie, sessionId, '2');
    assert.equal(otherPlayer.status, 200);
    assert.equal((await otherPlayer.json() as { question: MathQuestion }).question.id, 'legacy-b');
    const otherPlayerExhausted = await nextQuestion(baseUrl, cookie, sessionId, '2');
    assert.equal(otherPlayerExhausted.status, 409);
    assert.equal((await otherPlayerExhausted.json() as { code?: string }).code, 'QUESTION_POOL_EXHAUSTED');
  });
});
