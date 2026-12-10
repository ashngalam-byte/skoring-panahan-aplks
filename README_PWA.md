# ArrowScore: aplikasi HP dan desktop

ArrowScore sekarang bisa dipasang sebagai aplikasi (PWA) dari situs:
https://arrowtargetscore.vercel.app/

Aplikasi punya ikon sendiri, terbuka layar penuh tanpa address bar, dan menyimpan tampilan dasar untuk dipakai saat sinyal lemah. Data latihan tetap memerlukan koneksi internet.

## Pasang di HP Android

1. Buka https://arrowtargetscore.vercel.app/ di Chrome.
2. Buka menu tiga titik, lalu pilih **Instal aplikasi** atau **Tambahkan ke Layar Utama**.
3. Atau buka menu samping aplikasi, lalu ketuk **Pasang Aplikasi**.

## Pasang di iPhone / iPad

1. Buka https://arrowtargetscore.vercel.app/ di Safari.
2. Ketuk tombol **Bagikan**.
3. Pilih **Tambahkan ke Layar Utama**, lalu ketuk **Tambah**.

## Pasang di desktop

1. Buka situs di Chrome atau Edge.
2. Klik ikon pasang di address bar, atau buka menu browser dan pilih **Instal ArrowScore**.

## Build desktop

Lihat `electron/README_DESKTOP.md`. Build desktop membutuhkan Node.js.

## Catatan

- Aplikasi memakai backend live di Vercel.
- Service worker hanya menyimpan file tampilan. Permintaan ke `/api/` selalu lewat internet.
- Jika situs pindah alamat, perbarui `start_url` dan `scope` di `manifest.webmanifest`.
