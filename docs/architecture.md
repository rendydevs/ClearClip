# Panduan Arsitektur & Aturan Teknis: mau bikin apps yang bisa membuat video status whatsapp…

## Pilihan Teknologi (Tech Stack)
- **Fullstack Framework**: Next.js 15 (App Router)
- **Database**: PostgreSQL
- **Deploy**: Vercel
- **Pola Arsitektur**: fullstack

## Keputusan Spesifikasi & Pertanyaan Terjawab
- **Siapa target utama pengguna aplikasi ini?**: Pengguna umum
- **Apa aksi utama di versi pertama?**: Upload & proses (dipilih AI)
- **Sumber video untuk diproses dari mana?**: Galeri HP

## Konvensi Rekayasa Perangkat Lunak
1. **Keterbacaan**: Utamakan kode yang jelas dan memiliki kepemilikan layer yang tegas.
2. **Keamanan Boundary**: Validasi semua input pengguna di API boundary (server-side).
3. **Konsistensi Gaya**: Ikuti pola penamaan file dan struktur folder yang sudah ada di codebase.
