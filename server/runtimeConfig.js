import { isAbsolute, resolve } from 'node:path';

const DEFAULT_PORT = 5500;
const DEFAULT_DATABASE_PATH = 'server/data/mathmino.sqlite';

function parsePort(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) return null;
  const port = Number(text);
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
}

/**
 * Port priority: platform-injected PORT, then AUTH_PORT, then the local default.
 * Never binds privileged ports implicitly because values are validated.
 */
export function resolvePort(environment = process.env) {
  return parsePort(environment.PORT) ?? parsePort(environment.AUTH_PORT) ?? DEFAULT_PORT;
}

/**
 * Relative AUTH_DB_PATH values are resolved from the project root instead of the
 * process working directory, so a platform that starts the app elsewhere still
 * opens the intended database. Absolute paths (persistent volumes) are kept as-is.
 */
export function resolveDatabasePath(environment = process.env, projectRoot = process.cwd()) {
  const configured = environment.AUTH_DB_PATH?.trim() || DEFAULT_DATABASE_PATH;
  return isAbsolute(configured) ? configured : resolve(projectRoot, configured);
}

/**
 * Number of trusted reverse-proxy hops in front of the app.
 * Defaults to 0, which keeps Express from trusting X-Forwarded-For locally.
 */
export function resolveTrustProxyHops(environment = process.env) {
  const raw = environment.AUTH_TRUST_PROXY_HOPS?.trim();
  if (!raw) return 0;
  if (!/^\d+$/.test(raw)) return 0;
  const hops = Number(raw);
  return Number.isInteger(hops) && hops >= 0 ? hops : 0;
}

export { DEFAULT_DATABASE_PATH, DEFAULT_PORT };
