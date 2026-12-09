<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

if (PHP_SAPI !== 'cli') {
    require_admin();
    require_csrf();
}

$pdo = getPDO();
if ($pdo === null) {
    $detail = getLastDbError();
    json_response([
        'status' => 'error',
        'message' => 'Koneksi MySQL gagal. Periksa api/config.php dan pastikan MySQL aktif.' . ($detail ? ' (' . $detail . ')' : ''),
    ], 500);
}

$count = seed_mysql_from_geojson($pdo);

json_response([
    'status' => 'success',
    'message' => "Berhasil menyinkronkan {$count} titik dari GeoJSON ke MySQL.",
    'count' => $count,
]);
