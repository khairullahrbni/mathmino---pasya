import 'dotenv/config';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { Server as SocketServer } from 'socket.io';
import { authenticateSocketSession, createAuthApp } from './app.js';
import { attachMultiplayer } from './multiplayer.js';
import { createMidtransGateway, readPaymentConfig } from './payments.js';
import { resolveDatabasePath, resolvePort, resolveTrustProxyHops } from './runtimeConfig.js';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const port = resolvePort();
const databasePath = resolveDatabasePath(process.env, projectRoot);
const trustProxyHops = resolveTrustProxyHops();
const allowedOrigins = (process.env.AUTH_FRONTEND_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);
const cookieSecure = process.env.AUTH_COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production';
const sessionDays = Number(process.env.AUTH_SESSION_DAYS) || 7;
const paymentConfig = readPaymentConfig();

mkdirSync(dirname(databasePath), { recursive: true });
const db = new DatabaseSync(databasePath);
db.exec('PRAGMA journal_mode = WAL;');

const app = createAuthApp({
  db,
  allowedOrigins,
  cookieSecure,
  sessionDays,
  trustProxyHops,
  paymentConfig,
  paymentGateway: createMidtransGateway(paymentConfig),
});
const server = app.listen(port, () => {
  console.log(`MATHMINO auth API listening at http://localhost:${port}/api`);
  console.log(`SQLite database: ${databasePath}`);
  console.log(`Trusted proxy hops: ${trustProxyHops}`);
  console.log(`Coin top-ups: ${paymentConfig.enabled ? `enabled via ${paymentConfig.provider}` : `disabled (${paymentConfig.disabledReason || 'not configured'})`}`);
});
const io = new SocketServer(server, {
  path: '/socket.io',
  cors: {
    origin: allowedOrigins,
    credentials: true,
  },
  allowRequest: (request, callback) => {
    const origin = request.headers.origin;
    callback(null, !origin || allowedOrigins.includes(origin));
  },
});
const multiplayer = attachMultiplayer(io, { db, authenticate: cookie => authenticateSocketSession(db, cookie) });

const cleanupTimer = setInterval(() => {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
}, 60 * 60 * 1000);
cleanupTimer.unref();

function shutdown() {
  clearInterval(cleanupTimer);
  multiplayer.close();
  io.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);