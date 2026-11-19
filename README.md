<div align="center">
<img width="1200" height="475" alt="MATHMINO" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# MATHMINO

MATHMINO adalah game domino edukatif. Pemain mencocokkan simbol domino yang identik, lalu menjawab soal matematika untuk mempertahankan langkahnya. Proyek ini memiliki dua mode: **Solo (latihan)** di satu perangkat dan **Multiplayer Online** dengan akun terpisah.

View your app in AI Studio: https://ai.studio/apps/29f0b593-27f0-4f6d-b597-51d5280cf5fb

## Menjalankan Aplikasi

**Prasyarat:** Node.js 24 (backend memakai modul `node:sqlite` bawaan; versi dipin lewat `engines` dan `.nvmrc`).

1. Install dependencies:
   `npm install`
2. Opsional: salin `.env.example` menjadi `.env` bila perlu menyesuaikan port, origin, atau konfigurasi Midtrans. Nilai default di kode sudah cukup untuk pengembangan di localhost. Jangan commit file `.env`.
3. Jalankan backend dan frontend di dua terminal seperti dijelaskan pada bagian berikut.

Frontend dan API berjalan sebagai dua proses; `npm run dev` hanya menjalankan Vite. Buka dua terminal di direktori proyek:

1. Di terminal 1, jalankan API dengan `npm run server`. API mendengarkan di `http://localhost:5500`.
2. Di terminal 2, jalankan frontend dengan `npm run dev`. Buka `http://localhost:3000`.
3. Daftar dengan nama, username, email, dan password, lalu masuk memakai username atau email dan password. Refresh untuk menguji pemulihan sesi; gunakan ikon keluar di beranda untuk menguji logout.

Vite mem-proxy `/api` dan `/socket.io` ke `http://localhost:5500`; pertahankan `VITE_AUTH_API_URL=/api` agar browser memakai origin frontend yang sama, termasuk lewat Dev Tunnels. Backend tetap mendengarkan di port 5500 dan Vite di port 3000. Backend membatasi origin browser langsung menggunakan `AUTH_FRONTEND_ORIGINS`; tambahkan origin frontend yang tepat saat memakai Dev Tunnel atau host lain. Untuk tunnel HTTPS, aktifkan `AUTH_COOKIE_SECURE` agar cookie sesi HttpOnly dikirim secara aman.

## Backend Autentikasi

The Express authentication API runs separately from Vite on port 5500. It uses Node's built-in SQLite database at `server/data/mathmino.sqlite` (dapat diubah lewat `AUTH_DB_PATH`); file database diabaikan oleh Git.

The API provides `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, and `POST /api/auth/logout`. Passwords are stored as salted scrypt hashes. Sessions are persisted in SQLite while only a random session ID is sent in an HttpOnly, SameSite=Lax cookie; the session ID itself is hashed in the database. The cookie is Secure in production (`NODE_ENV=production`); use HTTPS in production and keep `AUTH_COOKIE_SECURE` enabled when deploying behind HTTPS.

The server validates username, email, and password, enforces unique case-insensitive username/email values, rate-limits login/registration by client IP, restricts browser origins, and returns generic server errors. Configure `AUTH_FRONTEND_ORIGINS` to the exact frontend origin(s) when deploying. The session route returns `{ "user": null }` when signed out; the frontend also accepts HTTP 401 from compatible external APIs. The frontend does not persist passwords or treat browser storage as proof of authentication.

## Mode Solo (Latihan)

Mode Solo dimainkan bergantian di satu perangkat untuk 2–4 pemain lokal. Jalannya permainan, penilaian jawaban, dan perhitungan peringkat dilakukan di browser.

- Skor, statistik per materi, akurasi, dan layar hasil tetap tersedia seperti biasa.
- **Solo tidak memberikan hadiah koin.** Layar hasil menampilkan keterangan `Mode latihan · tanpa hadiah koin`.
- Frontend tidak membuat match ekonomi dan tidak pernah meminta klaim hadiah untuk hasil Solo.
- `POST /api/game/matches` dan `POST /api/game/rewards/claim` selalu ditolak dengan HTTP **410** dan kode `SOLO_REWARD_DISABLED`. Ini berlaku untuk pertandingan baru maupun lama.
- Saldo, transaksi, dan riwayat lama tidak diubah atau didebit; data legacy tetap utuh dan saldo lama tetap berlaku.

Server tetap dipakai untuk menyiapkan sesi soal agar soal tidak mudah berulang:

- `POST /api/game/question-sessions` membuat sesi berdasarkan `topic` dan `difficulty`, lalu menyimpan kumpulan soal di SQLite.
- `POST /api/game/question-sessions/:sessionId/next` mengambil soal berikutnya untuk `playerKey` tertentu dan mencatat soal yang sudah ditampilkan per pemain. Permintaan bersamaan diproses dalam transaksi agar tidak memperoleh soal yang sama.
- Riwayat soal terpisah untuk setiap pemain lokal, sehingga soal yang sudah dilihat satu pemain tidak otomatis dianggap terpakai oleh pemain lain. Bila tidak ada lagi soal baru, server merespons `409` dengan kode `QUESTION_POOL_EXHAUSTED`; permainan Solo berakhir dengan hasil "soal habis" dan tetap tanpa hadiah koin, bukan mengulang soal lama.

Skor akhir Solo tidak dikirim ke server dan bukan dasar pemberian koin.

## Multiplayer Online

Pilih **Multiplayer Online** dari beranda untuk membuat room atau bergabung dengan kode 6 karakter. Host menentukan materi, tingkat kesulitan, dan timer; room menerima 2–4 akun yang sudah login. Semua pemain harus terhubung dan siap sebelum host memulai permainan. Browser hanya menerima kartu milik akun tersebut; kartu lawan dan kunci jawaban tetap di server.

Socket.IO memakai server autentikasi yang sama di port 5500 dan sesi login HttpOnly yang sama. Vite meneruskan koneksi `/socket.io` termasuk WebSocket ke backend, sehingga browser lewat Dev Tunnels tidak perlu mengakses port 5500 secara langsung. Pastikan origin frontend tunnel yang tepat ada di `AUTH_FRONTEND_ORIGINS`, dan aktifkan `AUTH_COOKIE_SECURE` saat frontend diakses melalui HTTPS. Untuk produksi gunakan HTTPS/WSS dan daftarkan origin frontend yang tepat.

Status room, kartu, giliran, timer pertanyaan, skor, ID soal yang sudah digunakan, serta waktu mulai dan selesai pertandingan disimpan di SQLite yang sama. Reconnect memakai akun dan kode room yang sama; progres tetap ada saat browser terputus atau server dimulai ulang. Jalankan satu proses backend untuk room aktif; proses ini menyinkronkan room melalui Socket.IO dan SQLite lokal.

Tombol **Mulai permainan** di lobby mengirim event Socket.IO `room:start`, bukan request HTTP. Server hanya memulai permainan jika host meminta, ada 2–4 pemain, dan semua pemain terhubung serta siap; perubahan status lalu disiarkan ke semua socket room. Setelah mengubah kode backend, restart `npm run server` agar proses yang sedang berjalan memuat handler API dan Socket.IO terbaru.

Event Socket.IO yang dipakai:

| Event | Fungsi |
| --- | --- |
| `room:create`, `room:join` | Membuat atau bergabung ke room |
| `room:reconnect` | Menyambung ulang ke room dengan akun yang sama |
| `room:ready`, `room:start` | Menandai siap dan memulai permainan (host) |
| `game:play`, `game:answer` | Memilih kartu/ujung papan dan menjawab soal |
| `game:draw`, `game:skip` | Mengambil kartu atau melewati giliran |
| `room:leave` | Keluar dari lobby sebelum permainan dimulai |

Server memilih soal acak yang belum pernah dipakai oleh pemain tersebut di room, menyimpannya saat soal ditampilkan, dan memvalidasi jawaban, giliran, serta kecocokan simbol. Jawaban salah maupun benar tidak mengembalikan soal ke kumpulan. Riwayat soal bersifat per pemain, sehingga soal yang sudah dilihat satu pemain masih dapat muncul untuk pemain lain. Jika giliran membutuhkan soal baru tetapi tidak ada lagi yang tersedia, room berakhir dengan `endReason` `question_exhausted` dan memberi tahu pemain.

Server juga menentukan pemenang dan peringkat akhir. Jawaban benar memberi 10 poin, dan pemenang permainan mendapat bonus 20 poin. Pemain yang menghabiskan kartunya menang; bila permainan terkunci karena semua pemain lewat, pemenang dipilih dari sisa kartu dan skor. Peringkat final dihitung server: pemenang server selalu peringkat 1, lalu skor tertinggi, lalu sisa kartu paling sedikit, lalu urutan kursi sebagai penentu terakhir.

## Hadiah Koin Multiplayer

Hadiah koin untuk multiplayer dihitung dan diberikan **otomatis oleh server** setelah pertandingan selesai secara sah. Klien tidak mengirim peringkat; nilai `rank` dari klien diabaikan.

| Peringkat | Hadiah |
| --- | --- |
| Juara 1 | 20 koin |
| Juara 2 | 12 koin |
| Juara 3 | 8 koin |
| Juara 4 | 5 koin |

- Hadiah mengikuti jumlah pemain yang benar-benar mengikuti pertandingan. Room 2 pemain memakai peringkat 1–2, room 3 pemain memakai peringkat 1–3, dan seterusnya.
- Hadiah hanya diberikan untuk pertandingan yang selesai dengan `endReason` `cards_exhausted` (kartu pemain habis) atau `blocked` (semua pemain tidak dapat melangkah).
- Room yang belum dimulai, dibatalkan, berakhir karena `question_exhausted`, atau berakhir dengan alasan lain di luar dua alasan di atas tidak mendapat hadiah.
- Room lama yang selesai sebelum identitas pertandingan tersedia (tanpa `matchId`) tidak mendapat hadiah retroaktif.
- Setiap akun hanya melihat nominal hadiah miliknya sendiri di layar hasil. Peringkat semua pemain tetap ditampilkan, dan urutan tabel skor mengikuti `rank` dari server.

### Idempotensi dan persistensi hadiah

- Setiap pertandingan multiplayer mendapat `matchId` stabil yang dibuat saat permainan dimulai dan disimpan bersama state room.
- Tabel `multiplayer_match_rewards` dengan primary key `(match_id, user_id)` menjadi ledger idempotensi: satu baris per akun per pertandingan.
- Pemberian hadiah berjalan dalam satu transaksi SQLite `BEGIN IMMEDIATE`: baris ledger disisipkan dengan `INSERT OR IGNORE`, wallet hanya dikreditkan bila baris baru benar-benar tersisip, lalu transaksi `reward` dicatat di `coin_transactions`.
- Duplikat event selesai, reconnect, dan restart server tidak menambah saldo lagi. Saat restore, room selesai yang eligible dicoba kembali secara idempoten sehingga hadiah yang belum tercatat dapat dipulihkan tanpa pembayaran ganda.
- `coin_transactions.game_id` tetap `UNIQUE` dan dipertahankan untuk data Solo lama. Hadiah multiplayer tidak memakai kolom itu; transaksinya dicatat dengan `game_id` `NULL`.
- Setelah hadiah diterima, frontend menyegarkan profil wallet sekali per pertandingan sehingga saldo terbaru tampil tanpa login ulang.

## Koin, Toko Tema, dan Inventaris

Dompet dan koleksi setiap akun disimpan di database SQLite yang sama (`server/data/mathmino.sqlite`). Tabel yang terlibat:

- `wallets` — saldo koin per akun.
- `coin_transactions` — riwayat `reward`, `purchase`, dan `topup`.
- `multiplayer_match_rewards` — ledger hadiah multiplayer yang idempoten.
- `game_matches` — riwayat pertandingan mode lama; endpoint pembuatan match baru kini menolak permintaan.
- `inventory` — tema yang dimiliki akun.
- `active_themes` — tema kartu dan papan yang sedang dipakai.

Koin dapat diperoleh dari hadiah multiplayer dan top up Midtrans. Tema default kartu dan papan otomatis tersedia untuk setiap akun. Katalog toko:

| Kategori | Item | Harga |
| --- | --- | --- |
| Kartu / Papan | Tema Default | Gratis |
| Kartu / Papan | Neon Cyber | 150 koin |
| Kartu / Papan | Nature World | 250 koin |
| Kartu / Papan | Cosmic Legend | 500 koin |

Pembelian memakai transaksi SQLite, memeriksa saldo dan kepemilikan di server, lalu mencatat transaksi `purchase` bernilai negatif. Tema hanya dapat dipakai setelah dimiliki, dan perubahan tema hanya mengubah tampilan. Logout/login tidak menghapus saldo, riwayat, inventaris, atau tema aktif, dan data tetap ada setelah server dimulai ulang karena disimpan di SQLite.

### API Ekonomi

Semua endpoint berikut memerlukan sesi login HttpOnly yang sama dan diawali `/api`:

| Method | Endpoint | Keterangan |
| --- | --- | --- |
| `GET` | `/api/game/profile` | Saldo, katalog, inventaris, tema aktif, dan 30 transaksi terbaru |
| `POST` | `/api/game/question-sessions` | Membuat sesi soal untuk mode Solo |
| `POST` | `/api/game/question-sessions/:sessionId/next` | Mengambil soal Solo berikutnya untuk `playerKey` |
| `POST` | `/api/game/shop/purchase` | Membeli tema dengan saldo server |
| `POST` | `/api/game/inventory/equip` | Memakai tema yang sudah dimiliki |
| `POST` | `/api/game/matches` | **Tidak tersedia** — HTTP 410 `SOLO_REWARD_DISABLED` |
| `POST` | `/api/game/rewards/claim` | **Tidak tersedia** — HTTP 410 `SOLO_REWARD_DISABLED` |

Dua endpoint terakhir dipertahankan hanya agar klien lama mendapat penolakan yang jelas. Contoh respons:

```json
{
  "error": "Mode Solo adalah mode latihan dan tidak memberikan hadiah koin.",
  "code": "SOLO_REWARD_DISABLED"
}
```

Pilih Toko Tema atau Inventaris dari beranda. Pilih tab Kartu Domino/Papan Permainan untuk melihat atau memakai koleksi.

## Top Up Koin (Midtrans Snap)

Integrasi menggunakan Midtrans Snap. Top up sengaja **nonaktif** sampai seluruh konfigurasi berikut tersedia; tanpa konfigurasi, paket tetap terlihat tetapi harga yang belum diatur ditandai jelas dan tombol pembelian dinonaktifkan. Tidak ada koin yang diberikan dari tombol Beli atau URL kembali browser.

1. Buat akun Merchant Midtrans dan gunakan kredensial **Sandbox** untuk pengujian. Jangan pernah mengirim atau menyimpan Server Key di kode frontend.
2. Salin `.env.example` ke `.env`, lalu isi `MIDTRANS_SERVER_KEY`, `MIDTRANS_PRICE_STARTER_IDR`, `MIDTRANS_PRICE_POPULAR_IDR`, `MIDTRANS_PRICE_MEGA_IDR`, dan `MIDTRANS_PRICE_ULTIMATE_IDR` dengan Server Key Sandbox serta harga IDR yang sudah disetujui. Nilai harga contoh sengaja dikosongkan agar aplikasi tidak menetapkan harga uang asli tanpa persetujuan operator. Top up tetap nonaktif sampai `PAYMENTS_ENABLED` diatur ke `"true"`.
3. Isi `PAYMENT_FRONTEND_URL` dengan origin React yang tepat. `PAYMENT_PUBLIC_API_URL` adalah **base URL API Midtrans** untuk pemeriksaan status server-ke-server (mis. host `api` Sandbox atau production, tanpa `/v2`), bukan URL backend sendiri. Midtrans harus dapat menjangkau `https://<domain-api>/api/payments/midtrans/webhook`; `localhost` tidak dapat menerima webhook Midtrans publik.
4. Di Merchant Portal Midtrans, atur HTTP notification/webhook URL ke `https://<domain-api>/api/payments/midtrans/webhook`. Backend memverifikasi `signature_key`, ID pesanan, dan nominal sebelum mengubah status atau saldo.
5. Untuk produksi saja, atur `MIDTRANS_IS_PRODUCTION=true`, gunakan Production Server Key, dan set `PAYMENTS_ENABLED=true` setelah konfigurasi, harga, domain HTTPS, serta notifikasi diverifikasi. Restart `npm start` (atau `npm run server`) setelah mengubah environment.

Server membuat pesanan Snap melalui `POST /api/payments/orders`, menyimpan order ID, akun, paket, jumlah koin, harga, status, dan waktu di tabel `payment_orders`, lalu mengirim browser ke checkout Midtrans. Webhook bertanda tangan atau pemeriksaan status server-ke-server dapat mengubah status menjadi `success` dan menambahkan satu transaksi `topup` ke dompet dalam transaksi SQLite atomik. Webhook berulang tidak menggandakan koin; status `pending`, `failed`, dan `success` tersedia melalui `GET /api/payments/orders` dan ditampilkan di halaman Top Up. Pembatalan/kegagalan tidak menambah saldo. URL kembali dari penyedia hanya membuka kembali riwayat; bukan bukti pembayaran.

Harga paket tidak ditentukan di kode. Tinjau biaya provider, pajak, kebijakan bisnis, dan harga jual sebelum mengisi konfigurasi. Jangan menggunakan konfigurasi Sandbox untuk menerima pembayaran produksi. Tes pembayaran menggunakan gateway palsu yang hanya ada di test suite—tidak pernah mengkredit saldo pada server aplikasi.

## Staging / Hosting (generik)

Bagian ini menjelaskan persyaratan minimum untuk menjalankan staging/preview pribadi. Detail nama menu, volume, dan health check berbeda per penyedia; konfigurasikan sesuai dokumentasi platform yang dipilih.

**Prasyarat runtime**

- Node.js 24 (lihat `engines` dan `.nvmrc`). Backend memakai `node:sqlite`.
- Gunakan satu manajer paket: npm dengan `package-lock.json` (`npm ci`). `bun.lock` dibiarkan sebagai artefak historis dan tidak dipakai untuk build/deploy.
- Build frontend: `npm run build` (hasil di `dist/`).
- Jalankan API dengan `npm start`. Platform yang menyuntikkan `PORT` akan dipakai lebih dulu; jika tidak ada, `AUTH_PORT`, lalu `5500`.

**Topologi yang didukung versi ini**

1. Sajikan `dist/` sebagai situs statis pada satu origin HTTPS.
2. Reverse proxy origin tersebut: teruskan `/api` dan `/socket.io` (termasuk upgrade WebSocket) ke proses API.
3. Pertahankan `VITE_AUTH_API_URL=/api` agar browser memakai origin yang sama. Tidak ada konfigurasi khusus penyedia di dalam kode.

**Satu instance dan penyimpanan persisten**

- Jalankan **tepat satu instance API**. Room, timer forfeit, dan percobaan pembuatan room Multiplayer disimpan di memori proses; scale-out horizontal akan memecah state.
- Arahkan `AUTH_DB_PATH` ke **path absolut** pada volume persisten. Path relatif di-resolve dari root proyek, bukan working directory. Jangan menaruh database di filesystem efemeral.
- Backup database dengan metode yang sadar WAL (mis. hentikan proses/checkpoint lalu salin, atau `VACUUM INTO`), simpan di luar host, dan uji restore. Jangan menyalin hanya file `.sqlite` saat `-wal` masih aktif.

**Environment (nama variabel)**

- Runtime API: `NODE_ENV`, `PORT` (jika disediakan platform), `AUTH_PORT`, `AUTH_DB_PATH`, `AUTH_FRONTEND_ORIGINS`, `AUTH_SESSION_DAYS`, `AUTH_COOKIE_SECURE`, `AUTH_TRUST_PROXY_HOPS`.
- Build frontend: `VITE_AUTH_API_URL` dan `VITE_AUTH_LOGIN_*`/`VITE_AUTH_*_PATH` bila ingin menimpa default.
- Pembayaran: `PAYMENTS_ENABLED` (biarkan `false`), `MIDTRANS_SERVER_KEY`, `MIDTRANS_IS_PRODUCTION`, `PAYMENT_PUBLIC_API_URL`, `PAYMENT_FRONTEND_URL`, dan `MIDTRANS_PRICE_*_IDR`.
- Isi nilai rahasia hanya di dashboard/secret manager platform. Jangan mengunggah `.env`, dan jangan menaruh kredensial di `dist/`.

**Proxy, cookie, dan health check**

- Set `AUTH_TRUST_PROXY_HOPS` ke jumlah hop proxy yang sebenarnya (integer). Default `0` berarti tidak mempercayai `X-Forwarded-For`. Jangan memakai `true`.
- Tambahkan origin staging yang tepat (HTTPS) ke `AUTH_FRONTEND_ORIGINS`; origin yang tidak terdaftar ditolak.
- Aktifkan HTTPS dan `AUTH_COOKIE_SECURE=true`. Ingat bahwa cookie menjadi `SameSite=None` saat `secure` aktif.
- Health check platform: `GET /healthz` (tanpa autentikasi, hanya memeriksa koneksi DB dan mengembalikan `{"status":"ok"}` atau 503).

**Pembayaran**

- `PAYMENTS_ENABLED` bersifat fail-closed: top up nonaktif kecuali nilainya tepat `"true"` dan seluruh kredensial/harga valid.
- Biarkan top up **nonaktif** di staging. Jangan memakai Sandbox untuk pelanggan sungguhan, dan jangan mengaktifkan Production sebelum pemeriksaan status transaksi berhasil. Status check Midtrans saat ini masih gagal dengan `HTTP 403 Access denied`; lihat laporan implementasi hosting untuk diagnosis yang masih diperlukan.

## Audio

Audio is generated locally by the Web Audio manager in `src/components/props/audioSystem.ts`; no downloaded or third-party audio assets are required. The four original synthesized tracks are Langkah Ceria, Taman Angka, Teka-Teki Bintang, and Ruang Fokus. Button/tile feedback, answer cues, completion stinger, and game-over cue are also synthesized. Audio starts only after a user gesture, fades between app scenes, and uses separately persisted backsound/SFX volume and mute settings, selected track, shuffle, and play state. New profiles start with sound effects at 100%; the output master retains headroom to avoid clipping, and both category sliders remain independent.

Open the speaker/settings control in-game to adjust the independent sliders, mute each category, select a track, or use previous/play/next/shuffle. `public/audio/README.md` documents optional local filenames and formats if you later replace generated tracks with recordings you own or are licensed to use. The current manager does not fetch files from that directory.

## Pengujian

- `npm test` — menjalankan seluruh test suite (`tests/*.test.ts`).
- `npm run test:auth` — login, sesi, dan logout.
- `npm run test:economy` — penolakan hadiah Solo, render hasil Solo tanpa UI koin, dompet, toko, inventaris, dan top up.
- `npm run test:multiplayer` — room, privasi kartu, reconnect, peringkat server, pembayaran hadiah, idempotensi, restart server, dan pembelian toko memakai saldo hadiah.
- `npm run lint` — pemeriksaan TypeScript (`tsc --noEmit`).
- `npm run build` — build produksi Vite.
