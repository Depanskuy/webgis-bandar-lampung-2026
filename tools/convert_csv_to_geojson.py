#!/usr/bin/env python3
"""Konversi CSV kecelakaan/konten viral menjadi GeoJSON (tanpa dependensi eksternal).

Pemakaian:
    python tools/convert_csv_to_geojson.py
    python tools/convert_csv_to_geojson.py path/ke/a.csv
    python tools/convert_csv_to_geojson.py 03_sumber_web/*.csv
"""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

LAT_KEYS = ("latitude", "lat", "y")
LON_KEYS = ("longitude", "lon", "lng", "x")
INT_FIELDS = {"bulan", "tahun", "meninggal", "luka_berat", "luka_ringan"}
FLOAT_FIELDS = {"latitude", "longitude"}


def find_key(fields, candidates):
    for key in candidates:
        if key in fields:
            return key
    raise KeyError(f"Kolom koordinat tidak ditemukan. Kandidat: {candidates}. Kolom tersedia: {fields}")


def coerce(key, value):
    if value is None:
        return None
    text = str(value).strip()
    if text == "":
        return None
    if key in INT_FIELDS:
        try:
            return int(float(text))
        except ValueError:
            return text
    if key in FLOAT_FIELDS:
        try:
            return float(text)
        except ValueError:
            return text
    return text


def convert(csv_path: Path, out_path: Path) -> int:
    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        fields = reader.fieldnames or []
        rows = list(reader)

    lat_key = find_key(fields, LAT_KEYS)
    lon_key = find_key(fields, LON_KEYS)

    features = []
    skipped = 0
    for row in rows:
        lat = coerce(lat_key, row.get(lat_key))
        lon = coerce(lon_key, row.get(lon_key))
        if not isinstance(lat, float) or not isinstance(lon, float):
            skipped += 1
            continue
        properties = {key: coerce(key, value) for key, value in row.items()}
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [lon, lat]},
                "properties": properties,
            }
        )

    collection = {"type": "FeatureCollection", "features": features}
    out_path.write_text(json.dumps(collection, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[OK] {csv_path.name}: {len(features)} titik -> {out_path.name} (dilewati: {skipped})")
    return len(features)


def main() -> int:
    script_dir = Path(__file__).resolve().parent
    project_root = script_dir.parent
    default_dir = project_root / "03_sumber_web"

    if len(sys.argv) > 1:
        inputs = [Path(arg) for arg in sys.argv[1:]]
    else:
        inputs = sorted(default_dir.glob("*.csv"))

    if not inputs:
        print("[ERROR] Tidak ada CSV yang ditemukan.")
        return 1

    total = 0
    for csv_path in inputs:
        if not csv_path.exists():
            print(f"[WARN] Tidak ditemukan: {csv_path}")
            continue
        total += convert(csv_path, csv_path.with_suffix(".geojson"))

    print(f"[DONE] Total titik: {total}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
