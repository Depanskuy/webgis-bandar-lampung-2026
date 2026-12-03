<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

if (PHP_SAPI !== 'cli') {
    require_admin();
    require_csrf();
}

$pdo = getPDO();
if ($pdo === null) {
    json_response([
        'status' => 'error',
        'message' => 'Koneksi MySQL gagal. Periksa api/config.php dan pastikan schema_webgis.sql sudah diimpor.',
    ], 500);
}

$collection = read_geojson_collection();
$features = $collection['features'] ?? [];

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
     :status_verifikasi, :akurasi_lokasi, :kategori, :latitude, :longitude)
    ON DUPLICATE KEY UPDATE
     id_kejadian = VALUES(id_kejadian),
     tanggal = VALUES(tanggal),
     waktu = VALUES(waktu),
     lokasi_jalan = VALUES(lokasi_jalan),
     kecamatan = VALUES(kecamatan),
     kelurahan = VALUES(kelurahan),
     ruas_jalan = VALUES(ruas_jalan),
     titik_patokan = VALUES(titik_patokan),
     jenis_laka = VALUES(jenis_laka),
     jenis_laka_asli = VALUES(jenis_laka_asli),
     keparahan = VALUES(keparahan),
     korban_md = VALUES(korban_md),
     korban_luka = VALUES(korban_luka),
     meninggal = VALUES(meninggal),
     luka_berat = VALUES(luka_berat),
     luka_ringan = VALUES(luka_ringan),
     kendaraan = VALUES(kendaraan),
     kronologi = VALUES(kronologi),
     penyebab_dominan = VALUES(penyebab_dominan),
     sumber_berita = VALUES(sumber_berita),
     sumber_url = VALUES(sumber_url),
     sumber_sosmed = VALUES(sumber_sosmed),
     status_verifikasi = VALUES(status_verifikasi),
     akurasi_lokasi = VALUES(akurasi_lokasi),
     kategori = VALUES(kategori),
     latitude = VALUES(latitude),
     longitude = VALUES(longitude)';

$stmt = $pdo->prepare($sql);
$count = 0;

foreach ($features as $feature) {
    $props = $feature['properties'] ?? [];
    if (($props['kategori'] ?? 'lalin') === 'kerja') {
        continue;
    }

    $coords = $feature['geometry']['coordinates'] ?? [0, 0];
    $id = (string)($props['id_kasus'] ?? $props['id_kejadian'] ?? '');
    if ($id === '') {
        continue;
    }

    $stmt->execute([
        ':id_kasus' => $id,
        ':id_kejadian' => (string)($props['id_kejadian'] ?? $id),
        ':tanggal' => !empty($props['tanggal']) ? $props['tanggal'] : date('Y-m-d'),
        ':waktu' => (string)($props['waktu'] ?? ''),
        ':lokasi_jalan' => (string)($props['lokasi_jalan'] ?? ($props['ruas_jalan'] ?? 'Tidak tercatat')),
        ':kecamatan' => (string)($props['kecamatan'] ?? '-'),
        ':kelurahan' => (string)($props['kelurahan'] ?? '-'),
        ':ruas_jalan' => (string)($props['ruas_jalan'] ?? ''),
        ':titik_patokan' => (string)($props['titik_patokan'] ?? ''),
        ':jenis_laka' => (string)($props['jenis_laka'] ?? 'Laka Tunggal'),
        ':jenis_laka_asli' => (string)($props['jenis_laka_asli'] ?? ''),
        ':keparahan' => (string)($props['keparahan'] ?? 'Kerugian Materi'),
        ':korban_md' => (int)($props['korban_md'] ?? ($props['meninggal'] ?? 0)),
        ':korban_luka' => (int)($props['korban_luka'] ?? 0),
        ':meninggal' => (int)($props['meninggal'] ?? ($props['korban_md'] ?? 0)),
        ':luka_berat' => (int)($props['luka_berat'] ?? 0),
        ':luka_ringan' => (int)($props['luka_ringan'] ?? 0),
        ':kendaraan' => (string)($props['kendaraan'] ?? '-'),
        ':kronologi' => (string)($props['kronologi'] ?? ''),
        ':penyebab_dominan' => (string)($props['penyebab_dominan'] ?? '-'),
        ':sumber_berita' => (string)($props['sumber_berita'] ?? 'Media lokal'),
        ':sumber_url' => (string)($props['sumber_url'] ?? ''),
        ':sumber_sosmed' => (string)($props['sumber_sosmed'] ?? ''),
        ':status_verifikasi' => (string)($props['status_verifikasi'] ?? 'media'),
        ':akurasi_lokasi' => (string)($props['akurasi_lokasi'] ?? 'estimasi patokan'),
        ':kategori' => (string)($props['kategori'] ?? 'lalin'),
        ':latitude' => (float)$coords[1],
        ':longitude' => (float)$coords[0],
    ]);
    $count++;
}

json_response([
    'status' => 'success',
    'message' => "Berhasil menyinkronkan {$count} titik dari GeoJSON ke MySQL.",
    'count' => $count,
]);
