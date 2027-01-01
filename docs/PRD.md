# PRD — ClearClip: AI Video Enhancer
> Product Requirements Document (MVP)

## 1. Tujuan & Ringkasan Masalah
Pengguna sering menghadapi video status WhatsApp atau TikTok yang buram, pecah, atau ber-noise akibat kompresi agresif platform sosial media. ClearClip bertujuan menyediakan solusi cepat berbasis AI untuk meningkatkan kejernihan dan resolusi video dari galeri ponsel tanpa memerlukan keahlian editing teknis. Nilai inti MVP adalah kemudahan akses "upload-proses-simpan" dengan hasil visual yang signifikan lebih tajam.

## 2. Target Pengguna
*   **Konten Kreator Sosial Media:** Individu yang rutin membagikan momen di Story/Status dan membutuhkan kualitas visual instan untuk menjaga estetika feed.
*   **Pengguna Umum:** Pemilik smartphone yang ingin menyelamatkan kenangan video lama atau video viral berkualitas rendah agar bisa dibagikan ulang dengan jernih.

## 3. Fitur Utama

### F1. Upload & Validasi Video Lokal
Pengguna dapat memilih file video langsung dari galeri perangkat mobile mereka untuk diproses.
Selesai jika:
- Aplikasi mengakses izin galeri dan menampilkan picker video native.
- Sistem memvalidasi format input (MP4/MOV) dan durasi maksimal (misal: <60 detik).
- Preview thumbnail video terpilih muncul sebelum proses dimulai.

### F2. Proses Enhancement AI Cloud-Based
Video yang diunggah dikirim ke backend Next.js untuk diproses oleh model AI super-resolution/denoising.
Selesai jika:
- Backend menerima file, menyimpannya sementara, dan memicu job processing.
- Status progres (queued, processing, done) ditampilkan real-time kepada pengguna.
- Output video memiliki resolusi lebih tinggi atau noise yang berkurang secara visual dibandingkan input.

### F3. Review Hasil & Simpan ke Galeri
Pengguna dapat membandingkan video asli vs hasil enhancement, lalu menyimpan hasilnya.
Selesai jika:
- Tampilan split-screen atau slider perbandingan tersedia untuk verifikasi kualitas.
- Tombol "Simpan" mengunduh video hasil ke galeri perangkat pengguna.
- Jika hasil tidak memuaskan, pengguna dapat mengulang proses (retry) dengan parameter default yang sama.

## 4. Batasan Scope (In-Scope MVP)
*   Input hanya dari galeri lokal (tidak ada integrasi API TikTok/WhatsApp langsung).
*   Satu mode enhancement standar (auto-adjust brightness/sharpness/noise reduction).
*   Dukungan format output MP4 H.264.
*   Autentikasi guest (tanpa akun wajib) dengan rate limiting IP-based.
*   Deployment frontend/backend via Vercel, database PostgreSQL untuk log aktivitas.

## 5. Apa yang Tidak Dibuat (Non-Goals)
*   Editing manual lanjutan (crop, rotate, filter warna custom).
*   Integrasi langsung untuk posting otomatis ke platform sosial media.
*   Fitur batch processing (memproses banyak video sekaligus).
*   Akun pengguna premium/langganan berbayar pada fase ini.
*   Pengolahan audio (fokus murni pada visual/video track).

## 6. Model Data Konsep
*   **UserSession:** `id` (UUID), `ip_address`, `created_at`, `last_activity`.
*   **VideoJob:** `id` (UUID), `session_id` (FK to UserSession), `input_url` (S3/Vercel Blob), `output_url` (nullable), `status` (enum: pending, processing, completed, failed), `duration_seconds`, `file_size_mb`, `created_at`, `completed_at`.