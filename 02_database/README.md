# 02_database

Folder ini menyimpan schema database WebGIS dinamis dan, bila dibuat, GeoPackage hasil analisis.

## Schema WebGIS Dinamis

- `schema_webgis.sql`
  - Membuat database `db_webgis_balam`.
  - Membuat tabel `kecelakaan_lalin`.
  - Kolom utama: `id_kasus`, `tanggal`, `lokasi_jalan`, `kecamatan`, `keparahan`,
    `korban_md`, `luka_berat`, `luka_ringan`, `jenis_laka`, `status_verifikasi`,
    `latitude`, `longitude`, dan field pendukung lain.
  - `id_kasus` unik dan dipakai sebagai kunci sinkronisasi GeoJSON <-> MySQL.

Impor schema:

```powershell
mysql -u root -p < "C:\Users\ACER\Downloads\project_qgis_bandar_lampung_2026\02_database\schema_webgis.sql"
```

Setelah schema diimpor dan konfigurasi database di `06_webgis/api/config.php` benar,
isi tabel dari GeoJSON:

```powershell
cd "C:\Users\ACER\Downloads\project_qgis_bandar_lampung_2026\06_webgis"
php api/seed_mysql.php
```

`seed_mysql.php` melakukan upsert berdasarkan `id_kasus`. Script tidak menghapus baris
yang tidak ada di GeoJSON.

## GeoPackage Analisis (opsional)

Jika analisis QGIS disimpan sebagai GeoPackage, letakkan di sini:

- `bandar_lampung_2026.gpkg`
  - `batas_kecamatan_balam`
  - `jaringan_jalan_balam`
  - `fasilitas_kesehatan_balam`
  - `jpl_rawan_balam`
  - `kecamatan_rekap_kecelakaan_2026`
  - `kecelakaan_jarak_faskes_balam_2026`
- `hotspot_balam_2026.tif` (hasil KDE/heatmap, jika disimpan sebagai raster terpisah)

Semua layer analisis memakai CRS `EPSG:32748`.
