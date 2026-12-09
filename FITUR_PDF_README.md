# Fitur Unduh PDF - ArrowScore

## Ringkasan Perubahan

Fitur baru telah ditambahkan untuk mengunduh data cadangan dalam format PDF yang mudah dibaca dan dicetak.

## File yang Diubah

### 1. index.html
- Ditambahkan tombol "Unduh PDF" di halaman Cadangkan Data
- Ditambahkan library jsPDF dan jspdf-autotable dari CDN
- Ditambahkan penjelasan fitur PDF di bagian backup notes

### 2. assets/js/backup.js
- Ditambahkan fungsi `handleDownloadPDF()` yang:
  - Mengambil data dari API backup
  - Membuat dokumen PDF dengan format profesional
  - Menampilkan ringkasan data (jumlah atlet dan sesi)
  - Membuat tabel daftar atlet dengan info lengkap
  - Membuat tabel riwayat sesi latihan
  - Menampilkan detail skor 5 sesi terakhir
  - Menambahkan header, footer, dan nomor halaman

## Fitur PDF

PDF yang dihasilkan berisi:

1. **Header & Ringkasan**
   - Judul "ArrowScore - Data Cadangan"
   - Tanggal ekspor
   - Jumlah atlet dan sesi latihan

2. **Tabel Daftar Atlet**
   - No, Nama, Klub, Jenis Busur, Telepon
   - Format grid dengan warna header biru

3. **Tabel Riwayat Sesi Latihan**
   - No, Atlet, Tanggal, Jarak, Total Skor, Panah Terisi, X Count
   - Format grid dengan data lengkap

4. **Detail Skor (5 Sesi Terakhir)**
   - Informasi sesi (atlet, tanggal, jarak, pelatih)
   - Tabel skor per rambahan (12 rambahan x 6 panah)
   - Total per rambahan
   - Catatan sesi (jika ada)

5. **Footer**
   - Nomor halaman
   - Branding ArrowScore

## Cara Menggunakan

1. Buka halaman "Cadangkan Data" di aplikasi
2. Klik tombol "Unduh PDF"
3. Tunggu proses pembuatan PDF (muncul notifikasi)
4. PDF akan otomatis terunduh dengan nama: `ArrowScore_Backup_YYYY-MM-DD.pdf`

## Catatan Penting

- File PDF **TIDAK DAPAT dipulihkan** kembali ke aplikasi
- File PDF hanya untuk dokumentasi, cetak, atau berbagi
- Untuk backup yang dapat dipulihkan, tetap gunakan File Cadangan (.json)
- PDF dibuat di sisi client (browser) menggunakan JavaScript
- Tidak ada request ke server untuk generate PDF

## Library yang Digunakan

- **jsPDF v2.5.1**: Library untuk membuat dokumen PDF di browser
- **jspdf-autotable v3.8.2**: Plugin untuk membuat tabel dalam PDF

Library dimuat dari CDN Cloudflare.

