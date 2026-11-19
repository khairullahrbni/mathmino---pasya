import React, { useState } from 'react';
import { ArrowLeft, Backpack, Check, Coins, CreditCard, LockKeyhole, ShoppingBag, Sparkles } from 'lucide-react';
import { EconomyProfile, EconomyView, PaymentConfig, StoreItem, ThemeCategory, TopupOrder } from '../game/economyApi';
import { AudioToggle } from './props/AudioToggle';

interface EconomyScreenProps {
  view: EconomyView;
  profile: EconomyProfile;
  paymentConfig: PaymentConfig | null;
  paymentOrders: TopupOrder[];
  paymentLoadError: string;
  actionError: string;
  pendingItem: string | null;
  onChangeView: (view: EconomyView) => void;
  onBack: () => void;
  onBackToShop: () => void;
  onPurchase: (itemId: string) => Promise<void>;
  onEquip: (itemId: string) => Promise<void>;
  onCreateTopup: (packageId: string) => Promise<void>;
  onRefreshTopup: (orderId: string) => Promise<void>;
}

const CATEGORIES: { id: ThemeCategory; label: string }[] = [
  { id: 'card', label: 'Kartu Domino' },
  { id: 'board', label: 'Papan Permainan' },
];

const STYLE_LABELS: Record<StoreItem['style'], string> = {
  default: 'Klasik biru',
  neon: 'Neon Cyber',
  nature: 'Nature World',
  cosmic: 'Cosmic Legend',
};

const formatIdr = (amount: number) => new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
}).format(amount);

function ThemePreview({ item }: { item: StoreItem }) {
  return (
    <div className={`economy-preview economy-preview--${item.style}`} aria-label={`Preview ${item.name}`}>
      {item.category === 'card' ? (
        <div className="economy-preview-domino">
          <span>✦</span><i /><span>●</span>
        </div>
      ) : (
        <div className="economy-preview-board">
          <span>◆</span><i /><span>▲</span>
        </div>
      )}
      <span className="economy-preview-caption">{STYLE_LABELS[item.style]}</span>
    </div>
  );
}

export const EconomyScreen: React.FC<EconomyScreenProps> = ({
  view,
  profile,
  paymentConfig,
  paymentOrders,
  paymentLoadError,
  actionError,
  pendingItem,
  onChangeView,
  onBack,
  onBackToShop,
  onPurchase,
  onEquip,
  onCreateTopup,
  onRefreshTopup,
}) => {
  const [category, setCategory] = useState<ThemeCategory>('card');
  const [confirmItem, setConfirmItem] = useState<StoreItem | null>(null);
  const [shortfallItem, setShortfallItem] = useState<StoreItem | null>(null);
  const [notice, setNotice] = useState('');
  const items = profile.catalog.filter(item =>
    item.category === category && (view === 'shop' || profile.inventory.includes(item.id)),
  );

  const beginPurchase = (item: StoreItem) => {
    setNotice('');
    if (profile.inventory.includes(item.id)) return;
    if (profile.balance < item.price) {
      setShortfallItem(item);
      return;
    }
    setConfirmItem(item);
  };

  const confirmPurchase = async () => {
    if (!confirmItem) return;
    try {
      await onPurchase(confirmItem.id);
      setNotice(`${confirmItem.name} berhasil ditambahkan ke inventaris!`);
    } catch {
      // The parent displays the server's error message.
    } finally {
      setConfirmItem(null);
    }
  };

  return (
    <main className="economy-page blue-screen min-h-[100dvh] px-4 py-5 text-white sm:px-6 sm:py-8">
      <div className="mx-auto w-full max-w-5xl">
        <header className="economy-header">
          <button
            type="button"
            className="economy-back"
            onClick={view === 'topup' ? onBackToShop : onBack}
            aria-label={view === 'topup' ? 'Kembali ke toko' : 'Kembali ke beranda'}
          >
            <ArrowLeft size={19} /> {view === 'topup' ? 'Kembali ke toko' : 'Beranda'}
          </button>
          <div className="economy-header-actions">
            <div className="economy-balance"><Coins size={19} aria-hidden="true" /><strong>{profile.balance}</strong><span>koin</span></div>
            <AudioToggle />
          </div>
        </header>

        <div className="economy-heading">
          <span className="economy-heading-icon">
            {view === 'shop' ? <ShoppingBag size={24} /> : view === 'inventory' ? <Backpack size={24} /> : <CreditCard size={24} />}
          </span>
          <div>
            <p>KOLEKSI MATHMINO</p>
            <h1>{view === 'shop' ? 'Toko Tema' : view === 'inventory' ? 'Inventaris' : 'Top Up Koin'}</h1>
          </div>
        </div>

        <nav className="economy-view-tabs" aria-label="Navigasi toko dan inventaris">
          <button type="button" aria-current={view === 'shop' ? 'page' : undefined} onClick={() => onChangeView('shop')}>
            <ShoppingBag size={17} /> Toko
          </button>
          <button type="button" aria-current={view === 'inventory' ? 'page' : undefined} onClick={() => onChangeView('inventory')}>
            <Backpack size={17} /> Inventaris <span>{profile.inventory.length}</span>
          </button>
          <button type="button" aria-current={view === 'topup' ? 'page' : undefined} onClick={() => onChangeView('topup')}>
            <CreditCard size={17} /> Top Up
          </button>
        </nav>

        {view !== 'topup' && <div className="economy-category-tabs" role="tablist" aria-label="Kategori tema">
          {CATEGORIES.map(option => (
            <button
              key={option.id}
              id={`economy-tab-${option.id}`}
              type="button"
              role="tab"
              aria-selected={category === option.id}
              onClick={() => setCategory(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>}

        {view !== 'topup' ? <section className="economy-grid" role="tabpanel" aria-labelledby={`economy-tab-${category}`}>
          {items.map(item => {
            const owned = profile.inventory.includes(item.id);
            const active = profile.activeThemes[category] === item.id;
            return (
              <article className="economy-item" key={item.id}>
                <ThemePreview item={item} />
                <div className="economy-item-copy">
                  <div className="economy-item-title">
                    <div><h2>{item.name}</h2><p>{STYLE_LABELS[item.style]}</p></div>
                    <span className="economy-price">{item.price === 0 ? 'Gratis' : <><Coins size={15} />{item.price}</>}</span>
                  </div>
                  <div className="economy-item-status">
                    {owned
                      ? <span className="economy-owned"><Check size={15} /> Dimiliki</span>
                      : <span className="economy-unowned"><LockKeyhole size={14} /> Belum dimiliki</span>}
                    {active && <span className="economy-equipped"><Sparkles size={14} /> Sedang Digunakan</span>}
                  </div>
                  {view === 'shop' ? (
                    <button
                      type="button"
                      className={`economy-action${owned ? ' economy-action--owned' : ''}`}
                      disabled={owned || pendingItem === item.id}
                      onClick={() => beginPurchase(item)}
                    >
                      {pendingItem === item.id ? 'Memproses...' : owned ? active ? 'Sedang Digunakan' : 'Sudah Dimiliki' : item.price === 0 ? 'Tersedia' : 'Beli'}
                    </button>
                  ) : owned && !active ? (
                    <button type="button" className="economy-action" disabled={pendingItem === item.id} onClick={() => void onEquip(item.id)}>
                      {pendingItem === item.id ? 'Memproses...' : 'Pakai'}
                    </button>
                  ) : (
                    <div className="economy-action economy-action--owned">{active ? 'Tema Aktif' : 'Dimiliki'}</div>
                  )}
                </div>
              </article>
            );
          })}
        </section> : (
          <section className="topup-section" aria-label="Paket top up koin">
            <div className={`topup-provider-status${paymentConfig?.enabled ? ' is-ready' : ''}`}>
              <span className="topup-provider-icon"><CreditCard size={21} /></span>
              <div>
                <strong>{paymentConfig?.enabled ? `Pembayaran ${paymentConfig.provider} tersedia` : 'Pembayaran belum tersedia'}</strong>
                <p>{paymentConfig?.enabled
                  ? 'Pembayaran akan diproses dengan aman melalui halaman resmi penyedia.'
                  : paymentConfig?.disabledReason || paymentLoadError || 'Integrasi pembayaran belum dikonfigurasi. Belum ada pembayaran atau koin yang diproses.'}</p>
              </div>
            </div>

            {paymentLoadError && <p className="economy-error" role="alert">{paymentLoadError}</p>}

            <div className="topup-packages">
              {(paymentConfig?.packages ?? []).map((pack, index) => (
                <article className={`topup-package${index === 1 ? ' is-popular' : ''}`} key={pack.id}>
                  {index === 1 && <span className="topup-popular-badge">POPULER</span>}
                  <span className="topup-package-icon"><Coins size={23} /></span>
                  <h2>{pack.name}</h2>
                  <p className="topup-package-coins">{pack.coins.toLocaleString('id-ID')} <small>koin</small></p>
                  <p className="topup-package-price">{pack.priceIdr === null ? 'Harga belum dikonfigurasi' : formatIdr(pack.priceIdr)}</p>
                  <button
                    type="button"
                    className="economy-action"
                    disabled={!pack.enabled || pendingItem === pack.id}
                    onClick={() => void onCreateTopup(pack.id)}
                  >
                    {pendingItem === pack.id ? 'Menyiapkan pembayaran...' : pack.enabled ? 'Beli' : 'Belum tersedia'}
                  </button>
                </article>
              ))}
              {!paymentConfig && !paymentLoadError && <p className="economy-history-empty">Memuat paket pembayaran...</p>}
            </div>

            <section className="economy-history topup-history">
              <div><h2>Riwayat Top Up</h2><p>Koin ditambahkan hanya setelah pembayaran dikonfirmasi server.</p></div>
              {paymentOrders.length ? (
                <ul>
                  {paymentOrders.map(order => (
                    <li key={order.orderId}>
                      <span className={`economy-history-icon${order.status === 'success' ? ' is-reward' : ''}`}><CreditCard size={17} /></span>
                      <span className="economy-history-detail">
                        {order.coins.toLocaleString('id-ID')} koin · {formatIdr(order.amountIdr)}
                        <small>{order.orderId} · {new Date(order.createdAt).toLocaleString('id-ID')}</small>
                      </span>
                      <strong className={`topup-status topup-status--${order.status}`}>
                        {order.status === 'success' ? 'Berhasil' : order.status === 'failed' ? 'Gagal' : 'Menunggu'}
                      </strong>
                      {order.status === 'pending' && (
                        <>
                        {order.checkoutUrl && <a className="topup-refresh-button" href={order.checkoutUrl} target="_blank" rel="noopener noreferrer">Lanjutkan</a>}
                        <button
                          type="button"
                          className="topup-refresh-button"
                          disabled={pendingItem === order.orderId}
                          onClick={() => void onRefreshTopup(order.orderId)}
                        >
                          {pendingItem === order.orderId ? 'Memeriksa...' : 'Periksa'}
                        </button>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              ) : <p className="economy-history-empty">Belum ada transaksi top up.</p>}
            </section>
          </section>
        )}

        {notice && <p className="economy-notice" role="status">{notice}</p>}
        {actionError && <p className="economy-error" role="alert">{actionError}</p>}

        {view === 'shop' && (
          <section className="economy-history">
            <div><h2>Riwayat Koin</h2><p>Hadiah pertandingan dan pembelian tema terbaru.</p></div>
            {profile.transactions.length ? (
              <ul>
                {profile.transactions.slice(0, 8).map(transaction => (
                  <li key={transaction.id}>
                    <span className={`economy-history-icon${transaction.amount > 0 ? ' is-reward' : ''}`}><Coins size={17} /></span>
                    <span className="economy-history-detail">{transaction.kind === 'reward' ? `Hadiah ${transaction.detail}` : `Beli ${transaction.detail}`}<small>{new Date(transaction.createdAt).toLocaleString('id-ID')}</small></span>
                    <strong className={transaction.amount > 0 ? 'is-positive' : 'is-negative'}>{transaction.amount > 0 ? '+' : ''}{transaction.amount}</strong>
                  </li>
                ))}
              </ul>
            ) : <p className="economy-history-empty">Belum ada transaksi. Selesaikan pertandingan untuk memperoleh koin!</p>}
          </section>
        )}
      </div>

      {confirmItem && (
        <div className="economy-modal-backdrop">
          <section className="economy-confirm" role="dialog" aria-modal="true" aria-labelledby="economy-confirm-title">
            <ThemePreview item={confirmItem} />
            <h2 id="economy-confirm-title">Beli {confirmItem.name}?</h2>
            <p>Pembelian menggunakan <strong>{confirmItem.price} koin</strong>. Koin yang sudah digunakan tidak dapat dikembalikan.</p>
            <div>
              <button type="button" className="economy-cancel" onClick={() => setConfirmItem(null)}>Batal</button>
              <button type="button" className="economy-action" disabled={pendingItem === confirmItem.id} onClick={() => void confirmPurchase()}>
                {pendingItem === confirmItem.id ? 'Memproses...' : 'Konfirmasi Beli'}
              </button>
            </div>
          </section>
        </div>
      )}

      {shortfallItem && (
        <div className="economy-modal-backdrop">
          <section className="economy-confirm topup-shortfall" role="dialog" aria-modal="true" aria-labelledby="topup-shortfall-title">
            <span className="economy-heading-icon"><Coins size={24} /></span>
            <h2 id="topup-shortfall-title">Koin kamu belum cukup</h2>
            <p className="topup-shortfall-item">{shortfallItem.name} membutuhkan <strong>{shortfallItem.price} koin</strong>.</p>
            <div className="topup-shortfall-totals">
              <span>Saldo saat ini <strong>{profile.balance} koin</strong></span>
              <span>Kekurangan <strong>{shortfallItem.price - profile.balance} koin</strong></span>
            </div>
            <div>
              <button type="button" className="economy-cancel" onClick={() => setShortfallItem(null)}>Nanti Saja</button>
              <button
                type="button"
                className="economy-action"
                onClick={() => {
                  setShortfallItem(null);
                  onChangeView('topup');
                }}
              >
                Top Up Koin
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
};
