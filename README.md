# ClearClip

> **Status rilis (2 Januari 2027): mode grup lewat Hermes.** Produksi saat ini
> memakai `/upload` → verifikasi lewat pesan masuk ke WhatsApp Licita → halaman
> `/profile` → pengiriman hasil oleh Hermes ke grup ClearClip khusus admin
> (mention nama + hapus otomatis 5 menit). Hermes satu-satunya pemegang koneksi
> WhatsApp; worker ClearClip tidak membuka sesi sendiri. Premium masih
> **Coming soon**. Arsitektur, konfigurasi, dan runbook terbaru ada di
> [docs/group-mode.md](docs/group-mode.md). Penjelasan OTP keluar dan pengiriman
> dokumen/privat di bawah ini adalah dokumentasi mode lama yang masih tersimpan
> di kode untuk pengembangan lanjutan, bukan alur produksi sekarang.

ClearClip meningkatkan kualitas video dan gambar yang sudah terlanjur dikompres agar unggahan di media sosial seperti Status WhatsApp dan TikTok terlihat lebih jernih. Pengguna membuka halaman web, memilih file asli, mengetik nomor WhatsApp tujuan, dan server memproses file itu lalu mengirim master HD beserta preview dari nomor WhatsApp yang tertaut di server.

Saat ini web berjalan di Vercel dan bot WhatsApp berjalan di VPS Ubuntu 24.04 yang diakses lewat HTTPS `https://bot.clearclip.my.id`. Belum ada PostgreSQL atau antrean terdistribusi.

![Tampilan landing page ClearClip](docs/screenshots/landing.png)

## Yang sudah jalan

- Landing page, halaman unggah (`/upload`), dan dashboard admin (`/admin`).
- Upload video MP4/MOV/3GP/WebM maksimal 100 MB dan gambar JPG/PNG/WebP/HEIC maksimal 25 MB.
- Validasi di server: format, ukuran, durasi, dan gambar benar-benar bisa dibaca.
- **Verifikasi OTP lewat WhatsApp:** pengguna memasukkan nomor di `/upload`, bot mengirim kode 6 digit ke nomor itu, lalu pengguna memasukkan kode di halaman upload. Kode berlaku **3 menit**. Setelah benar, nomor + koneksi (hash IP) terverifikasi **10 menit** dengan kuota **4 unggahan**.
- Anti-spam persisten di bot: verifikasi terikat nomor + IP (disimpan sebagai hash), batas 4 upload per sesi 10 menit, 50 unggahan/hari global, rate limit pengiriman OTP, serta blokir nomor lewat perintah `STOP`/`BERHENTI`. Nomor dapat mengaktifkan kembali dengan `MULAI`/`START`, lalu wajib verifikasi ulang.
- Video sampai 90 detik diproses utuh. Video 90–180 detik dipecah dua bagian setelah pengguna mencentang persetujuan. Di atas 180 detik ditolak.
- Pipeline FFmpeg: master 1080×1920, preview chat bila master lebih dari 15,8 MB, audio AAC.
- Upscale AI Real-ESRGAN 4× untuk video low-res tertentu (opsional).
- Pipeline gambar: HEIC/HEIF (HEVC) di-decode lewat `heic-decode` (libheif WASM) dengan rotasi/cermin sudah diterapkan; semua format lalu di-resize dengan `sharp` ke sisi terpanjang 1080–1920, sharpen ringan, lalu JPEG kualitas 93 atau PNG bila gambar punya transparansi. Output tetap JPG/PNG agar kompatibel dengan WhatsApp. Decode HEIC berjalan di proses bot, bukan di fungsi Vercel.
- Pengiriman lewat sesi WhatsApp Web/QR: master HD sebagai dokumen, lalu preview di chat yang sama. Video dua bagian dikirim berurutan dengan label “Bagian 1 dari 2”.
- **Bot produksi di VPS:** service systemd non-root `clearclip-bot` di `/opt/clearclip` (Ubuntu 24.04, Node 22, FFmpeg 6.1) diakses lewat Caddy + Let's Encrypt di `https://bot.clearclip.my.id`. Sesi WhatsApp, job lama, dan konfigurasi anti-spam sudah dipindahkan dari Mac; AI Real-ESRGAN berjalan di CPU dengan PyTorch 2.16. UFW hanya membuka port 22/80/443 dan bot tetap bind ke loopback.
- Job store SQLite menyimpan status dan statistik anonim; media di `storage/whatsapp/jobs/<uuid>/` dihapus otomatis setelah job selesai atau gagal.
- **Privasi by design:** file asli, master HD, dan preview dihapus otomatis setelah terkirim—atau jika proses gagal. Nama file pengguna, nomor/JID, dan path media di-scrub dari job store; sapuan saat startup dan berkala membersihkan sisa job terminal serta folder yatim. Panel `/admin` hanya menampilkan statistik penggunaan, tanpa riwayat media, nama file, nomor pengguna, atau tombol unduh. Landing page memiliki seksi **Privasi** (`#privasi`).

  ![Seksi Privasi di landing ClearClip](docs/screenshots/privacy.png)

- Panel admin aktif otomatis bila `ADMIN_TOKEN` (minimal 16 karakter) terisi. Set `ADMIN_PANEL_ENABLED=false` untuk menyembunyikan `/admin` dan `/api/admin/*` dengan 404; set `true` untuk memaksa aktif.
- Halaman TikTok hanya menampilkan pemberitahuan “segera hadir”. Belum ada pemrosesan video TikTok.
- Judul di landing page dan halaman upload muncul **per kata saat masuk viewport** memakai GSAP + ScrollTrigger. Teks tetap dirender di server; pengguna dengan `prefers-reduced-motion` langsung melihat judul utuh.
- Kartu langkah dan kartu TikTok masuk dengan animasi **Motion** (fade, naik, scale) lalu terangkat halus saat hover. Komponen lain yang sebelumnya memakai Framer Motion sudah dimigrasikan ke paket `motion` (`motion/react`).
- **Lenis** menangani smooth scroll di seluruh halaman. ScrollTrigger tetap tersinkron lewat `gsap.ticker`, anchor link memakai offset sticky header, dan Lenis mematikan smoothing saat `prefers-reduced-motion` aktif.
- Landing page menampilkan **status server** (Online, Menunggu QR, Menyambung, Gangguan) beserta nama akun/server dari bot. Data diambil dari endpoint publik yang hanya berisi status dan nama, tanpa nomor atau isi chat.
- Panel admin memiliki kartu **Koneksi server** untuk melihat status bot, memindai QR WhatsApp, menjalankan **Sambung ulang**, dan memantau status branding WhatsApp.
- **Ganti nomor WhatsApp dari admin:** kartu **Ganti nomor WhatsApp** menyediakan dua metode—kode pairing 8 karakter atau QR. Sesi lama diputus, nomor baru ditautkan, lalu foto profil dan bio ClearClip diterapkan otomatis setiap kali akun baru berhasil terhubung.
- Panel admin memiliki kartu **Antrean pengiriman** untuk menjeda dan melanjutkan pengiriman hasil tanpa memutus sesi WhatsApp. Jeda darurat ini juga bisa dipaksa lewat `CLEARCLIP_PAUSE_SENDS=1`.
- Saat pengguna menekan tombol upload dengan form valid, muncul toast halus selama 4 detik berisi tips: unggah Status dengan cara **forward/teruskan** agar gambar atau video tetap jernih, dan jangan menambahkan elemen atau stiker saat mengunggah.
- File di atas 3,5 MB di deployment Vercel tidak dikirim lewat body function Vercel. Browser meminta tiket upload bertanda tangan (berlaku 10 menit, sekali pakai) lalu mengunggah langsung ke server bot di VPS. File kecil tetap lewat proxy Next.js.
- **Mode malam** dapat diubah lewat tombol bulan/matahari di header landing, upload, dan admin. Pilihan disimpan di `localStorage`, mengikuti preferensi sistem saat pertama dibuka, dan diterapkan sebelum halaman dilukis agar tidak berkedip.
- Saat halaman dibuka pertama kali, loader **Motion** tiga detik menampilkan logo, progress bar, dan animasi latar sebelum halaman muncul. Scroll dikunci selama loader; pengguna `prefers-reduced-motion` tetap mendapat informasi loading tanpa animasi transform.
- Latar landing memakai Motion lebih banyak: grid bergerak, bingkai melayang, cincin berputar, orb bercahaya, partikel, tanda plus, dan sapuan cahaya di hero/CTA, ditambah lapisan ambient di seksi Cara Kerja dan Mode Standar.
- Kartu **Mode Standar** menampilkan persentase yang dihitung naik dengan Motion saat masuk viewport: Kecerahan 68%, Ketajaman 86%, Noise 74%.
- Seksi **Galeri HP-mu** memakai **Container Scroll Animation** (adaptasi dari [21st.dev/@manuarora700](https://21st.dev/@manuarora700/components/container-scroll-animation)): bingkai foto miring 20° lalu tegak saat seksi masuk layar. Skala 1,05→1 di desktop dan 0,7→0,9 di mobile; `prefers-reduced-motion` mematikan seluruh transform. Komponen memakai `motion/react` yang sudah ada, tanpa menambah `framer-motion` kedua. Tautan **Galeri** tersedia di navigasi header, menu mobile, dan footer.

  ![Seksi Galeri HP-mu dengan Container Scroll Animation](docs/screenshots/container-scroll.png)

- Indikator **progres scroll** 2 px berwarna lime di bawah header mengikuti posisi baca halaman. Nilainya berasal dari `useScroll` Motion, jadi tetap akurat saat smooth scroll Lenis aktif maupun saat `prefers-reduced-motion` menonaktifkan animasi transform.
- Footer setiap halaman menampilkan bagian **Kontributor** (`#kontributor`) berisi kartu profil GitHub **rendydevs** dengan avatar GitHub asli dan **DeepSeek Agent** dengan mark orisinalnya, lengkap dengan peran dan tautan GitHub.

  ![Bagian Kontributor di footer ClearClip](docs/screenshots/contributors.png)

Yang belum:

- Database PostgreSQL, antrean produksi, retensi metadata anonim, kuota penyimpanan.
- Monitoring, backup terjadwal, dan hardening lanjutan (fail2ban, rotasi kredensial). Bagian [Vercel](#vercel) menjelaskan pembagian web/bot.
- Benchmark kualitas Status yang sistematis di beberapa perangkat.

Peringatan: bot memakai sesi WhatsApp Web/QR lewat Baileys, bukan WhatsApp Business Platform resmi. Automasi seperti ini melanggar ketentuan WhatsApp dan bisa membuat nomor dibatasi atau dibanned. Gunakan nomor cadangan. Jalur resmi untuk produksi adalah Cloud API; risetnya ada di [docs/whatsapp-video-research.md](docs/whatsapp-video-research.md).

## Alur

```mermaid
flowchart LR
  U[Pengguna] -->|nomor WA| O[Bot kirim OTP ke WhatsApp]
  O -->|kode 6 digit| U
  U -->|kode + media| W[Next.js /upload]
  W -->|POST /api/uploads| A[API Next.js]
  A -->|token internal| B[Bot lokal :3999]
  B -->|antrean SQLite| P[FFmpeg / sharp / Real-ESRGAN]
  P -->|master + preview| S[(storage sementara)]
  S -->|dokumen HD + preview| WA[Sesi WhatsApp Web]
  WA --> U
  WA -->|selesai atau gagal| D[Hapus file + metadata identitas]
  AD[Admin /admin] -->|token admin| A
  A --> B
```

Next.js tidak membuka database secara langsung. Job dimiliki proses bot: upload diteruskan ke API internal di `127.0.0.1:3999`, bot menyimpan file sementara, memproses, lalu mengirim lewat sesi WhatsApp yang sudah tertaut. Nomor dan koneksi pengguna harus sudah lolos OTP yang dikirim bot. Begitu job selesai atau gagal, folder media dihapus dan metadata identitasnya di-scrub; yang tersisa hanya angka penggunaan anonim.

## Verifikasi nomor

Upload web memakai OTP yang dikirim bot ke WhatsApp pengguna:

1. Pengguna mengisi nomor di `/upload` lalu menekan **Kirim kode ke WhatsApp**. Bot membuat kode 6 digit dan mengirimnya lewat sesi WhatsApp yang sedang tertaut. Kode berlaku **3 menit**.
2. Pengguna memasukkan kode tersebut di kolom **Kode verifikasi 6 digit** di website. Bot mencocokkan nomor, token sesi browser, kode, dan koneksi asal.
3. Bila cocok, sesi ditandai terverifikasi selama **10 menit**. Verifikasi mengikat nomor tujuan + hash IP. Dalam jendela itu pengguna dapat mengunggah maksimal **4 video/gambar** (satu file dihitung satu unggahan, meskipun videonya dipecah menjadi dua bagian).
4. Setelah 10 menit atau 4 unggahan, pengguna harus meminta OTP baru. Permintaan OTP berikutnya untuk nomor + koneksi yang sama ditolak selama jendela verifikasi masih aktif, sehingga kuota tidak bisa direset hanya dengan meminta kode lagi.

Kode dan token disimpan sebagai hash di `storage/whatsapp/recipients.sqlite`; IP hanya disimpan sebagai hash SHA-256. Kode salah dibatasi 5 percobaan per sesi sebelum dikunci. Permintaan kode baru tidak membatalkan kode pending sesi lain, dan hanya satu jendela verifikasi aktif yang boleh dimiliki satu pasangan nomor + IP. Browser menyimpan token verifikasi sementara di `localStorage` agar tetap bisa dipakai setelah reload atau di tab lain sampai masa 10 menit berakhir.

## Batas durasi Status WhatsApp

FAQ resmi WhatsApp menyebut Status langsung dari aplikasi dibatasi **90 detik** ([About WhatsApp status updates](https://faq.whatsapp.com/454876960047011), [How to create and share a status](https://faq.whatsapp.com/643144237275579)). Batas 60 detik yang sering dikutip berlaku untuk share-to-Status dari aplikasi pihak ketiga, jalur yang tidak dipakai ClearClip.

Keputusan implementasi:

| Durasi video | Perilaku |
|---|---|
| ≤ 90 detik | Diproses utuh menjadi satu bagian. |
| > 90 dan ≤ 180 detik | Dipecah menjadi **dua bagian sama panjang** (dibulatkan dari durasi total), masing-masing di bawah 90 detik. Pengguna wajib mencentang persetujuan sebelum upload diproses. Tanpa persetujuan, API menolak dengan HTTP 422 dan kode `SPLIT_CONSENT_REQUIRED`. |
| > 180 detik | Ditolak. Pengguna diminta memotong videonya dulu. |

Setiap bagian diproses terpisah: FFmpeg memotong dengan `-ss` saat encode, lalu master dan preview masing-masing dikirim. Preview chat tidak dikirim sebagai video Status otomatis; pengguna tetap mengunggah manual dari galeri.

Kualitas akhir di Status tetap mengikuti kompresi WhatsApp. WhatsApp tidak mendukung HD native untuk Status dan selalu mengompres ulang video yang diunggah. Kirim file master dari dokumen untuk hasil terbaik.

## Menjalankan

Kebutuhan:

- Node.js 22.13 atau lebih baru (diuji di Node 26).
- FFmpeg dan FFprobe. Di macOS: `brew install ffmpeg`.
- Python 3 hanya jika ingin AI upscale.
- Nomor WhatsApp cadangan untuk sesi bot.

```bash
npm install
cp .env.example .env.local

# isi token di .env.local
openssl rand -hex 24   # ADMIN_TOKEN
openssl rand -hex 32   # CLEARCLIP_INTERNAL_TOKEN

# opsional: AI upscale (venv + PyTorch + bobot Real-ESRGAN)
npm run ai:setup

# terminal 1: bot dan panel QR
npm run wa:bot

# terminal 2: web
npm run dev
```

Di lokal, panel admin aktif otomatis bila `ADMIN_TOKEN` terisi (`.env.local` di mesin ini juga mengisi `ADMIN_PANEL_ENABLED=true`). Set `ADMIN_PANEL_ENABLED=false` bila ingin menyembunyikannya.

| Apa | URL |
|---|---|
| Landing page | http://localhost:3000 |
| Unggah video atau gambar | http://localhost:3000/upload |
| Admin (hanya bila diaktifkan) | http://localhost:3000/admin |
| Panel bot / QR | http://127.0.0.1:3999 |

Kalau sesi WhatsApp belum tertaut, buka panel bot lalu pindai QR dari **WhatsApp → Pengaturan → Perangkat Tertaut → Tautkan Perangkat**. QR berganti otomatis. Folder `.wa-auth/` menyimpan sesi; jangan dihapus kecuali ingin menautkan ulang.

Token admin ada di `.env.local` (`ADMIN_TOKEN`). Token hanya diketik di halaman admin dan disimpan di `sessionStorage` tab itu.

## Cara pakai

1. Buka `/upload`. Pilih video atau gambar asli dari galeri/perangkat, bukan hasil forward WhatsApp.
2. Isi nomor tujuan dengan format `0812...`, `62812...`, atau `+62812...`, lalu klik **Kirim kode ke WhatsApp**.
3. Buka WhatsApp nomor tujuan, salin kode 6 digit dari bot ClearClip, lalu tempel di kolom **Kode verifikasi 6 digit** dan klik **Verifikasi kode**. Kode berlaku 3 menit; setelah berhasil, nomor + koneksi ini terverifikasi 10 menit dan bisa dipakai untuk maksimal 4 unggahan.
4. Video 90–180 detik menampilkan kotak persetujuan. Centang dulu sebelum tombol proses aktif.
5. Klik **Proses & Kirim ke WhatsApp**. Halaman menampilkan status: mengunggah, antre, memproses, mengirim, selesai.
6. Setelah selesai, klik **Unggah media lain** untuk memakai sisa kuota verifikasi tanpa meminta OTP baru. Sisa waktu dan sisa unggahan tampil di kartu verifikasi.
7. Bot mengirim ke nomor tujuan:
   - video: dokumen `ClearClip-HD-xxxx.mp4` atau `ClearClip-HD-xxxx-1.mp4` dan `-2.mp4`, lalu video preview;
   - gambar: dokumen JPG/PNG, lalu gambar preview.
8. Untuk Status, unduh dokumen HD, simpan ke galeri, lalu unggah dari galeri.
9. Setelah pengiriman selesai, file di server dihapus otomatis. Simpan dokumen HD di galeri WhatsApp jika ingin menyimpannya.

Saat tombol upload ditekan dengan form yang valid, muncul toast di bawah layar selama 4 detik: unggah Status dengan cara **forward atau teruskan** agar gambar/video tetap jernih, dan jangan menambahkan elemen atau stiker saat mengunggah. Toast bisa ditutup lebih awal dan hilang otomatis.

Nomor tujuan dapat mengirim `STOP` atau `BERHENTI` untuk berhenti menerima pesan ClearClip. Perintah `MULAI` atau `START` dari nomor yang sama membuka blokir, lalu nomor harus diverifikasi ulang. Video yang dikirim lewat chat bot tetap dibatasi 90 detik; video lebih panjang dan gambar harus lewat halaman web. Media dihapus otomatis setelah job selesai atau gagal; admin tidak memiliki daftar riwayat atau tombol unduh media.

## Kualitas video dan gambar

Penyebab hasil terlihat kurang tajam pada uji awal: video yang masuk lewat chat sudah dikompresi WhatsApp sebelum diproses. Dua video uji pertama tiba sebagai 464×832 dan 720×1280, 59,94 fps, bitrate 1,6–2,0 Mbps. Upscale tidak mengembalikan detail yang sudah hilang.

Karena itu:

- Upload web dipakai untuk mendapatkan file asli.
- Master video dibuat 1080×1920, 30 fps CFR, H.264 High profile, CRF 17, `preset slow`, `maxrate 12M`, AAC 192 kbps, `faststart`, letterbox tanpa crop.
- Sumber di bawah 1,5 MP memakai denoise lebih ringan dan sharpening adaptif `cas`, bukan `unsharp` agresif.
- Video dengan tinggi ≤1000 px dan durasi bagian ≤30 detik bisa memakai Real-ESRGAN 4× jika dependensi AI tersedia. Jika gagal, proses jatuh kembali ke FFmpeg biasa. Video yang dipecah dua (masing-masing ≥45 detik) memakai jalur FFmpeg, bukan AI.
- Master dikirim sebagai dokumen supaya diterima utuh. Jika master lebih dari 15,8 MB, dibuat preview ≤15,8 MB (H.264 Main tanpa B-frame, AAC 128 kbps, two-pass) untuk video message; jika lebih kecil, preview memakai master yang sama.
- Gambar di-resize ke sisi terpanjang 1080–1920 tanpa crop. PNG dengan alpha tetap PNG; lainnya menjadi JPEG kualitas 93 dengan chroma 4:4:4. HEIC/HEIF (HEVC) di-decode lewat libheif WASM dan transformasi orientasi/cerminnya diterapkan sebelum resize; JPEG/PNG/WebP memakai auto-rotate EXIF dari `sharp`.
- Pengiriman dua bagian diuji dengan video sintetis 100 detik: dua bagian @50 detik, keduanya 1080×1920, terkirim berurutan ke WhatsApp.

Pengukuran lokal di Mac M4:

| Kasus | Master | Preview | Waktu proses |
|---|---|---|---|
| 464×832, 3,02 dtk, AI | 5,64 MB | memakai master | 34 dtk |
| 464×832, 15,44 dtk, AI | 24,19 MB | 14,46 MB | 169 dtk |
| 1080×1920, 20 dtk, tanpa AI | 29,10 MB | 14,43 MB | 16 dtk |

AI upscale menambah detail yang terlihat, tetapi juga bisa menimbulkan artefak atau flicker pada gerakan cepat. Belum ada benchmark sistematis di beberapa perangkat dan jenis video. Catatan riset ada di [docs/whatsapp-video-research.md](docs/whatsapp-video-research.md).

## Vercel

Repo ini adalah aplikasi Next.js standar, jadi bagian web-nya bisa di-build dan di-deploy ke Vercel. Yang **tidak** bisa berjalan di Vercel adalah bot WhatsApp: sesi Baileys, SQLite, FFmpeg, Python/Real-ESRGAN, dan penyimpanan media semuanya proses lokal yang butuh waktu jalan terus dan disk tetap. Vercel hanya menjalankan fungsi serverless tanpa proses latar seperti itu.

Konfigurasi yang perlu diisi di Vercel (Project → Settings → Environment Variables):

| Variabel | Nilai di Vercel | Catatan |
|---|---|---|
| `CLEARCLIP_INTERNAL_TOKEN` | sama dengan token bot | Wajib untuk API bot dan menandatangani tiket upload langsung. |
| `WA_BOT_URL` | URL HTTPS publik ke bot | Mis. `https://bot.contoh.id`. `127.0.0.1` tidak akan berfungsi di Vercel. |
| `ADMIN_TOKEN` | token acak panjang | Wajib untuk login admin. Bila diisi minimal 16 karakter, panel aktif otomatis. |
| `ADMIN_PANEL_ENABLED` | otomatis | `false` menyembunyikan `/admin` dan `/api/admin/*` dengan 404; `true` memaksa aktif. |
| `CLEARCLIP_SERVER_NAME` | `ClearClip` | Nama server cadangan di badge status landing page saat nama akun WhatsApp belum diketahui. |
| `UPLOAD_LIMIT_PER_HOUR_IP` | `30` | Filter awal in-memory per instance. Kuota utama ada di bot dan persisten. |
| `CLEARCLIP_SITE_URL` | `https://www.clearclip.my.id` | Opsional. URL publik web untuk metadata canonical/Open Graph; isi hanya bila domain utama berubah. |

`.env.local` tidak ikut ter-commit. Jangan meng-commit token ke repo.

### Bot di VPS

Bot produksi berjalan di VPS Ubuntu 24.04 di `/opt/clearclip` sebagai service systemd `clearclip-bot` dengan user sistem `clearclip`. Caddy menangani TLS `bot.clearclip.my.id` dan meneruskan ke `127.0.0.1:3999`; bot tetap hanya mendengar di loopback.

1. Di DNS DomaiNesia, subdomain `bot` diarahkan dengan record **A → IP VPS**. Jangan arahkan subdomain ini ke Vercel.
2. Di Vercel production, isi `WA_BOT_URL=https://bot.clearclip.my.id`. Di `/opt/clearclip/.env.local` (tidak di-commit), isi `WA_PUBLIC_HOSTS=bot.clearclip.my.id`, `CLEARCLIP_INTERNAL_TOKEN` yang sama dengan Vercel, dan `CLEARCLIP_ALLOWED_ORIGINS` yang memuat origin web.
3. File unit systemd dan konfigurasi Caddy tersedia di [`deploy/clearclip-bot.service`](deploy/clearclip-bot.service) dan [`deploy/Caddyfile`](deploy/Caddyfile).
4. Operasi rutin di VPS (root):

   ```bash
   systemctl status clearclip-bot
   journalctl -u clearclip-bot -f
   systemctl restart clearclip-bot
   systemctl reload caddy
   ```

5. Deploy update dari GitHub:

   ```bash
   runuser -u clearclip -- sh -c 'cd /opt/clearclip && git pull --ff-only && npm ci --no-audit --no-fund'
   systemctl restart clearclip-bot
   ```

6. AI upscaler opsional: `runuser -u clearclip -- sh -c 'cd /opt/clearclip && npm run ai:setup'`. Di Linux, skrip memasang PyTorch CPU; model disimpan di `.wa-models/realesr-general-x4v3.pth`.

Jangan menjalankan bot kedua di Mac dengan sesi WhatsApp yang sama saat service VPS aktif. Untuk cutover, hentikan bot lama, salin snapshot `.wa-auth/session.sqlite` serta `storage/whatsapp` dalam keadaan berhenti, lalu jalankan `clearclip-bot`.

Dengan `WA_PUBLIC_HOSTS`, host publik hanya boleh mengakses `/api/jobs*`, `/api/admin/usage`, `/api/admin/connection*`, `/api/recipient/verifications*`, dan `/api/admin/sending`. Route penggunaan, verifikasi, koneksi, dan kontrol jeda memerlukan token internal; khusus `POST /api/jobs/direct` menerima tiket HMAC berumur pendek yang hanya bisa dibuat oleh server web yang memegang token internal. Panel QR, `/api/state`, dan `/qr.png` tetap hanya bisa dibuka dari loopback. Endpoint riwayat dan unduh media tidak lagi tersedia. `CLEARCLIP_ALLOWED_ORIGINS` wajib diisi origin web (mis. `https://clearclip-ivory.vercel.app`) agar browser boleh mengunggah langsung ke bot.

Kalau badge status di landing menunjukkan **Offline** pada deployment, web tidak bisa menjangkau bot. Periksa `WA_BOT_URL` di Vercel (harus URL HTTPS publik, bukan `http://127.0.0.1:3999`), `systemctl status clearclip-bot`, dan `WA_PUBLIC_HOSTS` di env bot. Setelah env Vercel diubah, redeploy. Panel admin tetap bisa dibuka meski bot sedang offline untuk melihat error dan target `WA_BOT_URL` yang dipakai.

Untuk panel admin di Vercel, isi `ADMIN_TOKEN` minimal 16 karakter di environment **Production**, pastikan `ADMIN_PANEL_ENABLED` tidak diisi `false`, lalu redeploy. File `.env.local` tidak ikut ter-deploy, jadi token harus diisi di dashboard Vercel.

### Domain kustom `clearclip.my.id`

Domain ini dikelola di DomaiNesia dan diarahkan ke deployment produksi Vercel yang sama. Aplikasi memakai `https://www.clearclip.my.id` sebagai `metadataBase` (bisa diganti lewat `CLEARCLIP_SITE_URL`), dengan canonical `/` dan `/upload`. Subdomain bot (`bot.clearclip.my.id`) memakai DNS yang sama dan diarahkan langsung ke VPS, bukan ke Vercel.

1. Buka **Vercel → Project ClearClip → Settings → Domains**, lalu tambahkan `clearclip.my.id` dan `www.clearclip.my.id`. Gunakan `www.clearclip.my.id` sebagai domain utama; arahkan `clearclip.my.id` ke `www` lewat **Edit → Redirect to**. Ini mengikuti rekomendasi Vercel dan membuat canonical aplikasi konsisten.
2. Pilih **salah satu** cara mengelola DNS:
   - **A. Nameserver Vercel (paling sedikit langkah untuk domain baru).** Di Vercel, buka domain `clearclip.my.id` → tab **Vercel DNS** → **Set Up Vercel DNS**, lalu salin nameserver yang ditampilkan (biasanya `ns1.vercel-dns.com` dan `ns2.vercel-dns.com`). Di **MyDomaiNesia → Domains → clearclip.my.id → Nameserver**, pilih **Use Custom Nameservers**, masukkan nameserver dari Vercel, lalu klik **Change Nameservers**. Vercel akan mengurus record A/CNAME dan sertifikat HTTPS. Jangan menambahkan record A/CNAME di DNS Management DomaiNesia untuk cara ini.
   - **B. Record DNS di DomaiNesia.** Di Vercel, buka domain tersebut dan salin record A untuk apex serta CNAME untuk `www`. Di **MyDomaiNesia → Domains → clearclip.my.id → DNS Management**, tambahkan record **persis seperti yang ditampilkan Vercel** (`@` → **A** dan `www` → **CNAME**, sertakan titik di akhir bila ada). Hapus record A, AAAA, atau CNAME lain untuk host yang sama. Nameserver tetap memakai nameserver DomaiNesia yang tampil di tab **Nameserver**. Jangan menyalin IP/CNAME dari tutorial lama karena nilainya dapat berbeda per project.
3. Kembali ke **Vercel → Settings → Domains** dan tunggu status domain valid/terhubung. Sertifikat HTTPS diterbitkan otomatis oleh Vercel.
4. Di VPS, pastikan `https://clearclip.my.id` dan `https://www.clearclip.my.id` ada di `CLEARCLIP_ALLOWED_ORIGINS` pada `/opt/clearclip/.env.local`, lalu `systemctl restart clearclip-bot`. `WA_BOT_URL` dan `WA_PUBLIC_HOSTS` tidak berubah karena keduanya menunjuk ke subdomain bot, bukan domain web.
5. Tidak ada environment Vercel baru yang wajib diisi. `CLEARCLIP_SITE_URL` opsional dan sudah memiliki default domain ini.

Jangan mencampur DNS Management DomaiNesia dengan nameserver Vercel; pilih salah satu pengelola DNS. Propagasi nameserver bisa memerlukan waktu hingga 24–48 jam. Untuk domain yang baru didaftarkan, jika `dig NS clearclip.my.id` masih `NXDOMAIN` setelah nameserver diatur, tunggu beberapa jam lalu hubungi support DomaiNesia.

### Batasan yang tidak hilang di Vercel

- **Upload kecil lewat proxy.** File sampai 3,5 MB masih lewat `/api/uploads` di Vercel. File lebih besar memakai jalur langsung bertiket ke bot, jadi batas body function Vercel tidak berlaku untuk file besar. Kalau `WA_BOT_URL` belum publik atau origin Vercel belum masuk `CLEARCLIP_ALLOWED_ORIGINS`, upload besar akan gagal dengan pesan yang menjelaskan penyebabnya.
- **Tidak ada unduhan media dari web/admin.** Hasil hanya dikirim ke WhatsApp; setelah terkirim atau gagal, file di server dihapus otomatis dan panel hanya menampilkan statistik penggunaan.
- **Bot harus tetap hidup.** Kalau VPS atau service bot mati, web di Vercel tetap bisa dibuka, tetapi status server menjadi Offline, verifikasi nomor dan upload gagal 503, dan admin menampilkan bot tidak bisa dihubungi.

Untuk saat ini, web di Vercel + bot di VPS sudah memisahkan web dari komputer pribadi. Jika ingin seluruh stack di satu server, Next.js dapat dipindahkan ke VPS yang sama nanti.

## Privasi & retensi media

ClearClip dirancang untuk menyimpan sesedikit mungkin. Halaman publik `#privasi` menjelaskan komitmen yang sama kepada pengguna.

- **Media sementara.** File yang diunggah lewat web atau dikirim ke bot hanya disimpan di `storage/whatsapp/jobs/<uuid>/` selama job masih aktif (antre, diproses, siap, atau sedang dikirim).
- **Hapus otomatis setelah selesai.** Begitu job berstatus `completed` atau `failed`, bot menghapus seluruh folder media—input, master HD, preview, file kerja, dan log part—lalu menandai `media_cleared_at`. Job `failed` juga dibersihkan karena tidak ada alur retry yang memakai file lama.
- **Sapuan pengaman.** Saat startup dan setiap 60 detik, `wa/media-retention.ts` membersihkan job terminal yang belum terhapus dan folder yatim yang tidak terkait job aktif. Folder yatim harus berumur lebih dari satu jam agar upload yang sedang berjalan tidak tersentuh.
- **Scrub metadata identitas.** Setelah media dihapus, `original_name`, `sender_name`, `chat_jid`, `sender_jid`, `input_path`, `output_path`, `send_path`, dan `parts_json` di-null-kan/dikosongkan. Upload web baru juga tidak lagi menyimpan nama file pengguna sejak awal.
- **Yang tersisa hanya statistik anonim.** Job store masih menyimpan status, jenis media, durasi, ukuran input/output, waktu, dan statistik pemakaian. Data ini tidak ditampilkan per job; panel hanya menerima agregat dari `store.getUsageStats()`.
- **Tanpa riwayat media di panel.** `/admin` hanya menampilkan statistik penggunaan agregat dan kontrol operasional (koneksi WhatsApp, QR, jeda kirim). Tidak ada daftar job, nama file, nomor pengguna, ID job, riwayat media, atau tombol unduh. Endpoint `/api/admin/jobs*` dan `/files/*` sudah dihapus; panel loopback `127.0.0.1:3999` juga hanya menampilkan penggunaan.
- **Yang tetap disimpan untuk operasional:** sesi WhatsApp (`.wa-auth/session.sqlite`, mode `0600`); basis data verifikasi/kuota anti-spam berisi nomor tujuan, hash OTP/token/IP, status dan waktu verifikasi, blokir, serta kuota; konfigurasi; dan metadata anonim di atas. Kode OTP dan token sesi tidak disimpan dalam bentuk mentah. Tidak ada katalog media yang dipertahankan.
- **Batasannya:** media masih tersimpan sementara selama job aktif atau menunggu dikirim. Jika proses mati mendadak sebelum cleanup, media job terminal/folder yatim dihapus pada sapuan berikutnya (startup atau interval); tidak ada jaminan penghapusan seketika saat listrik padam.

## Panel admin

- Buka `/admin` lalu masukkan token dari `ADMIN_TOKEN` (minimal 16 karakter). Halaman ini `noindex`.
- Panel aktif otomatis bila `ADMIN_TOKEN` (minimal 16 karakter) terisi. Set `ADMIN_PANEL_ENABLED=false` untuk menyembunyikannya (404), atau `true` untuk memaksa aktif. Di Vercel, isi token di environment Production lalu redeploy.
- Kalau `/admin` mengembalikan 404, periksa apakah `ADMIN_PANEL_ENABLED` diisi `false` atau `ADMIN_TOKEN` belum ada di environment yang sedang dipakai.
- Kartu **Koneksi server** menampilkan status bot (`Terhubung`, `Menunggu QR`, `Menunggu kode pairing`, `Menyambung ulang`, `Sesi diganti`, dan lainnya), nama serta nomor bot, waktu tersambung, error terakhir, dan status branding ClearClip (foto profil + bio).
- Saat bot membutuhkan QR, kartu menampilkan QR tersebut langsung di panel admin. QR diambil lewat endpoint admin bertoken dan berganti otomatis.
- **Sambung ulang** menutup socket lalu membuka koneksi baru memakai sesi yang tersimpan. Untuk menautkan ulang nomor, gunakan kartu **Ganti nomor WhatsApp**.
- Kartu **Ganti nomor WhatsApp** punya dua metode:
  - **Kode pairing:** masukkan nomor baru, klik **Minta kode pairing**. Bot memutus sesi lama, lalu meminta kode 8 karakter ke WhatsApp. Buka HP dengan nomor baru → **Pengaturan → Perangkat Tertaut → Tautkan Perangkat → Tautkan dengan nomor telepon**, lalu masukkan kode. Kode dimasukkan di HP, bukan di website admin.
  - **Kode QR:** klik **Putuskan sesi lama & tampilkan QR** (dengan konfirmasi), lalu pindai QR dari HP dengan nomor baru.
  - Setelah akun baru terhubung, bot otomatis memasang foto profil ClearClip dan bio **“ClearClip — jadikan video & fotomu lebih jernih sebelum ke Status. Cek clearclip.my.id”**. Status berhasil/gagal terlihat di kartu koneksi. Kode pairing dan QR tersembunyi dari publik dan hanya bisa diakses lewat token admin.
- Kartu **Antrean pengiriman** menjeda atau melanjutkan pengiriman hasil upload dan video dari WhatsApp. Saat dijeda, bot tetap mengirim OTP dan membalas perintah STOP/MULAI, tetapi upload baru ditolak dan job yang belum terkirim menunggu. Bila `CLEARCLIP_PAUSE_SENDS=1` aktif di environment, tombol lanjutkan dinonaktifkan sampai variabel itu dihapus dan bot di-restart.
- Kalau proses bot mati, panel tidak bisa menghidupkannya dari web; jalankan `systemctl start clearclip-bot` di VPS. Kartu koneksi akan menampilkan pesan bahwa bot tidak bisa dihubungi.
- Panel hanya menampilkan **statistik penggunaan agregat** dari `/api/admin/usage`: total job, terkirim, gagal, yang sedang berjalan, durasi diproses, jenis media, jumlah media yang dihapus, data yang dihapus, serta penggunaan 24 jam terakhir.
- Tidak ada daftar job, ID job, nama file, nomor pengguna, riwayat media, atau tautan unduh. Endpoint lama `/api/admin/jobs*` dan `/files/*` sudah dihapus.
- Media dihapus otomatis di bot; panel tidak memiliki tombol hapus atau unduh media.

Struktur penyimpanan:

```text
.wa-auth/session.sqlite                     sesi WhatsApp (rahasia, mode 0600)
storage/whatsapp/jobs.sqlite                antrean dan status job
storage/whatsapp/recipients.sqlite          verifikasi nomor, blokir, kuota, sakelar jeda
storage/whatsapp/jobs/<id>/input.*          file asli
storage/whatsapp/jobs/<id>/enhanced.jpg     master gambar
storage/whatsapp/jobs/<id>/enhanced.mp4     master video satu bagian
storage/whatsapp/jobs/<id>/enhanced-1.mp4   master video bagian 1 (bila dipecah)
storage/whatsapp/jobs/<id>/enhanced-2.mp4   master video bagian 2
storage/whatsapp/jobs/<id>/chat.mp4         preview chat (bila master > 15,8 MB)
storage/whatsapp/jobs/<id>/part-N/          file kerja/preview bagian N
```

Folder `storage/whatsapp/jobs/<id>/` bersifat sementara. Setelah job selesai atau gagal, folder dihapus dan metadata identitasnya di-scrub otomatis—lihat [Privasi & retensi media](#privasi--retensi-media).

## Keamanan

- Panel admin aktif bila `ADMIN_TOKEN` (min. 16 karakter) terisi, kecuali `ADMIN_PANEL_ENABLED=false`. Tanpa token, API admin fail-closed dengan 503. Perbandingan token constant-time, halaman admin `noindex`.
- `CLEARCLIP_INTERNAL_TOKEN` melindungi API bot. Token ini hanya dipakai server Next.js dan tidak pernah dikirim ke browser. Nilai di bawah 16 karakter ditolak.
- Panel bot hanya mendengarkan di `127.0.0.1:3999`, menolak header `Host` asing, dan mengirim header keamanan (CSP, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `nosniff`). QR hilang setelah WhatsApp tertaut.
- Host publik lewat reverse proxy harus didaftarkan eksplisit di `WA_PUBLIC_HOSTS`; host itu hanya mendapat API job, koneksi, verifikasi, dan kontrol jeda yang memerlukan token internal, bukan panel/QR loopback.
- Endpoint koneksi bot (`/api/admin/connection*`) dan kontrol jeda (`/api/admin/sending`) dilindungi token internal. Di sisi web, semua route admin memeriksa token admin. Aksi ganti nomor hanya bisa dilakukan pemegang token admin: bot logout dari perangkat lama, menghapus sesi lokal, lalu meminta kode pairing atau QR baru. Kode pairing tidak ditampilkan di halaman publik.
- Endpoint publik `/api/server-status` hanya mengembalikan status koneksi, nama akun/server, dan waktu cek. QR, nomor bot, token verifikasi, dan data chat tidak dikirim ke halaman publik.
- **Verifikasi OTP:** bot mengirim kode 6 digit ke WhatsApp nomor tujuan; kode tidak pernah dikembalikan oleh API web. Kode berlaku 3 menit dan dibatasi 5 percobaan. Setelah benar, token sesi acak 256-bit terikat ke nomor + hash IP selama 10 menit. Hanya satu jendela verifikasi aktif per pasangan nomor + IP; kode pending dari sesi lain tidak saling membatalkan. Bot memeriksa kecocokan tersebut pada upload proxy maupun upload langsung.
- **Kuota persisten:** 4 unggahan per sesi verifikasi 10 menit (nomor + hash IP), ditambah pagar global 50 unggahan/24 jam. Kuota disimpan di SQLite bot, termasuk `upload_count` per sesi, sehingga tetap berlaku setelah restart. Pengiriman OTP dibatasi 1 permintaan/60 detik dan 5/15 menit per nomor, 5/15 menit per IP, serta 200/jam global. Pengguna yang sama dapat memakai sisa kuota lewat tombol **Unggah media lain** tanpa OTP baru.
- **Blokir dan jeda:** `STOP`/`BERHENTI` memasukkan nomor ke blocklist; job antre/siap kirim untuk nomor itu dibatalkan tanpa dikirim. `MULAI`/`START` membuka blokir dan mewajibkan verifikasi ulang. Sakelar jeda admin menghentikan pengiriman hasil tanpa memutus sesi.
- **Privasi media:** file media dihapus otomatis setelah job selesai/gagal, metadata nama/JID/path di-scrub, dan panel hanya menerima statistik penggunaan agregat. Folder yatim dibersihkan berkala setelah satu jam; detail di [Privasi & retensi media](#privasi--retensi-media).
- Filter awal web tetap memakai rate limit in-memory 30 per jam per IP. Ini hanya lapisan awal; kuota utama ada di bot.
- Nama file pengguna tidak dipakai sebagai path dan tidak disimpan untuk upload web baru; file disimpan di folder ber-ID UUID dengan nama tetap, lalu seluruh foldernya dihapus setelah job selesai.
- Perintah FFmpeg dijalankan tanpa shell dan dengan batas waktu.
- File dan folder sensitif dibuat dengan mode `0600`/`0700`.
- `.env.local`, `.wa-auth/`, `storage/`, `.venv-sr/`, `.wa-models/`, `node_modules/`, dan `.next/` diabaikan Git.

Yang masih terbuka:

- Verifikasi memakai OTP yang dikirim lewat sesi WhatsApp Web bot (bukan Cloud API resmi), dan belum memakai CAPTCHA/Turnstile.
- Panel bot tidak punya login aplikasi; siapa pun yang bisa memakai akun OS ini saat bot menunggu QR bisa membukanya.
- Metadata penggunaan anonim (status, jenis media, durasi, ukuran, waktu) masih tersimpan di SQLite untuk statistik dan belum memiliki jadwal pruning; media dan metadata identitasnya sudah dihapus otomatis.
- Belum ada antivirus atau pemeriksaan lanjutan selain validasi tipe dan decode oleh FFmpeg/`sharp`.
- Belum ada monitoring atau alert otomatis untuk lonjakan penyalahgunaan; sakelar jeda masih manual.

## Variabel lingkungan

Wajib untuk alur upload web:

| Variabel | Fungsi |
|---|---|
| `CLEARCLIP_INTERNAL_TOKEN` | Shared secret Next.js ↔ bot (min. 16 karakter). |
| `WA_BOT_URL` | Alamat API bot, bawaan `http://127.0.0.1:3999`. |

Admin:

| Variabel | Bawaan | Fungsi |
|---|---|---|
| `ADMIN_PANEL_ENABLED` | otomatis | `false` menyembunyikan admin (404), `true` memaksa aktif. |
| `ADMIN_TOKEN` | — | Token login admin, minimal 16 karakter; mengaktifkan admin otomatis. |
| `CLEARCLIP_SERVER_NAME` | `ClearClip` | Nama server cadangan untuk badge landing page. |

Batas media:

| Variabel | Bawaan | Fungsi |
|---|---|---|
| `WA_STATUS_SEGMENT_SECONDS` | `90` | Batas satu bagian Status. |
| `WA_MAX_DURATION_SECONDS` | `180` | Durasi total maksimum (dibatasi juga oleh 2 × batas bagian). |
| `WA_MAX_INPUT_MB` | `100` | Batas ukuran video. |
| `WA_MAX_IMAGE_MB` | `25` | Batas ukuran gambar. |
| `WA_IMAGE_MAX_EDGE` | `1920` | Sisi terpanjang maksimum hasil gambar. |
| `WA_IMAGE_MIN_LONG_EDGE` | `1080` | Sisi terpanjang minimum hasil gambar (gambar kecil di-upscale). |
| `UPLOAD_LIMIT_PER_HOUR_IP` | `30` | Filter awal upload per IP per jam di web (in-memory per instance). |

Anti-spam dan verifikasi nomor (berlaku di bot):

| Variabel | Bawaan | Fungsi |
|---|---|---|
| `RECIPIENT_CODE_TTL_MINUTES` | `3` | Masa berlaku OTP 6 digit yang dikirim bot ke WhatsApp. |
| `RECIPIENT_CONSENT_TTL_MINUTES` | `10` | Masa berlaku verifikasi nomor + hash IP setelah OTP benar. |
| `UPLOAD_LIMIT_PER_VERIFICATION` | `4` | Maksimal unggahan per sesi verifikasi (nomor + IP, 10 menit). |
| `UPLOAD_LIMIT_PER_DAY_GLOBAL` | `50` | Batas job global per 24 jam. |
| `CLEARCLIP_PAUSE_SENDS` | nonaktif | `1`/`true` memaksa pengiriman hasil dijeda sejak bot start. Admin tetap bisa menjeda tanpa variabel ini. |
| `WA_RECIPIENT_DB` | `storage/whatsapp/recipients.sqlite` | Lokasi database verifikasi/blokir/kuota. |

Bot dan pemrosesan:

| Variabel | Bawaan | Fungsi |
|---|---|---|
| `WA_PUBLIC_HOSTS` | kosong | Host publik yang boleh mengakses API job, koneksi, verifikasi, dan kontrol jeda lewat reverse proxy. |
| `CLEARCLIP_ALLOWED_ORIGINS` | kosong | Origin web yang boleh melakukan upload langsung ke bot (isi origin Vercel dan domain kustom). |
| `WA_ALLOWLIST` | kosong | Nomor/JID yang pesan masuknya dilayani bot chat, dipisah koma. Bila diisi, pesan dan STOP/MULAI dari nomor lain ikut diabaikan. Pengiriman OTP tetap mengikuti nomor yang diminta lewat web. |
| `WA_PROFILE_IMAGE` | `public/images/clearclip-whatsapp-profile.jpg` | Foto profil persegi yang dipasang otomatis saat akun baru terhubung. Bio memakai teks ClearClip bawaan. |
| `WA_TARGET_SIZE_MB` | `15.0` | Target ukuran preview chat. |
| `WA_HARD_MAX_SIZE_MB` | `15.8` | Batas keras preview. |
| `WA_MAX_VIDEO_KBPS` | `8000` | Bitrate maksimum preview. |
| `WA_MIN_VIDEO_KBPS` | `600` | Bitrate minimum preview. |
| `WA_MASTER_CRF` | `17` | Kualitas master x264. |
| `WA_MASTER_MAXRATE` | `12M` | Batas bitrate master. |
| `WA_MASTER_AUDIO_KBPS` | `192` | Bitrate audio master. |
| `WA_AUDIO_KBPS` | `128` | Bitrate audio preview. |
| `WA_X264_PRESET` | `slow` | Preset x264. |
| `WA_ENCODE_TIMEOUT_MIN` | `20` | Batas waktu satu encode (menit). |
| `WA_AI_UPSCALE` | `auto` | `auto`, `off`, atau `force`. |
| `WA_AI_MAX_SECONDS` | `30` | Batas durasi bagian untuk AI otomatis. |
| `WA_AI_HEIGHT_THRESHOLD` | `1000` | Batas tinggi (px) untuk AI otomatis. |
| `WA_AI_TIMEOUT_MIN` | `30` | Batas waktu AI per bagian (menit). |
| `WA_AI_PYTHON` | `.venv-sr/bin/python` | Python untuk AI. |
| `WA_AI_MODEL` | `.wa-models/realesr-general-x4v3.pth` | Bobot Real-ESRGAN. |
| `WA_PANEL_PORT` | `3999` | Port panel/API bot di loopback. |
| `WA_STORAGE_DIR` | `storage/whatsapp` | Lokasi media dan SQLite. |
| `WA_AUTH_DB` | `.wa-auth/session.sqlite` | Lokasi sesi WhatsApp. |
| `FFMPEG_PATH`, `FFPROBE_PATH` | `ffmpeg`, `ffprobe` | Path biner lokal. |
| `WA_TEST_SKIP_SEND` | nonaktif | Hanya QA lokal: tandai job selesai tanpa mengirim WhatsApp. |

## Perintah

```bash
npm run dev                                # web
npm run wa:bot                             # bot WhatsApp + panel loopback
npm run ai:setup                           # venv + torch + bobot Real-ESRGAN
npm run video:process -- /path/video.mp4   # uji pipeline tanpa WhatsApp
npm run typecheck
npm test
npm run lint
npm run build
```

Test memakai Vitest: slider perbandingan, helper WhatsApp (termasuk caption dan klasifikasi gambar/HEIC), job store, retensi/scrub media, agregasi penggunaan, rate limiter, tiket upload, auth admin, pipeline HEIC, branding WhatsApp, ekstraksi IP, gate kode pairing, API OTP, API koneksi admin, serta `RecipientStore` (verifikasi, blokir, kuota, dan sakelar jeda). Total 75 tes.

## Struktur

```text
app/
  page.tsx                          landing page + pemberitahuan TikTok
  upload/page.tsx                   form unggah
  admin/page.tsx                    dashboard admin (404 bila mati)
  api/uploads/route.ts              upload → bot
  api/uploads/ticket/route.ts       tiket upload langsung untuk file besar
  api/verify/start/route.ts         minta bot mengirim OTP ke WhatsApp
  api/verify/confirm/route.ts       cocokkan kode 6 digit + ikat nomor & IP
  api/verify/status/route.ts        pulihkan status sesi terverifikasi
  api/server-status/route.ts        status publik untuk badge landing
  api/jobs/[id]/route.ts            status job publik (UUID)
  api/admin/usage/                  statistik penggunaan agregat
  api/admin/connection/             status bot, QR, sambung ulang, reset, kode pairing
  api/admin/sending/                jeda/lanjutkan pengiriman hasil
components/                         UI landing, upload, admin, ikon
  admin-connection.tsx              koneksi, ganti nomor (pairing/QR), branding admin
  admin-sending-control.tsx         kartu jeda antrean pengiriman
  contributors.tsx                  kartu kontributor + tautan profil GitHub
  light-ambient-backdrop.tsx        latar Motion untuk seksi terang/gelap
  motion-card.tsx                   masuk + hover kartu dengan Motion
  privacy-promise.tsx               seksi Privasi + kartu retensi media
  server-status.tsx                 badge status server di landing
  site-loader.tsx                   loader Motion tiga detik saat halaman dibuka
  scroll-showcase.tsx               seksi "Galeri HP-mu" dengan Container Scroll
  smooth-scroll.tsx                 Lenis + sinkronisasi GSAP ScrollTrigger
  theme-toggle.tsx                  tombol mode malam/terang
  ui/
    container-scroll-animation.tsx  bingkai 3D scroll-linked (adaptasi 21st.dev)
  upload-tip-toast.tsx              toast tips Status 4 detik saat upload
  word-reveal.tsx                   judul per kata dengan GSAP + ScrollTrigger
lib/
  whatsapp.ts                       nomor, JID, caption, klasifikasi media
  bot-api.ts                        klien server → bot
  admin-auth.ts                     gate admin + verifikasi token
  rate-limit.ts                     limiter upload
  upload-limits.ts                  filter awal rate limit IP di web
  upload-ticket.ts                  tiket upload HMAC sekali pakai
wa/
  bot.ts                            sesi WhatsApp, antrean, pengiriman
  jobs-api.ts                       API internal bot
  connection-api.ts                 API koneksi bot (token internal)
  recipient-api.ts                  API verifikasi nomor + kontrol jeda
  recipient-store.ts                SQLite verifikasi, blokir, kuota, jeda
  branding.ts                       foto profil + bio WhatsApp ClearClip
  pairing.ts                        gate permintaan kode pairing setelah QR
  client-ip.ts                      ekstraksi + hash IP untuk kuota
  panel.ts                          panel lokal + API token
  processor.ts                      pipeline FFmpeg + AI + preview
  image-processor.ts                pipeline gambar sharp
  job-store.ts                      SQLite job store + migrasi
  media-retention.ts                hapus media + scrub metadata + sapuan yatim
  ai/upscale_video.py               Real-ESRGAN (SRVGGNetCompact 4×)
scripts/setup-ai-sr.sh              setup AI
tests/                              tes Vitest
docs/                               PRD, arsitektur, desain, riset WhatsApp
docs/screenshots/landing.png        tangkapan layar landing page
docs/screenshots/container-scroll.png  tangkapan layar seksi showcase
docs/screenshots/contributors.png   tangkapan layar bagian kontributor
docs/screenshots/privacy.png        tangkapan layar seksi Privasi
public/images/clearclip-scroll-showcase.jpg  foto stok Unsplash (ilustrasi)
public/images/clearclip-whatsapp-profile.jpg  foto profil WhatsApp ClearClip (1024×1024)
public/images/contributors/rendydevs.jpg  avatar GitHub rendydevs
public/images/contributors/deepseek-agent.png  mark DeepSeek Agent (bukan logo resmi DeepSeek)
.agents/skills/                     skill Motion AI Kit (motion, motion-animate, ...)
.codex/config.toml                  MCP server "motion" untuk agen Codex
deploy/
  clearclip-bot.service             unit systemd bot produksi
  Caddyfile                          reverse proxy HTTPS bot.clearclip.my.id
```

## Keputusan desain

- Font display di design system adalah Perfektta (komersial, tidak dibundel). Stack memakai `"Perfektta"` lebih dulu lalu jatuh ke Instrument Sans; DM Mono untuk data teknis.
- Warna, radius, dan easing diambil dari token `app/globals.css`; komponen tidak memakai hex langsung.
- Animasi judul memakai GSAP 3 + ScrollTrigger lewat `components/word-reveal.tsx`. Komponen Motion memakai `m` dari `motion/react-m` di bawah `LazyMotion features={domAnimation} strict` (lihat `components/motion-provider.tsx`); hooks dan `AnimatePresence` tetap diimpor dari `motion/react`. Tidak ada kata yang disembunyikan secara permanen: sebelum hidrasi dan tanpa JS, judul sudah ada di HTML dan terlihat.
- Smooth scroll memakai Lenis lewat `components/smooth-scroll.tsx`, dijalankan dari ticker GSAP dan meneruskan setiap scroll ke `ScrollTrigger.update()`. `scroll-behavior: smooth` bawaan CSS dihapus agar tidak bentrok dengan Lenis; offset anchor mengikuti `scroll-padding-top: 6rem`.
- Komponen pihak ketiga bergaya shadcn ditempatkan di `components/ui/`. Folder ini dibuat manual; proyek sudah memakai TypeScript, Tailwind CSS v4, alias `@/*`, dan `motion`, jadi belum perlu menjalankan `shadcn init` atau menambah `components.json`. `ContainerScroll` memakai Motion.
- **Motion AI Kit** (`motion-ai` 14.5.0) terpasang di scope project: skill `/motion` dan turunannya ada di `.agents/skills/`, sedangkan MCP `motion` (`https://mcp.motion.dev`) tercatat di `.codex/config.toml`. Upgrade dengan `npx motion-ai@latest`. Setelah migrasi ke `LazyMotion`, First Load JS landing turun dari 225 kB ke 216 kB dan `/upload` dari 202 kB ke 173 kB.
- Kontributor ditampilkan di footer (`#kontributor`). Kartu **rendydevs** memakai avatar GitHub dan menautkan ke profil GitHub-nya; kartu **DeepSeek Agent** memakai mark orisinal dan menautkan ke organisasi resmi DeepSeek karena agent ini tidak memiliki akun GitHub pribadi (detail di [CONTRIBUTORS.md](CONTRIBUTORS.md)).
- Privasi diterapkan sebagai perilaku backend, bukan sekadar teks: media dihapus setelah status akhir, metadata sensitif di-scrub, panel `/admin` hanya memakai `/api/admin/usage`, dan landing menampilkan kartu Privasi. Lihat [Privasi & retensi media](#privasi--retensi-media).
- Foto di seksi showcase adalah stok Unsplash [`photo-1719948507064-d6ce994516f9`](https://images.unsplash.com/photo-1719948507064-d6ce994516f9), dipotong 1600×1000 dan disimpan lokal di `public/images/`. Foto diberi label “Ilustrasi” karena bukan hasil pemrosesan pengguna.
- Mode malam meng-override token warna di `app/globals.css` lewat `data-theme="dark"`; permukaan `bg-sand` diberi warna gelap dan semua aksesori lime/sage/cream tetap memakai tinta gelap agar tombol dan highlight terbaca. Preferensi tema diterapkan oleh skrip inline di `app/layout.tsx` sebelum paint.
- Loader memakai state `data-site-loader`; tanpa JavaScript, aturan `<noscript>` menyembunyikannya agar konten tetap bisa dibaca.
- Model AI dan venv tidak di-commit. Arsitektur `SRVGGNetCompact` di `wa/ai/upscale_video.py` mengikuti Real-ESRGAN (BSD-3-Clause).
- PostgreSQL dan Vercel ada di rancangan awal ([docs/PRD.md](docs/PRD.md), [docs/architecture.md](docs/architecture.md)), tetapi prototipe ini memakai SQLite dan proses bot terpisah agar bisa diuji di satu mesin. Keputusan alur web + bot tertaut tercatat di [docs/whatsapp-video-research.md](docs/whatsapp-video-research.md).

## Langkah berikutnya

1. Uji pengiriman dokumen HD dan preview ke beberapa nomor nyata, termasuk video dua bagian, lalu ukur hasil setelah diunggah ke Status.
2. Tambahkan CAPTCHA/Turnstile, monitoring, dan alert otomatis untuk lonjakan penyalahgunaan; pertimbangkan Cloud API resmi untuk produksi.
3. Pindahkan job store ke PostgreSQL, lalu tambahkan kebijakan retensi metadata anonim dan backup terjadwal.
4. Bila ingin seluruh stack di satu server, pindahkan web Next.js ke VPS yang sama; saat ini web di Vercel dan bot di VPS sudah berjalan terpisah.
5. Tambah observability: log terstruktur, metrik waktu proses, retry pengiriman.
6. Setelah alur Status WhatsApp stabil, rancang pipeline TikTok terpisah.
