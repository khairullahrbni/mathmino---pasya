import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createAuthApp } from '../server/app.js';
import { readPaymentConfig } from '../server/payments.js';
import { resolveDatabasePath, resolvePort, resolveTrustProxyHops } from '../server/runtimeConfig.js';

const origin = 'http://localhost:3000';

async function withApp(
  options: { trustProxyHops?: number } = {},
  run: (baseUrl: string) => Promise<void>,
) {
  const db = new DatabaseSync(':memory:');
  const app = createAuthApp({ db, allowedOrigins: [origin], ...options });
  const server = createServer(app);
  await new Promise<void>(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolveClose, reject) =>
      server.close(error => (error ? reject(error) : resolveClose())));
    db.close();
  }
  return app;
}

test('resolves the API port from PORT, then AUTH_PORT, then the local default', () => {
  assert.equal(resolvePort({ PORT: '8080' }), 8080);
  assert.equal(resolvePort({ PORT: '8080', AUTH_PORT: '6000' }), 8080);
  assert.equal(resolvePort({ AUTH_PORT: '6000' }), 6000);
  assert.equal(resolvePort({}), 5500);
  assert.equal(resolvePort({ PORT: 'not-a-port', AUTH_PORT: '6001' }), 6001);
  assert.equal(resolvePort({ PORT: '0', AUTH_PORT: '70000' }), 5500);
});

test('resolves relative AUTH_DB_PATH from the project root and keeps absolute paths', () => {
  const projectRoot = resolve('/srv/mathmino');
  assert.equal(
    resolveDatabasePath({ AUTH_DB_PATH: 'server/data/mathmino.sqlite' }, projectRoot),
    resolve(projectRoot, 'server/data/mathmino.sqlite'),
  );
  assert.equal(
    resolveDatabasePath({}, projectRoot),
    resolve(projectRoot, 'server/data/mathmino.sqlite'),
  );
  const absolute = resolve(projectRoot, 'volume/mathmino.sqlite');
  assert.equal(resolveDatabasePath({ AUTH_DB_PATH: absolute }, '/tmp/elsewhere'), absolute);
});

test('trusts only an explicit, valid proxy hop count', () => {
  assert.equal(resolveTrustProxyHops({}), 0);
  assert.equal(resolveTrustProxyHops({ AUTH_TRUST_PROXY_HOPS: '' }), 0);
  assert.equal(resolveTrustProxyHops({ AUTH_TRUST_PROXY_HOPS: '2' }), 2);
  assert.equal(resolveTrustProxyHops({ AUTH_TRUST_PROXY_HOPS: '0' }), 0);
  assert.equal(resolveTrustProxyHops({ AUTH_TRUST_PROXY_HOPS: '-1' }), 0);
  assert.equal(resolveTrustProxyHops({ AUTH_TRUST_PROXY_HOPS: 'true' }), 0);
});

test('applies trust proxy hops without enabling it by default', async () => {
  let app = await withApp({}, async () => {});
  assert.equal(app.get('trust proxy'), false);
  app = await withApp({ trustProxyHops: 2 }, async () => {});
  assert.equal(app.get('trust proxy'), 2);
});

test('serves an unauthenticated health check with no internal details', async () => {
  await withApp({}, async baseUrl => {
    const response = await fetch(`${baseUrl}/healthz`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { status: 'ok' });
  });
});

function paymentEnvironment(overrides: Record<string, string> = {}) {
  return {
    MIDTRANS_SERVER_KEY: 'test-only-key',
    PAYMENT_PUBLIC_API_URL: 'https://api.sandbox.midtrans.com',
    PAYMENT_FRONTEND_URL: 'http://localhost:3000',
    MIDTRANS_PRICE_STARTER_IDR: '10000',
    MIDTRANS_PRICE_POPULAR_IDR: '25000',
    MIDTRANS_PRICE_MEGA_IDR: '50000',
    MIDTRANS_PRICE_ULTIMATE_IDR: '100000',
    ...overrides,
  };
}

test('payments are fail-closed unless PAYMENTS_ENABLED is explicitly true', () => {
  const missingFlag = readPaymentConfig(paymentEnvironment());
  assert.equal(missingFlag.enabled, false);
  assert.match(missingFlag.disabledReason ?? '', /PAYMENTS_ENABLED/);

  const explicitFalse = readPaymentConfig(paymentEnvironment({ PAYMENTS_ENABLED: 'false' }));
  assert.equal(explicitFalse.enabled, false);
  assert.match(explicitFalse.disabledReason ?? '', /PAYMENTS_ENABLED=false/);

  const nonBoolean = readPaymentConfig(paymentEnvironment({ PAYMENTS_ENABLED: '1' }));
  assert.equal(nonBoolean.enabled, false);

  const enabled = readPaymentConfig(paymentEnvironment({ PAYMENTS_ENABLED: 'true' }));
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.disabledReason, null);
});

test('missing credentials still take precedence and keep payments disabled', () => {
  const withoutKey = readPaymentConfig({ PAYMENTS_ENABLED: 'true' });
  assert.equal(withoutKey.enabled, false);
  assert.match(withoutKey.disabledReason ?? '', /MIDTRANS_SERVER_KEY/);
});
