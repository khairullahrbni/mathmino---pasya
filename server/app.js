import { createHash, randomBytes, randomInt, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { filterQuestions } from '../src/data/questions.ts';
import { pickUnusedQuestion, questionKey } from '../src/data/questionIdentity.ts';
import { createMidtransGateway, readPaymentConfig, verifyMidtransSignature } from './payments.js';

const scrypt = promisify(scryptCallback);
const FRONTEND_DIST_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
const USERNAME_PATTERN = /^[a-zA-Z0-9._]{3,20}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PASSWORD_MAX_BYTES = 512;
const HASH_BYTES = 64;
const DUMMY_SALT = Buffer.from('mathmino-login-dummy-salt');
const COOKIE_NAME = 'mathmino.sid';
export const COIN_REWARDS = { 1: 20, 2: 12, 3: 8, 4: 5 };
const STORE_CATALOG = [
  { id: 'card-default', category: 'card', name: 'Tema Default', price: 0, style: 'default' },
  { id: 'card-neon-cyber', category: 'card', name: 'Neon Cyber', price: 150, style: 'neon' },
  { id: 'card-nature-world', category: 'card', name: 'Nature World', price: 250, style: 'nature' },
  { id: 'card-cosmic-legend', category: 'card', name: 'Cosmic Legend', price: 500, style: 'cosmic' },
  { id: 'board-default', category: 'board', name: 'Tema Default', price: 0, style: 'default' },
  { id: 'board-neon-cyber', category: 'board', name: 'Neon Cyber', price: 150, style: 'neon' },
  { id: 'board-nature-world', category: 'board', name: 'Nature World', price: 250, style: 'nature' },
  { id: 'board-cosmic-legend', category: 'board', name: 'Cosmic Legend', price: 500, style: 'cosmic' },
];

function hashSessionId(sessionId) {
  return createHash('sha256').update(sessionId).digest('hex');
}

function parseCookie(header, name) {
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    const value = part.slice(separator + 1).trim();
    return /^[a-f0-9]{64}$/.test(value) ? value : null;
  }
  return null;
}

// Membuat cookie session setelah login berhasil
function setSessionCookie(response, sessionId, maxAge, secure) {
  const attributes = [
    `${COOKIE_NAME}=${sessionId}`,
    'Path=/',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];

  if (secure) {
    attributes.push('Secure');
  }

  response.setHeader('Set-Cookie', attributes.join('; '));
}

// Menghapus cookie session ketika logout
function clearSessionCookie(response, secure) {
  const attributes = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0',
  ];

  if (secure) {
    attributes.push('Secure');
  }

  response.setHeader('Set-Cookie', attributes.join('; '));
}

function isConstraintError(error) {
  return error?.code === 'ERR_SQLITE_ERROR' && /unique constraint failed/i.test(error.message);
}

function validateRegistration(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Semua kolom wajib diisi.';
  const { username, email, password } = body;
  if (typeof username !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
    return 'Semua kolom wajib diisi.';
  }

  const cleanUsername = username.trim();
  const cleanEmail = email.trim();
  if (!USERNAME_PATTERN.test(cleanUsername)) return 'Username harus 3-20 karakter: huruf, angka, titik, atau garis bawah.';
  if (cleanEmail.length > 254 || !EMAIL_PATTERN.test(cleanEmail)) return 'Format email tidak valid.';
  if (password.length < 8 || password.length > 128 || Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) {
    return 'Password harus terdiri dari 8-128 karakter.';
  }

  return null;
}

function createRateLimiter({ limit, windowMs }) {
  const attempts = new Map();
  return (request, response, next) => {
    const now = Date.now();
    const key = request.ip || 'unknown';
    const record = attempts.get(key);
    if (!record || record.resetAt <= now) {
      attempts.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (record.count >= limit) {
      response.setHeader('Retry-After', String(Math.ceil((record.resetAt - now) / 1000)));
      return response.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi nanti.' });
    }
    record.count += 1;
    return next();
  };
}

function findSessionUser(db, request) {
  return findSessionUserFromCookie(db, request.get('Cookie'));
}

function findSessionUserFromCookie(db, cookieHeader) {
  const sessionId = parseCookie(cookieHeader, COOKIE_NAME);
  if (!sessionId) return null;
  const now = Date.now();
  const sessionHash = hashSessionId(sessionId);
  const user = db.prepare(`
    SELECT users.id, users.username, users.email, sessions.expires_at
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.id_hash = ?
  `).get(sessionHash);
  if (!user) return null;
  if (user.expires_at <= now) {
    db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(sessionHash);
    return null;
  }
  return user;
}

export function authenticateSocketSession(db, cookieHeader) {
  const user = findSessionUserFromCookie(db, cookieHeader);
  if (!user) return null;
  return { id: Number(user.id), username: user.username, email: user.email };
}

function requireSession(db, request, response, next) {
  const user = findSessionUser(db, request);
  if (!user) return response.status(401).json({ error: 'Sesi login tidak valid.' });
  request.authUser = user;
  return next();
}

function ensureEconomyAccount(db, userId) {
  db.prepare('INSERT OR IGNORE INTO wallets (user_id, coins) VALUES (?, 0)').run(userId);
  for (const item of STORE_CATALOG.filter(candidate => candidate.price === 0)) {
    db.prepare('INSERT OR IGNORE INTO inventory (user_id, item_id, acquired_at) VALUES (?, ?, ?)')
      .run(userId, item.id, Date.now());
    db.prepare('INSERT OR IGNORE INTO active_themes (user_id, category, item_id) VALUES (?, ?, ?)')
      .run(userId, item.category, item.id);
  }
}

function withImmediateTransaction(db, operation) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function migrateCoinTransactions(db) {
  const schema = db.prepare(`
    SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'coin_transactions'
  `).get();
  if (schema?.sql?.includes("'topup'")) {
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS coin_transactions_payment_order ON coin_transactions(payment_order_id)
        WHERE payment_order_id IS NOT NULL;
    `);
    return;
  }

  db.exec(`
    PRAGMA foreign_keys = OFF;
    BEGIN IMMEDIATE;
    ALTER TABLE coin_transactions RENAME TO coin_transactions_legacy;
    CREATE TABLE coin_transactions (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id TEXT UNIQUE REFERENCES game_matches(id),
      payment_order_id TEXT,
      kind TEXT NOT NULL CHECK (kind IN ('reward', 'purchase', 'topup')),
      amount INTEGER NOT NULL CHECK (amount != 0),
      detail TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    INSERT INTO coin_transactions (id, user_id, game_id, kind, amount, detail, created_at)
    SELECT id, user_id, game_id, kind, amount, detail, created_at FROM coin_transactions_legacy;
    DROP TABLE coin_transactions_legacy;
    CREATE UNIQUE INDEX coin_transactions_payment_order ON coin_transactions(payment_order_id)
      WHERE payment_order_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS coin_transactions_user_created ON coin_transactions(user_id, created_at DESC);
    COMMIT;
    PRAGMA foreign_keys = ON;
  `);
}

function paymentStatusForProvider(providerStatus) {
  if (providerStatus.transaction_status === 'settlement'
    || (providerStatus.transaction_status === 'capture' && providerStatus.fraud_status === 'accept')) {
    return 'success';
  }
  if (['deny', 'cancel', 'expire'].includes(providerStatus.transaction_status)) return 'failed';
  return 'pending';
}

export function createAuthApp({
  db,
  allowedOrigins,
  cookieSecure = false,
  sessionDays = 7,
  trustProxyHops = 0,
  paymentConfig = readPaymentConfig(),
  paymentGateway = createMidtransGateway(paymentConfig),
}) {
  const app = express();
  const origins = new Set(allowedOrigins);
  const sessionSeconds = Math.max(1, Math.min(30, Number(sessionDays) || 7)) * 24 * 60 * 60;

  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL,
      username_norm TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL,
      email_norm TEXT NOT NULL UNIQUE,
      password_salt BLOB NOT NULL,
      password_hash BLOB NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expires_at ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS wallets (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0)
    );
    CREATE TABLE IF NOT EXISTS inventory (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL,
      acquired_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, item_id)
    );
    CREATE TABLE IF NOT EXISTS active_themes (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL CHECK (category IN ('card', 'board')),
      item_id TEXT NOT NULL,
      PRIMARY KEY (user_id, category)
    );
    CREATE TABLE IF NOT EXISTS game_matches (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      player_count INTEGER NOT NULL CHECK (player_count BETWEEN 2 AND 4),
      status TEXT NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'claimed')),
      claimed_rank INTEGER,
      created_at INTEGER NOT NULL,
      claimed_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS solo_question_sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      topic TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      question_pool_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS solo_question_sessions_user_created
      ON solo_question_sessions(user_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS solo_question_history (
      session_id TEXT NOT NULL REFERENCES solo_question_sessions(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL,
      question_json TEXT NOT NULL,
      used_at INTEGER NOT NULL,
      PRIMARY KEY (session_id, question_id)
    );
    CREATE TABLE IF NOT EXISTS solo_player_question_history (
      session_id TEXT NOT NULL REFERENCES solo_question_sessions(id) ON DELETE CASCADE,
      player_key TEXT NOT NULL,
      question_key TEXT NOT NULL,
      question_id TEXT NOT NULL,
      question_json TEXT NOT NULL,
      used_at INTEGER NOT NULL,
      PRIMARY KEY (session_id, player_key, question_key)
    );
    CREATE TABLE IF NOT EXISTS payment_orders (
      order_id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      package_id TEXT NOT NULL,
      coins INTEGER NOT NULL CHECK (coins > 0),
      amount_idr INTEGER NOT NULL CHECK (amount_idr > 0),
      status TEXT NOT NULL CHECK (status IN ('pending', 'success', 'failed')),
      checkout_url TEXT,
      provider_transaction_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      paid_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS payment_orders_user_created ON payment_orders(user_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS coin_transactions (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id TEXT UNIQUE REFERENCES game_matches(id),
      payment_order_id TEXT,
      kind TEXT NOT NULL CHECK (kind IN ('reward', 'purchase', 'topup')),
      amount INTEGER NOT NULL CHECK (amount != 0),
      detail TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS coin_transactions_user_created ON coin_transactions(user_id, created_at DESC);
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
  `);
  migrateCoinTransactions(db);

  app.disable('x-powered-by');

  // Platform health probe: no auth, no Origin check, and no internal details.
  // Mounted before the origin guard so probes without browser Origin headers
  // (and probes sent from an unexpected origin) still reach it.
  app.get('/healthz', (_request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    try {
      db.prepare('SELECT 1 AS ok').get();
      return response.status(200).json({ status: 'ok' });
    } catch {
      return response.status(503).json({ status: 'unavailable' });
    }
  });

  // Trust exactly the configured number of proxy hops. 0 keeps the Express
  // default (do not trust X-Forwarded-For), which is correct for local use.
  const proxyHops = Number.isInteger(Number(trustProxyHops)) ? Number(trustProxyHops) : 0;
  if (proxyHops > 0) app.set('trust proxy', proxyHops);

  app.use((request, response, next) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.setHeader('Cache-Control', 'no-store');

    const origin = request.get('Origin');
    if (origin && !origins.has(origin)) {
      return response.status(403).json({ error: 'Origin tidak diizinkan.' });
    }
    if (origin) {
      response.setHeader('Access-Control-Allow-Origin', origin);
      response.setHeader('Access-Control-Allow-Credentials', 'true');
      response.setHeader('Vary', 'Origin');
    }
    if (request.method === 'OPTIONS') {
      response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      return response.sendStatus(204);
    }
    return next();
  });
  app.use(express.json({ limit: '10kb', strict: true }));

  app.use((error, _request, response, next) => {
    if (error?.type === 'entity.too.large' || error instanceof SyntaxError) {
      return response.status(400).json({ error: 'Request tidak valid.' });
    }
    return next(error);
  });

  const router = express.Router();
  const registerLimiter = createRateLimiter({ limit: 5, windowMs: 15 * 60 * 1000 });
  const loginLimiter = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });

  router.post('/register', registerLimiter, async (request, response, next) => {
    const validationError = validateRegistration(request.body);
    if (validationError) return response.status(422).json({ error: validationError });

    const username = request.body.username.trim();
    const email = request.body.email.trim();
    const salt = randomBytes(16);
    try {
      const passwordHash = await scrypt(request.body.password, salt, HASH_BYTES, {
        N: 16384,
        r: 8,
        p: 1,
        maxmem: 64 * 1024 * 1024,
      });
      const result = db.prepare(`
        INSERT INTO users (username, username_norm, email, email_norm, password_salt, password_hash, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        username,
        username.toLowerCase(),
        email,
        email.toLowerCase(),
        salt,
        passwordHash,
        Date.now(),
      );
      return response.status(201).json({
        user: { id: Number(result.lastInsertRowid), username, email },
      });
    } catch (error) {
      if (isConstraintError(error)) return response.status(409).json({ error: 'Username atau email sudah terdaftar.' });
      return next(error);
    }
  });

  router.post('/login', loginLimiter, async (request, response, next) => {
    const body = request.body;
    const identifier = body && typeof body === 'object'
      ? body.identifier ?? body.username ?? body.email
      : null;
    const password = body && typeof body === 'object' ? body.password : null;
    if (typeof identifier !== 'string' || !identifier.trim() || typeof password !== 'string' || !password || password.length > 128 || Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) {
      return response.status(422).json({ error: 'Username/email dan password wajib diisi.' });
    }

    try {
      const normalizedIdentifier = identifier.trim().toLowerCase();
      const user = db.prepare(`
        SELECT id, username, email, password_salt, password_hash
        FROM users
        WHERE username_norm = ? OR email_norm = ?
      `).get(normalizedIdentifier, normalizedIdentifier);
      const salt = user ? Buffer.from(user.password_salt) : DUMMY_SALT;
      const storedHash = user ? Buffer.from(user.password_hash) : Buffer.alloc(HASH_BYTES);
      const candidateHash = await scrypt(password, salt, HASH_BYTES, {
        N: 16384,
        r: 8,
        p: 1,
        maxmem: 64 * 1024 * 1024,
      });
      const matches = timingSafeEqual(Buffer.from(candidateHash), storedHash);
      if (!user || !matches) return response.status(401).json({ error: 'Kredensial tidak cocok.' });

      const previousSessionId = parseCookie(request.get('Cookie'), COOKIE_NAME);
      if (previousSessionId) db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(hashSessionId(previousSessionId));

      const sessionId = randomBytes(32).toString('hex');
      const now = Date.now();
      db.prepare('INSERT INTO sessions (id_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
        .run(hashSessionId(sessionId), user.id, now + sessionSeconds * 1000, now);
      setSessionCookie(response, sessionId, sessionSeconds, cookieSecure);
      return response.json({ user: { id: user.id, username: user.username, email: user.email } });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/me', (request, response) => {
    const sessionId = parseCookie(request.get('Cookie'), COOKIE_NAME);
    if (!sessionId) return response.json({ user: null });

    const now = Date.now();
    const sessionHash = hashSessionId(sessionId);
    const user = db.prepare(`
      SELECT users.id, users.username, users.email, sessions.expires_at
      FROM sessions
      JOIN users ON users.id = sessions.user_id
      WHERE sessions.id_hash = ?
    `).get(sessionHash);
    if (!user) return response.json({ user: null });
    if (user.expires_at <= now) {
      db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(sessionHash);
      clearSessionCookie(response, cookieSecure);
      return response.json({ user: null });
    }
    return response.json({ user: { id: user.id, username: user.username, email: user.email } });
  });

  router.post('/logout', (request, response) => {
    const sessionId = parseCookie(request.get('Cookie'), COOKIE_NAME);
    if (sessionId) db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(hashSessionId(sessionId));
    clearSessionCookie(response, cookieSecure);
    return response.sendStatus(204);
  });

  const gameRouter = express.Router();
  gameRouter.use((request, response, next) => requireSession(db, request, response, next));

  gameRouter.get('/profile', (request, response) => {
    const userId = request.authUser.id;
    ensureEconomyAccount(db, userId);
    const wallet = db.prepare('SELECT coins FROM wallets WHERE user_id = ?').get(userId);
    const ownedIds = db.prepare('SELECT item_id FROM inventory WHERE user_id = ?').all(userId)
      .map(row => row.item_id);
    const activeThemes = Object.fromEntries(
      db.prepare('SELECT category, item_id FROM active_themes WHERE user_id = ?').all(userId)
        .map(row => [row.category, row.item_id]),
    );
    const transactions = db.prepare(`
      SELECT id, game_id AS gameId, payment_order_id AS paymentOrderId, kind, amount, detail, created_at AS createdAt
      FROM coin_transactions
      WHERE user_id = ?
      ORDER BY created_at DESC, id DESC
      LIMIT 30
    `).all(userId);
    return response.json({
      balance: wallet.coins,
      catalog: STORE_CATALOG,
      inventory: ownedIds,
      activeThemes,
      transactions,
    });
  });

  gameRouter.post('/matches', (_request, response) => {
    // Solo is a practice mode: match records used to exist only to support coin
    // claims, so no new reward-eligible match can be created.
    return response.status(410).json({
      error: 'Mode Solo adalah mode latihan dan tidak memberikan hadiah koin.',
      code: 'SOLO_REWARD_DISABLED',
    });
  });

  gameRouter.post('/question-sessions', (request, response, next) => {
    const { topic, difficulty } = request.body ?? {};
    if (!['Campuran', 'Geometri', 'Bilangan', 'Statistika'].includes(topic)
      || !['Mudah', 'Sedang', 'Sulit'].includes(difficulty)) {
      return response.status(422).json({ error: 'Materi atau tingkat kesulitan soal tidak valid.' });
    }

    try {
      const questions = filterQuestions(topic, difficulty);
      if (questions.length === 0) {
        return response.status(409).json({ error: 'Kumpulan soal untuk pilihan ini kosong.' });
      }

      const sessionId = randomBytes(24).toString('hex');
      const createdAt = Date.now();
      db.prepare('DELETE FROM solo_question_sessions WHERE user_id = ? AND created_at < ?')
        .run(request.authUser.id, createdAt - 30 * 24 * 60 * 60 * 1000);
      db.prepare(`
        INSERT INTO solo_question_sessions (id, user_id, topic, difficulty, question_pool_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(sessionId, request.authUser.id, topic, difficulty, JSON.stringify(questions), createdAt);
      return response.status(201).json({ sessionId });
    } catch (error) {
      return next(error);
    }
  });

  gameRouter.post('/question-sessions/:sessionId/next', (request, response) => {
    if (!/^[a-f0-9]{48}$/.test(request.params.sessionId)) {
      return response.status(422).json({ error: 'Sesi soal tidak valid.' });
    }
    const playerKey = request.body?.playerKey;
    if (typeof playerKey !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(playerKey)) {
      return response.status(422).json({ error: 'Identitas pemain untuk sesi soal tidak valid.' });
    }

    const result = withImmediateTransaction(db, () => {
      const session = db.prepare(`
        SELECT question_pool_json FROM solo_question_sessions
        WHERE id = ? AND user_id = ?
      `).get(request.params.sessionId, request.authUser.id);
      if (!session) return { error: 'Sesi soal tidak ditemukan.', status: 404 };

      // Sessions started before per-player history existed used a global history.
      // Apply that history to every local player once so a deploy cannot re-serve
      // an already displayed question inside an in-progress game.
      const legacyRows = db.prepare(`
        SELECT question_id, question_json, used_at
        FROM solo_question_history WHERE session_id = ?
      `).all(request.params.sessionId);
      if (legacyRows.length > 0) {
        const alreadyMigrated = db.prepare(`
          SELECT 1 FROM solo_player_question_history WHERE session_id = ? LIMIT 1
        `).get(request.params.sessionId);
        if (!alreadyMigrated) {
          const insertLegacy = db.prepare(`
            INSERT OR IGNORE INTO solo_player_question_history
              (session_id, player_key, question_key, question_id, question_json, used_at)
            VALUES (?, ?, ?, ?, ?, ?)
          `);
          for (const row of legacyRows) {
            const legacyQuestion = JSON.parse(row.question_json);
            const legacyKey = questionKey(legacyQuestion);
            for (const legacyPlayerKey of ['1', '2', '3', '4']) {
              insertLegacy.run(
                request.params.sessionId,
                legacyPlayerKey,
                legacyKey,
                row.question_id,
                row.question_json,
                row.used_at,
              );
            }
          }
        }
      }

      const questions = JSON.parse(session.question_pool_json);
      const usedRows = db.prepare(`
        SELECT question_key FROM solo_player_question_history
        WHERE session_id = ? AND player_key = ?
      `).all(request.params.sessionId, playerKey);
      const usedKeys = new Set(usedRows.map(row => row.question_key));
      const question = pickUnusedQuestion(questions, usedKeys, randomInt);
      if (!question) {
        return {
          error: 'Semua soal di sesi ini sudah digunakan.',
          code: 'QUESTION_POOL_EXHAUSTED',
          status: 409,
        };
      }

      db.prepare(`
        INSERT INTO solo_player_question_history
          (session_id, player_key, question_key, question_id, question_json, used_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        request.params.sessionId,
        playerKey,
        questionKey(question),
        question.id,
        JSON.stringify(question),
        Date.now(),
      );
      return { question };
    });

    if (result.error) {
      return response.status(result.status).json({
        error: result.error,
        ...(result.code ? { code: result.code } : {}),
      });
    }
    return response.json(result);
  });

  gameRouter.post('/rewards/claim', (_request, response) => {
    // Solo rewards are disabled for both old and new matches. Legacy match rows
    // and coin transactions stay untouched so historical balances never change.
    return response.status(410).json({
      error: 'Mode Solo adalah mode latihan dan tidak memberikan hadiah koin.',
      code: 'SOLO_REWARD_DISABLED',
    });
  });

  gameRouter.post('/shop/purchase', (request, response) => {
    const item = STORE_CATALOG.find(candidate => candidate.id === request.body?.itemId);
    if (!item) return response.status(422).json({ error: 'Item toko tidak valid.' });
    if (item.price === 0) return response.status(409).json({ error: 'Tema default sudah tersedia.' });

    const result = withImmediateTransaction(db, () => {
      ensureEconomyAccount(db, request.authUser.id);
      const owned = db.prepare('SELECT 1 FROM inventory WHERE user_id = ? AND item_id = ?')
        .get(request.authUser.id, item.id);
      if (owned) return { error: 'Tema ini sudah dimiliki.', status: 409 };

      const debit = db.prepare(`
        UPDATE wallets SET coins = coins - ?
        WHERE user_id = ? AND coins >= ?
      `).run(item.price, request.authUser.id, item.price);
      if (debit.changes !== 1) {
        const wallet = db.prepare('SELECT coins FROM wallets WHERE user_id = ?').get(request.authUser.id);
        return { error: 'Koin tidak mencukupi.', status: 402, balance: wallet.coins };
      }

      const now = Date.now();
      db.prepare('INSERT INTO inventory (user_id, item_id, acquired_at) VALUES (?, ?, ?)')
        .run(request.authUser.id, item.id, now);
      db.prepare(`
        INSERT INTO coin_transactions (user_id, kind, amount, detail, created_at)
        VALUES (?, 'purchase', ?, ?, ?)
      `).run(request.authUser.id, -item.price, item.name, now);
      const wallet = db.prepare('SELECT coins FROM wallets WHERE user_id = ?').get(request.authUser.id);
      return { purchased: item.id, balance: wallet.coins };
    });

    if (result.error) return response.status(result.status).json({ error: result.error });
    return response.json(result);
  });

  gameRouter.post('/inventory/equip', (request, response) => {
    const { itemId } = request.body ?? {};
    const item = STORE_CATALOG.find(candidate => candidate.id === itemId);
    if (!item) return response.status(422).json({ error: 'Tema tidak valid.' });
    const result = db.prepare(`
      UPDATE active_themes SET item_id = ?
      WHERE user_id = ? AND category = ?
        AND EXISTS (SELECT 1 FROM inventory WHERE user_id = ? AND item_id = ?)
    `).run(item.id, request.authUser.id, item.category, request.authUser.id, item.id);
    if (result.changes !== 1) return response.status(403).json({ error: 'Tema belum dimiliki.' });
    return response.json({ active: item.id, category: item.category });
  });

  const paymentRouter = express.Router();
  const paymentRateLimiter = createRateLimiter({ limit: 5, windowMs: 10 * 60 * 1000 });

  function synchronizePaymentOrder(order, providerStatus) {
    if (providerStatus.order_id !== order.order_id
      || !Number.isFinite(Number(providerStatus.gross_amount))
      || Number(providerStatus.gross_amount) !== order.amount_idr) {
      throw new Error('Status pembayaran tidak cocok dengan pesanan.');
    }

    return withImmediateTransaction(db, () => {
      const current = db.prepare('SELECT status FROM payment_orders WHERE order_id = ? AND user_id = ?')
        .get(order.order_id, order.user_id);
      if (!current) throw new Error('Pesanan top up tidak ditemukan.');
      if (current.status === 'success') return 'success';

      const nextStatus = paymentStatusForProvider(providerStatus);
      if (nextStatus === 'success') {
        ensureEconomyAccount(db, order.user_id);
        db.prepare('UPDATE wallets SET coins = coins + ? WHERE user_id = ?').run(order.coins, order.user_id);
        db.prepare(`
          INSERT INTO coin_transactions
            (user_id, payment_order_id, kind, amount, detail, created_at)
          VALUES (?, ?, 'topup', ?, ?, ?)
        `).run(
          order.user_id,
          order.order_id,
          order.coins,
          `Top Up ${order.package_id}`,
          Date.now(),
        );
        db.prepare(`
          UPDATE payment_orders
          SET status = 'success', provider_transaction_id = ?, updated_at = ?, paid_at = ?
          WHERE order_id = ? AND user_id = ? AND status != 'success'
        `).run(
          providerStatus.transaction_id || null,
          Date.now(),
          Date.now(),
          order.order_id,
          order.user_id,
        );
        return 'success';
      }

      if (nextStatus === 'failed') {
        db.prepare(`
          UPDATE payment_orders
          SET status = 'failed', provider_transaction_id = ?, updated_at = ?
          WHERE order_id = ? AND user_id = ? AND status = 'pending'
        `).run(providerStatus.transaction_id || null, Date.now(), order.order_id, order.user_id);
        return 'failed';
      }
      return current.status;
    });
  }

  paymentRouter.post('/midtrans/webhook', (request, response) => {
    if (!paymentConfig.enabled) {
      return response.status(503).json({ error: 'Pembayaran belum tersedia.' });
    }
    if (!paymentConfig.serverKey) {
      return response.status(503).json({ error: 'Webhook pembayaran belum dikonfigurasi.' });
    }
    if (!verifyMidtransSignature(request.body, paymentConfig.serverKey)) {
      return response.status(401).json({ error: 'Signature pembayaran tidak valid.' });
    }

    const order = db.prepare('SELECT * FROM payment_orders WHERE order_id = ?')
      .get(request.body.order_id);
    if (!order) return response.status(404).json({ error: 'Pesanan pembayaran tidak ditemukan.' });

    try {
      const status = synchronizePaymentOrder(order, request.body);
      return response.json({ status });
    } catch (error) {
      console.error('Midtrans webhook rejected:', error?.message || 'unknown error');
      return response.status(422).json({ error: 'Notifikasi pembayaran tidak cocok dengan pesanan.' });
    }
  });

  paymentRouter.use((request, response, next) => requireSession(db, request, response, next));

  paymentRouter.get('/config', (_request, response) => {
    return response.json({
      provider: paymentConfig.provider,
      currency: paymentConfig.currency,
      enabled: paymentConfig.enabled,
      disabledReason: paymentConfig.disabledReason,
      packages: paymentConfig.packages.map(item => ({
        ...item,
        enabled: paymentConfig.enabled && item.priceIdr !== null,
      })),
    });
  });

  paymentRouter.get('/orders', (request, response) => {
    const orders = db.prepare(`
      SELECT order_id AS orderId, package_id AS packageId, coins, amount_idr AS amountIdr,
        status, checkout_url AS checkoutUrl, created_at AS createdAt, paid_at AS paidAt
      FROM payment_orders
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT 30
    `).all(request.authUser.id);
    return response.json({ orders });
  });

  paymentRouter.post('/orders', paymentRateLimiter, async (request, response) => {
    const packageInfo = paymentConfig.packages.find(item => item.id === request.body?.packageId);
    if (!packageInfo) return response.status(422).json({ error: 'Paket top up tidak valid.' });
    if (!paymentConfig.enabled || packageInfo.priceIdr === null) {
      return response.status(503).json({
        error: paymentConfig.disabledReason || 'Pembayaran belum tersedia.',
      });
    }

    const now = Date.now();
    const orderId = `MTH-${request.authUser.id}-${randomBytes(16).toString('hex')}`;
    db.prepare(`
      INSERT INTO payment_orders
        (order_id, user_id, package_id, coins, amount_idr, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)
    `).run(
      orderId,
      request.authUser.id,
      packageInfo.id,
      packageInfo.coins,
      packageInfo.priceIdr,
      now,
      now,
    );

    try {
      const checkout = await paymentGateway.createCheckout({
        orderId,
        amountIdr: packageInfo.priceIdr,
        itemName: `MATHMINO ${packageInfo.name} - ${packageInfo.coins} koin`,
        username: request.authUser.username,
        email: request.authUser.email,
      });
      const checkoutUrl = new URL(checkout.redirect_url);
      const expectedCheckoutOrigin = paymentConfig.isProduction
        ? 'https://app.midtrans.com'
        : 'https://app.sandbox.midtrans.com';
      if (checkoutUrl.origin !== expectedCheckoutOrigin) {
        throw new Error('Midtrans mengirim alamat pembayaran yang tidak valid.');
      }
      db.prepare('UPDATE payment_orders SET checkout_url = ?, updated_at = ? WHERE order_id = ?')
        .run(checkoutUrl.href, Date.now(), orderId);
      return response.status(201).json({
        orderId,
        packageId: packageInfo.id,
        coins: packageInfo.coins,
        amountIdr: packageInfo.priceIdr,
        status: 'pending',
        checkoutUrl: checkoutUrl.href,
      });
    } catch (error) {
      db.prepare(`
        UPDATE payment_orders SET status = 'failed', updated_at = ?
        WHERE order_id = ? AND status = 'pending'
      `).run(Date.now(), orderId);
      console.error('Midtrans checkout creation failed:', error?.message || 'unknown error');
      return response.status(502).json({ error: 'Pembayaran gagal dibuat. Saldo koin tidak berubah.' });
    }
  });

  paymentRouter.get('/orders/:orderId', async (request, response) => {
    const order = db.prepare('SELECT * FROM payment_orders WHERE order_id = ? AND user_id = ?')
      .get(request.params.orderId, request.authUser.id);
    if (!order) return response.status(404).json({ error: 'Pesanan pembayaran tidak ditemukan.' });

    if (order.status === 'pending' && paymentConfig.enabled && paymentConfig.serverKey && paymentConfig.publicApiUrl) {
      try {
        const providerStatus = await paymentGateway.getStatus(order.order_id);
        synchronizePaymentOrder(order, providerStatus);
      } catch (error) {
        console.error('Midtrans status check failed:', error?.message || 'unknown error');
        return response.status(502).json({ error: 'Status pembayaran belum dapat diperiksa. Coba lagi.' });
      }
    }

    const refreshed = db.prepare(`
      SELECT order_id AS orderId, package_id AS packageId, coins, amount_idr AS amountIdr,
        status, checkout_url AS checkoutUrl, created_at AS createdAt, paid_at AS paidAt
      FROM payment_orders
      WHERE order_id = ? AND user_id = ?
    `).get(order.order_id, request.authUser.id);
    return response.json(refreshed);
  });

  app.use('/api/auth', router);
  app.use('/api/game', gameRouter);
  app.use('/api/payments', paymentRouter);
  if (existsSync(resolve(FRONTEND_DIST_DIR, 'index.html'))) {
    app.use(express.static(FRONTEND_DIST_DIR, { index: false }));
    app.get('*', (request, response, next) => {
      if (request.path.startsWith('/api') || request.path === '/healthz' || /\.[^/]+$/.test(request.path)) {
        return next();
      }
      if (!request.accepts('html')) return next();
      return response.sendFile(resolve(FRONTEND_DIST_DIR, 'index.html'));
    });
  }
  app.use((_request, response) => response.status(404).json({ error: 'Endpoint tidak ditemukan.' }));
  app.use((error, _request, response, _next) => {
    console.error('Auth API request failed:', error?.message || 'unknown error');
    return response.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  });

  return app;
}
