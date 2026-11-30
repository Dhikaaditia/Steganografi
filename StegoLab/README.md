# StegoLab – Text Hiding & Image Analyzer

Aplikasi web steganografi teks pada gambar dengan metode LSB. Murni HTML, CSS,
JavaScript, dan Canvas API. Tanpa backend, database, atau instalasi.

## Cara menjalankan
Ekstrak folder, lalu buka `index.html` di Chrome, Edge, atau Firefox versi terbaru.
Opsional (server lokal): `python -m http.server 8000`, lalu buka http://localhost:8000

## Struktur
    StegoLab/
    ├── index.html      Struktur halaman
    ├── css/style.css   Tampilan
    ├── js/stego.js     Encode/decode LSB
    ├── js/metrics.js   MSE, PSNR, kemiripan, peta perbedaan
    ├── js/app.js       Interaksi antarmuka dan validasi
    └── README.md

## Cara memakai
1. **Encoding**: unggah gambar, tulis teks, klik *Sisipkan Teks*, lalu *Download PNG*.
2. **Decoding**: unggah PNG hasil encoding, klik *Ekstrak Pesan*.
3. **Image Comparison**: unggah gambar asli dan hasil encoding, klik *Analisis Perbedaan*.

## Format data
`"SLAB"` (4 byte) + panjang pesan (4 byte) + CRC-32 (4 byte) + teks UTF-8,
disisipkan pada LSB kanal R, G, B dari piksel buram (alpha 255).
Kapasitas ≈ `floor(piksel_buram × 3 / 8) − 12` byte.

## Rumus
- MSE = Σ(A − B)² / (lebar × tinggi × 3)
- PSNR = 10 × log10(255² / MSE); bernilai ∞ bila MSE = 0
- Kemiripan = piksel identik / total piksel × 100%

## Batasan
- Decoder hanya membaca gambar yang dibuat oleh StegoLab.
- Pesan rusak bila gambar dikompresi ulang (JPG), di-resize, atau diedit.
- Pesan tidak dienkripsi.
- Gambar maksimum 25 megapiksel. Hasil selalu PNG, sehingga ukuran file bisa lebih besar dari JPG asal.
