
import { createHash, timingSafeEqual } from 'node:crypto';

export const TOPUP_PACKAGES = [
  { id: 'starter', name: 'Starter', coins: 100, priceVariable: 'MIDTRANS_PRICE_STARTER_IDR' },
  { id: 'popular', name: 'Popular', coins: 300, priceVariable: 'MIDTRANS_PRICE_POPULAR_IDR' },
  { id: 'mega', name: 'Mega', coins: 700, priceVariable: 'MIDTRANS_PRICE_MEGA_IDR' },
  { id: 'ultimate', name: 'Ultimate', coins: 1500, priceVariable: 'MIDTRANS_PRICE_ULTIMATE_IDR' },
];

function readPositivePrice(value) {
  if (!value || !/^[1-9]\d*$/.test(value)) return null;

  const amount = Number(value);
  return Number.isSafeInteger(amount) ? amount : null;
}

export function readPaymentConfig(environment = process.env) {
  const serverKey = environment.MIDTRANS_SERVER_KEY?.trim() || '';

  const publicApiUrl =
    environment.PAYMENT_PUBLIC_API_URL?.trim().replace(/\/+$/, '') || '';

  const frontendUrl =
    environment.PAYMENT_FRONTEND_URL?.trim().replace(/\/+$/, '') || '';

  const isProduction = environment.MIDTRANS_IS_PRODUCTION === 'true';

  // Fail-closed kill switch: top-ups stay off unless PAYMENTS_ENABLED is
  // explicitly "true". Nothing turns payments on implicitly for hosting.
  const enabledFlag = environment.PAYMENTS_ENABLED?.trim().toLowerCase() || '';
  const paymentsEnabled = enabledFlag === 'true';

  const packages = TOPUP_PACKAGES.map(({ priceVariable, ...item }) => ({
    ...item,
    priceIdr: readPositivePrice(environment[priceVariable]),
  }));

  const ready = Boolean(serverKey && publicApiUrl && frontendUrl);

  return {
    provider: 'Midtrans Snap',
    currency: 'IDR',
    isProduction,
    publicApiUrl,
    frontendUrl,
    enabled: paymentsEnabled && ready && packages.every(item => item.priceIdr !== null),

    disabledReason: !serverKey
      ? 'Pembayaran belum tersedia: MIDTRANS_SERVER_KEY belum dikonfigurasi.'
      : !publicApiUrl
      ? 'Pembayaran belum tersedia: PAYMENT_PUBLIC_API_URL belum dikonfigurasi.'
      : !frontendUrl
      ? 'Pembayaran belum tersedia: PAYMENT_FRONTEND_URL belum dikonfigurasi.'
      : !paymentsEnabled
      ? enabledFlag === 'false'
        ? 'Pembayaran dinonaktifkan: PAYMENTS_ENABLED=false.'
        : 'Pembayaran belum tersedia: PAYMENTS_ENABLED belum diaktifkan.'
      : packages.some(item => item.priceIdr === null)
      ? 'Pembayaran belum tersedia: harga semua paket IDR harus dikonfigurasi.'
      : null,

    packages,
    serverKey,
  };
}

export function createMidtransGateway(config, fetchImplementation = fetch) {
  const snapBaseUrl = config.isProduction
    ? 'https://app.midtrans.com'
    : 'https://app.sandbox.midtrans.com';
  const apiBaseUrl = config.publicApiUrl || (config.isProduction
    ? 'https://api.midtrans.com'
    : 'https://api.sandbox.midtrans.com');

  const authorization = `Basic ${Buffer.from(
    `${config.serverKey}:`
  ).toString('base64')}`;

  async function providerRequest(baseUrl, path, init) {
    let response;

    try {
      response = await fetchImplementation(`${baseUrl}${path}`, {
        ...init,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: authorization,
          ...init?.headers,
        },
      });
    } catch {
      throw new Error('Tidak dapat terhubung ke Midtrans.');
    }

    let body;

    try {
      body = await response.json();
    } catch {
      throw new Error('Midtrans mengirim respons yang tidak valid.');
    }

    if (!response.ok) {
      const providerFields = ['status_message', 'message', 'error', 'detail', 'error_code', 'status_code'];
      const providerMessage = providerFields
        .filter(field => typeof body?.[field] === 'string' || typeof body?.[field] === 'number')
        .map(field => `${field}=${body[field]}`)
        .concat(Array.isArray(body?.error_messages)
          ? body.error_messages.filter(message => typeof message === 'string')
          : [])
        .join('; ');
      const contentType = response.headers.get('content-type') || 'unknown content type';
      throw new Error(
        `Midtrans menolak transaksi (HTTP ${response.status}, ${contentType})${providerMessage ? `: ${providerMessage}` : ''}.`
      );
    }

    return body;
  }

  return {
    createCheckout({ orderId, amountIdr, itemName, username, email }) {
      return providerRequest(snapBaseUrl, '/snap/v1/transactions', {
        method: 'POST',
        body: JSON.stringify({
          transaction_details: {
            order_id: orderId,
            gross_amount: amountIdr,
          },
          item_details: [
            {
              id: orderId,
              price: amountIdr,
              quantity: 1,
              name: itemName,
            },
          ],
          customer_details: {
            first_name: username,
            ...(email ? { email } : {}),
          },
          callbacks: {
            finish: `${config.frontendUrl}/?topup=return`,
          },
        }),
      });
    },

    getStatus(orderId) {
      return providerRequest(
        apiBaseUrl,
        `/v2/${encodeURIComponent(orderId)}/status`,
        { method: 'GET' }
      );
    },
  };
}

export function verifyMidtransSignature(notification, serverKey) {
  if (
    typeof notification?.order_id !== 'string' ||
    typeof notification?.status_code !== 'string' ||
    typeof notification?.gross_amount !== 'string' ||
    typeof notification?.signature_key !== 'string' ||
    !/^[a-f0-9]{128}$/i.test(notification.signature_key)
  ) {
    return false;
  }

  const expected = createHash('sha512')
    .update(
      `${notification.order_id}${notification.status_code}${notification.gross_amount}${serverKey}`
    )
    .digest();

  const received = Buffer.from(notification.signature_key, 'hex');

  return (
    received.length === expected.length &&
    timingSafeEqual(received, expected)
  );
}

export function signMidtransNotification(
  { order_id, status_code, gross_amount },
  serverKey
) {
  return createHash('sha512')
    .update(`${order_id}${status_code}${gross_amount}${serverKey}`)
    .digest('hex');
}
