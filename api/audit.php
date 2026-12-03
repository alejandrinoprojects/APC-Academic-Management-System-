<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

try {
    if ($method === 'GET') {
        $stmt = $pdo->prepare('SELECT * FROM audit_logs ORDER BY id ASC');
        $stmt->execute();
        $rows = array_map(function ($r) {
            return [
                'id' => (int)$r['id'],
                'ts' => $r['ts'],
                'role' => $r['role'],
                'action' => $r['action'],
                'entity' => $r['entity'],
                'summary' => $r['summary'] ?? '',
                'diff' => $r['diff_json'] ? json_decode($r['diff_json'], true) : null,
                'hash' => $r['record_hash'] ?? '',
            ];
        }, $stmt->fetchAll());
        json_ok(['auditLogs' => $rows]);
    }

    if ($method === 'POST') {
        $body = read_json_body();
        $entry = $body['entry'] ?? $body;
        if (empty($entry['action']) || empty($entry['entity'])) {
            json_error('action and entity required', 400);
        }
        $stmt = $pdo->prepare(
            'INSERT INTO audit_logs (record_hash, ts, role, action, entity, summary, diff_json)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            (string)($entry['hash'] ?? ('REC-' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 6)))),
            (string)($entry['ts'] ?? date('Y-m-d H:i:s')),
            (string)($entry['role'] ?? 'System'),
            (string)$entry['action'],
            (string)$entry['entity'],
            (string)($entry['summary'] ?? ''),
            isset($entry['diff']) && $entry['diff'] !== null ? json_encode($entry['diff'], JSON_UNESCAPED_UNICODE) : null,
        ]);
        json_ok(['id' => (int)$pdo->lastInsertId()], 201);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    json_error($e->getMessage(), 500);
}
