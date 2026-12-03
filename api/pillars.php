<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

try {
    if ($method === 'GET') {
        $stmt = $pdo->prepare('SELECT pillar_key, content_json FROM institutional_pillars');
        $stmt->execute();
        $pillars = [];
        foreach ($stmt->fetchAll() as $r) {
            $pillars[$r['pillar_key']] = json_decode($r['content_json'], true);
        }
        json_ok(['pillars' => $pillars]);
    }

    if ($method === 'PUT' || $method === 'POST') {
        $body = read_json_body();
        $pillars = $body['pillars'] ?? null;
        if (!is_array($pillars)) {
            json_error('pillars object required', 400);
        }
        $pdo->beginTransaction();
        $sql = is_mysql()
            ? 'INSERT INTO institutional_pillars (pillar_key, title, content_json, updated_at)
               VALUES (?, ?, ?, NOW())
               ON DUPLICATE KEY UPDATE
                 title = VALUES(title),
                 content_json = VALUES(content_json),
                 updated_at = NOW()'
            : 'INSERT INTO institutional_pillars (pillar_key, title, content_json, updated_at)
               VALUES (?, ?, ?, datetime(\'now\'))
               ON CONFLICT(pillar_key) DO UPDATE SET
                 title = excluded.title,
                 content_json = excluded.content_json,
                 updated_at = datetime(\'now\')';
        $stmt = $pdo->prepare($sql);
        foreach ($pillars as $k => $v) {
            $title = is_array($v) && isset($v['title']) ? (string)$v['title'] : strtoupper((string)$k);
            $stmt->execute([(string)$k, $title, json_encode($v, JSON_UNESCAPED_UNICODE)]);
        }
        $pdo->commit();
        json_ok(['updated' => true]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_error($e->getMessage(), 500);
}
