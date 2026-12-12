# 25. Koreksi LJK by Ilyas - Panduan Pemasangan sebagai Aplikasi

Folder ini berisi aplikasi yang bisa dipasang di HP, tablet, iPhone/iPad, dan PC/laptop (PWA), bekerja tanpa internet.

## Isi folder
- `index.html`, `sw.js`, `manifest.webmanifest`, ikon (`icon-*.png`, `apple-touch-icon.png`), dan folder `lib/` (pustaka PDF/Word/Excel). Unggah **semuanya** dengan susunan folder yang sama.
- `LJK-offline.html`: versi satu berkas untuk PC/laptop tanpa hosting (lihat bagian bawah).

## A. Menaruh di hosting HTTPS (sekali saja, oleh admin/operator)
Aplikasi hanya bisa dipasang dari alamat **https://**. Pilih salah satu:

**GitHub Pages (gratis)**
1. Buat akun GitHub, lalu repository baru (mis. `koreksi-ljk`), set Public.
2. Unggah seluruh isi folder ini ke repository (Add file > Upload files).
3. Settings > Pages > Source: pilih branch `main`, folder `/ (root)`, Save.
4. Tunggu 1-2 menit. Alamatnya: `https://NAMAANDA.github.io/koreksi-ljk/`.

**Netlify / Cloudflare Pages (gratis)**
1. Buka netlify.com (Add new site > Deploy manually) atau pages.cloudflare.com.
2. Seret folder ini ke halaman tersebut. Alamat https langsung tersedia.

**Server sekolah/domain sendiri**: salin folder ke hosting yang memakai HTTPS.

## B. Memasang di perangkat
- **Android (Chrome):** buka alamat > menu titik tiga > *Pasang aplikasi* (atau tombol *Pasang aplikasi* di menu Atur).
- **iPhone/iPad (Safari):** buka alamat di Safari > ikon Bagikan > *Tambahkan ke Layar Utama*. (Harus Safari.)
- **Windows/Mac/Chromebook (Chrome/Edge):** ikon pasang di ujung kanan kolom alamat, atau menu > *Instal 25. Koreksi LJK by Ilyas*.
- Setelah terpasang: ikon muncul di layar utama/menu Start, aplikasi terbuka sendiri tanpa kolom alamat. Tekan lama ikon untuk pintasan *Entri manual* dan *Hasil*.
- Buka sekali dengan internet sampai muncul halaman penuh; sesudah itu bisa dipakai tanpa internet.

## C. Memperbarui aplikasi
1. Ganti berkas di hosting dengan versi baru.
2. Naikkan nomor `VERSI` di `sw.js` (mis. `ljk-v3` menjadi `ljk-v4`).
3. Di perangkat: buka aplikasi dengan internet, lalu tutup dan buka lagi. Data guru tidak terhapus.

## D. Versi satu berkas untuk PC/laptop (tanpa hosting)
Simpan `LJK-offline.html` di komputer, buka dengan Chrome atau Edge. Semua pustaka sudah tertanam. Tidak bisa dipasang sebagai aplikasi dan tidak bisa dipakai di iPhone/iPad. Data tersimpan di browser komputer itu, jadi unduh **Cadangan** secara rutin.

## Catatan penting
- Data tersimpan di perangkat masing-masing. Pindahkan antarperangkat lewat menu **Cadangan**, atau hubungkan ke Google Sheets (Atur > Google Sheets) bila paket Apps Script dipasang.
- Jangan mengubah nama folder `lib`, atau nama berkas ikon, karena `sw.js` menyimpan berkas dengan nama itu.
- Menghapus data situs/browser di perangkat menghapus data aplikasi. Cadangkan dulu.
