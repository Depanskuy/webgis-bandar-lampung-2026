# 03_models

Simpan model Graphical Modeler di sini:

- `update_analisis_balam_2026.model3`

Alur yang disarankan:

1. Reproject titik ke `EPSG:32748`.
2. Count Points in Polygon (kecamatan, weight `total_korban`).
3. Heatmap/KDE radius 500–1000 m, pixel 25 m.
4. Join Attributes by Nearest ke faskes.
5. Buffer faskes 1 km & 3 km (dissolve).
6. Filter `kategori = 'lalin'` untuk statistik resmi.
