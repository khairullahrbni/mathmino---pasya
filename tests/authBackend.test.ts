import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createAuthApp } from '../server/app.js';

const origin = 'http://localhost:3000';

async function withAuthServer(run: (baseUrl: string, db: DatabaseSync) => Promise<void>) {
  const db = new DatabaseSync(':memory:');
  const server = createServer(createAuthApp({ db, allowedOrigins: [origin] }));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}/api/auth`;

  try {
    await run(baseUrl, db);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    db.close();
  }
}

function jsonRequest(method: string, body?: unknown, cookie?: string) {
  return {
    method,
    headers: {
      Origin: origin,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}

test('registers uniquely, hashes passwords, restores the cookie session, and logs out', async () => {
  await withAuthServer(async (baseUrl, db) => {
    const anonymousSession = await fetch(`${baseUrl}/me`, jsonRequest('GET'));
    assert.equal(anonymousSession.status, 200);
    assert.deepEqual(await anonymousSession.json(), { user: null });

    const registration = await fetch(`${baseUrl}/register`, jsonRequest('POST', {
      username: 'mathmino_user',
      email: 'student@example.com',
      password: 'secure-pass-123',
    }));
    assert.equal(registration.status, 201);
    assert.deepEqual((await registration.json()).user, {
      id: 1,
      username: 'mathmino_user',
      email: 'student@example.com',
    });
    const storedPassword = db.prepare('SELECT password_salt, password_hash FROM users WHERE username_norm = ?')
      .get('mathmino_user') as { password_salt: Uint8Array; password_hash: Uint8Array } | undefined;
    assert(storedPassword);
    assert.equal(Buffer.from(storedPassword.password_hash).length, 64);
    assert.notEqual(Buffer.from(storedPassword.password_hash).toString('utf8'), 'secure-pass-123');
    assert.notDeepEqual(Buffer.from(storedPassword.password_salt), Buffer.from('secure-pass-123'));

    const invalidPasswordLogin = await fetch(`${baseUrl}/login`, jsonRequest('POST', {
      identifier: 'student@example.com',
      password: 'wrong-password',
    }));
    assert.equal(invalidPasswordLogin.status, 401);

    const duplicate = await fetch(`${baseUrl}/register`, jsonRequest('POST', {
      username: 'MATHMINO_USER',
      email: 'other@example.com',
      password: 'secure-pass-123',
    }));
    assert.equal(duplicate.status, 409);

    const login = await fetch(`${baseUrl}/login`, jsonRequest('POST', {
      identifier: 'STUDENT@example.com',
      password: 'secure-pass-123',
    }));
    assert.equal(login.status, 200);
    assert.match(login.headers.get('set-cookie') || '', /HttpOnly/);
    assert.match(login.headers.get('set-cookie') || '', /SameSite=Lax/);
    const cookie = (login.headers.get('set-cookie') || '').split(';', 1)[0];
    assert.match(cookie, /^mathmino\.sid=[a-f0-9]{64}$/);

    const session = await fetch(`${baseUrl}/me`, jsonRequest('GET', undefined, cookie));
    assert.equal(session.status, 200);
    assert.equal((await session.json()).user.username, 'mathmino_user');

    const logout = await fetch(`${baseUrl}/logout`, jsonRequest('POST', undefined, cookie));
    assert.equal(logout.status, 204);
    const expiredSession = await fetch(`${baseUrl}/me`, jsonRequest('GET', undefined, cookie));
    assert.equal(expiredSession.status, 200);
    assert.deepEqual(await expiredSession.json(), { user: null });
  });
});

test('rejects invalid registration data and untrusted browser origins', async () => {
  await withAuthServer(async baseUrl => {
    const dottedUsername = await fetch(`${baseUrl}/register`, jsonRequest('POST', {
      username: 'math.mino',
      email: 'math.mino@example.com',
      password: 'secure-pass-123',
    }));
    assert.equal(dottedUsername.status, 201);

    const invalidRegistration = await fetch(`${baseUrl}/register`, jsonRequest('POST', {
      username: 'x',
      email: 'not-an-email',
      password: 'short',
    }));
    assert.equal(invalidRegistration.status, 422);

    const oversizedPassword = await fetch(`${baseUrl}/register`, jsonRequest('POST', {
      username: 'valid_user',
      email: 'valid@example.com',
      password: 'a'.repeat(129),
    }));
    assert.equal(oversizedPassword.status, 422);

    const untrustedOrigin = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: { Origin: 'https://untrusted.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'x', password: 'x' }),
    });
    assert.equal(untrustedOrigin.status, 403);
  });
});