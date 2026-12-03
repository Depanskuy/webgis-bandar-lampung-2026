#!/usr/bin/env python3
"""Menyiapkan data WebGIS dari dataset QGIS yang sudah ada.

Output:
- 06_webgis/data/kecelakaan_bandar_lampung_2026_web.geojson
- 06_webgis/data/kecelakaan_bandar_lampung_2026_web.js
- 06_webgis/data/batas_kecamatan_balam.geojson / .js
- 06_webgis/data/konten_viral_2026.geojson / .js
- 06_webgis/data/insiden_kerja_2026.geojson / .js

Jalankan dari root proyek:
    python tools/export_web_geojson.py
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "03_sumber_web"
WEB_DATA = ROOT / "06_webgis" / "data"

KECELAKAAN = SOURCE / "kecelakaan_bandar_lampung_2026.geojson"
VIRAL = SOURCE / "konten_viral_2026.geojson"
BOUNDARY = ROOT / "01_raw_lokal" / "batas_kecamatan_balam.geojson"

SEVERITY_MD = "Meninggal Dunia"
SEVERITY_LB = "Luka Berat"
SEVERITY_LR = "Luka Ringan"
SEVERITY_KM = "Kerugian Materi"

MOTOR_WORDS = (
    "motor",
    "sepeda motor",
    "honda",
    "yamaha",
    "vario",
    "xeon",
    "fazzio",
    "mio",
    "gl pro",
    "beat",
    "pemotor",
)


def load_json(path: Path) -> dict:
    with path.open("r", encoding="utf-8-sig") as handle:
        return json.load(handle)


def write_json(path: Path, payload: dict) -> None:
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def write_js(path: Path, variable: str, payload: dict) -> None:
    path.write_text(
        f"window.{variable} = "
        + json.dumps(payload, ensure_ascii=False, indent=2)
        + ";\n",
        encoding="utf-8",
    )


def source_name(url: str | None) -> str:
    if not url:
        return "Media lokal"
    host = urlparse(url).netloc.lower()
    mapping = {
        "lampung.idntimes.com": "IDN Times Lampung",
        "jakarta.tribunnews.com": "Tribunnews",
        "lampung.viva.co.id": "Viva Lampung",
        "pikiranlampung.com": "Pikiran Lampung",
        "20.detik.com": "detikcom",
        "detik.com": "detikcom",
        "tapismedia.com": "Tapismedia",
        "liputan6.com": "Liputan6",
        "tribratanews-restabandarlampung": "Tribratanews Bandar Lampung",
        "tribratanews": "Tribratanews Polda Lampung",
        "instagram.com": "Instagram",
        "facebook.com": "Facebook",
        "kompas.com": "Kompas",
        "antaranews.com": "ANTARA Lampung",
    }
    for key, name in mapping.items():
        if key in host:
            return name
    return host or "Media lokal"


def severity(props: dict) -> str:
    if int(props.get("meninggal") or 0) > 0:
        return SEVERITY_MD
    if int(props.get("luka_berat") or 0) > 0:
        return SEVERITY_LB
    if int(props.get("luka_ringan") or 0) > 0:
        return SEVERITY_LR
    return SEVERITY_KM


def is_motor(props: dict) -> bool:
    text = f"{props.get('kendaraan_terlibat', '')} {props.get('penyebab_dominan', '')}".lower()
    return any(word in text for word in MOTOR_WORDS)


def map_jenis(props: dict, override: dict) -> str:
    if override.get("jenis_laka"):
        return override["jenis_laka"]
    original = str(props.get("jenis_laka", "")).lower()
    kronologi = str(override.get("kronologi", "")).lower()
    if "terbakar" in kronologi or "xenia" in kronologi:
        return "Insiden Kendaraan/Terbakar"
    if original == "kereta":
        return "Laka Perlintasan Rel"
    if original == "beruntun":
        return "Tabrakan Beruntun"
    if original == "kerja":
        return "Insiden Kendaraan"
    if original == "tunggal":
        return "Laka Roda Dua" if is_motor(props) else "Laka Tunggal"
    return "Laka Tunggal"


def build_kronologi(props: dict, override: dict) -> str:
    if override.get("kronologi"):
        return override["kronologi"]
    jalan = props.get("ruas_jalan") or "jalan"
    patokan = props.get("titik_patokan") or ""
    lokasi = f"{jalan} ({patokan})" if patokan and patokan != "-" else jalan
    penyebab = props.get("penyebab_dominan") or "belum diketahui"
    jenis = str(props.get("jenis_laka") or "kecelakaan")
    return f"{jenis.capitalize()} di {lokasi}; dugaan penyebab: {penyebab}."


OVERRIDES = {
    "KCL-BLM-2026-002": {
        "waktu": "00:10",
        "kronologi": (
            "Mobil Nissan Grand Livina menabrak Honda Beat, gerobak, dan kendaraan parkir "
            "di Jl. Kartini depan Central Plaza. Mobil diduga gagal mengerem di jalan menurun "
            "dan terus melaju hingga Jl. Raden Intan. Satu korban luka berat; pengemudi mobil diamankan."
        ),
        "sumber_berita": "Tribunnews / Tribun Lampung",
    },
    "KCL-BLM-2026-007": {
        "waktu": "03:30",
        "jenis_laka": "Laka Roda Dua",
        "kronologi": (
            "Pemotor menabrak pembatas jalan di depan Mall Ramayana dini hari. "
            "Korban mengalami luka berat lalu meninggal dunia di rumah sakit; "
            "kerugian diperkirakan sekitar Rp1 juta. Satu korban tercatat meninggal, "
            "bukan tambahan korban luka berat."
        ),
        "meninggal": 1,
        "luka_berat": 0,
        "luka_ringan": 0,
        "sumber_berita": "Tribratanews Polda Lampung / IDN Times Lampung",
        "kendaraan": "Yamaha Xeon BE 3712 CL (sepeda motor)",
    },
    "KCL-BLM-2026-008": {
        "waktu": "07:00",
        "kecamatan": "Kemiling",
        "kelurahan": "Langkapura",
        "ruas_jalan": "Jl. Pramuka",
        "titik_patokan": "depan Sekolah Baitul Jannah",
        "jenis_laka": "Tabrakan Beruntun",
        "kendaraan": "Dump truk; Toyota Avanza; Daihatsu Sigra; Honda Brio; 1 sepeda motor",
        "kronologi": (
            "Dump truk bermuatan batu andesit diduga rem blong di Jl. Pramuka. "
            "Truk menabrak Toyota Avanza, Daihatsu Sigra, Honda Brio, dan satu sepeda motor "
            "di depan Sekolah Baitul Jannah. Empat kendaraan ringsek; satu korban luka ringan. "
            "Sopir truk sempat melarikan diri sebelum diamankan polisi."
        ),
        "meninggal": 0,
        "luka_berat": 0,
        "luka_ringan": 1,
        "penyebab_dominan": "dugaan rem blong",
        "sumber_berita": "detikcom / Tribratanews",
        "sumber_url": "https://www.detik.com/sumbagsel/berita/d-8673804/dump-truk-tabrak-tiga-kendaraan-di-bandar-lampung",
        "status_verifikasi": "terverifikasi polisi",
    },
    "KCL-BLM-2026-009": {
        "waktu": "08:12",
        "jenis_laka": "Laka Perlintasan Rel",
        "kronologi": (
            "Pengendara Honda GL Pro menerobos perlintasan kereta tanpa palang pintu di Jl. Pahlawan. "
            "Motor terseret sekitar 200 meter dan korban meninggal di lokasi. "
            "Warga sempat memperingatkan korban sebelum kejadian."
        ),
        "sumber_berita": "Tribratanews Bandar Lampung / IDN Times Lampung",
        "sumber_url": "https://tribratanews-restabandarlampung.lampung.polri.go.id/detail-post/sempat-diperingatkan-penjaga-pemotor-tewas-tertabrak-babaranjang-di-bandar-lampung",
        "status_verifikasi": "terverifikasi polisi",
    },
}


def build_existing_feature(feature: dict) -> dict:
    props = dict(feature.get("properties") or {})
    feature_id = props.get("id_kejadian")
    override = OVERRIDES.get(feature_id, {})

    jalan = override.get("ruas_jalan") or props.get("ruas_jalan") or "-"
    patokan = override.get("titik_patokan") or props.get("titik_patokan") or ""
    lokasi = jalan if not patokan or patokan == "-" else f"{jalan} ({patokan})"
    url = override.get("sumber_url") or (
        props.get("sumber_berita")
        if str(props.get("sumber_berita") or "").startswith("http")
        else None
    )
    nama_sumber = override.get("sumber_berita") or source_name(url)

    def int_value(key: str, fallback: int) -> int:
        if override.get(key) is not None:
            return int(override[key])
        return fallback

    meninggal = int_value("meninggal", int(props.get("meninggal") or 0))
    luka_berat = int_value("luka_berat", int(props.get("luka_berat") or 0))
    luka_ringan = int_value("luka_ringan", int(props.get("luka_ringan") or 0))
    casualty_props = {
        "meninggal": meninggal,
        "luka_berat": luka_berat,
        "luka_ringan": luka_ringan,
    }
    web_props = {
        "id_kasus": feature_id,
        "id_kejadian": feature_id,
        "tanggal": override.get("tanggal") or props.get("tanggal"),
        "waktu": override.get("waktu") or props.get("waktu") or "",
        "lokasi_jalan": lokasi,
        "kecamatan": override.get("kecamatan") or props.get("kecamatan") or "-",
        "kelurahan": override.get("kelurahan") or props.get("kelurahan") or "-",
        "ruas_jalan": jalan,
        "titik_patokan": patokan,
        "jenis_laka": map_jenis(props, override),
        "jenis_laka_asli": props.get("jenis_laka"),
        "keparahan": severity(casualty_props),
        "korban_md": meninggal,
        "korban_luka": luka_berat + luka_ringan,
        "meninggal": meninggal,
        "luka_berat": luka_berat,
        "luka_ringan": luka_ringan,
        "kendaraan": override.get("kendaraan") or props.get("kendaraan_terlibat") or "-",
        "kronologi": build_kronologi(props, override),
        "penyebab_dominan": override.get("penyebab_dominan") or props.get("penyebab_dominan") or "-",
        "sumber_berita": nama_sumber,
        "sumber_url": url or "",
        "sumber_sosmed": override.get("sumber_sosmed") or props.get("sumber_sosmed") or "",
        "status_verifikasi": override.get("status_verifikasi") or props.get("status_verifikasi") or "media",
        "akurasi_lokasi": override.get("akurasi_lokasi") or props.get("akurasi_lokasi") or "estimasi patokan",
        "kategori": props.get("kategori") or "lalin",
    }
    return {
        "type": "Feature",
        "geometry": feature.get("geometry"),
        "properties": web_props,
    }


def extra_feature(lon: float, lat: float, **props) -> dict:
    base = {
        "id_kasus": "",
        "id_kejadian": "",
        "tanggal": "",
        "waktu": "",
        "lokasi_jalan": "",
        "kecamatan": "",
        "kelurahan": "-",
        "ruas_jalan": "",
        "titik_patokan": "",
        "jenis_laka": "Laka Tunggal",
        "jenis_laka_asli": "media",
        "keparahan": SEVERITY_KM,
        "korban_md": 0,
        "korban_luka": 0,
        "meninggal": 0,
        "luka_berat": 0,
        "luka_ringan": 0,
        "kendaraan": "-",
        "kronologi": "",
        "penyebab_dominan": "-",
        "sumber_berita": "Media lokal",
        "sumber_url": "",
        "sumber_sosmed": "",
        "status_verifikasi": "media",
        "akurasi_lokasi": "estimasi patokan",
        "kategori": "lalin",
    }
    base.update(props)
    base["id_kejadian"] = base["id_kejadian"] or base["id_kasus"]
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [lon, lat]},
        "properties": base,
    }


EXTRA_FEATURES = [
    extra_feature(
        105.2615,
        -5.4205,
        id_kasus="KCL-BLM-2026-011",
        tanggal="2026-12-01",
        waktu="08:26",
        lokasi_jalan="Jl. Cut Nyak Dien, Kel. Durian Payung",
        kecamatan="Tanjung Karang Pusat",
        kelurahan="Durian Payung",
        ruas_jalan="Jl. Cut Nyak Dien",
        titik_patokan="Kel. Durian Payung",
        jenis_laka="Insiden Kendaraan/Terbakar",
        jenis_laka_asli="terbakar",
        keparahan=SEVERITY_KM,
        kendaraan="Daihatsu Xenia",
        kronologi=(
            "Mobil Daihatsu Xenia terbakar di Jl. Cut Nyak Dien, Kel. Durian Payung. "
            "Dugaan penyebab adalah muatan bahan bakar minyak; tidak ada korban jiwa."
        ),
        penyebab_dominan="dugaan muatan BBM",
        sumber_berita="detikSumbagsel",
        status_verifikasi="media",
        akurasi_lokasi="estimasi patokan",
    ),
    extra_feature(
        105.2390,
        -5.3660,
        id_kasus="KCL-BLM-2026-012",
        tanggal="2026-09-12",
        waktu="01:00",
        lokasi_jalan="Jl. ZA Pagar Alam, Rajabasa",
        kecamatan="Rajabasa",
        kelurahan="Rajabasa",
        ruas_jalan="Jl. ZA Pagar Alam",
        titik_patokan="depan Ruko Super Indo, Rajabasa",
        jenis_laka="Tabrakan Beruntun",
        jenis_laka_asli="beruntun",
        keparahan=SEVERITY_LR,
        korban_luka=2,
        luka_ringan=2,
        kendaraan="Honda Brio; Honda Scoopy; Toyota Rush",
        kronologi=(
            "Honda Brio menabrak Honda Scoopy dari belakang di depan Ruko Super Indo, "
            "lalu menabrak Toyota Rush sekitar 2 km kemudian di depan Kantor Ditjen Pemasyarakatan. "
            "Pengendara dan penumpang Scoopy terjatuh; dua korban luka ringan. "
            "Kerugian sekitar Rp20 juta; tidak ada korban jiwa."
        ),
        penyebab_dominan="kurang konsentrasi",
        sumber_berita="Tribratanews Polda Lampung",
        sumber_url="https://tribratanews.lampung.polri.go.id/detail-post/kecelakaan-libatkan-dua-polisi-di-bandar-lampung-propam-gerak-cepat-turun-tangan",
        status_verifikasi="terverifikasi polisi",
        akurasi_lokasi="estimasi patokan",
    ),
    extra_feature(
        105.271545,
        -5.4277215,
        id_kasus="KCL-BLM-2026-013",
        tanggal="2026-08-05",
        waktu="",
        lokasi_jalan="Jl. KH. Ahmad Dahlan, Pahoman (MTsN 1 Bandar Lampung)",
        kecamatan="Teluk Betung Utara",
        kelurahan="Pahoman",
        ruas_jalan="Jl. KH. Ahmad Dahlan",
        titik_patokan="depan MTsN 1 Bandar Lampung",
        jenis_laka="Tabrakan Beruntun",
        jenis_laka_asli="beruntun",
        keparahan=SEVERITY_LB,
        korban_luka=1,
        luka_berat=1,
        kendaraan="Toyota Avanza B 2175 UFU; 7 sepeda motor",
        kronologi=(
            "Toyota Avanza menabrak tujuh sepeda motor di depan MTsN 1 Bandar Lampung. "
            "Sopir diduga mengalami kejang saat mengemudi. Seorang siswi mengalami luka berat "
            "dan beberapa pengendara lain luka ringan."
        ),
        penyebab_dominan="sopir diduga kejang",
        sumber_berita="Viva Lampung",
        sumber_url="https://lampung.viva.co.id/lampung/2611-avanza-tabrak-7-motor-di-depan-mtsn-1-bandar-lampung-siswi-luka-berat",
        status_verifikasi="media",
        akurasi_lokasi="estimasi patokan",
    ),
    extra_feature(
        105.2741839,
        -5.3712085,
        id_kasus="KCL-BLM-2026-014",
        tanggal="2026-05-19",
        waktu="",
        lokasi_jalan="Jl. Soekarno-Hatta (Bypass), sebelum Flyover Kimaja",
        kecamatan="Way Halim",
        kelurahan="Sepang Jaya",
        ruas_jalan="Jl. Soekarno-Hatta",
        titik_patokan="seberang minimarket, sebelum Flyover Kimaja",
        jenis_laka="Laka Roda Dua",
        jenis_laka_asli="tunggal",
        keparahan=SEVERITY_MD,
        korban_md=1,
        meninggal=1,
        kendaraan="sepeda motor",
        kronologi=(
            "Pengendara sepeda motor terjatuh dan meninggal dunia di Jl. Soekarno-Hatta (Bypass), "
            "seberang minimarket sebelum Flyover Kimaja, Selasa malam 19 Mei 2026. "
            "Korban diduga sempat bersenggolan sebelum terjatuh."
        ),
        penyebab_dominan="dugaan bersenggolan",
        sumber_berita="Instagram Info Kyai",
        sumber_url="https://www.instagram.com/p/DYh42D-zXfL",
        sumber_sosmed="Instagram Info Kyai",
        status_verifikasi="sosmed",
        akurasi_lokasi="estimasi patokan",
    ),
    extra_feature(
        105.2392040,
        -5.3717453,
        id_kasus="KCL-BLM-2026-015",
        tanggal="2026-05-24",
        waktu="",
        lokasi_jalan="Jl. ZA Pagar Alam, Underpass Unila",
        kecamatan="Labuhan Ratu",
        kelurahan="Labuhan Ratu",
        ruas_jalan="Jl. ZA Pagar Alam",
        titik_patokan="Underpass Unila",
        jenis_laka="Laka Tunggal",
        jenis_laka_asli="tunggal",
        keparahan=SEVERITY_MD,
        korban_md=1,
        meninggal=1,
        kendaraan="sepeda motor",
        kronologi=(
            "Pengendara sepeda motor warga Bandar Lampung tewas dalam kecelakaan tunggal "
            "di dekat Underpass Unila pada Minggu sore, 24 Mei 2026. "
            "Korban diduga kehilangan kendali saat melintas."
        ),
        penyebab_dominan="dugaan hilang kendali",
        sumber_berita="Pikiran Lampung",
        sumber_url="https://www.pikiranlampung.com/2026/05/pengendara-motor-tewas-dalam-kecelakaan.html",
        status_verifikasi="media",
        akurasi_lokasi="estimasi patokan",
    ),
]


def main() -> int:
    WEB_DATA.mkdir(parents=True, exist_ok=True)

    kecelakaan = load_json(KECELAKAAN)
    traffic_features = []
    work_features = []

    for feature in kecelakaan.get("features", []):
        props = feature.get("properties") or {}
        web_feature = build_existing_feature(feature)
        if props.get("kategori") == "kerja":
            work_features.append(web_feature)
        else:
            traffic_features.append(web_feature)

    traffic_features.extend(EXTRA_FEATURES)
    traffic_features.sort(key=lambda item: item["properties"].get("tanggal") or "")

    collection = {"type": "FeatureCollection", "features": traffic_features}
    write_json(WEB_DATA / "kecelakaan_bandar_lampung_2026_web.geojson", collection)
    write_js(WEB_DATA / "kecelakaan_bandar_lampung_2026_web.js", "KECELAKAAN_DATA", collection)

    work_collection = {"type": "FeatureCollection", "features": work_features}
    write_json(WEB_DATA / "insiden_kerja_2026.geojson", work_collection)
    write_js(WEB_DATA / "insiden_kerja_2026.js", "INSIDEN_KERJA_DATA", work_collection)

    for source, name, variable in (
        (BOUNDARY, "batas_kecamatan_balam.geojson", "BATAS_KECAMATAN_DATA"),
        (VIRAL, "konten_viral_2026.geojson", "KONTEN_VIRAL_DATA"),
    ):
        target = WEB_DATA / name
        shutil.copy2(source, target)
        write_js(target.with_suffix(".js"), variable, load_json(source))

    print(f"[OK] Kecelakaan web : {len(traffic_features)} titik")
    print(f"[OK] Insiden kerja  : {len(work_features)} titik")
    print(f"[OK] Output         : {WEB_DATA}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
