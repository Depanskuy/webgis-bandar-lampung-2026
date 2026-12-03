# WebGIS Dinamis — Kecelakaan Lalu Lintas Kota Bandar Lampung 2026

Aplikasi WebGIS berbasis **HTML, CSS, JavaScript vanilla, Leaflet 1.9.4, PHP 8+, dan MySQL 8**.
Peta publik membaca data melalui API PHP. Dashboard operator menyediakan login, pemilihan
titik di peta, tambah/edit/hapus kejadian, dan ekspor GeoJSON.

## Mode Operasi

| Mode | Kebutuhan | Baca data | Tulis data |
| :--- | :--- | :--- | :--- |
| PHP + MySQL | PHP, `pdo_mysql`, MySQL | `api/geojson.php` dari MySQL | Dashboard -> MySQL + mirror GeoJSON |
| PHP + GeoJSON | PHP, MySQL mati | `api/geojson.php` fallback ke GeoJSON | Ditolak secara default |
| Statis | Tanpa PHP | GeoJSON / fallback `.js` | Tidak tersedia |

- **MySQL adalah sumber utama saat runtime.** Setiap tambah/edit/hapus menulis ke MySQL,
  lalu menyinkronkan GeoJSON dan fallback `.js` sebagai mirror.
- Jika MySQL mati, peta publik tetap dapat membaca GeoJSON. Operasi tulis ditolak sampai
  MySQL aktif (`WEBGIS_REQUIRE_MYSQL_FOR_WRITE=1`, default).
- Tidak ada auto-refresh. Pengguna menekan tombol **Muat Ulang Data** pada peta publik.

## Kebutuhan

- PHP 8.0 atau lebih baru dengan ekstensi `pdo_mysql`.
- MySQL 8.0 / MariaDB yang kompatibel.
- Python 3 hanya diperlukan untuk regenerasi data dari QGIS/CSV.
- Koneksi internet untuk CDN Leaflet, basemap, dan pustaka peta.

## Menjalankan Cepat dengan PHP

Dari folder `06_webgis`:

```powershell
cd "C:\Users\ACER\Downloads\project_qgis_bandar_lampung_2026\06_webgis"
php -S localhost:8000
```

Buka:

```text
http://localhost:8000/
http://localhost:8000/dashboard.html
```

Alternatif dari root proyek:

```powershell
cd "C:\Users\ACER\Downloads\project_qgis_bandar_lampung_2026"
php -S localhost:8000
```

Lalu buka `http://localhost:8000/06_webgis/`.

Mode statis tanpa PHP (hanya baca, tanpa dashboard CRUD):

```powershell
cd "C:\Users\ACER\Downloads\project_qgis_bandar_lampung_2026"
python -m http.server 8000
```

Buka `http://localhost:8000/06_webgis/`. Peta memakai fallback GeoJSON/JavaScript.

## Setup MySQL

1. Impor schema:

   ```powershell
   mysql -u root -p < "C:\Users\ACER\Downloads\project_qgis_bandar_lampung_2026\02_database\schema_webgis.sql"
   ```

   Schema membuat database `db_webgis_balam` dan tabel `kecelakaan_lalin`.

2. Sesuaikan koneksi. Default di `api/config.php`:

   ```text
   DB_HOST=127.0.0.1
   DB_NAME=db_webgis_balam
   DB_USER=root
   DB_PASS=(kosong)
   ```

   Override tanpa mengubah file:

   ```powershell
   $env:WEBGIS_DB_HOST="127.0.0.1"
   $env:WEBGIS_DB_NAME="db_webgis_balam"
   $env:WEBGIS_DB_USER="root"
   $env:WEBGIS_DB_PASS="password-anda"
   $env:WEBGIS_ADMIN_USER="admin"
   $env:WEBGIS_ADMIN_PASS="ganti-password-ini"
   ```

3. Isi MySQL dari GeoJSON. Dari folder `06_webgis`:

   ```powershell
   php api/seed_mysql.php
   ```

   Script melakukan upsert berdasarkan `id_kasus`. Script **tidak menghapus** baris MySQL
   yang tidak ada di GeoJSON. Untuk menghapus data, gunakan dashboard atau SQL.

4. Buka dashboard dan login. Default:

   ```text
   Username: admin
   Password: balam2026
   ```

   Segera ganti password lewat `WEBGIS_ADMIN_PASS` sebelum dipakai di jaringan publik.

## Peta Publik

- `index.html` memuat `assets/js/app.js`.
- Urutan sumber data: `api/geojson.php` -> GeoJSON statis -> fallback JavaScript.
- Badge status:
  - `MYSQL LIVE`: data dibaca dari MySQL.
  - `GEOJSON FILE`: MySQL tidak tersedia; API membaca berkas GeoJSON.
  - `STATIC FALLBACK`: API dan GeoJSON gagal; memakai data JavaScript lokal.
- Tombol **Muat Ulang Data** mengambil data terbaru tanpa memuat ulang halaman.
- Filter kecamatan, keparahan, jenis, dan pencarian dipertahankan saat refresh jika masih valid.
- Tombol **Laporkan** membuka kanal pelaporan warga via WhatsApp/Instagram/email admin.

## Pelaporan Warga via Media Sosial

Pelapor tidak menulis langsung ke MySQL atau peta. Alurnya:

1. Pelapor menekan **Laporkan** di peta publik.
2. Pelapor memilih WhatsApp, Instagram, atau email admin.
3. Pelapor mengirim foto lokasi, waktu, kronologi, dan link Google Maps.
4. Admin memverifikasi laporan dan menambahkan titik secara manual lewat `dashboard.html`.

Kontak admin diatur di `data/kontak_admin.js`:

```js
window.KONTAK_ADMIN = {
  nama: "Admin WebGIS Laka",
  whatsapp: "6282210401526",
  whatsappLabel: "+62 822-1040-1526",
  instagram: "https://ig.me/m/hilmy_sahl26",
  instagramLabel: "@hilmy_sahl26",
  email: "hananhilmy1@gmail.com",
  jam: "08.00-20.00 WIB"
};
```

Catatan:

- Foto tidak di-upload ke server; foto dikirim melalui aplikasi chat/email.
- Tombol **Salin Format Laporan** menyalin template agar pelapor tinggal mengisi.
- Tombol **Gunakan Lokasi Saya** menambahkan link Google Maps ke template.
- Tidak ada endpoint publik baru dan tidak ada data warga yang langsung tampil di peta.

## Dashboard Operator

Buka `dashboard.html`. Fitur:

- Login sesi PHP dengan token CSRF.
- Peta pemilihan koordinat: klik peta, geser marker, atau tombol **Lokasi Saya**.
- Form lengkap: tanggal, waktu, lokasi, kecamatan, kelurahan, ruas jalan, titik patokan,
  jenis, keparahan, korban, kendaraan, kronologi, penyebab, status verifikasi, sumber,
  sosmed, dan akurasi lokasi.
- Tabel pencarian, edit, dan hapus titik.
- Ekspor seluruh titik ke GeoJSON.
- Tanpa PHP, dashboard masuk mode preview lokal dan menyimpan ke `localStorage`
  (bukan MySQL/GeoJSON). Gunakan hanya untuk uji tampilan.

## API

| Endpoint | Metode | Akses | Fungsi |
| :--- | :--- | :--- | :--- |
| `api/geojson.php` | GET | Publik | FeatureCollection dari MySQL atau GeoJSON |
| `api/auth.php` | GET | Publik | Status login, CSRF token, status MySQL |
| `api/auth.php` | POST | Publik | Login (`action=login`) / logout (`action=logout`) |
| `api/save.php` | POST | Admin + CSRF | Tambah (`mode=create`) / edit (`mode=update`) |
| `api/delete.php` | POST | Admin + CSRF | Hapus berdasarkan `id_kasus` |
| `api/seed_mysql.php` | CLI / POST | Admin + CSRF | Upsert GeoJSON -> MySQL |

Endpoint tulis memerlukan header `X-CSRF-Token` yang diperoleh dari `api/auth.php`.
`api/geojson.php` mengembalikan metadata `source_engine`, `generated_at`, dan `count`.

## Skema Properti

Properti utama:

```text
id_kasus, id_kejadian, tanggal, waktu, lokasi_jalan, kecamatan, kelurahan,
ruas_jalan, titik_patokan, jenis_laka, jenis_laka_asli, keparahan,
korban_md, korban_luka, meninggal, luka_berat, luka_ringan, kendaraan,
kronologi, penyebab_dominan, sumber_berita, sumber_url, sumber_sosmed,
status_verifikasi, akurasi_lokasi, kategori
```

Field lama QGIS (`id_kejadian`, `ruas_jalan`, `meninggal`, dan seterusnya) tetap dibaca
oleh adapter `app.js`. Data kategori `kerja` tidak dihitung pada statistik lalu lintas.

## Alur Data dan Regenerasi

Sumber awal tetap proyek QGIS/CSV. Alur yang disarankan:

1. Ubah data di `03_sumber_web/kecelakaan_bandar_lampung_2026.csv` atau ekspor dari QGIS.
2. Jalankan:

   ```powershell
   python tools/export_web_geojson.py
   ```

   Script menulis ulang GeoJSON dan fallback `.js` di `06_webgis/data/`.
3. Sinkronkan GeoJSON hasil ekspor ke MySQL:

   ```powershell
   cd 06_webgis
   php api/seed_mysql.php
   ```

4. Muat ulang peta publik atau tekan **Muat Ulang Data**.

Catatan penting:

- Ekspor QGIS menimpa mirror GeoJSON. Baris yang hanya ada di MySQL tetap ada dan tetap
  tampil di peta publik karena API membaca MySQL.
- `seed_mysql.php` hanya upsert; tidak menghapus baris MySQL yang hilang dari file.
- Untuk menjaga mirror GeoJSON tetap lengkap, gunakan **Unduh GeoJSON** di dashboard
  sebelum mengganti data dari QGIS.
- Jangan mengedit `data/kecelakaan_bandar_lampung_2026_web.js` secara manual; file itu
  ditulis ulang oleh API/ekspor. Kecuali `data/kontak_admin.js`, file itu memang diatur manual.

## Berkas Utama

```text
06_webgis/
├── index.html                  # peta publik
├── dashboard.html              # dashboard operator
├── api/
│   ├── config.php              # PDO, session, CSRF, helper GeoJSON
│   ├── auth.php                # login/logout
│   ├── geojson.php             # baca MySQL/GeoJSON
│   ├── save.php                # tambah/edit
│   ├── delete.php              # hapus
│   └── seed_mysql.php          # sinkron GeoJSON -> MySQL
├── assets/css/style.css        # gaya peta publik
├── assets/css/dashboard.css    # gaya dashboard
├── assets/js/app.js            # logika peta publik
├── assets/js/dashboard.js      # logika dashboard
└── data/                       # GeoJSON, fallback JS, layer pendukung
    └── kontak_admin.js         # kontak WhatsApp/Instagram/email admin
```

## Keamanan

- Ganti `WEBGIS_ADMIN_PASS` dan kredensial MySQL sebelum publikasi.
- Jangan menaruh kredensial produksi di repositori publik.
- Gunakan HTTPS dan batasi akses `dashboard.html`/`api/` di server produksi.
- Backup MySQL dan folder `06_webgis/data/` secara berkala.
- Endpoint tulis memakai sesi + CSRF, tetapi bukan pengganti kontrol akses server.

## Catatan dan Disclaimer

- Data dihimpun dari pemberitaan media lokal dan media sosial, bukan BAP resmi
  Satlantas Polresta Bandar Lampung.
- Koordinat titik merupakan estimasi (±50–150 m); kecamatan/kelurahan mengikuti sumber berita.
- Kecelakaan kerja forklift disimpan terpisah dan tidak dihitung sebagai kecelakaan
  lalu lintas.
- Verifikasi lapangan diperlukan sebelum publikasi resmi.
