#!/usr/bin/env python3
"""Validasi cepat dataset kecelakaan Bandar Lampung 2026.

Pemeriksaan:
- kolom wajib tersedia
- koordinat berada di bbox kasar Kota Bandar Lampung
- tanggal valid dan berada di tahun 2026
- nilai `bulan` konsisten dengan `tanggal`
- ID unik
- kategori/nilai enum dikenal
- laporan duplikasi tanggal + lokasi

Pemakaian:
    python tools/validate_data.py
"""

from __future__ import annotations

import csv
import sys
from collections import Counter
from datetime import date
from pathlib import Path

REQUIRED = {
    "id_kejadian": {"id_kejadian", "tanggal", "bulan", "tahun", "kecamatan", "latitude", "longitude", "jenis_laka"},
    "konten_viral": {"id_konten", "tanggal", "bulan", "tahun", "kecamatan", "latitude", "longitude", "jenis_konten"},
}

BBOX = {"lat_min": -5.60, "lat_max": -5.25, "lon_min": 105.10, "lon_max": 105.40}
VALID_KATEGORI = {"lalin", "kerja"}
VALID_JENIS_LAKA = {"tunggal", "beruntun", "kereta", "kerja"}
VALID_STATUS = {"media", "dugaan", "terverifikasi polisi"}


def load(path: Path):
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        return reader.fieldnames or [], list(reader)


def validate(path: Path, kind: str) -> tuple[list[str], list[str]]:
    errors, warnings = [], []
    fields, rows = load(path)
    missing = REQUIRED[kind] - set(fields)
    if missing:
        errors.append(f"{path.name}: kolom wajib tidak ada -> {sorted(missing)}")
        return errors, warnings

    id_field = "id_kejadian" if kind == "id_kejadian" else "id_konten"
    ids = [r.get(id_field, "").strip() for r in rows]
    for dup, count in Counter(ids).items():
        if dup and count > 1:
            errors.append(f"{path.name}: ID duplikat '{dup}' x{count}")

    seen_locations = Counter()
    for index, row in enumerate(rows, start=2):
        tag = f"{path.name}:baris {index} ({row.get(id_field, '?')})"

        if not row.get(id_field, "").strip():
            errors.append(f"{tag}: ID kosong")

        try:
            lat = float(row["latitude"])
            lon = float(row["longitude"])
        except (TypeError, ValueError):
            errors.append(f"{tag}: latitude/longitude bukan angka")
            continue

        if not (BBOX["lat_min"] <= lat <= BBOX["lat_max"] and BBOX["lon_min"] <= lon <= BBOX["lon_max"]):
            errors.append(f"{tag}: koordinat ({lat}, {lon}) di luar bbox Kota Bandar Lampung")

        try:
            tanggal = date.fromisoformat(row["tanggal"])
        except (TypeError, ValueError):
            errors.append(f"{tag}: tanggal '{row.get('tanggal')}' bukan ISO YYYY-MM-DD")
            continue

        if tanggal.year != 2026:
            errors.append(f"{tag}: tanggal {tanggal} bukan tahun 2026")

        try:
            bulan = int(float(row["bulan"]))
        except (TypeError, ValueError):
            errors.append(f"{tag}: bulan bukan angka")
        else:
            if bulan != tanggal.month:
                errors.append(f"{tag}: bulan {bulan} tidak cocok dengan tanggal {tanggal.month}")

        if str(row.get("tahun", "")).strip() not in {"2026", "2026.0"}:
            warnings.append(f"{tag}: tahun '{row.get('tahun')}' bukan 2026")

        if kind == "id_kejadian":
            if row.get("kategori") not in VALID_KATEGORI:
                errors.append(f"{tag}: kategori '{row.get('kategori')}' tidak dikenal")
            if row.get("jenis_laka") not in VALID_JENIS_LAKA:
                errors.append(f"{tag}: jenis_laka '{row.get('jenis_laka')}' tidak dikenal")
        else:
            if not row.get("jenis_konten", "").strip():
                errors.append(f"{tag}: jenis_konten kosong")

        for field in ("meninggal", "luka_berat", "luka_ringan"):
            if field in row:
                try:
                    if int(float(row[field])) < 0:
                        errors.append(f"{tag}: {field} negatif")
                except (TypeError, ValueError):
                    errors.append(f"{tag}: {field} bukan angka")

        status = (row.get("status_verifikasi") or "").strip()
        if status and status not in VALID_STATUS:
            warnings.append(f"{tag}: status_verifikasi '{status}' tidak dikenal")

        key = (row.get("tanggal"), row.get("ruas_jalan"), row.get("titik_patokan"))
        seen_locations[key] += 1

    for key, count in seen_locations.items():
        if count > 1:
            warnings.append(f"{path.name}: kemungkinan duplikasi tanggal+jalan+patokan {key} x{count}")

    return errors, warnings


def main() -> int:
    project_root = Path(__file__).resolve().parent.parent
    data_dir = project_root / "03_sumber_web"
    targets = [
        (data_dir / "kecelakaan_bandar_lampung_2026.csv", "id_kejadian"),
        (data_dir / "konten_viral_2026.csv", "konten_viral"),
    ]

    all_errors, all_warnings = [], []
    for path, kind in targets:
        if not path.exists():
            all_errors.append(f"File tidak ditemukan: {path}")
            continue
        errors, warnings = validate(path, kind)
        all_errors.extend(errors)
        all_warnings.extend(warnings)

    print("=== VALIDASI DATA ===")
    for warning in all_warnings:
        print(f"[WARN] {warning}")
    for error in all_errors:
        print(f"[ERROR] {error}")

    if all_errors:
        print(f"\nGAGAL: {len(all_errors)} error, {len(all_warnings)} warning")
        return 1

    print(f"\nLULUS: 0 error, {len(all_warnings)} warning")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
