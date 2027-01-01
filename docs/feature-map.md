# Flow Aplikasi: mau bikin apps yang bisa membuat video status whatsapp…

## Diagram Alur Pengguna (Mermaid)

```mermaid
flowchart TD
  %% Nodes
  s(["Buka aplikasi"]):::terminal
  p1["Pilih video galeri"]
  p2["Proses AI jernih"]
  d1{"Hasil sesuai?"}:::decision
  p3["Ulang proses"]
  e1(["Simpan video"]):::terminal

  %% Edges / Relations
  s --> p1
  p1 --> p2
  p2 --> d1
  d1 -->|Ya| e1
  d1 -->|Tidak| p3
  p3 --> p2

  %% Visual Styling
  classDef terminal fill:#2a706b,stroke:#1f5550,color:#ffffff,stroke-width:2px;
  classDef decision fill:#fdecea,stroke:#e0605c,color:#1f2421,stroke-width:2px;
```

## Langkah Alur
1. Buka aplikasi (Mulai)
2. Pilih video galeri (Langkah)
3. Proses AI jernih (Langkah)
4. Hasil sesuai? (Keputusan)
5. Ulang proses (Langkah)
6. Simpan video (Selesai)
