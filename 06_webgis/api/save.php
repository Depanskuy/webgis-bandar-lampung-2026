<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_admin();
require_csrf();

$input = read_json_body();
if (!$input) {
    json_response(['status' => 'error', 'message' => 'Payload JSON tidak valid.'], 400);
}

$mode = ($input['mode'] ?? 'create') === 'update' ? 'update' : 'create';
$idKasus = trim((string)($input['id_kasus'] ?? ''));

$lokasi = trim((string)($input['lokasi_jalan'] ?? ''));
$kecamatan = trim((string)($input['kecamatan'] ?? ''));
$tanggal = trim((string)($input['tanggal'] ?? ''));
$jenis = trim((string)($input['jenis_laka'] ?? 'Laka Tunggal'));
$keparahan = trim((string)($input['keparahan'] ?? 'Kerugian Materi'));
$status = trim((string)($input['status_verifikasi'] ?? 'media'));

if ($lokasi === '' || $kecamatan === '') {
    json_response(['status' => 'error', 'message' => 'Lokasi jalan dan kecamatan wajib diisi.'], 400);
}
if (!valid_date($tanggal)) {
    json_response(['status' => 'error', 'message' => 'Tanggal harus berformat YYYY-MM-DD.'], 400);
}
if (!in_array($jenis, allowed_jenis(), true)) {
    json_response(['status' => 'error', 'message' => 'Jenis kecelakaan tidak dikenali.'], 400);
}
if (!in_array($keparahan, allowed_severity(), true)) {
    json_response(['status' => 'error', 'message' => 'Tingkat keparahan tidak dikenali.'], 400);
}
if (!in_array($status, allowed_status(), true)) {
    $status = 'media';
}

$lat = isset($input['latitude']) ? (float)$input['latitude'] : NAN;
$lng = isset($input['longitude']) ? (float)$input['longitude'] : NAN;
if (!is_finite($lat) || !is_finite($lng) || !valid_coordinate($lat, $lng)) {
    json_response(['status' => 'error', 'message' => 'Koordinat tidak valid atau di luar wilayah Bandar Lampung.'], 400);
}

$pdo = getPDO();
if ($pdo === null && REQUIRE_MYSQL_FOR_WRITE) {
    $detail = getLastDbError();
    json_response([
        'status' => 'error',
        'message' => 'MySQL belum aktif. Nyalakan MySQL di Laragon sebelum menambah atau mengubah data.' . ($detail ? ' (' . $detail . ')' : ''),
    ], 503);
}

if ($mode === 'update' && $idKasus === '') {
    json_response(['status' => 'error', 'message' => 'ID kasus wajib diisi untuk pembaruan.'], 400);
}

if ($idKasus === '') {
    $collection = $pdo === null ? read_geojson_collection() : null;
    for ($i = 0; $i < 12; $i++) {
        $candidate = 'KCL-BLM-2026-' . strtoupper(bin2hex(random_bytes(3)));
        $exists = false;
        if ($pdo !== null) {
            $checkId = $pdo->prepare('SELECT 1 FROM kecelakaan_lalin WHERE id_kasus = ? LIMIT 1');
            $checkId->execute([$candidate]);
            $exists = $checkId->fetchColumn() !== false;
        } else {
            foreach (($collection['features'] ?? []) as $feature) {
                if (feature_id($feature) === $candidate) {
                    $exists = true;
                    break;
                }
            }
        }
        if (!$exists) {
            $idKasus = $candidate;
            break;
        }
    }
    if ($idKasus === '') {
        json_response(['status' => 'error', 'message' => 'Gagal membuat ID kasus unik.'], 500);
    }
}

$md = max(0, (int)($input['korban_md'] ?? 0));
$lukaBerat = max(0, (int)($input['luka_berat'] ?? 0));
$lukaRingan = max(0, (int)($input['luka_ringan'] ?? 0));
$lukaTotal = max(0, (int)($input['korban_luka'] ?? 0));
$lukaTotal = max($lukaTotal, $lukaBerat + $lukaRingan);

$jenisAsli = trim((string)($input['jenis_laka_asli'] ?? ''));
if ($jenisAsli === '') {
    $jenisAsli = [
        'Laka Roda Dua' => 'tunggal',
        'Laka Tunggal' => 'tunggal',
        'Tabrakan Beruntun' => 'beruntun',
        'Laka Perlintasan Rel' => 'kereta',
        'Insiden Kendaraan/Terbakar' => 'terbakar',
        'Insiden Kendaraan' => 'kerja',
    ][$jenis] ?? 'media';
}

$record = [
    'id_kasus' => $idKasus,
    'id_kejadian' => $idKasus,
    'tanggal' => $tanggal,
    'waktu' => trim((string)($input['waktu'] ?? '')),
    'lokasi_jalan' => $lokasi,
    'kecamatan' => $kecamatan,
    'kelurahan' => trim((string)($input['kelurahan'] ?? '-')) ?: '-',
    'ruas_jalan' => trim((string)($input['ruas_jalan'] ?? '')) ?: $lokasi,
    'titik_patokan' => trim((string)($input['titik_patokan'] ?? '')),
    'jenis_laka' => $jenis,
    'jenis_laka_asli' => $jenisAsli,
    'keparahan' => $keparahan,
    'korban_md' => $md,
    'korban_luka' => $lukaTotal,
    'meninggal' => $md,
    'luka_berat' => $lukaBerat,
    'luka_ringan' => $lukaRingan,
    'kendaraan' => trim((string)($input['kendaraan'] ?? '-')) ?: '-',
    'kronologi' => trim((string)($input['kronologi'] ?? '')),
    'penyebab_dominan' => trim((string)($input['penyebab_dominan'] ?? '-')) ?: '-',
    'sumber_berita' => trim((string)($input['sumber_berita'] ?? 'Input Dashboard')) ?: 'Input Dashboard',
    'sumber_url' => trim((string)($input['sumber_url'] ?? '')),
    'sumber_sosmed' => trim((string)($input['sumber_sosmed'] ?? '')),
    'status_verifikasi' => $status,
    'akurasi_lokasi' => trim((string)($input['akurasi_lokasi'] ?? 'titik koordinat peta')) ?: 'titik koordinat peta',
    'kategori' => 'lalin',
];

$pdo = getPDO();
$mysqlSaved = false;
$mysqlMessage = '';

if ($pdo === null) {
    if (REQUIRE_MYSQL_FOR_WRITE) {
        json_response([
            'status' => 'error',
            'message' => 'MySQL belum aktif. Nyalakan MySQL dan impor 02_database/schema_webgis.sql sebelum menambah data.',
        ], 503);
    }
} else {
    try {
        if ($mode === 'update') {
            $check = $pdo->prepare('SELECT COUNT(*) FROM kecelakaan_lalin WHERE id_kasus = ?');
            $check->execute([$idKasus]);
            if ((int)$check->fetchColumn() === 0) {
                json_response(['status' => 'error', 'message' => 'Titik yang akan diperbarui tidak ditemukan di MySQL.'], 404);
            }

            $sql = 'UPDATE kecelakaan_lalin SET
                id_kejadian = :id_kejadian,
                tanggal = :tanggal,
                waktu = :waktu,
                lokasi_jalan = :lokasi_jalan,
                kecamatan = :kecamatan,
                kelurahan = :kelurahan,
                ruas_jalan = :ruas_jalan,
                titik_patokan = :titik_patokan,
                jenis_laka = :jenis_laka,
                jenis_laka_asli = :jenis_laka_asli,
                keparahan = :keparahan,
                korban_md = :korban_md,
                korban_luka = :korban_luka,
                meninggal = :meninggal,
                luka_berat = :luka_berat,
                luka_ringan = :luka_ringan,
                kendaraan = :kendaraan,
                kronologi = :kronologi,
                penyebab_dominan = :penyebab_dominan,
                sumber_berita = :sumber_berita,
                sumber_url = :sumber_url,
                sumber_sosmed = :sumber_sosmed,
                status_verifikasi = :status_verifikasi,
                akurasi_lokasi = :akurasi_lokasi,
                kategori = :kategori,
                latitude = :latitude,
                longitude = :longitude
                WHERE id_kasus = :id_kasus';
        } else {
            $sql = 'INSERT INTO kecelakaan_lalin
                (id_kasus, id_kejadian, tanggal, waktu, lokasi_jalan, kecamatan, kelurahan,
                 ruas_jalan, titik_patokan, jenis_laka, jenis_laka_asli, keparahan,
                 korban_md, korban_luka, meninggal, luka_berat, luka_ringan, kendaraan,
                 kronologi, penyebab_dominan, sumber_berita, sumber_url, sumber_sosmed,
                 status_verifikasi, akurasi_lokasi, kategori, latitude, longitude)
                VALUES
                (:id_kasus, :id_kejadian, :tanggal, :waktu, :lokasi_jalan, :kecamatan, :kelurahan,
                 :ruas_jalan, :titik_patokan, :jenis_laka, :jenis_laka_asli, :keparahan,
                 :korban_md, :korban_luka, :meninggal, :luka_berat, :luka_ringan, :kendaraan,
                 :kronologi, :penyebab_dominan, :sumber_berita, :sumber_url, :sumber_sosmed,
                 :status_verifikasi, :akurasi_lokasi, :kategori, :latitude, :longitude)';
        }

        $params = [];
        foreach ($record as $key => $value) {
            $params[':' . $key] = $value;
        }
        $params[':latitude'] = $lat;
        $params[':longitude'] = $lng;

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $mysqlSaved = true;
    } catch (PDOException $e) {
        if ($e->getCode() === '23000') {
            json_response(['status' => 'error', 'message' => 'ID kasus sudah digunakan. Gunakan ID lain atau mode edit.'], 409);
        }
        $mysqlMessage = 'MySQL gagal menyimpan: ' . $e->getMessage();
        if (REQUIRE_MYSQL_FOR_WRITE) {
            json_response(['status' => 'error', 'message' => $mysqlMessage], 500);
        }
    }
}

$newFeature = [
    'type' => 'Feature',
    'geometry' => ['type' => 'Point', 'coordinates' => [$lng, $lat]],
    'properties' => $record,
];

if ($mysqlSaved) {
    $fileSaved = sync_geojson_from_mysql($pdo);
    if ($fileSaved) {
        json_response([
            'status' => 'success',
            'message' => ($mode === 'update' ? 'Titik berhasil diperbarui di MySQL.' : 'Titik baru berhasil ditambahkan ke MySQL.'),
            'feature' => $newFeature,
            'sync' => ['mysql' => true, 'geojson' => true],
        ]);
    }

    json_response([
        'status' => 'warning',
        'message' => 'Tersimpan di MySQL, tetapi sinkronisasi mirror GeoJSON/.js gagal. Periksa izin tulis folder data.',
        'feature' => $newFeature,
        'sync' => ['mysql' => true, 'geojson' => false],
    ]);
}

$collection = $collection ?? read_geojson_collection();
$updatedInFile = false;
foreach ($collection['features'] as $index => $feature) {
    if (feature_id($feature) === $idKasus) {
        $collection['features'][$index] = $newFeature;
        $updatedInFile = true;
        break;
    }
}
if (!$updatedInFile) {
    array_unshift($collection['features'], $newFeature);
}

$fileSaved = write_geojson_collection($collection);

if ($fileSaved) {
    json_response([
        'status' => 'warning',
        'message' => 'MySQL tidak aktif; data hanya tersimpan di GeoJSON. ' . $mysqlMessage,
        'feature' => $newFeature,
        'sync' => ['mysql' => false, 'geojson' => true],
    ]);
}

json_response(['status' => 'error', 'message' => 'Gagal menyimpan ke MySQL maupun GeoJSON.'], 500);
