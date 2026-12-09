<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

$pdo = getPDO();
$queryError = getLastDbError();

if ($pdo !== null) {
    try {
        $features = fetch_mysql_features($pdo);

        json_response([
            'type' => 'FeatureCollection',
            'source_engine' => 'mysql',
            'generated_at' => date('c'),
            'count' => count($features),
            'features' => $features,
        ]);
    } catch (Throwable $e) {
        $queryError = $e->getMessage();
    }
}

$collection = read_geojson_collection();
$collection['source_engine'] = 'geojson_file';
$collection['generated_at'] = date('c');
$collection['count'] = count($collection['features'] ?? []);
if ($queryError !== null) {
    $collection['mysql_error'] = $queryError;
}
json_response($collection);
