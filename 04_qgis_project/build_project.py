"""
Membangun proyek QGIS dinamis kecelakaan lalu lintas Kota Bandar Lampung 2026.

Jalankan dari OSGeo4W/QGIS Python:
    "C:\\Program Files\\QGIS 3.44.13\\bin\\python-qgis-ltr.bat" ^
        "C:\\Users\\ACER\\Downloads\\project_qgis_bandar_lampung_2026\\04_qgis_project\\build_project.py"

Atau dari QGIS Python Console:
    exec(open(r"C:\\Users\\ACER\\Downloads\\project_qgis_bandar_lampung_2026\\04_qgis_project\\build_project.py").read())

Output:
- peta_kecelakaan_bandar_lampung_2026.qgz
- styles/titik_kecelakaan_2026.qml
- styles/konten_viral_2026.qml
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

# --- Environment & QGIS application -----------------------------------------
from qgis.core import QgsApplication

prefix = os.environ.get("QGIS_PREFIX_PATH")
if prefix:
    QgsApplication.setPrefixPath(prefix, True)

app = QgsApplication([], False)
app.initQgis()

from qgis.core import (  # noqa: E402
    Qgis,
    QgsCoordinateReferenceSystem,
    QgsCoordinateTransform,
    QgsDateTimeRange,
    QgsReferencedRectangle,
    QgsRectangle,
    QgsCategorizedSymbolRenderer,
    QgsFillSymbol,
    QgsPalLayerSettings,
    QgsProject,
    QgsRasterLayer,
    QgsRendererCategory,
    QgsSingleSymbolRenderer,
    QgsSymbol,
    QgsTextFormat,
    QgsVectorLayer,
    QgsVectorLayerSimpleLabeling,
    QgsVectorLayerTemporalProperties,
)
from qgis.PyQt.QtCore import QDate, QDateTime, QTime, Qt  # noqa: E402
from qgis.PyQt.QtGui import QColor  # noqa: E402

# --- Paths ------------------------------------------------------------------
SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
DATA_DIR = PROJECT_ROOT / "03_sumber_web"
STYLE_DIR = SCRIPT_DIR / "styles"
OUTPUT_QGZ = SCRIPT_DIR / "peta_kecelakaan_bandar_lampung_2026.qgz"

KECELAKAAN_CSV = DATA_DIR / "kecelakaan_bandar_lampung_2026.csv"
KECELAKAAN_GEOJSON = DATA_DIR / "kecelakaan_bandar_lampung_2026.geojson"
VIRAL_CSV = DATA_DIR / "konten_viral_2026.csv"
VIRAL_GEOJSON = DATA_DIR / "konten_viral_2026.geojson"
BOUNDARY_GEOJSON = PROJECT_ROOT / "01_raw_lokal" / "batas_kecamatan_balam.geojson"

OSM_URI = (
    "type=xyz&url=https://tile.openstreetmap.org/{z}/{x}/{y}.png"
    "&zmin=0&zmax=19"
)


def ensure_geojson(csv_path: Path, geojson_path: Path) -> None:
    """Buat/segarkan GeoJSON bila belum ada atau CSV lebih baru."""
    if geojson_path.exists() and geojson_path.stat().st_mtime >= csv_path.stat().st_mtime:
        return
    sys.path.insert(0, str(PROJECT_ROOT / "tools"))
    from convert_csv_to_geojson import convert  # type: ignore

    convert(csv_path, geojson_path)


def categorized_style(layer: QgsVectorLayer, field: str, mapping, size: float = 4.5) -> None:
    categories = []
    for value, label, color in mapping:
        symbol = QgsSymbol.defaultSymbol(layer.geometryType())
        if symbol is None:
            continue
        symbol.setColor(QColor(color))
        try:
            symbol.setSize(size)
        except Exception:
            pass
        categories.append(QgsRendererCategory(value, symbol, label))
    layer.setRenderer(QgsCategorizedSymbolRenderer(field, categories))


def simple_style(layer: QgsVectorLayer, color: str, size: float = 5.0) -> None:
    symbol = QgsSymbol.defaultSymbol(layer.geometryType())
    if symbol is None:
        return
    symbol.setColor(QColor(color))
    try:
        symbol.setSize(size)
    except Exception:
        pass
    layer.setRenderer(QgsSingleSymbolRenderer(symbol))


def add_labels(
    layer: QgsVectorLayer,
    field: str,
    size: int = 8,
    is_expression: bool = False,
    place_above: bool = True,
) -> None:
    settings = QgsPalLayerSettings()
    settings.fieldName = field
    if is_expression:
        try:
            settings.isExpression = True
        except Exception:
            pass
    try:
        settings.enabled = True
    except Exception:
        pass
    if place_above:
        try:
            settings.placement = QgsPalLayerSettings.AbovePoint
        except Exception:
            pass
    text_format = QgsTextFormat()
    text_format.setSize(size)
    text_format.setColor(QColor("#1a1a1a"))
    settings.setFormat(text_format)
    layer.setLabeling(QgsVectorLayerSimpleLabeling(settings))
    layer.triggerRepaint()


def enable_temporal(layer: QgsVectorLayer, date_field: str = "tanggal") -> None:
    try:
        props = layer.temporalProperties()
        props.setMode(QgsVectorLayerTemporalProperties.ModeFeatureDateTimeInstantFromField)
        props.setStartField(date_field)
        props.setIsActive(True)
    except Exception as exc:  # pragma: no cover
        print(f"[WARN] Gagal mengaktifkan temporal pada {layer.name()}: {exc}")


def add_to_group(project: QgsProject, group, layer) -> None:
    """Daftarkan layer ke proyek lalu masukkan ke grup layer tree."""
    project.addMapLayer(layer, False)
    group.addLayer(layer)


def utc_datetime(year: int, month: int, day: int, hour: int = 0, minute: int = 0, second: int = 0) -> QDateTime:
    spec = getattr(Qt, "UTC", None)
    if spec is None:
        spec = Qt.TimeSpec.UTC
    return QDateTime(QDate(year, month, day), QTime(hour, minute, second), spec)


def main() -> int:
    print(f"[INFO] QGIS: {Qgis.QGIS_VERSION}")
    STYLE_DIR.mkdir(parents=True, exist_ok=True)
    ensure_geojson(KECELAKAAN_CSV, KECELAKAAN_GEOJSON)
    ensure_geojson(VIRAL_CSV, VIRAL_GEOJSON)

    project = QgsProject.instance()
    project.clear()
    project.setTitle("Kecelakaan Lalu Lintas Kota Bandar Lampung 2026")
    project.setCrs(QgsCoordinateReferenceSystem("EPSG:32748"))

    try:
        project.setCustomVariables({"tahun_data": "2026", "bulan_aktif": "0"})
    except Exception:
        pass

    # Grup layer (urutan atas -> bawah)
    root = project.layerTreeRoot()
    group_viral = root.addGroup("03 Konten Viral / Risiko")
    group_laka = root.addGroup("02 Kejadian Kecelakaan 2026")
    group_batas = root.addGroup("01 Batas Administrasi")
    group_basemap = root.addGroup("00 Basemap")

    # 1) Basemap (paling bawah)
    basemap = QgsRasterLayer(OSM_URI, "OpenStreetMap", "wms")
    if basemap.isValid():
        add_to_group(project, group_basemap, basemap)
    else:
        print("[WARN] Basemap OSM gagal dimuat (cek koneksi internet).")

    # 2) Batas kecamatan Kota Bandar Lampung
    batas = QgsVectorLayer(str(BOUNDARY_GEOJSON), "batas_kecamatan_balam", "ogr")
    if batas.isValid():
        boundary_symbol = QgsFillSymbol.createSimple(
            {
                "color": "0,0,0,0",
                "outline_color": "#5d6d7e",
                "outline_width": "0.6",
                "outline_width_unit": "MM",
            }
        )
        batas.setRenderer(QgsSingleSymbolRenderer(boundary_symbol))
        add_labels(batas, 'title("NAMOBJ")', 7, is_expression=True, place_above=False)
        add_to_group(project, group_batas, batas)
        print(f"[INFO] Batas kecamatan: {batas.featureCount()} fitur")
    else:
        print(f"[WARN] Layer batas kecamatan tidak valid: {BOUNDARY_GEOJSON}")

    # 3) Titik kecelakaan 2026
    kecelakaan = QgsVectorLayer(str(KECELAKAAN_GEOJSON), "titik_kecelakaan_2026", "ogr")
    if not kecelakaan.isValid():
        print(f"[ERROR] Layer tidak valid: {KECELAKAAN_GEOJSON}")
        return 1
    categorized_style(
        kecelakaan,
        "jenis_laka",
        [
            ("tunggal", "Tunggal", "#2b7bba"),
            ("beruntun", "Beruntun", "#f39c12"),
            ("kereta", "Tertabrak kereta", "#c0392b"),
            ("kerja", "Kecelakaan kerja", "#8e44ad"),
        ],
    )
    add_labels(kecelakaan, "titik_patokan", 8)
    enable_temporal(kecelakaan, "tanggal")
    add_to_group(project, group_laka, kecelakaan)

    # 4) Konten viral / risiko (paling atas)
    viral = QgsVectorLayer(str(VIRAL_GEOJSON), "konten_viral_2026", "ogr")
    if viral.isValid():
        simple_style(viral, "#34495e", 5.5)
        add_labels(viral, "jenis_konten", 7)
        add_to_group(project, group_viral, viral)
    else:
        print(f"[WARN] Layer konten viral tidak valid: {VIRAL_GEOJSON}")

    # Rentang waktu proyek 2026
    try:
        time_settings = project.timeSettings()
        begin = utc_datetime(2026, 1, 1)
        end = utc_datetime(2026, 12, 31, 23, 59, 59)
        time_settings.setTemporalRange(QgsDateTimeRange(begin, end))
    except Exception as exc:
        print(f"[WARN] Rentang waktu proyek belum diset otomatis: {exc}")
        print("       Set manual: Project > Properties > Temporal.")

    # Tampilan awal langsung ke sebaran titik (bukan seluruh dunia)
    try:
        combined = QgsRectangle()
        for candidate in (batas, kecelakaan, viral):
            if not candidate.isValid():
                continue
            transform = QgsCoordinateTransform(
                candidate.crs(), project.crs(), project.transformContext()
            )
            combined.combineExtentWith(transform.transformBoundingBox(candidate.extent()))
        if not combined.isNull() and not combined.isEmpty():
            combined.grow(max(combined.width(), combined.height()) * 0.15)
            project.viewSettings().setDefaultViewExtent(
                QgsReferencedRectangle(combined, project.crs())
            )
    except Exception as exc:
        print(f"[WARN] Tampilan awal (default view extent) gagal diset: {exc}")

    # Simpan style agar mudah dipakai ulang
    try:
        kecelakaan.saveNamedStyle(str(STYLE_DIR / "titik_kecelakaan_2026.qml"))
        if batas.isValid():
            batas.saveNamedStyle(str(STYLE_DIR / "batas_kecamatan_balam.qml"))
        if viral.isValid():
            viral.saveNamedStyle(str(STYLE_DIR / "konten_viral_2026.qml"))
    except Exception as exc:
        print(f"[WARN] Gaya layer tidak tersimpan: {exc}")

    ok = project.write(str(OUTPUT_QGZ))
    print(f"[{'OK' if ok else 'ERROR'}] Proyek: {OUTPUT_QGZ}")
    print(f"[INFO] Layer: {[layer.name() for layer in project.mapLayers().values()]}")
    return 0 if ok else 1


if __name__ == "__main__":
    exit_code = 1
    try:
        exit_code = main()
    finally:
        app.exitQgis()
    raise SystemExit(exit_code)
