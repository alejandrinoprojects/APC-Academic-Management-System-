<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

try {
    if ($method === 'GET') {
        $key = $_GET['key'] ?? null;
        if ($key !== null && $key !== '') {
            $stmt = $pdo->prepare('SELECT setting_value FROM app_settings WHERE setting_key = ?');
            $stmt->execute([$key]);
            $row = $stmt->fetch();
            if (!$row) json_ok(['key' => $key, 'value' => null]);
            $decoded = json_decode($row['setting_value'], true);
            json_ok(['key' => $key, 'value' => json_last_error() === JSON_ERROR_NONE ? $decoded : $row['setting_value']]);
        }
        $stmt = $pdo->prepare('SELECT setting_key, setting_value FROM app_settings');
        $stmt->execute();
        $all = [];
        foreach ($stmt->fetchAll() as $r) {
            $decoded = json_decode($r['setting_value'], true);
            $all[$r['setting_key']] = json_last_error() === JSON_ERROR_NONE ? $decoded : $r['setting_value'];
        }
        json_ok(['settings' => $all]);
    }

    if ($method === 'PUT' || $method === 'POST') {
        $body = read_json_body();
        $key = (string)($body['key'] ?? '');
        if ($key === '') json_error('key required', 400);
        $val = $body['value'] ?? null;
        $encoded = is_string($val) ? $val : json_encode($val, JSON_UNESCAPED_UNICODE);
        $sql = is_mysql()
            ? 'INSERT INTO app_settings (setting_key, setting_value, updated_at)
               VALUES (?, ?, NOW())
               ON DUPLICATE KEY UPDATE
                 setting_value = VALUES(setting_value),
                 updated_at = NOW()'
            : 'INSERT INTO app_settings (setting_key, setting_value, updated_at)
               VALUES (?, ?, datetime(\'now\'))
               ON CONFLICT(setting_key) DO UPDATE SET
                 setting_value = excluded.setting_value,
                 updated_at = datetime(\'now\')';
        $stmt = $pdo->prepare($sql);
        $stmt->execute([$key, $encoded]);
        json_ok(['key' => $key, 'saved' => true]);
    }

    if ($method === 'DELETE') {
        $key = (string)($_GET['key'] ?? '');
        if ($key === '') json_error('key required', 400);
        $stmt = $pdo->prepare('DELETE FROM app_settings WHERE setting_key = ?');
        $stmt->execute([$key]);
        json_ok(['deleted' => $stmt->rowCount()]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    json_error($e->getMessage(), 500);
}
