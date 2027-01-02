# Mode grup ClearClip lewat Hermes

Status rilis (2027-01-02): **mode gratis aktif**. Website berjalan di Vercel;
worker `clearclip-bot` berjalan di VPS dalam mode grup. Hermes/Licita adalah
satu-satunya pemegang koneksi WhatsApp. ClearClip tidak lagi membuka sesi
WhatsApp sendiri saat `CLEARCLIP_DELIVERY_MODE=group`.

## Alur

1. Pengguna membuka `/upload` dan memasukkan nomor WhatsApp.
2. ClearClip membuat challenge berisi token browser dan kode 8 karakter.
   Tidak ada OTP yang dikirim keluar.
3. Pengguna wajib tergabung di grup WhatsApp **ClearClip** (dibuat Hermes,
   khusus admin; hanya Hermes dan Rendy yang admin). Link undangan tersedia di
   formulir unggah dan `/profile`.
4. Pengguna mengirim `VERIFIKASI <kode>` dari WhatsApp nomornya ke Licita.
   Bridge Hermes menangkap pesan ini sebelum allowlist/stranger redirect,
   memeriksa keanggotaan grup secara live, lalu memanggil endpoint internal
   ClearClip. Tidak ada balasan bot dan tidak ada contact-card redirect untuk
   pesan verifikasi.
5. Website melakukan polling `/api/verify/status` lalu otomatis terverifikasi.
   Verifikasi berlaku 10 menit untuk 4 unggahan; kode berlaku 3 menit.
6. Saat upload, ClearClip memeriksa ulang keanggotaan grup lewat Hermes. Worker
   memproses media seperti biasa (FFmpeg/Real-ESRGAN), lalu mengirim file hasil
   yang siap tonton ke bridge Hermes.
7. Bridge Hermes memeriksa lagi bahwa pengunggah masih anggota grup. Ia
   membentuk caption dengan mention asli, **pemberitahuan hapus otomatis 5
   menit**, lalu mengirim ke grup atas nama Licita. Caption tidak memuat nomor
   telepon; mention memakai LID bila tersedia.
8. Setiap pesan hasil masuk antrean hapus persisten di Hermes. Setelah 5 menit
   pesan dihapus untuk semua anggota. Antrean disimpan ke disk dan diproses
   lagi bila bridge sempat restart. File sementara di server bot dihapus setelah
   pengiriman atau kegagalan.

## Komponen

- **Website** (`/`, `/upload`, `/profile`, `/premium`, `/admin`): Next.js di
  Vercel. `/profile` membaca sesi verifikasi browser (localStorage) dan
  menampilkan identitas sesi, sisa kuota, paket **Gratis — Mode Grup**, detail
  grup, serta Premium **Coming soon**. Belum ada akun permanen, login, atau
  pembayaran.
- **Worker ClearClip** (`wa/bot.ts`, `/opt/clearclip`): API dan pemroses media.
  Pada mode grup worker tidak memanggil `makeWASocket`; status panelnya
  mengikuti kesehatan bridge Hermes.
- **Bridge Hermes** (`scripts/whatsapp-bridge/bridge.js`): route admin grup,
  pengiriman ClearClip, verifikasi masuk, dan antrean hapus. Modul baru:
  `group_admin.js`. Token ClearClip dibatasi ke route `/clearclip/*`.
- **Hermes**: punya skill `clearclip-admin`; dapat memakai helper root
  `clearclipctl` (lewat sudo terbatas) dan helper grup `hermes-wa-admin`.

## Variabel lingkungan worker (VPS)

```env
CLEARCLIP_DELIVERY_MODE=group
CLEARCLIP_GROUP_JID=<jid grup ClearClip>
CLEARCLIP_GROUP_INVITE_URL=https://chat.whatsapp.com/<kode>
CLEARCLIP_BOT_NUMBER=<digit nomor Licita>
CLEARCLIP_GROUP_DELETE_SECONDS=300
HERMES_BRIDGE_URL=http://127.0.0.1:3000
HERMES_BRIDGE_TOKEN=<token klien bridge yang dibatasi ke /clearclip/*>
```

  Nilai token tidak boleh ditampilkan. Konfigurasi bridge Hermes yang bersesuaian
ada di `~/.hermes/whatsapp/clearclip.json`, dengan token terpisah di
`clearclip-client-token` dan `clearclip-internal-token` (mode 600 milik Hermes).
Token klien hanya bisa memanggil `/clearclip/health`,
`/clearclip/membership`, dan `/clearclip/deliver`.

## Kontrol Hermes

```sh
sudo -n /usr/local/sbin/clearclipctl status
sudo -n /usr/local/sbin/clearclipctl on
sudo -n /usr/local/sbin/clearclipctl off
sudo -n /usr/local/sbin/clearclipctl restart
sudo -n /usr/local/sbin/clearclipctl traffic
sudo -n /usr/local/sbin/clearclipctl logs
sudo -n /usr/local/sbin/clearclipctl algorithm auto|off|force
```

- `on` = enable + start; `off` = disable + stop; `restart` = restart.
- `algorithm` mengubah `WA_AI_UPSCALE` di `.env.local` lalu restart worker.
  `auto` memakai AI hanya untuk klip pendek low-res, `off` selalu FFmpeg,
  `force` selalu mencoba Real-ESRGAN lalu fallback FFmpeg.
- `traffic` melaporkan volume job/kuota/data ClearClip dari SQLite. Ini bukan
  pageview situs Vercel; helper tidak memiliki akses ke analytics Vercel.

Sudoers hanya mengizinkan perintah di atas untuk user `hermes`.

## Moderasi grup

```sh
/home/hermes/.local/bin/hermes-wa-admin info|members|pending-deletions
/home/hermes/.local/bin/hermes-wa-admin delete-message <id> --participant <member>
/home/hermes/.local/bin/hermes-wa-admin remove <member> --yes
/home/hermes/.local/bin/hermes-wa-admin block <member> --yes
/home/hermes/.local/bin/hermes-wa-admin announce on|off
```

Helper membaca token Hermes sendiri; token tidak pernah dicetak. Operasi
destruktif mensyaratkan `--yes`. Skill meminta Hermes mengonfirmasi kepada
Rendy sebelum mengeluarkan/memblokir anggota, kecuali sudah diperintahkan
eksplisit.

## Privasi dan batasan

- Grup khusus admin: pengguna biasa tidak dapat mengirim pesan di grup.
- Anggota grup tetap dapat saling melihat nomor. Karena itu hasil gratis
  dipublikasikan ke grup dan dihapus otomatis setelah 5 menit; website
  mengingatkan agar tidak mengunggah media sensitif.
- Mention menggunakan identitas WhatsApp yang terverifikasi dari pesan masuk.
  Caption tidak menuliskan nomor pengguna.
- Satu-satunya sesi WhatsApp adalah sesi Hermes. `.wa-auth` lama ClearClip
  disimpan tetapi tidak dibuka saat mode grup.
- `/api/verify/confirm` alur OTP lama dinonaktifkan pada mode grup. Alur privat
  lama belum dihapus dari kode dan dapat dipakai sebagai dasar pengembangan
  Premium nanti.
- Belum ada pembayaran, akun permanen, atau analitik kunjungan situs.

## Pengujian

- `npm test` — 80 tes ClearClip, termasuk verifikasi masuk dan API mode grup.
- `node --test --test-concurrency=1 *.test.mjs` di
  `scripts/whatsapp-bridge` — tes bridge Hermes, termasuk admin grup, delivery
  dengan mention + notice, antrean hapus, dan intersepsi verifikasi.
- Build web: `npm run typecheck && npm run lint && npm run build`.
- Uji live yang sudah dilakukan: pembuatan grup dan promosi admin, verifikasi
  lewat challenge, unggah gambar ke grup, notice dan mention terkirim, pesan
  terhapus setelah 5 menit, on/off dan pergantian mode algoritma lewat helper,
  serta Hermes menjawab status ClearClip memakai skill barunya.
