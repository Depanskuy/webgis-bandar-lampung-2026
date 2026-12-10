<?php
declare(strict_types=1);

$envFile = dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . '.env';
$envValues = [];
if (is_file($envFile)) {
    $parsedEnvValues = parse_ini_file($envFile, false, INI_SCANNER_RAW);
    if ($parsedEnvValues === false) {
        throw new RuntimeException('Unable to parse the project .env file.');
    }
    $envValues = $parsedEnvValues;
}
$GLOBALS['WEBGIS_ENV_VALUES'] = $envValues;

function env_value(string $key, string $default): string
{
    $value = getenv($key);
    if ($value === false || $value === '') {
        $value = $GLOBALS['WEBGIS_ENV_VALUES'][$key] ?? '';
    }
    return $value === '' ? $default : (string)$value;
}

function env_bool(string $key, bool $default): bool
{
    $value = getenv($key);
    if ($value === false || $value === '') {
        $value = $GLOBALS['WEBGIS_ENV_VALUES'][$key] ?? '';
    }
    if ($value === '') {
        return $default;
    }
    return filter_var((string)$value, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE) ?? $default;
}

define('DB_HOST', env_value('WEBGIS_DB_HOST', '127.0.0.1'));
define('DB_PORT', env_value('WEBGIS_DB_PORT', '3306'));
define('DB_NAME', env_value('WEBGIS_DB_NAME', 'db_webgis_balam'));
define('DB_USER', env_value('WEBGIS_DB_USER', 'root'));
define('DB_PASS', env_value('WEBGIS_DB_PASS', ''));

define('ADMIN_USER', env_value('WEBGIS_ADMIN_USER', 'admin'));
define('ADMIN_PASS', env_value('WEBGIS_ADMIN_PASS', 'balam2026'));

// Operasi tulis wajib MySQL. Set WEBGIS_REQUIRE_MYSQL_FOR_WRITE=0 untuk mode
// GeoJSON-only saat PHP dijalankan tanpa MySQL.
define('REQUIRE_MYSQL_FOR_WRITE', env_bool('WEBGIS_REQUIRE_MYSQL_FOR_WRITE', true));

date_default_timezone_set(env_value('WEBGIS_TIMEZONE', 'Asia/Jakarta'));

$GLOBALS['WEBGIS_LAST_DB_ERROR'] = null;

function getLastDbError(): ?string
{
    return $GLOBALS['WEBGIS_LAST_DB_ERROR'] ?? null;
}

function create_kecelakaan_table(PDO $pdo): void
{
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS kecelakaan_lalin (
            id INT AUTO_INCREMENT PRIMARY KEY,
            id_kasus VARCHAR(50) NOT NULL UNIQUE,
            id_kejadian VARCHAR(50) DEFAULT NULL,
            tanggal DATE NOT NULL,
            waktu VARCHAR(20) DEFAULT '',
            lokasi_jalan VARCHAR(255) NOT NULL,
            kecamatan VARCHAR(100) NOT NULL,
            kelurahan VARCHAR(100) DEFAULT '-',
            ruas_jalan VARCHAR(255) DEFAULT '',
            titik_patokan VARCHAR(255) DEFAULT '',
            jenis_laka VARCHAR(100) NOT NULL,
            jenis_laka_asli VARCHAR(50) DEFAULT '',
            keparahan ENUM('Meninggal Dunia', 'Luka Berat', 'Luka Ringan', 'Kerugian Materi') NOT NULL DEFAULT 'Kerugian Materi',
            korban_md INT NOT NULL DEFAULT 0,
            korban_luka INT NOT NULL DEFAULT 0,
            meninggal INT NOT NULL DEFAULT 0,
            luka_berat INT NOT NULL DEFAULT 0,
            luka_ringan INT NOT NULL DEFAULT 0,
            kendaraan VARCHAR(255) DEFAULT '-',
            kronologi TEXT,
            penyebab_dominan VARCHAR(255) DEFAULT '-',
            sumber_berita VARCHAR(150) DEFAULT 'Media lokal',
            sumber_url VARCHAR(500) DEFAULT '',
            sumber_sosmed VARCHAR(255) DEFAULT '',
            status_verifikasi VARCHAR(50) DEFAULT 'media',
            akurasi_lokasi VARCHAR(80) DEFAULT 'estimasi patokan',
            kategori VARCHAR(20) DEFAULT 'lalin',
            latitude DECIMAL(10, 7) NOT NULL,
            longitude DECIMAL(11, 7) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
    );
}

function getPDO(): ?PDO
{
    static $pdo = null;
    static $attempted = false;

    if ($attempted) {
        return $pdo;
    }
    $attempted = true;

    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];
    $dsn = 'mysql:host=' . DB_HOST . ';port=' . DB_PORT . ';dbname=' . DB_NAME . ';charset=utf8mb4';

    try {
        $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
        try {
            $pdo->query('SELECT 1 FROM kecelakaan_lalin LIMIT 1');
        } catch (PDOException $tableErr) {
            if ($tableErr->getCode() === '42S02') {
                create_kecelakaan_table($pdo);
                seed_mysql_from_geojson($pdo);
            } else {
                throw $tableErr;
            }
        }
        $GLOBALS['WEBGIS_LAST_DB_ERROR'] = null;
    } catch (PDOException $e) {
        $driverCode = (int)($e->errorInfo[1] ?? 0);
        if ($driverCode === 1049) {
            try {
                $serverDsn = 'mysql:host=' . DB_HOST . ';port=' . DB_PORT . ';charset=utf8mb4';
                $serverPdo = new PDO($serverDsn, DB_USER, DB_PASS, $options);
                $dbIdent = '`' . str_replace('`', '``', DB_NAME) . '`';
                $serverPdo->exec("CREATE DATABASE IF NOT EXISTS {$dbIdent} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
                $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
                create_kecelakaan_table($pdo);
                seed_mysql_from_geojson($pdo);
                $GLOBALS['WEBGIS_LAST_DB_ERROR'] = null;
                return $pdo;
            } catch (Throwable $bootstrapErr) {
                $GLOBALS['WEBGIS_LAST_DB_ERROR'] = $bootstrapErr->getMessage();
                $pdo = null;
                return null;
            }
        }
        $GLOBALS['WEBGIS_LAST_DB_ERROR'] = $e->getMessage();
        $pdo = null;
    } catch (Throwable $e) {
        $GLOBALS['WEBGIS_LAST_DB_ERROR'] = $e->getMessage();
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

function mysql_row_to_feature(array $row): array
{
    $id = (string)$row['id_kasus'];
    return [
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

function fetch_mysql_features(PDO $pdo): array
{
    $stmt = $pdo->query('SELECT * FROM kecelakaan_lalin ORDER BY tanggal DESC, id DESC');
    $rows = $stmt->fetchAll();
    return array_map('mysql_row_to_feature', $rows);
}

function sync_geojson_from_mysql(PDO $pdo): bool
{
    try {
        $features = fetch_mysql_features($pdo);
        return write_geojson_collection([
            'type' => 'FeatureCollection',
            'features' => $features,
        ]);
    } catch (Throwable $e) {
        return false;
    }
}

function seed_mysql_from_geojson(PDO $pdo): int
{
    $collection = read_geojson_collection();
    $features = $collection['features'] ?? [];
    if (!$features) {
        return 0;
    }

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

    return $count;
}
