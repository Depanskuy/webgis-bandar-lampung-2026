<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
start_webgis_session();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $pdo = getPDO();
    json_response([
        'authenticated' => !empty($_SESSION['webgis_admin']),
        'username' => $_SESSION['webgis_user'] ?? null,
        'csrf_token' => csrf_token(),
        'mysql_available' => $pdo !== null,
        'mysql_error' => $pdo === null ? getLastDbError() : null,
        'write_requires_mysql' => REQUIRE_MYSQL_FOR_WRITE,
    ]);
}

$input = read_json_body();
$action = $input['action'] ?? 'login';

if ($action === 'logout') {
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], $params['secure'], $params['httponly']);
    }
    session_destroy();
    json_response(['status' => 'success', 'message' => 'Berhasil keluar dari sesi admin.']);
}

$user = trim((string)($input['username'] ?? ''));
$pass = trim((string)($input['password'] ?? ''));

if ($user !== '' && hash_equals(ADMIN_USER, $user) && hash_equals(ADMIN_PASS, $pass)) {
    session_regenerate_id(true);
    $_SESSION['webgis_admin'] = true;
    $_SESSION['webgis_user'] = $user;
    $_SESSION['webgis_csrf'] = bin2hex(random_bytes(32));

    json_response([
        'status' => 'success',
        'message' => 'Autentikasi berhasil.',
        'username' => $user,
        'csrf_token' => $_SESSION['webgis_csrf'],
    ]);
}

json_response([
    'status' => 'error',
    'message' => 'Username atau kata sandi admin salah.',
], 401);
