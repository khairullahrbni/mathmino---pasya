# MATHMINO — HOSTING READINESS IMPLEMENTATION

- **Tanggal:** 19 November 2026
- **Lingkup:** perbaikan kesiapan **staging/preview pribadi** (bukan rilis publik)
- **Basis:** `C:\Users\solit\.opencode\plan\HOSTING_READINESS_PLAN_MATHMINO_2026-11-19.md`
- **Status:** implementasi selesai; **belum di-deploy**; **pembayaran tetap nonaktif**.
- **Catatan rahasia:** tidak ada nilai dari `.env` yang dibaca, dicetak, disalin, atau ditulis ke laporan/`dist`. Laporan hanya memuat nama variabel.

---

## 1. Ringkasan

| Area | Hasil |
|---|---|
| Port platform (`PORT`) | Didukung: `PORT` → `AUTH_PORT` → `5500` |
| Skrip `start` | Ditambahkan |
| Node.js | Dipin ke 24 lewat `engines` + `.nvmrc` |
| Path database | Path relatif di-resolve dari **root proyek**; path absolut dipakai apa adanya |
| Health check | `GET /healthz` tanpa auth, cek DB ringan, tanpa detail internal |
| Trust proxy | Integer hop via `AUTH_TRUST_PROXY_HOPS`; default `0` |
| Kill switch pembayaran | `PAYMENTS_ENABLED` fail-closed (harus tepat `"true"`) |
| `.env.example` | Nilai kunci Midtrans yang terlihat nyata **diredaksi**; variabel baru didokumentasikan |
| Lockfile | npm tetap kanonis; `bun.lock` **tidak dihapus** |
| Verifikasi | `npm test` 91/91 lulus, `npm run lint` bersih, build sukses ke folder sementara |
| Midtrans `403 Access denied` | **Belum terselesaikan**; top up tetap nonaktif |

> **Aplikasi belum boleh menerima pelanggan sungguhan dan pembayaran belum boleh diaktifkan.** Lihat §7 dan §8.

---

## 2. Perbaikan yang Dilakukan

### 2.1 Runtime, port, dan Node.js

| File | Perubahan |
|---|---|
| `server/runtimeConfig.js` **(baru)** | Helper murni: `resolvePort`, `resolveDatabasePath`, `resolveTrustProxyHops` |
| `server/index.js` | Memakai helper tersebut; menghitung `projectRoot` dari lokasi modul; log hop count dan alasan pembayaran nonaktif |
| `package.json` | Tambah `"start": "node --import tsx server/index.js"`; `"engines": { "node": ">=24.0.0 <25.0.0" }`; `"packageManager": "npm@11.19.0"` |
| `.nvmrc` **(baru)** | `24` |

Perilaku port sekarang:

1. `PORT` (disuntikkan platform) bila valid,
2. `AUTH_PORT` bila valid,
3. `5500` sebagai default lokal.

Nilai non-numerik, `0`, dan port di luar 1–65535 diabaikan agar tidak mengikat port yang salah.

### 2.2 Database dan health check

| File | Perubahan |
|---|---|
| `server/runtimeConfig.js` | `AUTH_DB_PATH` relatif di-resolve dari root proyek; absolut dipakai langsung; default `server/data/mathmino.sqlite` dipertahankan |
| `server/index.js` | `mkdirSync(dirname(databasePath))` tetap berjalan pada path hasil resolusi |
| `server/app.js` | `GET /healthz` sebelum origin guard: `SELECT 1`, `200 {"status":"ok"}` atau `503 {"status":"unavailable"}`, tanpa path/query/detail |

Tidak ada migrasi, pemindahan, atau perubahan isi database.

### 2.3 Proxy, origin, dan cookie

| File | Perubahan |
|---|---|
| `server/app.js` | Opsi `trustProxyHops`; `app.set('trust proxy', n)` hanya bila `n > 0` |
| `server/index.js` | Membaca `AUTH_TRUST_PROXY_HOPS` dan meneruskannya |
| `.env.example` | Menambahkan `AUTH_TRUST_PROXY_HOPS="0"` dengan penjelasan hop count |

Default lokal tetap **tidak mempercayai proxy** (`request.ip` = koneksi langsung). Origin allowlist (`AUTH_FRONTEND_ORIGINS`) dan perilaku cookie HTTPS tidak diubah.

### 2.4 Rahasia dan pembayaran

| File | Perubahan |
|---|---|
| `.env.example` | Baris `MIDTRANS_SERVER_KEY` yang sebelumnya berisi nilai menyerupai kunci nyata diganti placeholder kosong; menambahkan `PAYMENTS_ENABLED="false"`; komentar `PORT`, `AUTH_DB_PATH`, dan proxy diperjelas |
| `server/payments.js` | Kill switch fail-closed: `enabled` hanya bila `PAYMENTS_ENABLED === "true"` (case-insensitive) **dan** kredensial/harga valid |
| `server/app.js` | Webhook dan status check ikut dijaga `paymentConfig.enabled` |
| `server/index.js` | Log menampilkan status pembayaran + `disabledReason` (tanpa kredensial) |

Urutan `disabledReason` mempertahankan kompatibilitas: kredensial yang hilang tetap disebut lebih dulu, lalu `PAYMENTS_ENABLED`, lalu harga. Konfigurasi Sandbox lokal tetap mungkin **hanya** bila operator menyalakan flag secara eksplisit.

### 2.5 Frontend dan paket

| File | Perubahan |
|---|---|
| `vite.config.ts` | Proxy dev memakai prioritas port yang sama (`PORT` → `AUTH_PORT` → `5500`), target `127.0.0.1` |
| `README.md` | Bagian **Staging / Hosting (generik)**; koreksi makna `PAYMENT_PUBLIC_API_URL`; langkah top up menyebut `PAYMENTS_ENABLED` |
| `package-lock.json` | **Tidak diubah** |
| `bun.lock` | **Tidak dihapus** (lihat §6) |

Frontend tidak diubah secara fungsional; panduan memakai same-origin generik `/api` dan `/socket.io`.

### 2.6 Tes baru

| File | Cakupan |
|---|---|
| `tests/hostingConfig.test.ts` **(baru)** | Prioritas port; resolusi path DB relatif/absolut; parsing hop proxy; default trust proxy `false`; `/healthz`; fail-closed `PAYMENTS_ENABLED` |

---

## 3. Hasil Verifikasi

| Pemeriksaan | Perintah | Hasil |
|---|---|---|
| Lint/TypeScript | `npm run lint` (`tsc --noEmit`) | **Lulus**, tanpa error |
| Test suite | `npm test` | **91 tes lulus, 0 gagal** (sebelumnya 84; +7 tes baru) |
| Build produksi | `npm run build -- --outDir <temp> --emptyOutDir` | **Sukses**; output di luar proyek |
| Konsistensi paket | `npm ls --depth=0` | Bersih (tanpa missing/extraneous yang dilaporkan) |
| Smoke test runtime | Proses terpisah, `PORT=5611`, `AUTH_DB_PATH=<temp>` | `/healthz` → `200 {"status":"ok"}`; log mengonfirmasi port 5611, DB temp, hop 0, top up disabled |
| Scan rahasia hasil build | Cari `SB-Mid-server`, `Mid-server-`, `AIza`, `MIDTRANS_SERVER_KEY`, `GEMINI_API_KEY`, `mathmino.sqlite` | **0 kemunculan** |
| Scan prefix rahasia di source/docs/config | Semua `*.js/ts/tsx/json/md` di luar `.env`, `node_modules`, `dist` | Hanya `tests/economyBackend.test.ts` yang memakai kunci **palsu** untuk tes |

Catatan build:

- Build memakai `dist/` **tidak** ditimpa; hasil diarahkan ke folder sementara dan dihapus dari paket kerja. `dist/` yang ada masih build lama (18 Nov) dan **harus dibangun ulang** saat deploy.
- Build memunculkan peringatan Vite yang sudah ada sebelumnya tentang `__dirname` di `vite.config.ts`; tidak menggagalkan build.
- Smoke test memakai database sementara terpisah dan proses terpisah; port 5500 serta database pengguna tidak disentuh.

### 3.1 Integritas file yang dilindungi

| File | Kondisi |
|---|---|
| `.env` | **Tidak diubah** (mtime tetap 19 Nov 13:15) |
| `server/data/mathmino.sqlite` | **Tidak diubah** oleh implementasi |
| `server/data/mathmino.sqlite-shm` | Tidak diubah |
| `server/data/mathmino.sqlite-wal` | Bertambah selama sesi ini karena **server aktif di port 5500** menulis WAL, bukan karena perintah implementasi/build |
| Proses port 5500 | **Tidak dihentikan/diubah** |
| `dist/` | Tidak diubah |
| `package-lock.json` / `bun.lock` | Tidak diubah/dihapus |

Tidak ada migrasi yang dijalankan, tidak ada deployment, tidak ada panggilan ke Midtrans, dan tidak ada transaksi Sandbox baru.

---

## 4. Variabel untuk Dashboard Hosting (nama saja)

**Runtime API (wajib):**
`NODE_ENV`, `AUTH_DB_PATH`, `AUTH_FRONTEND_ORIGINS`, `AUTH_SESSION_DAYS`, `AUTH_COOKIE_SECURE`, `AUTH_TRUST_PROXY_HOPS`

**Runtime API (kondisional):**
`PORT` (isi hanya jika platform menyediakan), `AUTH_PORT` (fallback lokal; jangan bentrok dengan `PORT`)

**Build frontend:**
`VITE_AUTH_API_URL`, `VITE_AUTH_LOGIN_FIELD`, `VITE_AUTH_LOGIN_PATH`, `VITE_AUTH_REGISTER_PATH`, `VITE_AUTH_SESSION_PATH`, `VITE_AUTH_LOGOUT_PATH`

**Pembayaran (biarkan nonaktif):**
`PAYMENTS_ENABLED`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_IS_PRODUCTION`, `PAYMENT_PUBLIC_API_URL`, `PAYMENT_FRONTEND_URL`, `MIDTRANS_PRICE_STARTER_IDR`, `MIDTRANS_PRICE_POPULAR_IDR`, `MIDTRANS_PRICE_MEGA_IDR`, `MIDTRANS_PRICE_ULTIMATE_IDR`

**Tidak dipakai runtime:** `GEMINI_API_KEY`, `APP_URL` (tidak ada penggunaan di `src`/`server`).

Jangan menyalin nilai dari `.env` ke repository, laporan, log, image, atau `dist`. Isi hanya melalui secret/environment dashboard.

---

## 5. Instruksi Staging yang Bergantung pada Platform

Langkah berikut generik; nama menu berbeda per penyedia. Tidak ada asumsi provider di kode.

1. **Pilih Node 24** di dashboard (cocokkan dengan `engines`/`.nvmrc`).
2. **Install deterministik:** `npm ci` (bukan `bun install`).
3. **Build frontend:** `npm run build`; hasil `dist/` disajikan sebagai situs statis pada satu origin HTTPS.
4. **Start API:** `npm start`. Jangan menimpa `PORT` jika platform sudah menyuntikkannya.
5. **Reverse proxy same-origin:** teruskan `/api` dan `/socket.io` (termasuk upgrade WebSocket) ke proses API. Pertahankan `VITE_AUTH_API_URL=/api`.
6. **Health check:** arahkan ke `GET /healthz`.
7. **Volume persisten:** set `AUTH_DB_PATH` ke path absolut di volume tersebut. Pastikan hanya **satu instance** API berjalan (state Multiplayer di memori).
8. **Proxy hop:** hitung jumlah reverse proxy/WAF di depan aplikasi; isi `AUTH_TRUST_PROXY_HOPS` dengan integer itu. Jika tidak ada proxy, biarkan `0`.
9. **HTTPS & origin:** tambahkan origin staging ke `AUTH_FRONTEND_ORIGINS`; set `AUTH_COOKIE_SECURE=true` pada HTTPS.
10. **Pembayaran:** set `PAYMENTS_ENABLED=false` dan jangan isi kredensial Midtrans di staging.
11. **Backup:** siapkan backup sadar WAL dan uji restore ke database baru sebelum menganggap staging siap.

Yang masih harus diputuskan pemilik platform: dukungan volume persisten, WebSocket long-running, health check path, batas satu instance, serta strategi backup/retensi.

---

## 6. Lockfile dan Alur Paket

- **npm tetap kanonis.** `package-lock.json` v3 dipakai untuk `npm ci`; `packageManager` menunjuk npm.
- **`bun.lock` tidak dihapus.** Belum ada bukti bahwa menghapusnya aman dan tidak ada kebutuhan mendesak. Alasannya dicatat agar tidak ada penghapusan tanpa keputusan eksplisit.
- `package-lock.json` tidak berubah karena penambahan `engines`/`packageManager` tidak mengubah pohon dependensi.
- `npm ls --depth=0` tidak melaporkan masalah.

---

## 7. Temuan yang Belum Terselesaikan

| # | Temuan | Dampak | Status |
|---|---|---|---|
| 1 | **Midtrans status check `HTTP 403: Access denied`** | Top up tidak dapat diverifikasi; order bisa menggantung `pending` | **Terbuka** |
| 2 | Server Express belum menyajikan `dist/` | Harus memakai static host + reverse proxy, atau menambah static serving nanti | Terdokumentasi, belum diubah |
| 3 | `PAYMENT_PUBLIC_API_URL` masih bermakna ganda (base API Midtrans) dan masih wajib untuk `enabled` | Risiko salah konfigurasi | Terdokumentasi, belum didekopel |
| 4 | State Multiplayer di memori | Tidak boleh horizontal scale-out | Terdokumentasi |
| 5 | `SameSite=None` otomatis saat cookie `Secure` | Perlu keputusan CSRF untuk publik | Belum diubah (di luar staging) |
| 6 | Belum ada backup/restore otomatis dan uji beban | Belum memenuhi gerbang publik | Belum dikerjakan |

### 7.1 Midtrans `403 Access denied` — diagnosis yang masih diperlukan

Jangan membuat transaksi baru dan jangan menampilkan kredensial. Yang perlu dikumpulkan:

1. Baris log `Midtrans status check failed: ...` (HTTP status, `content-type`, pesan provider).
2. `order_id` yang gagal dan waktu pembuatannya.
3. Merchant ID Sandbox pemilik kunci (bukan kuncinya).
4. Apakah checkout dibuat oleh aplikasi atau manual di dashboard.
5. Apakah ada pembatasan akun/izin/IP atau rotasi kunci.

Kemungkinan penyebab tetap: order dari akun berbeda, izin/aktivasi API, kunci dirotasi, atau `403` berasal dari proxy/WAF (perhatikan `content-type`). Perbaikan desain yang disarankan (belum diimplementasikan): memisahkan base URL API Midtrans dari URL backend publik, tidak menjadikan `PAYMENT_PUBLIC_API_URL` syarat `enabled`, dan membedakan pesan "ditolak provider" vs "tidak dapat terhubung".

---

## 8. Pernyataan Kesiapan

- **Staging/preview pribadi:** perbaikan P0 utama sudah diimplementasikan dan terverifikasi secara lokal. Staging masih bergantung pada konfigurasi platform (§5) dan harus tetap menutup top up.
- **Rilis publik: BELUM SIAP.** Belum ada bukti backup/restore, uji beban, keputusan CSRF/cookie, atau penyelesaian Midtrans.
- **Pembayaran belum boleh diaktifkan.** `PAYMENTS_ENABLED` harus tetap `false`; jangan mengisi kredensial Midtrans di staging.
- **Jangan memakai Sandbox untuk pelanggan sungguhan.** Tidak ada uang nyata di Sandbox, dan status transaksi masih gagal diverifikasi.
- **Aplikasi belum boleh menerima pelanggan sungguhan** sampai seluruh gerbang verifikasi lulus dan pemeriksaan status Midtrans berhasil.

Tidak ada deployment yang dilakukan dalam pekerjaan ini.
