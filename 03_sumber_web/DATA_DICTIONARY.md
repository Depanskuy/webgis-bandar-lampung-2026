# Data Dictionary

## 1. `kecelakaan_bandar_lampung_2026.csv`

| Kolom | Tipe | Wajib | Keterangan |
| :--- | :--- | :--- | :--- |
| `id_kejadian` | Text | ya | Kode unik, format `KCL-BLM-2026-###` |
| `tanggal` | Date | ya | ISO `YYYY-MM-DD` |
| `bulan` | Integer | ya | 1–12, harus konsisten dengan tanggal |
| `tahun` | Integer | ya | 2026 |
| `kategori` | Text | ya | `lalin` atau `kerja` |
| `kecamatan` | Text | ya | Salah satu dari 20 kecamatan Kota Bandar Lampung |
| `kelurahan` | Text | tidak | Gunakan `-` bila belum diketahui |
| `ruas_jalan` | Text | ya | Nama jalan/ruas |
| `titik_patokan` | Text | tidak | Mal, SPBU, underpass, JPL, dll. |
| `latitude` | Decimal | ya | WGS 84 (EPSG:4326) |
| `longitude` | Decimal | ya | WGS 84 (EPSG:4326) |
| `jenis_laka` | Text | ya | `tunggal`, `beruntun`, `kereta`, `kerja` |
| `kendaraan_terlibat` | Text | tidak | Pisahkan dengan `;` |
| `meninggal` | Integer | ya | Jumlah korban meninggal (0 bila tidak ada) |
| `luka_berat` | Integer | ya | Jumlah luka berat |
| `luka_ringan` | Integer | ya | Jumlah luka ringan |
| `penyebab_dominan` | Text | tidak | Dugaan penyebab |
| `sumber_berita` | Text | ya | URL artikel |
| `sumber_sosmed` | Text | tidak | URL/akun/platform |
| `status_verifikasi` | Text | ya | `media`, `dugaan`, `terverifikasi polisi` |
| `akurasi_lokasi` | Text | ya | `eksak` atau `estimasi patokan` |

**Aturan hitung:** statistik resmi peta hanya `kategori = 'lalin'`. Kecelakaan kerja dipisahkan.

**Virtual field QGIS `total_korban`:**
```sql
coalesce("meninggal",0) + coalesce("luka_berat",0) + coalesce("luka_ringan",0)
```

## 2. `konten_viral_2026.csv`

| Kolom | Tipe | Wajib | Keterangan |
| :--- | :--- | :--- | :--- |
| `id_konten` | Text | ya | `VIR-BLM-2026-###` |
| `tanggal` | Date | ya | ISO `YYYY-MM-DD` |
| `bulan` | Integer | ya | 1–12 |
| `tahun` | Integer | ya | 2026 |
| `kecamatan` | Text | ya | Kecamatan lokasi |
| `ruas_jalan` | Text | ya | Nama jalan |
| `titik_patokan` | Text | tidak | Patokan lokasi |
| `latitude` | Decimal | ya | WGS 84 |
| `longitude` | Decimal | ya | WGS 84 |
| `jenis_konten` | Text | ya | `ugal-ugalan`, `blokade jalan`, dll. |
| `deskripsi` | Text | ya | Ringkasan konten |
| `sumber` | Text | ya | URL berita/unggahan |
| `platform` | Text | tidak | Instagram/TikTok/X/Facebook |
| `status_verifikasi` | Text | ya | `media` / `terverifikasi polisi` |
| `akurasi_lokasi` | Text | ya | `eksak` / `estimasi patokan` |

> Layer ini **bukan** statistik kecelakaan; dipakai sebagai layer risiko/perilaku.
