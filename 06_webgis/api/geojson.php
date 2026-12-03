<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

$pdo = getPDO();

if ($pdo !== null) {
    try {
        $stmt = $pdo->query('SELECT * FROM kecelakaan_lalin ORDER BY tanggal DESC, id DESC');
        $rows = $stmt->fetchAll();
        $features = [];
        foreach ($rows as $row) {
            $id = (string)$row['id_kasus'];
            $features[] = [
                'type' => 'Feature',
                'geometry' => [
                    'type' => 'Point',
                    'coordinates' => [(float)$row['longitude'], (float)$row['latitude']],
                ],
                'properties' => [
                    'id_kasus' => $id,
                    'id_kejadian' => $row['id_kejadian'] ?: $id,
                    'tanggal' => $row['tanggal'],
                    'waktu' => $row['waktu'],
                    'lokasi_jalan' => $row['lokasi_jalan'],
                    'kecamatan' => $row['kecamatan'],
                    'kelurahan' => $row['kelurahan'],
                    'ruas_jalan' => $row['ruas_jalan'],
                    'titik_patokan' => $row['titik_patokan'],
                    'jenis_laka' => $row['jenis_laka'],
                    'jenis_laka_asli' => $row['jenis_laka_asli'],
                    'keparahan' => $row['keparahan'],
                    'korban_md' => (int)$row['korban_md'],
                    'korban_luka' => (int)$row['korban_luka'],
                    'meninggal' => (int)$row['meninggal'],
                    'luka_berat' => (int)$row['luka_berat'],
                    'luka_ringan' => (int)$row['luka_ringan'],
                    'kendaraan' => $row['kendaraan'],
                    'kronologi' => $row['kronologi'],
                    'penyebab_dominan' => $row['penyebab_dominan'],
                    'sumber_berita' => $row['sumber_berita'],
                    'sumber_url' => $row['sumber_url'],
                    'sumber_sosmed' => $row['sumber_sosmed'],
                    'status_verifikasi' => $row['status_verifikasi'],
                    'akurasi_lokasi' => $row['akurasi_lokasi'],
                    'kategori' => $row['kategori'] ?: 'lalin',
                ],
            ];
        }

        json_response([
            'type' => 'FeatureCollection',
            'source_engine' => 'mysql',
            'generated_at' => date('c'),
            'count' => count($features),
            'features' => $features,
        ]);
    } catch (Throwable $e) {
        // Tabel belum dibuat atau query gagal: gunakan fallback GeoJSON.
    }
}

$collection = read_geojson_collection();
$collection['source_engine'] = 'geojson_file';
$collection['generated_at'] = date('c');
$collection['count'] = count($collection['features'] ?? []);
json_response($collection);
