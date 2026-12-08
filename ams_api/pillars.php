<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

try {
    if ($method === 'GET') {
        json_ok(['pillars' => build_pillars_from_mvv($pdo)]);
    }

    if ($method === 'PUT' || $method === 'POST') {
        $body = read_json_body();
        $pillars = $body['pillars'] ?? $body;
        if (!is_array($pillars)) {
            json_error('pillars object required', 400);
        }

        $pdo->beginTransaction();
        $mvvVerId = (string)($pillars['mvvVersionId'] ?? $body['mvvVersionId'] ?? resolve_obe_active_version($pdo, 'mvv', 'MVV-2025'));

        $existingByType = [];
        $existingCoreByTitle = [];
        $st = $pdo->prepare('SELECT * FROM obe_mvv_statements WHERE version_id = ? ORDER BY sort_order ASC');
        $st->execute([$mvvVerId]);
        foreach ($st->fetchAll() as $row) {
            $existingByType[$row['statement_type']][] = $row;
            if ($row['statement_type'] === 'core_value') {
                $existingCoreByTitle[strtolower(trim((string)$row['title']))] = $row;
            }
        }

        $upsertSql = is_mysql()
            ? 'INSERT INTO obe_mvv_statements (id, version_id, item_key, code, statement_type, title, statement_text, status, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE
                 code = VALUES(code), title = VALUES(title), statement_text = VALUES(statement_text),
                 status = VALUES(status), sort_order = VALUES(sort_order)'
            : 'INSERT INTO obe_mvv_statements (id, version_id, item_key, code, statement_type, title, statement_text, status, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET
                 code = excluded.code, title = excluded.title, statement_text = excluded.statement_text,
                 status = excluded.status, sort_order = excluded.sort_order';
        $stmt = $pdo->prepare($upsertSql);

        if (isset($pillars['vision']) && is_string($pillars['vision'])) {
            $ex = $existingByType['vision'][0] ?? null;
            $ik = $ex['item_key'] ?? 'vision';
            $stmt->execute([
                $ex['id'] ?? "{$mvvVerId}:{$ik}",
                $mvvVerId,
                $ik,
                $ex['code'] ?? 'VIS-2025',
                'vision',
                $ex['title'] ?? 'Institutional Vision',
                trim($pillars['vision']),
                $ex['status'] ?? 'Active',
                (int)($ex['sort_order'] ?? 0),
            ]);
        }

        if (isset($pillars['mission']) && is_string($pillars['mission'])) {
            $ex = $existingByType['mission'][0] ?? null;
            $ik = $ex['item_key'] ?? 'mission';
            $stmt->execute([
                $ex['id'] ?? "{$mvvVerId}:{$ik}",
                $mvvVerId,
                $ik,
                $ex['code'] ?? 'MIS-2025',
                'mission',
                $ex['title'] ?? 'Institutional Mission',
                trim($pillars['mission']),
                $ex['status'] ?? 'Active',
                (int)($ex['sort_order'] ?? 1),
            ]);
        }

        if (isset($pillars['soeGoal']) && is_string($pillars['soeGoal'])) {
            $ex = $existingByType['soe_goal'][0] ?? null;
            $ik = $ex['item_key'] ?? 'soe_goal';
            $stmt->execute([
                $ex['id'] ?? "{$mvvVerId}:{$ik}",
                $mvvVerId,
                $ik,
                $ex['code'] ?? 'SOE-2025',
                'soe_goal',
                $ex['title'] ?? 'School of Engineering Goal',
                trim($pillars['soeGoal']),
                $ex['status'] ?? 'Active',
                (int)($ex['sort_order'] ?? 6),
            ]);
        }

        if (isset($pillars['values']) && is_string($pillars['values'])) {
            $lines = array_values(array_filter(array_map('trim', preg_split('/\r?\n/', $pillars['values']) ?: [])));
            foreach ($lines as $idx => $line) {
                $clean = ltrim($line, "•-* \t");
                $parts = explode(':', $clean, 2);
                $title = trim($parts[0]);
                $text = count($parts) === 2 ? trim($parts[1]) : $title;
                if ($title === '') continue;
                $ex = $existingCoreByTitle[strtolower($title)] ?? ($existingByType['core_value'][$idx] ?? null);
                $ik = $ex['item_key'] ?? ('cv_' . strtolower((string)preg_replace('/[^a-z0-9]+/i', '_', $title)));
                $stmt->execute([
                    $ex['id'] ?? "{$mvvVerId}:{$ik}",
                    $mvvVerId,
                    $ik,
                    $ex['code'] ?? ('VAL-' . ($idx + 1)),
                    'core_value',
                    $title,
                    $text,
                    $ex['status'] ?? 'Active',
                    (int)($ex['sort_order'] ?? (2 + $idx)),
                ]);
            }
        }

        if (isset($pillars['gas']) && is_array($pillars['gas'])) {
            $gaVerId = resolve_obe_active_version($pdo, 'ga', 'GA-2024');
            $gaUpSql = is_mysql()
                ? 'INSERT INTO obe_graduate_attributes (id, version_id, item_key, code, domain, title, description, governing_level, core_value_focus, status, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON DUPLICATE KEY UPDATE
                     code = VALUES(code), domain = VALUES(domain), title = VALUES(title), description = VALUES(description),
                     governing_level = VALUES(governing_level), core_value_focus = VALUES(core_value_focus), status = VALUES(status), sort_order = VALUES(sort_order)'
                : 'INSERT INTO obe_graduate_attributes (id, version_id, item_key, code, domain, title, description, governing_level, core_value_focus, status, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(id) DO UPDATE SET
                     code = excluded.code, domain = excluded.domain, title = excluded.title, description = excluded.description,
                     governing_level = excluded.governing_level, core_value_focus = excluded.core_value_focus, status = excluded.status, sort_order = excluded.sort_order';
            $gaStmt = $pdo->prepare($gaUpSql);
            foreach ($pillars['gas'] as $idx => $ga) {
                $k = (string)($ga['id'] ?? ($idx + 1));
                $gaStmt->execute([
                    "{$gaVerId}:{$k}",
                    $gaVerId,
                    $k,
                    (string)($ga['code'] ?? 'GA ' . ($idx + 1)),
                    (string)($ga['domain'] ?? $ga['category'] ?? ''),
                    (string)($ga['title'] ?? ''),
                    (string)($ga['desc'] ?? $ga['description'] ?? ''),
                    (string)($ga['governingLevel'] ?? 'Institutional'),
                    (string)($ga['coreValueFocus'] ?? ''),
                    (string)($ga['status'] ?? 'Active'),
                    $idx,
                ]);
            }
        }

        $pdo->commit();
        json_ok(['updated' => true, 'pillars' => build_pillars_from_mvv($pdo)]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_error($e->getMessage(), 500);
}
