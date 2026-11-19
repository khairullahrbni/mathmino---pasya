import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createAuthApp } from '../server/app.js';
import { signMidtransNotification } from '../server/payments.js';
import { ResultScreen } from '../src/components/ResultScreen';
import type { Player } from '../src/types';

const origin = 'http://localhost:3000';

const paymentServerKey = 'SB-Mid-server-test-secret';
const testPaymentConfig = {
  provider: 'Midtrans Snap',
  currency: 'IDR' as const,
  isProduction: false,
  publicApiUrl: 'https://mathmino.example.test',
  frontendUrl: 'http://localhost:3000',
  enabled: true,
  disabledReason: null,
  serverKey: paymentServerKey,
  packages: [
    { id: 'starter', name: 'Starter', coins: 100, priceIdr: 10000, enabled: true },
    { id: 'popular', name: 'Popular', coins: 300, priceIdr: 25000, enabled: true },
    { id: 'mega', name: 'Mega', coins: 700, priceIdr: 50000, enabled: true },
    { id: 'ultimate', name: 'Ultimate', coins: 1500, priceIdr: 100000, enabled: true },
  ],
};

interface TestPaymentGateway {
  createCheckout(input: {
    orderId: string;
    amountIdr: number;
    itemName: string;
    username: string;
    email?: string;
  }): Promise<{ redirect_url: string; token?: string }>;
  getStatus(orderId: string): Promise<Record<string, string>>;
}

async function withEconomyServer(
  run: (baseUrl: string, db: DatabaseSync) => Promise<void>,
  options: { paymentConfig?: typeof testPaymentConfig; paymentGateway?: TestPaymentGateway } = {},
) {
  const db = new DatabaseSync(':memory:');
  const server = createServer(createAuthApp({
    db,
    allowedOrigins: [origin],
    ...(options.paymentConfig ? { paymentConfig: options.paymentConfig } : {}),
    ...(options.paymentGateway ? { paymentGateway: options.paymentGateway } : {}),
  }));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}/api`;
  try {
    await run(baseUrl, db);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    db.close();
  }
}

function request(method: string, body?: unknown, cookie?: string) {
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

async function createAccount(baseUrl: string, username: string, email: string) {
  const registration = await fetch(`${baseUrl}/auth/register`, request('POST', {
    username,
    email,
    password: 'secure-pass-123',
  }));
  assert.equal(registration.status, 201);

  const login = await fetch(`${baseUrl}/auth/login`, request('POST', {
    identifier: username,
    password: 'secure-pass-123',
  }));
  assert.equal(login.status, 200);
  const cookie = (login.headers.get('set-cookie') || '').split(';', 1)[0];
  assert.match(cookie, /^mathmino\.sid=[a-f0-9]{64}$/);
  return cookie;
}

async function loginAccount(baseUrl: string, identifier: string) {
  const login = await fetch(`${baseUrl}/auth/login`, request('POST', {
    identifier,
    password: 'secure-pass-123',
  }));
  assert.equal(login.status, 200);
  return (login.headers.get('set-cookie') || '').split(';', 1)[0];
}

async function getProfile(baseUrl: string, cookie: string) {
  const response = await fetch(`${baseUrl}/game/profile`, request('GET', undefined, cookie));
  assert.equal(response.status, 200);
  return response.json() as Promise<{
    balance: number;
    inventory: string[];
    activeThemes: Record<string, string>;
    transactions: { gameId: string | null; kind: string; amount: number }[];
  }>;
}

test('Solo is practice-only: reward matches and coin claims are always rejected', async () => {
  await withEconomyServer(async (baseUrl, db) => {
    const cookie = await createAccount(baseUrl, 'solo_player', 'solo@example.com');
    const before = await getProfile(baseUrl, cookie);
    assert.equal(before.balance, 0);
    assert.equal(before.transactions.length, 0);

    // Legacy data from the old Solo reward flow must never be modified.
    const legacyMatchId = 'a'.repeat(48);
    const now = Date.now();
    db.prepare(`
      INSERT INTO game_matches (id, user_id, player_count, status, claimed_rank, created_at, claimed_at)
      VALUES (?, 1, 4, 'claimed', 1, ?, ?)
    `).run(legacyMatchId, now, now);
    db.prepare(`
      INSERT INTO coin_transactions (user_id, game_id, payment_order_id, kind, amount, detail, created_at)
      VALUES (1, ?, NULL, 'reward', 20, 'Juara 1', ?)
    `).run(legacyMatchId, now);
    db.prepare('UPDATE wallets SET coins = 20 WHERE user_id = 1').run();

    for (const playerCount of [4, 2, 1, 5, '4']) {
      const response = await fetch(`${baseUrl}/game/matches`, request('POST', { playerCount }, cookie));
      assert.equal(response.status, 410);
      const payload = await response.json();
      assert.equal(payload.code, 'SOLO_REWARD_DISABLED');
      assert.match(payload.error, /latihan/i);
    }

    const claimAttempts = [
      { gameId: legacyMatchId, rank: 1 },
      { gameId: legacyMatchId, rank: 4 },
      { gameId: 'b'.repeat(48), rank: 1 },
      { gameId: 'not-a-match', rank: 1 },
      {},
    ];
    for (const body of claimAttempts) {
      const response = await fetch(`${baseUrl}/game/rewards/claim`, request('POST', body, cookie));
      assert.equal(response.status, 410);
      const payload = await response.json();
      assert.equal(payload.code, 'SOLO_REWARD_DISABLED');
      assert.match(payload.error, /latihan/i);
    }

    const after = await getProfile(baseUrl, cookie);
    assert.equal(after.balance, 20);
    assert.equal(after.transactions.filter(transaction => transaction.kind === 'reward').length, 1);
    assert.equal(after.transactions[0].gameId, legacyMatchId);

    const match = db.prepare('SELECT status, claimed_rank FROM game_matches WHERE id = ?')
      .get(legacyMatchId) as { status: string; claimed_rank: number };
    assert.equal(match.status, 'claimed');
    assert.equal(match.claimed_rank, 1);
    const matchCount = db.prepare('SELECT COUNT(*) AS count FROM game_matches').get() as { count: number };
    assert.equal(matchCount.count, 1);
    const rewardCount = db.prepare('SELECT COUNT(*) AS count FROM coin_transactions WHERE kind = \'reward\'')
      .get() as { count: number };
    assert.equal(rewardCount.count, 1);
  });
});

test('Solo result still renders ranking and statistics without any coin reward UI', () => {
  const players: Player[] = [
    {
      id: 1,
      name: 'Pemain Satu',
      avatarColor: '#2563EB',
      avatarIcon: 'A',
      hand: [],
      score: 30,
      stats: {
        correct: 3,
        wrong: 1,
        timeouts: 0,
        totalTimeSeconds: 65,
        perTopic: {
          Bilangan: { correct: 2, total: 3 },
          Geometri: { correct: 1, total: 1 },
          Statistika: { correct: 0, total: 0 },
        },
      },
    },
    {
      id: 2,
      name: 'Pemain Dua',
      avatarColor: '#FACC15',
      avatarIcon: 'B',
      hand: [],
      score: 20,
      stats: {
        correct: 2,
        wrong: 2,
        timeouts: 0,
        totalTimeSeconds: 70,
        perTopic: {
          Bilangan: { correct: 1, total: 2 },
          Geometri: { correct: 1, total: 1 },
          Statistika: { correct: 0, total: 1 },
        },
      },
    },
  ];

  const html = renderToStaticMarkup(React.createElement(ResultScreen, {
    players,
    isBlocked: false,
    questionExhausted: false,
    winnerId: 1,
    onPlayAgain: () => undefined,
    onHome: () => undefined,
  }));

  assert.match(html, /Papan Skor/);
  assert.match(html, /Akurasi Materi/);
  assert.match(html, /Pemain Satu/);
  assert.match(html, /Pemain Dua/);
  assert.match(html, /Mode latihan/);
  assert.match(html, /tanpa hadiah koin/);
  assert.doesNotMatch(html, /Mengonfirmasi hadiah/);
  assert.doesNotMatch(html, /Hadiah belum tercatat/);
  assert.doesNotMatch(html, /Coba lagi/);
});

test('purchases atomically debit once, rejects insufficient funds, and equips card and board themes persistently', async () => {
  await withEconomyServer(async (baseUrl, db) => {
    const firstCookie = await createAccount(baseUrl, 'shop_player', 'shop@example.com');
    const secondCookie = await createAccount(baseUrl, 'shop_other', 'shop-other@example.com');
    const firstBefore = await getProfile(baseUrl, firstCookie);
    assert.equal(firstBefore.balance, 0);
    assert.deepEqual(firstBefore.inventory.sort(), ['board-default', 'card-default']);
    assert.deepEqual(firstBefore.activeThemes, { board: 'board-default', card: 'card-default' });

    const insufficient = await fetch(`${baseUrl}/game/shop/purchase`, request('POST', { itemId: 'card-neon-cyber' }, firstCookie));
    assert.equal(insufficient.status, 402);

    db.prepare('UPDATE wallets SET coins = 500 WHERE user_id = 1').run();
    const attempts = await Promise.all([
      fetch(`${baseUrl}/game/shop/purchase`, request('POST', { itemId: 'card-neon-cyber' }, firstCookie)),
      fetch(`${baseUrl}/game/shop/purchase`, request('POST', { itemId: 'card-neon-cyber' }, firstCookie)),
    ]);
    assert.deepEqual(attempts.map(response => response.status).sort(), [200, 409]);
    assert.equal((await getProfile(baseUrl, firstCookie)).balance, 350);

    const boardPurchase = await fetch(`${baseUrl}/game/shop/purchase`, request('POST', { itemId: 'board-nature-world' }, firstCookie));
    assert.equal(boardPurchase.status, 200);
    assert.equal((await getProfile(baseUrl, firstCookie)).balance, 100);

    const equip = await fetch(`${baseUrl}/game/inventory/equip`, request('POST', { itemId: 'card-neon-cyber' }, firstCookie));
    assert.equal(equip.status, 200);
    const equipBoard = await fetch(`${baseUrl}/game/inventory/equip`, request('POST', { itemId: 'board-nature-world' }, firstCookie));
    assert.equal(equipBoard.status, 200);
    const loginAfterLogout = await fetch(`${baseUrl}/auth/logout`, request('POST', undefined, firstCookie));
    assert.equal(loginAfterLogout.status, 204);
    const renewedCookie = await loginAccount(baseUrl, 'shop_player');
    const persistent = await getProfile(baseUrl, renewedCookie);
    assert.equal(persistent.balance, 100);
    assert(persistent.inventory.includes('card-neon-cyber'));
    assert(persistent.inventory.includes('board-nature-world'));
    assert.equal(persistent.activeThemes.card, 'card-neon-cyber');
    assert.equal(persistent.activeThemes.board, 'board-nature-world');

    const separateAccount = await getProfile(baseUrl, secondCookie);
    assert.equal(separateAccount.balance, 0);
    assert(!separateAccount.inventory.includes('card-neon-cyber'));

    const inventory = await getProfile(baseUrl, renewedCookie);
    assert.equal(inventory.balance, 100);
    assert(inventory.inventory.includes('card-neon-cyber'));
    assert.equal(inventory.activeThemes.card, 'card-neon-cyber');
    assert.equal(inventory.activeThemes.board, 'board-nature-world');
    assert.equal(inventory.transactions.filter(transaction => transaction.kind === 'purchase').length, 2);

    const unownedEquip = await fetch(`${baseUrl}/game/inventory/equip`, request('POST', { itemId: 'board-neon-cyber' }, renewedCookie));
    assert.equal(unownedEquip.status, 403);
    const purchaseCount = db.prepare('SELECT COUNT(*) AS count FROM coin_transactions WHERE user_id = 1 AND kind = \'purchase\'')
      .get() as { count: number };
    assert.equal(purchaseCount.count, 2);
  });
});

test('requires a valid auth session and rejects solo reward match creation', async () => {
  await withEconomyServer(async baseUrl => {
    const anonymous = await fetch(`${baseUrl}/game/profile`, request('GET'));
    assert.equal(anonymous.status, 401);

    const cookie = await createAccount(baseUrl, 'valid_player', 'valid@example.com');
    for (const playerCount of [1, 4, 5, '4']) {
      const invalid = await fetch(`${baseUrl}/game/matches`, request('POST', { playerCount }, cookie));
      assert.equal(invalid.status, 410);
      assert.equal((await invalid.json()).code, 'SOLO_REWARD_DISABLED');
    }
  });
});

test('keeps top-up disabled without credentials and never creates a paid order from a button request', async () => {
  await withEconomyServer(async (baseUrl, db) => {
    const cookie = await createAccount(baseUrl, 'no_payment', 'no-payment@example.com');
    const configResponse = await fetch(`${baseUrl}/payments/config`, request('GET', undefined, cookie));
    assert.equal(configResponse.status, 200);
    const config = await configResponse.json();
    assert.equal(config.enabled, false);
    assert.match(config.disabledReason, /MIDTRANS_SERVER_KEY/);
    assert.equal(config.packages.length, 4);
    assert.deepEqual(config.packages.map((item: { coins: number; priceIdr: number | null; enabled: boolean }) => ({
      coins: item.coins,
      priceIdr: item.priceIdr,
      enabled: item.enabled,
    })), [
      { coins: 100, priceIdr: null, enabled: false },
      { coins: 300, priceIdr: null, enabled: false },
      { coins: 700, priceIdr: null, enabled: false },
      { coins: 1500, priceIdr: null, enabled: false },
    ]);

    const unavailable = await fetch(`${baseUrl}/payments/orders`, request('POST', { packageId: 'starter' }, cookie));
    assert.equal(unavailable.status, 503);
    const orders = db.prepare('SELECT COUNT(*) AS count FROM payment_orders').get() as { count: number };
    assert.equal(orders.count, 0);
    assert.equal((await getProfile(baseUrl, cookie)).balance, 0);
  });
});

test('creates Midtrans checkout orders but credits coins only after verified, idempotent settlement', async () => {
  const providerCalls: { checkout: number; status: number } = { checkout: 0, status: 0 };
  const paymentGateway = {
    async createCheckout({ orderId }: { orderId: string }) {
      providerCalls.checkout += 1;
      return {
        token: 'test-token',
        redirect_url: `https://app.sandbox.midtrans.com/snap/v4/redirection/${orderId}`,
      };
    },
    async getStatus(orderId: string) {
      providerCalls.status += 1;
      return {
        order_id: orderId,
        gross_amount: '10000.00',
        transaction_status: 'settlement',
        status_code: '200',
        transaction_id: 'midtrans-tx-1',
      };
    },
  };

  await withEconomyServer(async (baseUrl, db) => {
    const cookie = await createAccount(baseUrl, 'pay_player', 'pay@example.com');
    const checkout = await fetch(`${baseUrl}/payments/orders`, request('POST', { packageId: 'starter' }, cookie));
    assert.equal(checkout.status, 201);
    const order = await checkout.json();
    assert.match(order.orderId, /^MTH-\d+-[a-f0-9]{32}$/);
    assert.equal(order.status, 'pending');
    assert.equal(order.coins, 100);
    assert.equal(order.amountIdr, 10000);
    assert.equal(providerCalls.checkout, 1);
    assert.equal((await getProfile(baseUrl, cookie)).balance, 0);

    const invalidSignature = await fetch(`${baseUrl}/payments/midtrans/webhook`, request('POST', {
      order_id: order.orderId,
      status_code: '200',
      gross_amount: '10000.00',
      signature_key: '0'.repeat(128),
      transaction_status: 'settlement',
    }));
    assert.equal(invalidSignature.status, 401);
    assert.equal((await getProfile(baseUrl, cookie)).balance, 0);

    const wrongAmount = {
      order_id: order.orderId,
      status_code: '200',
      gross_amount: '1.00',
      transaction_status: 'settlement',
    };
    const mismatchedWebhook = await fetch(`${baseUrl}/payments/midtrans/webhook`, request('POST', {
      ...wrongAmount,
      signature_key: signMidtransNotification(wrongAmount, paymentServerKey),
    }));
    assert.equal(mismatchedWebhook.status, 422);
    assert.equal((await getProfile(baseUrl, cookie)).balance, 0);

    const notification = {
      order_id: order.orderId,
      status_code: '200',
      gross_amount: '10000.00',
      transaction_status: 'settlement',
      transaction_id: 'midtrans-tx-1',
    };
    const signedNotification = {
      ...notification,
      signature_key: signMidtransNotification(notification, paymentServerKey),
    };
    const firstWebhook = await fetch(`${baseUrl}/payments/midtrans/webhook`, request('POST', signedNotification));
    assert.equal(firstWebhook.status, 200);
    assert.equal((await firstWebhook.json()).status, 'success');

    const duplicateWebhook = await fetch(`${baseUrl}/payments/midtrans/webhook`, request('POST', signedNotification));
    assert.equal(duplicateWebhook.status, 200);
    assert.equal((await duplicateWebhook.json()).status, 'success');
    assert.equal((await getProfile(baseUrl, cookie)).balance, 100);
    const savedOrder = db.prepare('SELECT status, user_id, package_id, coins, amount_idr, provider_transaction_id, paid_at FROM payment_orders WHERE order_id = ?')
      .get(order.orderId) as { status: string; user_id: number; package_id: string; coins: number; amount_idr: number; provider_transaction_id: string; paid_at: number };
    assert.deepEqual({
      status: savedOrder.status,
      user_id: savedOrder.user_id,
      package_id: savedOrder.package_id,
      coins: savedOrder.coins,
      amount_idr: savedOrder.amount_idr,
      provider_transaction_id: savedOrder.provider_transaction_id,
    }, {
      status: 'success',
      user_id: 1,
      package_id: 'starter',
      coins: 100,
      amount_idr: 10000,
      provider_transaction_id: 'midtrans-tx-1',
    });
    assert(savedOrder.paid_at);
    const topupLedger = db.prepare('SELECT COUNT(*) AS count FROM coin_transactions WHERE payment_order_id = ?')
      .get(order.orderId) as { count: number };
    assert.equal(topupLedger.count, 1);

    const history = await fetch(`${baseUrl}/payments/orders`, request('GET', undefined, cookie));
    assert.equal((await history.json()).orders[0].status, 'success');
    assert.equal(providerCalls.status, 0);
  }, { paymentConfig: testPaymentConfig, paymentGateway });
});

test('failed payments do not credit coins and pending order refresh checks the provider status', async () => {
  let providerStatus: Record<string, string> = {
    transaction_status: 'pending',
    gross_amount: '10000.00',
    status_code: '201',
  };
  const paymentGateway = {
    async createCheckout({ orderId }: { orderId: string }) {
      return {
        redirect_url: `https://app.sandbox.midtrans.com/snap/v4/redirection/${orderId}`,
      };
    },
    async getStatus(orderId: string) {
      return { ...providerStatus, order_id: orderId };
    },
  };

  await withEconomyServer(async (baseUrl, db) => {
    const cookie = await createAccount(baseUrl, 'failed_payment', 'failed@example.com');
    const checkout = await fetch(`${baseUrl}/payments/orders`, request('POST', { packageId: 'starter' }, cookie));
    const orderId = (await checkout.json()).orderId as string;
    const pending = await fetch(`${baseUrl}/payments/orders/${orderId}`, request('GET', undefined, cookie));
    assert.equal((await pending.json()).status, 'pending');

    providerStatus = {
      ...providerStatus,
      transaction_status: 'cancel',
      status_code: '202',
    };
    const cancelledNotification = {
      order_id: orderId,
      status_code: '202',
      gross_amount: '10000.00',
      transaction_status: 'cancel',
    };
    const cancelled = await fetch(`${baseUrl}/payments/midtrans/webhook`, request('POST', {
      ...cancelledNotification,
      signature_key: signMidtransNotification(cancelledNotification, paymentServerKey),
    }));
    assert.equal(cancelled.status, 200);

    const refreshed = await fetch(`${baseUrl}/payments/orders/${orderId}`, request('GET', undefined, cookie));
    assert.equal((await refreshed.json()).status, 'failed');
    assert.equal((await getProfile(baseUrl, cookie)).balance, 0);
    const topupLedger = db.prepare('SELECT COUNT(*) AS count FROM coin_transactions WHERE kind = \'topup\'')
      .get() as { count: number };
    assert.equal(topupLedger.count, 0);
  }, { paymentConfig: testPaymentConfig, paymentGateway });
});

test('credits once when a server-verified status check confirms settlement', async () => {
  const paymentGateway = {
    async createCheckout({ orderId }: { orderId: string }) {
      return { redirect_url: `https://app.sandbox.midtrans.com/snap/v4/redirection/${orderId}` };
    },
    async getStatus(orderId: string) {
      return {
        order_id: orderId,
        gross_amount: '10000.00',
        transaction_status: 'settlement',
        status_code: '200',
        transaction_id: 'verified-status-tx',
      };
    },
  };

  await withEconomyServer(async (baseUrl, db) => {
    const cookie = await createAccount(baseUrl, 'status_player', 'status@example.com');
    const checkout = await fetch(`${baseUrl}/payments/orders`, request('POST', { packageId: 'starter' }, cookie));
    const orderId = (await checkout.json()).orderId as string;
    const settled = await fetch(`${baseUrl}/payments/orders/${orderId}`, request('GET', undefined, cookie));
    assert.equal(settled.status, 200);
    assert.equal((await settled.json()).status, 'success');
    assert.equal((await getProfile(baseUrl, cookie)).balance, 100);

    await fetch(`${baseUrl}/payments/orders/${orderId}`, request('GET', undefined, cookie));
    assert.equal((await getProfile(baseUrl, cookie)).balance, 100);
    const ledger = db.prepare('SELECT COUNT(*) AS count FROM coin_transactions WHERE payment_order_id = ?')
      .get(orderId) as { count: number };
    assert.equal(ledger.count, 1);
  }, { paymentConfig: testPaymentConfig, paymentGateway });
});
