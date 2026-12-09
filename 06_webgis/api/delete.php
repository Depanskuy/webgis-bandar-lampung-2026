<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_admin();
require_csrf();

$input = read_json_body();
$idKasus = trim((string)($input['id_kasus'] ?? ''));

if ($idKasus === '') {
    json_response(['status' => 'error', 'message' => 'ID kasus tidak valid.'], 400);
}

$pdo = getPDO();
$mysqlDeleted = false;
$mysqlMessage = '';

if ($pdo === null) {
    if (REQUIRE_MYSQL_FOR_WRITE) {
        json_response([
            'status' => 'error',
            'message' => 'MySQL belum aktif. Nyalakan MySQL sebelum menghapus data.',
        ], 503);
    }
} else {
    try {
        $check = $pdo->prepare('SELECT COUNT(*) FROM kecelakaan_lalin WHERE id_kasus = ?');
        $check->execute([$idKasus]);
        if ((int)$check->fetchColumn() === 0) {
            json_response(['status' => 'error', 'message' => 'Titik tidak ditemukan di MySQL.'], 404);
        }

        $stmt = $pdo->prepare('DELETE FROM kecelakaan_lalin WHERE id_kasus = ?');
        $stmt->execute([$idKasus]);
        $mysqlDeleted = true;
    } catch (PDOException $e) {
        $mysqlMessage = 'MySQL gagal menghapus: ' . $e->getMessage();
        if (REQUIRE_MYSQL_FOR_WRITE) {
            json_response(['status' => 'error', 'message' => $mysqlMessage], 500);
        }
    }
}

if ($mysqlDeleted) {
    $fileSaved = sync_geojson_from_mysql($pdo);
    if ($fileSaved) {
        json_response([
            'status' => 'success',
            'message' => 'Titik ' . $idKasus . ' berhasil dihapus dari MySQL.',
            'sync' => ['mysql' => true, 'geojson' => true],
        ]);
    }
    json_response([
        'status' => 'warning',
        'message' => 'Terhapus dari MySQL, tetapi sinkronisasi mirror GeoJSON/.js gagal. Periksa izin tulis folder data.',
        'sync' => ['mysql' => true, 'geojson' => false],
    ]);
}

$collection = read_geojson_collection();
$before = count($collection['features']);
$collection['features'] = array_values(array_filter(
    $collection['features'],
    static fn(array $feature): bool => feature_id($feature) !== $idKasus
));
$removedFromFile = count($collection['features']) < $before;
$fileSaved = write_geojson_collection($collection);

if ($fileSaved && $removedFromFile) {
    json_response([
        'status' => 'warning',
        'message' => 'MySQL tidak aktif; titik hanya dihapus dari GeoJSON. ' . $mysqlMessage,
        'sync' => ['mysql' => false, 'geojson' => true],
    ]);
}

json_response(['status' => 'error', 'message' => 'Gagal menghapus dari MySQL maupun GeoJSON.'], 500);
