"""Ekstrak batas 20 kecamatan Kota Bandar Lampung dari shapefile BIG/BAKOSURTANAL.

Sumber: ADMINISTRASIKECAMATAN_AR_50K.shp (sudah ada di folder Downloads).
Output: 01_raw_lokal/batas_kecamatan_balam.geojson (EPSG:4326).
"""

from __future__ import annotations

import os
from pathlib import Path

from qgis.core import QgsApplication

prefix = os.environ.get("QGIS_PREFIX_PATH")
if prefix:
    QgsApplication.setPrefixPath(prefix, True)

app = QgsApplication([], False)
app.initQgis()

from qgis.core import (  # noqa: E402
    QgsCoordinateTransformContext,
    QgsVectorFileWriter,
    QgsVectorLayer,
)

SRC = Path(r"C:\Users\ACER\Downloads\KOTA BANDARLAMPUNG\KOTA BANDARLAMPUNG\ADMINISTRASIKECAMATAN_AR_50K.shp")
PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT = PROJECT_ROOT / "01_raw_lokal" / "batas_kecamatan_balam.geojson"
OUT.parent.mkdir(parents=True, exist_ok=True)

layer = QgsVectorLayer(str(SRC), "kecamatan_src", "ogr")
if not layer.isValid():
    raise SystemExit(f"[ERROR] Tidak bisa membuka: {SRC}")

layer.selectByExpression("\"WADMKK\" = 'BANDARLAMPUNG'")
selected = layer.selectedFeatureCount()
print(f"[INFO] Fitur kecamatan terpilih: {selected}")
if selected == 0:
    raise SystemExit("[ERROR] Filter WADMKK='BANDARLAMPUNG' tidak menemukan fitur.")

options = QgsVectorFileWriter.SaveVectorOptions()
options.driverName = "GeoJSON"
options.fileEncoding = "UTF-8"
options.onlySelectedFeatures = True

QgsVectorFileWriter.writeAsVectorFormatV3(
    layer,
    str(OUT),
    QgsCoordinateTransformContext(),
    options,
)
print(f"[OK] Ditulis: {OUT}")

app.exitQgis()
