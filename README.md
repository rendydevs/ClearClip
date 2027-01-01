# ClearClip

ClearClip menjernihkan video yang sudah terlanjur dikompres, lalu mengirim hasilnya lewat WhatsApp. Pengguna mengunggah video dari halaman web, mengetik nomor WhatsApp tujuan, dan server memproses video itu di komputer/server yang sama. Admin bisa melihat riwayat unggahan, mengunduh hasil, dan menghapus file agar penyimpanan tidak penuh.

Proyek ini masih berupa prototipe lokal yang berjalan. Belum ada deployment produksi, PostgreSQL, atau antrean terdistribusi.

## Status

Yang sudah berjalan:

- Landing page dan halaman unggah (`/upload`).
- Validasi video di server: format, ukuran maksimal 100 MB, durasi maksimal 60 detik.
- Pemrosesan video dengan FFmpeg: master HD 1080×1920 dan preview chat.
- AI upscale Real-ESRGAN untuk video low-res tertentu (opsional, otomatis bila tersedia).
- Pengiriman hasil lewat sesi WhatsApp Web/QR di server: master HD sebagai dokumen dan preview sebagai video message.
- Dashboard admin (`/admin`): riwayat, unduh HD, hapus riwayat + file, bersihkan job selesai/gagal.
- Penyimpanan lokal memakai SQLite dan folder `storage/whatsapp/`.

Yang belum:

- Verifikasi kepemilikan nomor WhatsApp (OTP/consent).
- Database PostgreSQL dan antrean produksi.
- Deployment Vercel.
- Retensi otomatis dan kuota penyimpanan.
- Uji kualitas Status secara sistematis di beberapa perangkat.

Peringatan penting: bot memakai sesi WhatsApp Web/QR lewat Baileys, bukan WhatsApp Business Platform resmi. Ini melanggar ketentuan WhatsApp dan bisa membuat nomor dibatasi atau dibanned. Gunakan nomor cadangan. Jalur resmi untuk produksi adalah Cloud API; risetnya ada di [docs/whatsapp-video-research.md](docs/whatsapp-video-research.md).

## Alur

```mermaid
flowchart LR
  U[Pengguna] -->|pilih video + nomor WA| W[Next.js /upload]
  W -->|POST /api/uploads| A[API Next.js]
  A -->|token internal| B[Bot lokal :3999]
  B -->|antrean SQLite| P[FFmpeg / Real-ESRGAN]
  P -->|master + preview| S[(storage/whatsapp)]
  S -->|dokumen HD + video preview| WA[Sesi WhatsApp Web]
  WA --> U
  AD[Admin /admin] -->|token admin| A
  A --> B
```

Next.js tidak menyentuh database secara langsung. Semua job dimiliki proses bot: upload diteruskan lewat API internal di `127.0.0.1:3999`, bot menyimpan file, memproses, dan mengirim lewat sesi WhatsApp yang sudah tertaut.

## Menjalankan

Kebutuhan:

- Node.js 20 atau lebih baru (diuji di Node 26).
- FFmpeg dan FFprobe. Di macOS: `brew install ffmpeg`.
- Python 3 hanya jika ingin AI upscale.
- Nomor WhatsApp cadangan untuk sesi bot.

```bash
npm install
cp .env.example .env.local

# isi dua token di .env.local
openssl rand -hex 24   # ADMIN_TOKEN
openssl rand -hex 32   # CLEARCLIP_INTERNAL_TOKEN

# opsional: AI upscale (venv + PyTorch + model Real-ESRGAN)
npm run ai:setup

# terminal 1: bot dan panel QR
npm run wa:bot

# terminal 2: web
npm run dev
```

Alamat:

| Apa | URL |
|---|---|
| Unggah video | http://localhost:3000/upload |
| Admin | http://localhost:3000/admin |
| Panel bot / QR | http://127.0.0.1:3999 |

Jika sesi WhatsApp belum tertaut, buka panel bot lalu pindai QR dari **WhatsApp → Pengaturan → Perangkat Tertaut → Tautkan Perangkat**. QR berganti otomatis. Folder `.wa-auth/` menyimpan sesi; jangan dihapus kecuali ingin menautkan ulang.

Token admin ada di `.env.local` (`ADMIN_TOKEN`). Token itu tidak dikirim ke klien selain lewat header yang diketik sendiri di halaman admin.

## Alur pakai

1. Buka `/upload`, pilih video asli dari galeri/perangkat, lalu isi nomor WhatsApp tujuan dengan format `0812...`, `62812...`, atau `+62812...`.
2. Klik **Proses & Kirim ke WhatsApp**. Halaman menampilkan status: mengunggah, antre, memproses, mengirim, selesai.
3. Bot mengirim dua pesan ke nomor tujuan:
   - dokumen `ClearClip-HD-xxxx.mp4`, yaitu master HD utuh;
   - video preview untuk ditonton atau di-forward.
4. Untuk Status, unduh dokumen HD, simpan ke galeri, lalu unggah dari galeri. WhatsApp tetap mengompres video yang diunggah ke Status, jadi kualitas akhir mengikuti aplikasi WhatsApp.
5. Di `/admin`, riwayat bisa dilihat, master diunduh, dan job beserta seluruh filenya dihapus.

Job yang sedang antre atau diproses tidak bisa dihapus lewat admin. Tunggu sampai selesai atau gagal.

## Kualitas video

Penyebab utama hasil terlihat kurang tajam pada uji awal: video yang masuk lewat chat WhatsApp sudah dikompresi sebelum diproses. Dua video uji pertama tiba sebagai 464×832 dan 720×1280, 59,94 fps, bitrate 1,6–2,0 Mbps. Upscale tidak bisa mengembalikan detail yang sudah hilang.

Karena itu:

- Upload web dipakai untuk mendapatkan file asli.
- Master HD dibuat 1080×1920, 30 fps CFR, H.264 High profile, CRF 17, `preset slow`, `maxrate 12M`, AAC 192 kbps, `faststart`, letterbox tanpa crop.
- Sumber di bawah 1,5 MP memakai denoise lebih ringan dan sharpening adaptif `cas`, bukan `unsharp` agresif.
- Sumber dengan tinggi ≤1000 px dan durasi ≤30 detik memakai Real-ESRGAN 4× jika dependensi AI tersedia. Jika gagal, proses jatuh kembali ke FFmpeg biasa.
- Master dikirim sebagai dokumen supaya file diterima utuh. Jika master lebih besar dari 15,8 MB, dibuat preview ≤15,8 MB (H.264 Main tanpa B-frame, AAC 128 kbps, two-pass) untuk dikirim sebagai video message; jika lebih kecil, preview memakai master yang sama.

Hasil pengukuran lokal di Mac M4:

| Kasus | Master | Preview | Waktu proses |
|---|---|---|---|
| 464×832, 3,02 dtk, AI | 5,64 MB | memakai master | 34 dtk |
| 464×832, 15,44 dtk, AI | 24,19 MB | 14,46 MB | 169 dtk |
| 1080×1920, 20 dtk, tanpa AI | 29,10 MB | 14,43 MB | 16 dtk |

AI upscale menambah detail yang terlihat, tetapi juga bisa menimbulkan artefak atau flicker pada gerakan cepat. Belum ada benchmark sistematis terhadap beberapa perangkat dan jenis video. Catatan riset ada di [docs/whatsapp-video-research.md](docs/whatsapp-video-research.md).

## Penyimpanan dan admin

```text
.wa-auth/session.sqlite                  sesi WhatsApp (rahasia, mode 0600)
storage/whatsapp/jobs.sqlite             antrean dan status job
storage/whatsapp/jobs/<id>/input.*       video asli
storage/whatsapp/jobs/<id>/enhanced.mp4  master HD
storage/whatsapp/jobs/<id>/chat.mp4      preview chat (jika master > 15,8 MB)
```

- Hapus satu job lewat tombol **Hapus**: folder job beserta file input, master, dan preview dihapus, lalu baris database dihapus.
- **Hapus n job selesai/gagal** membersihkan semua job pada status `completed` atau `failed`.
- Unduh HD mengambil master lewat API admin yang membutuhkan token.
- File hanya bisa dibaca pemilik OS (folder `0700`, file `0600`).

## Keamanan

- `ADMIN_TOKEN` melindungi `/admin` dan `/api/admin/*`. Perbandingan token memakai constant-time equal; tanpa token API mengembalikan 401. Halaman admin memakai `noindex` dan menyimpan token di `sessionStorage`.
- `CLEARCLIP_INTERNAL_TOKEN` melindungi API internal bot. Token ini hanya dipakai server Next.js dan tidak pernah sampai ke browser.
- Panel bot hanya mendengarkan di `127.0.0.1:3999`, menolak header `Host` asing, mengirim header keamanan (CSP, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `nosniff`), dan mengembalikan 404 untuk QR setelah WhatsApp tertaut.
- Upload memakai rate limit in-memory: bawaan 30 per jam per IP dan 10 per jam per nomor. Batas ini bukan pengganti rate limit persisten di produksi.
- Nama file dari pengguna tidak dipakai sebagai path. File disimpan dengan nama tetap di folder ber-ID UUID.
- Perintah FFmpeg dijalankan tanpa shell dan dengan batas waktu.
- `.env.local`, `.wa-auth/`, `storage/`, `.venv-sr/`, dan `.wa-models/` diabaikan Git.

Yang masih terbuka:

- Nomor tujuan belum diverifikasi OTP. Pengguna bisa mengetik nomor siapa pun. Jangan buka endpoint upload ke publik sebelum ada verifikasi/opt-in.
- Dev server Next.js saat ini mendengarkan di `*:3000`, jadi perangkat di jaringan lokal bisa membuka halaman upload. Admin tetap butuh token.
- Panel bot tidak punya login aplikasi. Siapa pun yang bisa memakai akun macOS ini saat bot menunggu QR bisa membukanya.
- Belum ada retensi otomatis. File tersimpan sampai admin menghapusnya.
- Bot masih memproses video yang masuk lewat chat. Batasi dengan `WA_ALLOWLIST` bila perlu.

## Variabel lingkungan

Wajib:

| Variabel | Fungsi |
|---|---|
| `ADMIN_TOKEN` | Token login admin, minimal 16 karakter. |
| `CLEARCLIP_INTERNAL_TOKEN` | Token antara Next.js dan bot. |

Opsional:

| Variabel | Bawaan | Fungsi |
|---|---|---|
| `WA_BOT_URL` | `http://127.0.0.1:3999` | Alamat API internal bot. |
| `WA_MAX_INPUT_MB` | `100` | Batas ukuran video. |
| `WA_MAX_DURATION_SECONDS` | `60` | Batas durasi. |
| `WA_TARGET_SIZE_MB` | `15.0` | Target ukuran preview chat. |
| `WA_MAX_VIDEO_KBPS` | `8000` | Bitrate maksimum preview. |
| `WA_MASTER_CRF` | `17` | Kualitas master (CRF x264). |
| `WA_MASTER_MAXRATE` | `12M` | Batas bitrate master. |
| `WA_AI_UPSCALE` | `auto` | `auto`, `off`, atau `force`. |
| `WA_AI_MAX_SECONDS` | `30` | Batas durasi untuk AI otomatis. |
| `WA_AI_HEIGHT_THRESHOLD` | `1000` | Batas tinggi (px) untuk AI otomatis. |
| `WA_AI_PYTHON` | `.venv-sr/bin/python` | Python untuk AI. |
| `WA_AI_MODEL` | `.wa-models/realesr-general-x4v3.pth` | Bobot Real-ESRGAN. |
| `WA_ALLOWLIST` | kosong | Daftar nomor/JID yang dilayani bot chat, dipisah koma. |
| `UPLOAD_LIMIT_PER_HOUR_IP` | `30` | Kuota upload per IP. |
| `UPLOAD_LIMIT_PER_HOUR_PHONE` | `10` | Kuota upload per nomor tujuan. |
| `WA_TEST_SKIP_SEND` | nonaktif | Hanya QA lokal: menandai job selesai tanpa mengirim WhatsApp. |
| `WA_X264_PRESET` | `slow` | Preset x264. |
| `WA_PANEL_PORT` | `3999` | Port panel bot. |
| `WA_STORAGE_DIR` | `storage/whatsapp` | Lokasi media dan database job. |
| `WA_AUTH_DB` | `.wa-auth/session.sqlite` | Lokasi sesi WhatsApp. |

## Perintah

```bash
npm run dev             # web
npm run wa:bot          # bot WhatsApp
npm run ai:setup        # venv + torch + bobot Real-ESRGAN
npm run video:process -- /path/video.mp4  # uji pipeline tanpa WhatsApp
npm run typecheck
npm test
npm run lint
npm run build
```

Tes memakai Vitest: slider perbandingan, helper WhatsApp, job store, rate limiter, dan auth admin. Total 28 tes.

## Struktur

```text
app/
  page.tsx               landing page
  upload/page.tsx        form unggah
  admin/page.tsx         dashboard admin
  api/uploads/route.ts   upload → bot lokal
  api/jobs/              status job publik (UUID)
  api/admin/jobs/        riwayat, unduh, hapus, cleanup
components/              UI landing, upload, admin, ikon kustom
lib/
  whatsapp.ts            normalisasi nomor, JID, caption, bitrate
  bot-api.ts             klien internal server → bot
  admin-auth.ts          verifikasi token admin
  rate-limit.ts          limiter upload
wa/
  bot.ts                 sesi WhatsApp, antrean, kirim hasil
  jobs-api.ts            API internal bot
  panel.ts               panel lokal 127.0.0.1:3999
  processor.ts           pipeline FFmpeg + AI + preview
  ai/upscale_video.py    Real-ESRGAN (SRVGGNetCompact 4×)
  job-store.ts           SQLite job store + migrasi
scripts/setup-ai-sr.sh   setup AI
tests/                   tes Vitest
docs/                    PRD, arsitektur, desain, riset WhatsApp
```

## Keputusan desain

- Font display di design system adalah Perfektta (komersial, tidak dibundel). Stack memakai `"Perfektta"` lebih dulu lalu jatuh ke Instrument Sans; DM Mono dipakai untuk data teknis.
- Warna, radius, dan easing diambil dari token di `app/globals.css`; komponen tidak memakai hex langsung.
- Model AI dan venv tidak di-commit. Arsitektur `SRVGGNetCompact` di `wa/ai/upscale_video.py` mengikuti Real-ESRGAN (BSD-3-Clause).
- Database PostgreSQL dan Vercel ada di rancangan awal ([docs/PRD.md](docs/PRD.md), [docs/architecture.md](docs/architecture.md)), tetapi prototipe lokal ini sengaja memakai SQLite dan proses bot terpisah agar bisa diuji di satu mesin.

## Langkah berikutnya

1. Uji pengiriman dokumen HD dan preview ke beberapa nomor nyata, lalu ukur hasil setelah diunggah ke Status.
2. Tambah verifikasi nomor (OTP/consent) dan rate limit persisten.
3. Pindahkan job store ke PostgreSQL, tambahkan retensi otomatis dan kuota.
4. Rapikan alur deploy: Cloud API resmi untuk produksi, worker terpisah, object storage privat.
5. Tambah observability: log terstruktur, metrik waktu proses, retry pengiriman.
# ClearClip
