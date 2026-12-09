# 🧹 Cleanup Instructions

## Stop Test Server

Jika sudah selesai testing, stop server dengan:

```bash
# Cari process ID server
ps aux | grep "php -S localhost:8080" | grep -v grep

# Kill server (ganti PID dengan ID yang muncul)
kill 7421

# Atau kill semua PHP development server
killall php
```

## File yang Bisa Dihapus Setelah Testing

File-file berikut hanya untuk testing dan bisa dihapus setelah selesai:

```bash
# Opsional: Hapus file test (jika tidak diperlukan)
rm test-pdf.html
rm run-tests.sh
rm server.log

# Simpan dokumentasi (recommended)
# JANGAN HAPUS:
# - README_PDF_FEATURE.md
# - QUICK_START.md
# - FITUR_PDF_README.md
# - TEST_REPORT_FINAL.md
# - test-results.md
```

## File yang WAJIB Dipertahankan

**JANGAN HAPUS file-file ini:**

✅ **index.html** - Aplikasi utama (sudah dimodifikasi)
✅ **assets/js/backup.js** - Logic PDF (sudah dimodifikasi)
✅ **README_PDF_FEATURE.md** - Dokumentasi utama
✅ **QUICK_START.md** - Quick start guide

## Deployment ke Production

Jika ingin deploy ke production server:

1. **Copy file yang dimodifikasi**:
   ```bash
   # Copy ke production
   scp index.html user@server:/path/to/app/
   scp assets/js/backup.js user@server:/path/to/app/assets/js/
   ```

2. **Verifikasi CDN accessible** dari production server:
   - https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js
   - https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js

3. **Test di production**:
   - Login ke aplikasi
   - Buka halaman "Cadangkan Data"
   - Klik "Unduh PDF"
   - Verifikasi PDF terunduh dengan benar

## Rollback (Jika Diperlukan)

Jika terjadi masalah dan ingin rollback:

```bash
# Backup file saat ini
cp index.html index.html.with-pdf
cp assets/js/backup.js assets/js/backup.js.with-pdf

# Restore dari git (jika menggunakan version control)
git checkout index.html assets/js/backup.js

# Atau restore dari backup manual sebelumnya
```

## Support

Jika ada masalah:

1. Cek console browser (F12) untuk error
2. Jalankan automated test: `./run-tests.sh`
3. Test API: `curl http://localhost:8080/api/backup.php?format=json`
4. Lihat dokumentasi: `README_PDF_FEATURE.md`

---
*Last Updated: 9 Desember 2026*
