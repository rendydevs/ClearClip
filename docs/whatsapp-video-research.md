# Riset: Bot WhatsApp ClearClip — Video Lebih Jernih untuk Status

Tanggal riset: 1 Januari 2027. Batas dan harga dari Meta dapat berubah; verifikasi
ulang halaman resmi sebelum implementasi produksi.

> **Keputusan uji coba (1 Januari 2027):** pengguna memilih sesi **WhatsApp
> Web/QR** (bukan Cloud API resmi) untuk prototipe di komputer lokal (Mac M4),
> dengan nomor bot tertaut di server dan hasil disimpan lalu dikirim balik
> lewat WhatsApp agar pengguna bisa mem-forward ke Status. Prototipe ada di
> `wa/` (`npm run wa:bot`). Risiko pembatasan akun akibat otomasi tidak resmi
> tetap berlaku; Cloud API resmi tetap rekomendasi untuk produksi.

> **Revisi alur (1 Januari 2027):** pengguna mengklarifikasi alur yang
> diinginkan adalah **upload lewat web ClearClip → mengisi nomor WhatsApp di
> form → server memproses → hasil dikirim dari nomor WhatsApp yang tertaut di
> server**. Admin juga membutuhkan riwayat upload dan tombol hapus riwayat +
> file. Implementasi lokal sekarang mencakup `/upload`, `/admin`, API internal
> bot, dan pengiriman dokumen HD + preview video.

## Temuan dari dua video uji pertama (mengapa terasa kurang HD)

1. Kedua video yang diterima lewat chat WhatsApp ternyata sudah dikompresi
   WhatsApp sebelum diproses: **464×832** (H.264 Baseline, 59,94 fps, ±1,6 Mbps)
   dan **720×1280** (H.264 Baseline, 59,94 fps, ±2,0 Mbps), durasi 15,44 dtk.
2. Pipeline lama hanya melakukan `hqdn3d` + Lanczos + `unsharp` + bitrate
   ±7,4 Mbps. Upscale tidak menambah detail yang sudah hilang; hasil terlihat
   lebih halus tetapi belum tajam.
3. Hasil lalu dikirim sebagai **video message** (14,4 MB). WhatsApp dapat
   men-transkode lagi video chat tersebut. Mengirim sebagai video message tidak
   menjamin file tiba persis seperti yang kita encode.

Perbaikan yang diterapkan:

- **Upload web** memakai file asli dari galeri/perangkat, bukan video yang
  sudah dikompresi WhatsApp. Ini faktor terbesar untuk hasil lebih HD.
- **Master HD** 1080×1920 30 fps: H.264 High profile, CRF 17, preset slow,
  maxrate 12 Mbps, AAC 192 kbps. Untuk sumber ≥1,5 MP dipakai denoise lebih
  ringan; sharpening memakai **CAS** (contrast-adaptive) alih-alih unsharp
  agresif.
- **AI super-resolution** opsional untuk sumber kecil: Real-ESRGAN
  `realesr-general-x4v3` (SRVGGNetCompact 4×) via PyTorch MPS pada Apple
  Silicon, lalu downscale Lanczos ke 1080×1920. Di M4, frame 464×832 butuh
  ±0,31 dtk/frame (3 dtk video ≈34 dtk total). Aktif otomatis untuk tinggi
  ≤1000 px dan durasi ≤30 dtk; ada fallback FFmpeg bila AI gagal.
- **Dua file**: master HD dikirim sebagai **dokumen WhatsApp** (utuh) dan
  preview ≤±15 MB dikirim sebagai video message. Pengguna bisa mengunduh master
  HD untuk Status, sementara preview tetap mudah ditonton/di-forward.
- **Benchmark lokal**: 20 dtk 1080×1920 tanpa AI → master 29,10 MB, preview
  14,43 MB @5.695 kbps, total 16 dtk. 60 dtk 540×960 sumber klasik → 14,62 MB
  sebelumnya; profil baru memisahkan master HD dari preview chat.

**Tetap ada batas:** WhatsApp tidak mendukung HD native untuk Status dan selalu
melakukan re-encode saat Status diunggah. AI juga bisa menimbulkan artefak atau
flicker pada gerakan cepat; hasil terbaik tetap perlu A/B test pada beberapa
video nyata dan perangkat.

## Ringkasan eksekutif

- Alur **pengguna kirim video ke nomor WhatsApp → server memproses → hasil
  dikirim balik lewat WhatsApp** bisa dibangun dengan **WhatsApp Business
  Platform (Cloud API)** resmi. Meta yang menghosting nomor/API-nya; server kita
  cukup menerima webhook dan menjalankan worker 24 jam. Tidak perlu ponsel
  menyala untuk Cloud API.
- **Target “HD dan tidak pecah di Status” tidak bisa dijamin.** WhatsApp
  menyatakan HD media tidak didukung untuk Status dan kualitas media yang
  diunggah ke Status bisa lebih rendah dari aslinya. Kompresi ulang di pipeline
  Status adalah batas yang berada di luar kendali server kita.
- Yang bisa dikendalikan: memperbaiki artefak kompresi, upscale terkontrol ke
  1080×1920, menghindari noise/oversharpening yang memboroskan bitrate, dan
  mengirim file dengan encoding yang kompatibel serta ukuran yang tepat.
- Bot **tidak bisa memposting ke Status pengguna** lewat Cloud API. Pengguna
  tetap menyimpan hasil lalu memposting sendiri ke Status. Jalur otomatis hanya
  mungkin lewat aplikasi pendamping di ponsel yang memakai Android share intent
  / iOS URL scheme resmi.
- Butuh investigasi empiris: WhatsApp tidak mempublikasikan target bitrate/
  resolusi encoder Status-nya. Angka dari proyek komunitas (mis. 360p/1,4 Mbps)
  tidak dapat diverifikasi dan bisa berubah per versi aplikasi/perangkat.
  Rencana benchmark ada di bagian 5.

## 1. Batasan resmi WhatsApp

### Status

| Batas | Fakta resmi | Sumber |
|---|---|---|
| Durasi Status langsung dari aplikasi | Maksimal **90 detik** | [About WhatsApp status updates](https://faq.whatsapp.com/454876960047011) |
| Format | 3GP dan MPEG-4 | [How to create and share a status](https://faq.whatsapp.com/643144237275579) |
| HD di Status | **Tidak didukung** untuk Status (dan foto profil); kualitas bisa lebih rendah dari aslinya | [How to create and share a status](https://faq.whatsapp.com/643144237275579), [About HD photos and videos](https://faq.whatsapp.com/759301289012856) |
| Share-to-Status untuk aplikasi pihak ketiga | Android intent + iOS custom URL scheme; foto/video/stiker; MOV/MP4/WebM; resolusi **720p/1080p**; durasi **maksimal 60 detik**; rasio disarankan **9:16** | [How to integrate status with third-party apps](https://faq.whatsapp.com/669870872481343) |

Implikasi untuk ClearClip: hasil dikirim lewat chat (dokumen + video preview),
lalu pengguna mengunggahnya sendiri dari galeri ke Status. Jalur itu memakai
batas **90 detik** per unggahan, bukan batas 60 detik share-to-Status pihak
ketiga. Keputusan implementasi: 90 detik per bagian, video sampai 180 detik
dipecah menjadi dua bagian setelah persetujuan pengguna. Kualitas akhir tetap
tunduk pada kompresi Status.

### Cloud API (pengiriman pesan)

| Hal | Fakta resmi | Sumber |
|---|---|---|
| Video keluar | Maksimal **16 MB**, MP4 (video/mp4) atau 3GP; H.264 + AAC; satu audio stream atau tanpa audio | [Media](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/media), [Video messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/video-messages) |
| Encoding video yang disarankan | H.264 **Main tanpa B-frame** atau Baseline; hindari High profile + B-frame di klien Android; taruh `moov` sebelum `mdat` (`-movflags faststart`) | [Video messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/video-messages) |
| Media masuk | Maksimal **100 MB** untuk media message Cloud API | [Media](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/media) |
| Umur media | URL media kedaluwarsa **5 menit**; media ID dari webhook dapat diunduh sampai **7 hari**; media yang diunggah ke Meta tersimpan hingga **30 hari** kecuali dihapus | [Media](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/media) |
| Jendela layanan | Pesan non-template hanya boleh dikirim dalam **24 jam** sejak pengguna terakhir mengirim pesan/panggilan; di luar itu wajib template yang disetujui | [Service messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages) |
| Dokumen | Tipe yang dijamin hanya txt, Office, dan PDF (maks. 100 MB). Tipe lain “may be sent” tetapi tidak didukung resmi — **MP4 sebagai dokumen harus diuji dulu** | [Document messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/document-messages) |
| Webhook | Meta dapat mengirim ulang hingga 7 hari; duplikat dan urutan acak mungkin terjadi; payload sampai 3 MB | [Webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview) |
| Identitas pengguna | Mulai 2026 Meta memakai **BSUID**; jika pengguna memakai username, nomor telepon bisa tidak disertakan di webhook | [Business-scoped user IDs](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids) |
| Biaya | Harga per pesan sejak Juli 2025; pesan pengguna → bisnis gratis; setiap nomor bisnis mendapat **1.000 pesan layanan gratis/bulan**, setelahnya pesan layanan dikenakan tarif per negara (berlaku sejak 1 Oktober 2026) | [Pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing) |

**Catatan biaya:** video dengan caption dihitung satu pesan. Jika kita mengirim
pesan terima kasih/konfirmasi lalu video hasil sebagai pesan terpisah, itu dua
pesan layanan. Sebisa mungkin gabungkan hasil akhir dalam satu pesan video
bercaption.

### Nomor WhatsApp

- Nomor yang sudah aktif di aplikasi WhatsApp **tidak bisa** langsung didaftarkan
  ke Cloud API; harus dihapus dari WhatsApp dulu. Nomor yang sudah terdaftar di
  Cloud API tetap bisa dipakai untuk telepon/SMS, tetapi tidak untuk aplikasi
  WhatsApp. ([Business phone numbers](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/phone-numbers))
- Tersedia jalur **coexistence** lewat partner/Embedded Signup untuk memakai
  nomor WhatsApp Business app bersamaan dengan Cloud API. Perlu partner dan
  pengecekan kelayakan.
- Aplikasi tidak resmi (Baileys, whatsapp-web.js, WhatsApp Web di server) untuk
  otomasi melanggar Ketentuan Layanan dan bisa membuat akun **dibanned**. Jangan
  pakai nomor utama. ([About accounts banned for using unofficial apps](https://faq.whatsapp.com/1064395290901991))

## 2. Metode membuat video lebih jernih

Urutan pemrosesan yang paling masuk akal: **validasi → normalisasi → perbaiki
artefak kompresi → (opsional) upscale/AI → finishing → encode untuk WhatsApp**.
Jangan langsung upscale video yang penuh blok kompresi; blok dan noise ikut
diperbesar.

| Metode | Cara kerja | Kelebihan | Kekurangan | Cocok untuk |
|---|---|---|---|---|
| **Restorasi klasik (FFmpeg / VapourSynth)** | Temporal denoise (`hqdn3d`), non-local means (`nlmeans`), deblock/deband, scale Lanczos/zscale, unsharp ringan, auto-levels | CPU, deterministik, cepat, murah, tidak mengarang detail | Tidak menambah detail nyata; terlalu kuat → plastik/halo; `nlmeans` FFmpeg terbatas 8-bit | **MVP / default** |
| **AI super-resolution per frame (Real-ESRGAN)** | Setiap frame di-upscale (mis. model `realesr-general-x4v3`, `outscale` ke 1080p), bisa ditambah temporal smoothing | Terlihat lebih tajam pada wajah/teks/tepi; bisa 2× dari 540p | Butuh GPU; flicker antar-frame bila per-frame; bisa halusinasi detail; lebih lambat dari realtime | Tier kualitas / video low-res |
| **Video-native restoration (BasicVSR++, SeedVR2)** | Model memahami beberapa frame sekaligus; SeedVR2 memakai one-step diffusion | Konsistensi temporal lebih baik; SeedVR2 kualitas tinggi | Sangat berat: SeedVR2 menyebut 1× H100-80G untuk 100 frame 720×1280 dan 4× H100 untuk 1080p/2K; ada risiko oversharpen pada input yang sudah bagus | Batch offline / premium, bukan MVP |
| **Topaz Video AI (komersial)** | Model komersial (Nyx, Proteus, Iris, dll.) + GUI/CLI | Hasil matang, temporal handling baik | Lisensi mahal, bergantung vendor/OS | Alternatif offline premium |
| **Face restoration (GFPGAN/CodeFormer)** | Memperbaiki wajah | Wajah jelas dari sumber sangat rusak | Paling mudah terlihat palsu/uncanny; bisa mengubah identitas | Opsional, harus A/B test |

Referensi teknis: [FFmpeg Denoise Examples](https://trac.ffmpeg.org/wiki/DenoiseExamples),
[FFmpeg filters](https://ffmpeg.org/ffmpeg-filters.html),
[Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) (mendukung model umum
`realesr-general-x4v3` dengan opsi `-dn` untuk keseimbangan denoise),
[SeedVR2](https://github.com/ByteDance-Seed/SeedVR) (prototype, Apache-2.0,
punya keterbatasan pada motion besar/oversharpen).

### Pipeline awal yang disarankan (CPU)

1. `ffprobe`: validasi kontainer, codec, resolusi, fps, durasi, jumlah audio,
   rotasi, HDR/10-bit. Tolak file tak didukung atau di atas batas.
2. Decode ke SDR 8-bit `yuv420p`, fps konstan 30 (atau pertahankan fps sumber
   ≤30), perbaiki orientasi.
3. Susun ke kanvas **9:16 1080×1920** (crop/pad sesuai keputusan produk; untuk
   non-9:16 jangan potong konten penting secara default).
4. Denoise/deblock ringan (mulai `hqdn3d`, atau VapourSynth BM3D/SCUNet bila
   tersedia), deband bila perlu.
5. Upscale hanya bila perlu ke 1080×1920, Lanczos; `unsharp` sangat ringan.
6. Encode H.264 Main, `-bf 0`, `yuv420p`, AAC-LC, `-movflags +faststart`.
7. Verifikasi output dengan `ffprobe` + cek ukuran; baru kirim.

Contoh titik awal (video portrait; **harus diuji**, bukan angka final):

```bash
# Budget 16 MB untuk 60 detik ≈ 2,13 Mbps total → video ~1,8 Mbps + audio 128 kbps.
# Pass 1 dan pass 2 memakai filter yang sama.
ffmpeg -y -i input.mp4 \
  -vf "hqdn3d=3:2:5:3,scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920,unsharp=5:5:0.45:5:5:0" \
  -r 30 -fps_mode cfr -c:v libx264 -preset slow -profile:v main -level 4.0 \
  -pix_fmt yuv420p -bf 0 -b:v 1800k -maxrate 2000k -bufsize 3600k \
  -pass 1 -passlogfile /tmp/clearclip-pass -an -f null /dev/null

ffmpeg -y -i input.mp4 \
  -vf "hqdn3d=3:2:5:3,scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920,unsharp=5:5:0.45:5:5:0" \
  -r 30 -fps_mode cfr -c:v libx264 -preset slow -profile:v main -level 4.0 \
  -pix_fmt yuv420p -bf 0 -b:v 1800k -maxrate 2000k -bufsize 3600k \
  -pass 2 -passlogfile /tmp/clearclip-pass \
  -c:a aac -b:a 128k -ac 2 -ar 48000 -map_metadata -1 \
  -movflags +faststart -shortest output_reply.mp4
```

**Matematika ukuran:** 16 MB = 128 Mb. Untuk 60 detik, total bitrate harus
≤ ±2,13 Mbps (termasuk audio dan overhead). Untuk 30 detik bisa ±4 Mbps. Jadi
makin panjang video, makin rendah bitrate yang muat sebagai video message
Cloud API. Alternatif: kirim video lebih pendek atau kirim link unduhan untuk
master ber-bitrate lebih tinggi.

### Dua output yang disarankan

1. **`reply.mp4`** — memenuhi syarat video message: ≤16 MB, ≤60 detik, H.264
   Main/no B-frame, AAC-LC, faststart, 1080×1920. Dikirim lewat Cloud API agar
   bisa diputar langsung di chat.
2. **`master.mp4`** — kualitas lebih tinggi (mis. 1080p30 4–8 Mbps; 60 detik
   sekitar 30–60 MB) untuk diunduh lewat **link bertanda tangan yang
   kedaluwarsa** di domain kita. Ini menjaga file asli hasil proses tidak
   dikompresi lagi oleh pengiriman chat. Jangan andalkan MP4 sebagai dokumen
   Cloud API sebelum diuji karena tidak tercantum di tipe dokumen resmi.

Jika hanya butuh satu file, kirim `reply.mp4` sebagai video message; pengguna
menyimpannya lalu memposting ke Status. Untuk “hasil terbaik”, sediakan juga
link master.

## 3. Mengapa hasil Status tetap bisa turun

- WhatsApp melakukan re-encode pada media yang diunggah ke Status. Resolusi,
  bitrate, dan kualitas akhir ditentukan oleh encoder WhatsApp, bukan oleh kita.
- **Inbound juga bisa terkompresi.** Video yang dikirim sebagai pesan video biasa
  berpotensi sudah ditranskode sebelum webhook kita menerimanya. Kirim sebagai
  dokumen (jika API mengizinkan dan sudah diuji) atau sediakan jalur upload web
  untuk file asli bila kualitas sumber ingin dijaga. Ini perlu diukur (lihat
  benchmark).
- Bitrate sumber yang terlalu tinggi tidak menjamin output Status lebih bagus;
  encoder WhatsApp tetap menurunkan kualitas ke targetnya. Terlalu tinggi juga
  memperbesar risiko artifacts/halo bila di-upscale berlebihan.
- Jangan pakai HEVC/H.265, 10-bit/HDR, 60 fps, atau VFR untuk output akhir;
  semuanya menambah risiko transcode/kompatibilitas.

## 4. Arsitektur bot yang disarankan

```
Pengguna WA
   │  (kirim video / dokumen)
   ▼
Meta WhatsApp Cloud API
   │  webhook HTTPS (messages)
   ▼
Next.js di Vercel — /api/whatsapp/webhook
   ├─ verifikasi signature + balas 200 cepat
   ├─ idempoten berdasarkan wa message id
   ├─ simpan VideoJob ke PostgreSQL
   └─ kirim read receipt/typing indicator + ack (opsional)
          │
          ▼
      Antrean job (tabel PostgreSQL / Redis / QStash)
          │
          ▼
Worker 24 jam (VPS berbasis Docker; FFmpeg CPU, opsional GPU)
   ├─ unduh media dari Meta (URL 5 menit; ID 7 hari)
   ├─ validasi ffprobe, simpan input ke object storage privat
   ├─ restorasi + encode reply/master
   ├─ upload reply ke Meta → kirim video message dalam jendela 24 jam
   ├─ (opsional) kirim link master bertanda tangan
   └─ hapus media Meta + bersihkan file sesuai retensi
```

Mengapa worker terpisah dari Vercel: pemrosesan FFmpeg/AI bisa puluhan detik
sampai menit dan tidak cocok dengan batas waktu serverless; webhook harus
cepat karena Meta menunggu dan akan retry. Worker bisa berupa VPS CPU/GPU yang
memang menyala 24 jam (atau serverless GPU seperti Modal/RunPod/Replicate).
Cloud API sendiri tidak membutuhkan ponsel atau sesi WhatsApp Web di server.

### Kontrak data (tambahan dari PRD)

- **VideoJob**: `id`, `wa_message_id` (unik, idempotensi), `wa_user_id`/`bsuid`,
  `profile` (standar), `status` (`queued`, `processing`, `completed`, `failed`),
  `input_media_id`, `input_mime`, `input_size`, `duration_seconds`,
  `output_media_id`, `master_object_key`, `error_code`, `created_at`,
  `completed_at`, `attempts`.
- **WhatsAppSession**: identitas stabil (`bsuid` dan/atau `wa_id`), waktu
  aktivitas terakhir, kuota/rate limit. Jangan mengandalkan nomor telepon saja
  karena webhook bisa menghilangkannya saat pengguna memakai username.
- Simpan token akses, app secret, verify token, dan kredensial storage hanya di
  environment variable. Jangan pernah mengirim secret ke klien/log.

### Keamanan & keandalan

- Verifikasi `X-Hub-Signature-256`; jangan percaya payload webhook mentah.
- Idempotensi per `message.id`; Meta bisa mengirim event duplikat/terlambat.
- Unduh media hanya dari URL/ID Meta dengan access token; validasi MIME,
  ekstensi, ukuran, durasi, dan hasil decode. Jangan biarkan URL pengguna
  memicu request bebas (SSRF).
- Jalankan FFmpeg di worker dengan batas CPU/RAM/waktu, tanpa shell dari input.
- Rate limit per pengguna WhatsApp dan kuota harian; tolak file di atas batas
  sebelum mengunduh/menghabiskan GPU.
- Retensi: default hapus input/output setelah selesai + masa tenggang (mis.
  24 jam); hapus media Meta via API; jangan mencatat isi video/telepon di log.
- Pengguna memulai percakapan lebih dulu; tetap sediakan kebijakan privasi dan
  mekanisme berhenti.

### Alur pengiriman hasil

1. Balas cepat saat video masuk: “Video diterima. Sedang diproses (maks. 60
   detik).” — ini pesan layanan pertama.
2. Setelah selesai, kirim **satu** video message ≤16 MB dengan caption:
   “Hasil siap. Simpan video ini, lalu posting ke Status. File kualitas penuh:
   [link]”. Caption max 1.024 karakter dan dihitung satu pesan.
3. Jika link master ingin dipisah, kirim pesan teks kedua; ingat biaya pesan
   layanan dan kuota gratis 1.000 pesan/bulan/nomor.
4. Di luar jendela 24 jam (mis. proses tertunda lama), gunakan template utility
   yang sudah disetujui; jaga proses selesai jauh di bawah 24 jam.

## 5. Rencana benchmark sebelum mengklaim “HD”

1. **Ukur inbound:** bandingkan file asli vs file yang diunduh bot untuk (a) kirim
   sebagai video biasa dan (b) sebagai dokumen (jika diterima). Catat
   resolusi, bitrate, fps, ukuran, dan apakah transcode terjadi.
2. **Test set:** 4–6 klip nyata (selfie/talking head, gerakan cepat, low-light,
   video teks, 480p, 720p, 1080p; 15/30/60 detik).
3. **Varian encode:** baseline tanpa perubahan; FFmpeg klasik 720p vs 1080p
   pada 2/4/6/8 Mbps; AI SR 2× bila ada GPU. Simpan sebagai beberapa profil.
4. **Posting Status** dari Android dan iOS (versi app berbeda), lalu nilai:
   - metrik file Status yang ditangkap (resolusi/bitrate/fps jika bisa diambil),
   - penilaian visual 1–5: ketajaman wajah/teks, artefak, flicker, warna,
   - bandingkan dengan baseline tanpa enhancement.
5. Tetapkan profil default berdasarkan bukti, bukan klaim. Ulangi saat WhatsApp
   update. Perbarui angka bitrate di dokumen ini setelah ada data.

## 6. Keputusan yang perlu dikonfirmasi sebelum implementasi

1. **Jenis nomor/akses:** apakah siap memakai **Cloud API resmi** dengan nomor
   khusus (atau menghapus akun WhatsApp pada nomor yang ada), atau memakai
   nomor WhatsApp Business app lewat partner **coexistence**? Apakah nomor yang
   sekarang “di server 24 jam” adalah sesi tidak resmi (risiko ban)?
2. **Kanal upload:** murni WhatsApp, atau **hybrid** (upload file asli di web
   untuk kualitas maksimal, WhatsApp untuk notifikasi/pengiriman hasil)?
3. **Kualitas vs biaya:** mulai dengan **FFmpeg CPU** (cepat/murah) dulu, atau
   langsung AI GPU (Real-ESRGAN dan mungkin SeedVR2 untuk tier premium)?
4. **Spesifikasi server 24 jam** yang tersedia (OS, CPU/RAM, GPU, Docker) untuk
   worker, dan apakah Vercel tetap dipakai untuk webhook + landing.
5. **Batas durasi (sudah diputuskan):** 90 detik per bagian mengikuti batas
   Status langsung dari aplikasi. Video 90–180 detik dipecah menjadi dua bagian
   setelah pengguna memberi persetujuan; di atas 180 detik ditolak.

Setelah keputusan di atas jelas, dokumen PRD/feature-map/architecture perlu
diperbarui untuk mengganti alur upload web dengan alur WhatsApp ini (F1–F3),
termasuk provider pemrosesan dan penyimpanan.
