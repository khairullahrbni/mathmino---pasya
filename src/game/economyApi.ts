import { Difficulty, MathQuestion, SetupTopic } from '../types';

export type ThemeCategory = 'card' | 'board';
export type EconomyView = 'shop' | 'inventory' | 'topup';

export interface StoreItem {
  id: string;
  category: ThemeCategory;
  name: string;
  price: number;
  style: 'default' | 'neon' | 'nature' | 'cosmic';
}

export interface CoinTransaction {
  id: number;
  gameId: string | null;
  kind: 'reward' | 'purchase' | 'topup';
  amount: number;
  detail: string;
  createdAt: number;
}

export interface TopupPackage {
  id: string;
  name: string;
  coins: number;
  priceIdr: number | null;
  enabled: boolean;
}

export interface PaymentConfig {
  provider: string;
  currency: 'IDR';
  enabled: boolean;
  disabledReason: string | null;
  packages: TopupPackage[];
}

export type PaymentStatus = 'pending' | 'success' | 'failed';

export interface TopupOrder {
  orderId: string;
  packageId: string;
  coins: number;
  amountIdr: number;
  status: PaymentStatus;
  checkoutUrl?: string | null;
  createdAt: number;
  paidAt: number | null;
}

export interface TopupCheckout extends Omit<TopupOrder, 'createdAt' | 'paidAt'> {
  checkoutUrl: string;
}

export interface EconomyProfile {
  balance: number;
  catalog: StoreItem[];
  inventory: string[];
  activeThemes: Record<ThemeCategory, string>;
  transactions: CoinTransaction[];
}

const apiBaseUrl = import.meta.env.VITE_AUTH_API_URL?.trim().replace(/\/+$/, '');

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit, api = 'game'): Promise<T> {
  if (!apiBaseUrl) throw new Error('Backend autentikasi belum dikonfigurasi.');

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/${api}/${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new Error('Tidak dapat terhubung ke server MATHMINO.');
  }

  if (response.status === 204) return undefined as T;
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Server MATHMINO mengirim respons yang tidak valid.');
  }

  if (!response.ok) {
    const body = payload && typeof payload === 'object'
      ? payload as { error?: unknown; code?: unknown }
      : null;
    throw new ApiError(
      typeof body?.error === 'string' ? body.error : `Permintaan gagal (HTTP ${response.status}).`,
      response.status,
      typeof body?.code === 'string' ? body.code : undefined,
    );
  }
  return payload as T;
}

export function getEconomyProfile() {
  return request<EconomyProfile>('profile');
}

export async function startSoloQuestionSession(topic: SetupTopic, difficulty: Difficulty) {
  return request<{ sessionId: string }>('question-sessions', {
    method: 'POST',
    body: JSON.stringify({ topic, difficulty }),
  });
}

export async function getNextSoloQuestion(sessionId: string, playerKey: string) {
  return request<{ question: MathQuestion }>(`question-sessions/${encodeURIComponent(sessionId)}/next`, {
    method: 'POST',
    body: JSON.stringify({ playerKey }),
  });
}

export function purchaseTheme(itemId: string) {
  return request<{ purchased: string; balance: number }>('shop/purchase', {
    method: 'POST',
    body: JSON.stringify({ itemId }),
  });
}

export function equipTheme(itemId: string) {
  return request<{ active: string; category: ThemeCategory }>('inventory/equip', {
    method: 'POST',
    body: JSON.stringify({ itemId }),
  });
}

export function getPaymentConfig() {
  return request<PaymentConfig>('config', undefined, 'payments');
}

export async function getTopupOrders() {
  return (await request<{ orders: TopupOrder[] }>('orders', undefined, 'payments')).orders;
}

export function createTopupOrder(packageId: string) {
  return request<TopupCheckout>('orders', {
    method: 'POST',
    body: JSON.stringify({ packageId }),
  }, 'payments');
}

export function refreshTopupOrder(orderId: string) {
  return request<TopupOrder>(`orders/${encodeURIComponent(orderId)}`, undefined, 'payments');
}
