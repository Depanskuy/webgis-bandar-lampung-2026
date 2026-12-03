# Proyek QGIS Dinamis — Kecelakaan Lalu Lintas Kota Bandar Lampung 2026

Paket proyek siap pakai yang dibangun dari panduan:
`C:\Users\ACER\Downloads\panduan_proyek_qgis_dinamis_kecelakaan_lalu_lintas_kota_bandar_lampung_2026.md`

## Status

| Komponen | Status |
| :--- | :--- |
| Dataset kecelakaan 2026 (10 record) | Selesai (data sekunder media) |
| Dataset konten viral sosmed (3 record) | Selesai |
| GeoJSON hasil konversi | Selesai (10 + 3 titik) |
| Batas kecamatan Kota Bandar Lampung | Selesai (20 kecamatan, 21 poligon) |
| Proyek QGIS `peta_kecelakaan_bandar_lampung_2026.qgz` | Selesai (layer, simbologi, temporal) |
| QML style | Selesai |
| WebGIS interaktif `06_webgis/` | Selesai (14 titik; Leaflet, marker cluster, heatmap, filter) |
| WebGIS dinamis PHP + MySQL | Selesai (API, login, CRUD, fallback GeoJSON) |
| Layout 3 peta + heatmap + modeler | Belum (panduan tersedia) |

> **Disclaimer:** Data berasal dari pemberitaan/media sosial, bukan BAP resmi Satlantas Polresta Bandar Lampung. Angka korban bersifat minimum dan koordinat estimasi (±50–150 m). Verifikasi sebelum publikasi resmi.

## Struktur

```
project_qgis_bandar_lampung_2026/
├── 01_raw_lokal/
│   └── batas_kecamatan_balam.geojson   <- 20 kecamatan Kota Bandar Lampung
├── 02_database/
│   └── schema_webgis.sql    # schema MySQL WebGIS dinamis
├── 03_sumber_web/
│   ├── kecelakaan_bandar_lampung_2026.csv
│   ├── kecelakaan_bandar_lampung_2026.geojson   <- dibuat otomatis
│   ├── konten_viral_2026.csv
│   ├── konten_viral_2026.geojson                <- dibuat otomatis
│   └── DATA_DICTIONARY.md
├── 03_models/               # (kosong) model3 Graphical Modeler
├── 04_qgis_project/
│   ├── peta_kecelakaan_bandar_lampung_2026.qgz  <- proyek utama
│   ├── build_project.py
│   └── styles/
│       ├── titik_kecelakaan_2026.qml
│       ├── batas_kecamatan_balam.qml
│       └── konten_viral_2026.qml
├── 05_exports/              # (kosong) PNG/PDF/animation
├── 06_webgis/               # WebGIS interaktif Leaflet + PHP/MySQL
│   ├── index.html
│   ├── dashboard.html       # dashboard operator
│   ├── api/                 # auth, geojson, save, delete, seed
│   ├── assets/css/
│   ├── assets/js/
│   ├── data/                # GeoJSON + fallback JS untuk web
│   └── README.md
├── tools/
│   ├── extract_kecamatan_balam.py
│   ├── convert_csv_to_geojson.py
│   ├── export_web_geojson.py
│   └── validate_data.py
└── README.md
```

## Cara Pakai Cepat

1. Buka proyek:
   ```powershell
   & "C:\Program Files\QGIS 3.44.13\bin\qgis-ltr.bat" "C:\Users\ACER\Downloads\project_qgis_bandar_lampung_2026\04_qgis_project\peta_kecelakaan_bandar_lampung_2026.qgz"
   ```
2. Di QGIS, buka **Temporal Controller** (ikon jam) → mode *Animated* → step **1 bulan** → rentang 2026.
3. Klik titik untuk melihat atribut; layer `titik_kecelakaan_2026` sudah memakai simbologi kategori dan label.

## WebGIS Interaktif dan Dinamis

WebGIS tersedia di folder `06_webgis/` dan memakai data turunan dari proyek QGIS ini.
Data awal berisi 14 titik: 8 meninggal dan 5 luka-luka, ditambah layer pendukung.

Mode dinamis memakai **PHP 8 + MySQL 8**:

```powershell
# 1) Impor schema MySQL (sekali saja)
mysql -u root -p < "C:\Users\ACER\Downloads\project_qgis_bandar_lampung_2026\02_database\schema_webgis.sql"

# 2) Isi MySQL dari GeoJSON
cd "C:\Users\ACER\Downloads\project_qgis_bandar_lampung_2026\06_webgis"
php api/seed_mysql.php

# 3) Jalankan server PHP
php -S localhost:8000
```

Buka:

- Peta publik: `http://localhost:8000/`
- Dashboard operator: `http://localhost:8000/dashboard.html`
- Login default: `admin` / `balam2026` (segera ganti lewat `WEBGIS_ADMIN_PASS`)

Fitur utama: basemap OSM/terang/gelap, marker cluster, heatmap blackspot, filter
kecamatan/keparahan/jenis, pencarian kronologi, statistik dinamis, popup detail, layer
batas kecamatan, layer konten viral, tombol **Muat Ulang Data**, tombol **Laporkan**
via WhatsApp/Instagram/email admin, dan dashboard CRUD.
Jika MySQL mati, peta publik tetap membaca GeoJSON; operasi tulis ditolak sampai MySQL
aktif. Tanpa PHP, aplikasi tetap dapat dibuka sebagai WebGIS statis dengan fallback `.js`.
Kontak admin diatur di `06_webgis/data/kontak_admin.js`.

Regenerasi data web setelah mengubah CSV/GeoJSON QGIS:

```powershell
python tools/export_web_geojson.py
cd 06_webgis
php api/seed_mysql.php
```

Petunjuk lengkap mode PHP/MySQL, API, keamanan, dan alur data ada di
`06_webgis/README.md`. Schema database ada di `02_database/README.md`.

## Regenerasi Data & Proyek

Jalankan dari PowerShell:

```powershell
$base = "C:\Users\ACER\Downloads\project_qgis_bandar_lampung_2026"

# 1) Ekstrak batas kecamatan dari shapefile BIG (sudah ada di Downloads)
& "C:\Program Files\QGIS 3.44.13\bin\python-qgis-ltr.bat" "$base\tools\extract_kecamatan_balam.py"

# 2) CSV -> GeoJSON
python "$base\tools\convert_csv_to_geojson.py"

# 3) Validasi (kolom, bbox, tanggal, duplikat)
python "$base\tools\validate_data.py"

# 4) Bangun ulang proyek .qgz (butuh QGIS)
& "C:\Program Files\QGIS 3.44.13\bin\python-qgis-ltr.bat" "$base\04_qgis_project\build_project.py"
```

## Isi Proyek QGIS

- CRS proyek: `EPSG:32748` (WGS 84 / UTM 48S)
- Rentang temporal: 2026-01-01 s/d 2026-12-31
- Layer (dikelompokkan di panel Layers, atas → bawah):
  1. `03 Konten Viral / Risiko` → `konten_viral_2026` (3 titik; penanda risiko perilaku)
  2. `02 Kejadian Kecelakaan 2026` → `titik_kecelakaan_2026` (10 titik; simbologi per `jenis_laka`; temporal aktif pada `tanggal`)
  3. `01 Batas Administrasi` → `batas_kecamatan_balam` (21 poligon, 20 kecamatan; isi transparan + garis batas + label nama)
  4. `00 Basemap` → `OpenStreetMap` (XYZ basemap)
- Variabel proyek: `tahun_data=2026`, `bulan_aktif=0`

Filter dinamis yang disarankan:

```
"bulan" = @bulan_aktif
"kategori" = 'lalin'
"status_verifikasi" = 'terverifikasi polisi'
```

## Alur Update dari Sosmed

1. Catat kejadian baru di `03_sumber_web/kecelakaan_bandar_lampung_2026.csv` (lihat `DATA_DICTIONARY.md`).
2. Isi `status_verifikasi` = `media`; ubah ke `terverifikasi polisi` setelah konfirmasi.
3. Jalankan ulang `convert_csv_to_geojson.py` lalu `validate_data.py`.
4. Di QGIS klik kanan layer → **Refresh** (atau buka ulang `.qgz`).
5. Untuk WebGIS dinamis, jalankan `python tools/export_web_geojson.py`, lalu
   `php 06_webgis/api/seed_mysql.php` dari root proyek. Setelah itu tekan
   **Muat Ulang Data** di peta publik.

## Langkah Lanjutan (sesuai panduan)

1. Unduh layer pendukung ke `01_raw_lokal/`:
   - Batas 20 kecamatan (Ina-Geoportal BIG)
   - Jaringan jalan (OSM/BPJN)
   - RS & Puskesmas
   - JPL rawan
2. Buat GeoPackage di `02_database/bandar_lampung_2026.gpkg`.
3. Bangun model di `03_models/update_analisis_balam_2026.model3` (rekap kecamatan, heatmap, jarak faskes, buffer).
4. Buat 3 print layout (Sebaran, Hotspot, Jangkauan Faskes) dan ekspor ke `05_exports/`.
5. Publikasi: `qgis2web` (web statis) atau QGIS Server + Lizmap (temporal penuh).

## Sumber Data

IDN Times Lampung, Viva Lampung, Tribun, 20Detik, Tribratanews Polda Lampung/Polresta Bandar Lampung, Liputan6, RRI, Tapismedia, Lampung Geh. Detail per baris ada di kolom `sumber_berita`.
