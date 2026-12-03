<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

function sync_obe_items_table(PDO $pdo, string $table, string $versionId, array $items): void {
    $incomingKeys = [];
    foreach ($items as $idx => $it) {
        $incomingKeys[] = (string)($it['id'] ?? ($idx + 1));
    }

    if (empty($incomingKeys)) {
        $pdo->prepare("DELETE FROM {$table} WHERE version_id = ?")->execute([$versionId]);
    } else {
        $placeholders = implode(',', array_fill(0, count($incomingKeys), '?'));
        $del = $pdo->prepare("DELETE FROM {$table} WHERE version_id = ? AND item_key NOT IN ({$placeholders})");
        $del->execute(array_merge([$versionId], $incomingKeys));
    }

    $upsertSql = is_mysql()
        ? "INSERT INTO {$table} (id, version_id, item_key, code, domain, title, description, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             code = VALUES(code),
             domain = VALUES(domain),
             title = VALUES(title),
             description = VALUES(description),
             sort_order = VALUES(sort_order)"
        : "INSERT INTO {$table} (id, version_id, item_key, code, domain, title, description, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             code = excluded.code,
             domain = excluded.domain,
             title = excluded.title,
             description = excluded.description,
             sort_order = excluded.sort_order";
    $stmt = $pdo->prepare($upsertSql);

    foreach ($items as $idx => $it) {
        $k = (string)($it['id'] ?? ($idx + 1));
        $stmt->execute([
            $versionId . ':' . $k,
            $versionId,
            $k,
            (string)($it['code'] ?? ''),
            (string)($it['domain'] ?? ''),
            (string)($it['title'] ?? ''),
            (string)($it['desc'] ?? $it['description'] ?? ''),
            $idx,
        ]);
    }

    $pdo->prepare('UPDATE obe_versions SET item_count = ? WHERE id = ?')->execute([count($items), $versionId]);
}

try {
    if ($method === 'GET') {
        $activeGaId = resolve_obe_active_version($pdo, 'ga', 'GA-2024');
        $activePeoId = resolve_obe_active_version($pdo, 'peo', 'PEO-2026');
        $activeSoId = resolve_obe_active_version($pdo, 'so', 'SO-2026');

        $readItems = function (string $table, string $verId) use ($pdo): array {
            $st = $pdo->prepare("SELECT * FROM {$table} WHERE version_id = ? ORDER BY sort_order ASC");
            $st->execute([$verId]);
            return array_map(function ($it) {
                $k = $it['item_key'];
                return [
                    'id' => ctype_digit((string)$k) ? (int)$k : $k,
                    'code' => $it['code'],
                    'domain' => $it['domain'] ?? '',
                    'title' => $it['title'],
                    'desc' => $it['description'] ?? '',
                ];
            }, $st->fetchAll());
        };

        json_ok([
            'gas' => $readItems('obe_graduate_attributes', $activeGaId),
            'peos' => $readItems('obe_peos', $activePeoId),
            'sos' => $readItems('obe_student_outcomes', $activeSoId),
        ]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $body = read_json_body();
        $pdo->beginTransaction();

        if (isset($body['gas']) && is_array($body['gas'])) {
            $verId = resolve_obe_active_version($pdo, 'ga', 'GA-2024');
            sync_obe_items_table($pdo, 'obe_graduate_attributes', $verId, $body['gas']);
        }
        if (isset($body['peos']) && is_array($body['peos'])) {
            $verId = resolve_obe_active_version($pdo, 'peo', 'PEO-2026');
            sync_obe_items_table($pdo, 'obe_peos', $verId, $body['peos']);
        }
        if (isset($body['sos']) && is_array($body['sos'])) {
            $verId = resolve_obe_active_version($pdo, 'so', 'SO-2026');
            sync_obe_items_table($pdo, 'obe_student_outcomes', $verId, $body['sos']);
        }

        $pdo->commit();
        json_ok(['updated' => true]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_error($e->getMessage(), 500);
}
