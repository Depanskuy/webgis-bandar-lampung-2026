<?php
declare(strict_types=1);

function env_value(string $key, string $default): string
{
    $value = getenv($key);
    return $value === false || $value === '' ? $default : $value;
}

function env_bool(string $key, bool $default): bool
{
    $value = getenv($key);
    if ($value === false || $value === '') {
        return $default;
    }
    return filter_var($value, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE) ?? $default;
}

define('DB_HOST', env_value('WEBGIS_DB_HOST', '127.0.0.1'));
define('DB_NAME', env_value('WEBGIS_DB_NAME', 'db_webgis_balam'));
define('DB_USER', env_value('WEBGIS_DB_USER', 'root'));
define('DB_PASS', env_value('WEBGIS_DB_PASS', ''));

define('ADMIN_USER', env_value('WEBGIS_ADMIN_USER', 'admin'));
define('ADMIN_PASS', env_value('WEBGIS_ADMIN_PASS', 'balam2026'));

// Operasi tulis wajib MySQL. Set WEBGIS_REQUIRE_MYSQL_FOR_WRITE=0 untuk mode
// GeoJSON-only saat PHP dijalankan tanpa MySQL.
define('REQUIRE_MYSQL_FOR_WRITE', env_bool('WEBGIS_REQUIRE_MYSQL_FOR_WRITE', true));

date_default_timezone_set(env_value('WEBGIS_TIMEZONE', 'Asia/Jakarta'));

function getPDO(): ?PDO
{
    static $pdo = null;
    static $attempted = false;

    if ($attempted) {
        return $pdo;
    }
    $attempted = true;

    try {
        $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4';
        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    } catch (Throwable $e) {
        $pdo = null;
    }

    return $pdo;
}

function start_webgis_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }

    $secure = isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => $secure,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function json_response(array $payload, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function csrf_token(): string
{
    start_webgis_session();
    if (empty($_SESSION['webgis_csrf'])) {
        $_SESSION['webgis_csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['webgis_csrf'];
}

function require_admin(): void
{
    start_webgis_session();
    if (empty($_SESSION['webgis_admin'])) {
        json_response([
            'status' => 'error',
            'message' => 'Sesi berakhir. Silakan login kembali.',
        ], 401);
    }
}

function require_csrf(): void
{
    start_webgis_session();
    $token = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (empty($_SESSION['webgis_csrf']) || !hash_equals($_SESSION['webgis_csrf'], $token)) {
        json_response([
            'status' => 'error',
            'message' => 'Token keamanan tidak valid. Muat ulang dashboard.',
        ], 403);
    }
}

function allowed_severity(): array
{
    return ['Meninggal Dunia', 'Luka Berat', 'Luka Ringan', 'Kerugian Materi'];
}

function allowed_status(): array
{
    return ['media', 'sosmed', 'terverifikasi polisi', 'dugaan'];
}

function allowed_jenis(): array
{
    return [
        'Laka Tunggal',
        'Tabrakan Beruntun',
        'Laka Roda Dua',
        'Insiden Kendaraan/Terbakar',
        'Laka Perlintasan Rel',
        'Insiden Kendaraan',
    ];
}

function valid_date(?string $value): bool
{
    if (!$value) {
        return false;
    }
    $date = DateTime::createFromFormat('!Y-m-d', $value);
    return $date instanceof DateTime && $date->format('Y-m-d') === $value;
}

function valid_coordinate(float $lat, float $lng): bool
{
    return $lat >= -5.70 && $lat <= -5.10 && $lng >= 104.90 && $lng <= 105.60;
}

function read_json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function geojson_paths(): array
{
    $dataDir = dirname(__DIR__) . '/data';
    return [
        'geojson' => $dataDir . '/kecelakaan_bandar_lampung_2026_web.geojson',
        'js' => $dataDir . '/kecelakaan_bandar_lampung_2026_web.js',
    ];
}

function read_geojson_collection(): array
{
    $paths = geojson_paths();
    if (!is_file($paths['geojson'])) {
        return ['type' => 'FeatureCollection', 'features' => []];
    }

    $raw = file_get_contents($paths['geojson']);
    $decoded = $raw === false ? null : json_decode($raw, true);
    if (!is_array($decoded) || !isset($decoded['features']) || !is_array($decoded['features'])) {
        return ['type' => 'FeatureCollection', 'features' => []];
    }

    return $decoded;
}

function write_geojson_collection(array $collection): bool
{
    $paths = geojson_paths();
    $json = json_encode($collection, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        return false;
    }

    $tmp = $paths['geojson'] . '.tmp';
    if (file_put_contents($tmp, $json, LOCK_EX) === false) {
        return false;
    }
    if (!rename($tmp, $paths['geojson'])) {
        @unlink($tmp);
        return false;
    }

    $js = 'window.KECELAKAAN_DATA = ' . $json . ";\n";
    return file_put_contents($paths['js'], $js, LOCK_EX) !== false;
}

function feature_id(array $feature): string
{
    $props = $feature['properties'] ?? [];
    return (string)($props['id_kasus'] ?? $props['id_kejadian'] ?? '');
}
