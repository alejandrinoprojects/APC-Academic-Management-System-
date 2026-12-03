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

    if ($table === 'obe_graduate_attributes') {
        $upsertSql = is_mysql()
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
        $stmt = $pdo->prepare($upsertSql);
        foreach ($items as $idx => $it) {
            $k = (string)($it['id'] ?? ($idx + 1));
            $stmt->execute([
                $versionId . ':' . $k,
                $versionId,
                $k,
                (string)($it['code'] ?? ''),
                (string)($it['domain'] ?? $it['category'] ?? ''),
                (string)($it['title'] ?? ''),
                (string)($it['desc'] ?? $it['description'] ?? ''),
                (string)($it['governingLevel'] ?? 'Institutional'),
                (string)($it['coreValueFocus'] ?? ''),
                (string)($it['status'] ?? 'Active'),
                $idx,
            ]);
        }
        return;
    }

    if ($table === 'obe_student_outcomes') {
        $upsertSql = is_mysql()
            ? 'INSERT INTO obe_student_outcomes (id, version_id, item_key, code, domain, title, description, target_horizon, statutory_basis, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE
                 code = VALUES(code), domain = VALUES(domain), title = VALUES(title), description = VALUES(description),
                 target_horizon = VALUES(target_horizon), statutory_basis = VALUES(statutory_basis), sort_order = VALUES(sort_order)'
            : 'INSERT INTO obe_student_outcomes (id, version_id, item_key, code, domain, title, description, target_horizon, statutory_basis, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET
                 code = excluded.code, domain = excluded.domain, title = excluded.title, description = excluded.description,
                 target_horizon = excluded.target_horizon, statutory_basis = excluded.statutory_basis, sort_order = excluded.sort_order';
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
                (string)($it['targetHorizon'] ?? 'By Graduation'),
                (string)($it['statutoryBasis'] ?? 'CHED CMO No. 92, s. 2017 § 6.2'),
                $idx,
            ]);
        }
        return;
    }

    $upsertSql = is_mysql()
        ? "INSERT INTO {$table} (id, version_id, item_key, code, domain, title, description, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             code = VALUES(code), domain = VALUES(domain), title = VALUES(title), description = VALUES(description), sort_order = VALUES(sort_order)"
        : "INSERT INTO {$table} (id, version_id, item_key, code, domain, title, description, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             code = excluded.code, domain = excluded.domain, title = excluded.title, description = excluded.description, sort_order = excluded.sort_order";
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
}

try {
    if ($method === 'GET') {
        $activeGaId = $_GET['gaVersionId'] ?? resolve_obe_active_version($pdo, 'ga', 'GA-2024');
        $activePeoId = $_GET['peoVersionId'] ?? resolve_obe_active_version($pdo, 'peo', 'PEO-2026');
        $activeSoId = $_GET['soVersionId'] ?? resolve_obe_active_version($pdo, 'so', 'SO-2026');

        [$versions, $itemsByVer, $mvvStatements] = build_obe_versions_payload($pdo);

        $soPeoMappings = array_map(function ($r) {
            $pk = $r['peo_item_key'];
            return [
                'soId' => $r['so_id'],
                'soVersionId' => $r['so_version_id'],
                'soKey' => $r['so_item_key'],
                'peoId' => $r['peo_id'],
                'peoVersionId' => $r['peo_version_id'],
                'peoKey' => ctype_digit((string)$pk) ? (int)$pk : $pk,
                'alignmentNotes' => $r['alignment_notes'] ?? '',
            ];
        }, $pdo->query(
            'SELECT m.*, so.version_id AS so_version_id, so.item_key AS so_item_key,
                    p.version_id AS peo_version_id, p.item_key AS peo_item_key
             FROM so_peo_mappings m
             JOIN obe_student_outcomes so ON so.id = m.so_id
             JOIN obe_peos p ON p.id = m.peo_id'
        )->fetchAll());

        $peoGaMappings = array_map(function ($r) {
            $pk = $r['peo_item_key'];
            $gk = $r['ga_item_key'];
            return [
                'peoId' => $r['peo_id'],
                'peoVersionId' => $r['peo_version_id'],
                'peoKey' => ctype_digit((string)$pk) ? (int)$pk : $pk,
                'gaId' => $r['ga_id'],
                'gaVersionId' => $r['ga_version_id'],
                'gaKey' => ctype_digit((string)$gk) ? (int)$gk : $gk,
                'alignmentNotes' => $r['alignment_notes'] ?? '',
            ];
        }, $pdo->query(
            'SELECT m.*, p.version_id AS peo_version_id, p.item_key AS peo_item_key,
                    ga.version_id AS ga_version_id, ga.item_key AS ga_item_key
             FROM peo_ga_mappings m
             JOIN obe_peos p ON p.id = m.peo_id
             JOIN obe_graduate_attributes ga ON ga.id = m.ga_id'
        )->fetchAll());

        $gaMvvMappings = array_map(function ($r) {
            $gk = $r['ga_item_key'];
            return [
                'gaId' => $r['ga_id'],
                'gaVersionId' => $r['ga_version_id'],
                'gaKey' => ctype_digit((string)$gk) ? (int)$gk : $gk,
                'statementId' => $r['statement_id'],
                'mvvVersionId' => $r['mvv_version_id'],
                'statementKey' => $r['mvv_item_key'],
                'alignmentNotes' => $r['alignment_notes'] ?? '',
            ];
        }, $pdo->query(
            'SELECT m.*, ga.version_id AS ga_version_id, ga.item_key AS ga_item_key,
                    ms.version_id AS mvv_version_id, ms.item_key AS mvv_item_key
             FROM ga_mvv_mappings m
             JOIN obe_graduate_attributes ga ON ga.id = m.ga_id
             JOIN obe_mvv_statements ms ON ms.id = m.statement_id'
        )->fetchAll());

        json_ok([
            'gas' => $itemsByVer['ga'][$activeGaId] ?? [],
            'peos' => $itemsByVer['peo'][$activePeoId] ?? [],
            'sos' => $itemsByVer['so'][$activeSoId] ?? [],
            'mvvStatements' => $mvvStatements,
            'soPeoMappings' => $soPeoMappings,
            'peoGaMappings' => $peoGaMappings,
            'gaMvvMappings' => $gaMvvMappings,
        ]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $body = read_json_body();
        $pdo->beginTransaction();

        if (isset($body['gas']) && is_array($body['gas'])) {
            $verId = (string)($body['gaVersionId'] ?? resolve_obe_active_version($pdo, 'ga', 'GA-2024'));
            sync_obe_items_table($pdo, 'obe_graduate_attributes', $verId, $body['gas']);
        }
        if (isset($body['peos']) && is_array($body['peos'])) {
            $verId = (string)($body['peoVersionId'] ?? resolve_obe_active_version($pdo, 'peo', 'PEO-2026'));
            sync_obe_items_table($pdo, 'obe_peos', $verId, $body['peos']);
        }
        if (isset($body['sos']) && is_array($body['sos'])) {
            $verId = (string)($body['soVersionId'] ?? resolve_obe_active_version($pdo, 'so', 'SO-2026'));
            sync_obe_items_table($pdo, 'obe_student_outcomes', $verId, $body['sos']);
        }

        if (isset($body['mvvStatements']) && is_array($body['mvvStatements'])) {
            $mvvVerId = (string)($body['mvvVersionId'] ?? resolve_obe_active_version($pdo, 'mvv', 'MVV-2025'));
            $mvvSql = is_mysql()
                ? 'INSERT INTO obe_mvv_statements (id, version_id, item_key, code, statement_type, title, statement_text, status, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON DUPLICATE KEY UPDATE
                     code = VALUES(code), statement_type = VALUES(statement_type), title = VALUES(title),
                     statement_text = VALUES(statement_text), status = VALUES(status), sort_order = VALUES(sort_order)'
                : 'INSERT INTO obe_mvv_statements (id, version_id, item_key, code, statement_type, title, statement_text, status, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(id) DO UPDATE SET
                     code = excluded.code, statement_type = excluded.statement_type, title = excluded.title,
                     statement_text = excluded.statement_text, status = excluded.status, sort_order = excluded.sort_order';
            $mvvStmt = $pdo->prepare($mvvSql);
            foreach ($body['mvvStatements'] as $idx => $ms) {
                $vId = (string)($ms['versionId'] ?? $mvvVerId);
                $iKey = (string)($ms['itemKey'] ?? ($ms['id'] ?? "stmt_{$idx}"));
                $stmtId = (string)($ms['id'] ?? "{$vId}:{$iKey}");
                $mvvStmt->execute([
                    $stmtId,
                    $vId,
                    $iKey,
                    (string)($ms['code'] ?? strtoupper($iKey)),
                    (string)($ms['statementType'] ?? 'core_value'),
                    (string)($ms['title'] ?? ''),
                    (string)($ms['statementText'] ?? $ms['text'] ?? ''),
                    (string)($ms['status'] ?? 'Active'),
                    (int)($ms['sortOrder'] ?? $idx),
                ]);
            }
        }

        if (isset($body['soPeoLinks']) && is_array($body['soPeoLinks'])) {
            $soVer = (string)($body['soVersionId'] ?? resolve_obe_active_version($pdo, 'so', 'SO-2026'));
            $peoVer = (string)($body['peoVersionId'] ?? resolve_obe_active_version($pdo, 'peo', 'PEO-2026'));

            $soMap = [];
            $st = $pdo->prepare('SELECT id, item_key FROM obe_student_outcomes WHERE version_id = ?');
            $st->execute([$soVer]);
            foreach ($st->fetchAll() as $r) $soMap[strtolower((string)$r['item_key'])] = $r['id'];

            $peoMap = [];
            $st = $pdo->prepare('SELECT id, item_key FROM obe_peos WHERE version_id = ?');
            $st->execute([$peoVer]);
            foreach ($st->fetchAll() as $r) $peoMap[(string)$r['item_key']] = $r['id'];

            if (!empty($soMap) && !empty($peoMap)) {
                $soIds = array_values($soMap);
                $peoIds = array_values($peoMap);
                $sp = implode(',', array_fill(0, count($soIds), '?'));
                $pp = implode(',', array_fill(0, count($peoIds), '?'));
                $pdo->prepare("DELETE FROM so_peo_mappings WHERE so_id IN ({$sp}) AND peo_id IN ({$pp})")
                    ->execute(array_merge($soIds, $peoIds));

                $insSql = is_mysql()
                    ? 'INSERT INTO so_peo_mappings (so_id, peo_id, alignment_notes) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE alignment_notes = VALUES(alignment_notes)'
                    : 'INSERT INTO so_peo_mappings (so_id, peo_id, alignment_notes) VALUES (?, ?, ?) ON CONFLICT(so_id, peo_id) DO UPDATE SET alignment_notes = excluded.alignment_notes';
                $ins = $pdo->prepare($insSql);
                foreach ($body['soPeoLinks'] as $soKey => $peoKeys) {
                    $soId = $soMap[strtolower((string)$soKey)] ?? ($soMap[$soKey] ?? null);
                    if (!$soId || !is_array($peoKeys)) continue;
                    foreach ($peoKeys as $pk) {
                        $peoId = $peoMap[(string)$pk] ?? null;
                        if ($peoId) {
                            $ins->execute([$soId, $peoId, 'UI matrix mapping']);
                        }
                    }
                }
            }
        }

        if (isset($body['peoGaLinks']) && is_array($body['peoGaLinks'])) {
            $peoVer = (string)($body['peoVersionId'] ?? resolve_obe_active_version($pdo, 'peo', 'PEO-2026'));
            $gaVer = (string)($body['gaVersionId'] ?? resolve_obe_active_version($pdo, 'ga', 'GA-2024'));

            $peoMap = [];
            $st = $pdo->prepare('SELECT id, item_key FROM obe_peos WHERE version_id = ?');
            $st->execute([$peoVer]);
            foreach ($st->fetchAll() as $r) $peoMap[(string)$r['item_key']] = $r['id'];

            $gaMap = [];
            $st = $pdo->prepare('SELECT id, item_key FROM obe_graduate_attributes WHERE version_id = ?');
            $st->execute([$gaVer]);
            foreach ($st->fetchAll() as $r) $gaMap[(string)$r['item_key']] = $r['id'];

            if (!empty($peoMap) && !empty($gaMap)) {
                $peoIds = array_values($peoMap);
                $gaIds = array_values($gaMap);
                $pp = implode(',', array_fill(0, count($peoIds), '?'));
                $gp = implode(',', array_fill(0, count($gaIds), '?'));
                $pdo->prepare("DELETE FROM peo_ga_mappings WHERE peo_id IN ({$pp}) AND ga_id IN ({$gp})")
                    ->execute(array_merge($peoIds, $gaIds));

                $insSql = is_mysql()
                    ? 'INSERT INTO peo_ga_mappings (peo_id, ga_id, alignment_notes) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE alignment_notes = VALUES(alignment_notes)'
                    : 'INSERT INTO peo_ga_mappings (peo_id, ga_id, alignment_notes) VALUES (?, ?, ?) ON CONFLICT(peo_id, ga_id) DO UPDATE SET alignment_notes = excluded.alignment_notes';
                $ins = $pdo->prepare($insSql);
                foreach ($body['peoGaLinks'] as $peoKey => $gaKeys) {
                    $peoId = $peoMap[(string)$peoKey] ?? null;
                    if (!$peoId || !is_array($gaKeys)) continue;
                    foreach ($gaKeys as $gk) {
                        $gaId = $gaMap[(string)$gk] ?? null;
                        if ($gaId) {
                            $ins->execute([$peoId, $gaId, 'UI matrix mapping']);
                        }
                    }
                }
            }
        }

        if (isset($body['gaMvvLinks']) && is_array($body['gaMvvLinks'])) {
            $gaVer = (string)($body['gaVersionId'] ?? resolve_obe_active_version($pdo, 'ga', 'GA-2024'));
            $mvvVer = (string)($body['mvvVersionId'] ?? resolve_obe_active_version($pdo, 'mvv', 'MVV-2025'));

            $gaMap = [];
            $st = $pdo->prepare('SELECT id, item_key FROM obe_graduate_attributes WHERE version_id = ?');
            $st->execute([$gaVer]);
            foreach ($st->fetchAll() as $r) $gaMap[(string)$r['item_key']] = $r['id'];

            $mvvMap = [];
            $st = $pdo->prepare('SELECT id, item_key FROM obe_mvv_statements WHERE version_id = ?');
            $st->execute([$mvvVer]);
            foreach ($st->fetchAll() as $r) {
                $mvvMap[$r['id']] = $r['id'];
                $mvvMap[$r['item_key']] = $r['id'];
            }

            if (!empty($gaMap) && !empty($mvvMap)) {
                $gaIds = array_values($gaMap);
                $msIds = array_values(array_unique(array_values($mvvMap)));
                $gp = implode(',', array_fill(0, count($gaIds), '?'));
                $mp = implode(',', array_fill(0, count($msIds), '?'));
                $pdo->prepare("DELETE FROM ga_mvv_mappings WHERE ga_id IN ({$gp}) AND statement_id IN ({$mp})")
                    ->execute(array_merge($gaIds, $msIds));

                $insSql = is_mysql()
                    ? 'INSERT INTO ga_mvv_mappings (ga_id, statement_id, alignment_notes) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE alignment_notes = VALUES(alignment_notes)'
                    : 'INSERT INTO ga_mvv_mappings (ga_id, statement_id, alignment_notes) VALUES (?, ?, ?) ON CONFLICT(ga_id, statement_id) DO UPDATE SET alignment_notes = excluded.alignment_notes';
                $ins = $pdo->prepare($insSql);
                foreach ($body['gaMvvLinks'] as $gaKey => $stmtKeys) {
                    $gaId = $gaMap[(string)$gaKey] ?? null;
                    if (!$gaId || !is_array($stmtKeys)) continue;
                    foreach ($stmtKeys as $sk) {
                        $stmtId = $mvvMap[(string)$sk] ?? null;
                        if ($stmtId) {
                            $ins->execute([$gaId, $stmtId, 'UI matrix mapping']);
                        }
                    }
                }
            }
        }

        $pdo->commit();
        json_ok(['updated' => true]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_error($e->getMessage(), 500);
}
