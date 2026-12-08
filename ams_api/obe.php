<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

function resolve_letter_code(string $k): string {
    $letters = 'abcdefghijklmnopqrstuvwxyz';
    $trim = strtolower(trim($k));
    if (ctype_digit($trim)) {
        $idx = (int)$trim - 1;
        if ($idx >= 0 && $idx < 26) return $letters[$idx];
    }
    return preg_replace('/[^a-z0-9]+/', '', $trim) ?: 'a';
}

function ensure_outcome_definition(PDO $pdo, string $table, string $versionId, string $letterCode, int $idx): string {
    if ($table === 'obe_graduate_attributes') {
        $defId = 'GA-' . $letterCode;
        $sql = is_mysql()
            ? 'INSERT IGNORE INTO ga_definitions (id, letter_code, code, governing_level, sort_order) VALUES (?, ?, ?, ?, ?)'
            : 'INSERT OR IGNORE INTO ga_definitions (id, letter_code, code, governing_level, sort_order) VALUES (?, ?, ?, ?, ?)';
        $pdo->prepare($sql)->execute([$defId, $letterCode, $defId, 'Institutional', $idx]);
        return $defId;
    }
    $vStmt = $pdo->prepare('SELECT COALESCE(program_code, \'BSCpE\') FROM obe_versions WHERE id = ? LIMIT 1');
    $vStmt->execute([$versionId]);
    $prog = (string)($vStmt->fetchColumn() ?: 'BSCpE');
    if ($table === 'obe_peos') {
        $defId = "{$prog}:PEO-{$letterCode}";
        $sql = is_mysql()
            ? 'INSERT IGNORE INTO peo_definitions (id, program_code, letter_code, code, sort_order) VALUES (?, ?, ?, ?, ?)'
            : 'INSERT OR IGNORE INTO peo_definitions (id, program_code, letter_code, code, sort_order) VALUES (?, ?, ?, ?, ?)';
        $pdo->prepare($sql)->execute([$defId, $prog, $letterCode, "PEO-{$letterCode}", $idx]);
        return $defId;
    }
    $defId = "{$prog}:SO-{$letterCode}";
    $sql = is_mysql()
        ? 'INSERT IGNORE INTO so_definitions (id, program_code, letter_code, code, sort_order) VALUES (?, ?, ?, ?, ?)'
        : 'INSERT OR IGNORE INTO so_definitions (id, program_code, letter_code, code, sort_order) VALUES (?, ?, ?, ?, ?)';
    $pdo->prepare($sql)->execute([$defId, $prog, $letterCode, "SO-{$letterCode}", $idx]);
    return $defId;
}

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

    $vMetaStmt = $pdo->prepare('SELECT version_year, is_locked FROM obe_versions WHERE id = ? LIMIT 1');
    $vMetaStmt->execute([$versionId]);
    $vMeta = $vMetaStmt->fetch() ?: ['version_year' => (int)date('Y'), 'is_locked' => 0];
    $verYear = (int)($vMeta['version_year'] ?? date('Y'));
    $isLocked = (int)($vMeta['is_locked'] ?? 0);

    $defCol = $table === 'obe_graduate_attributes'
        ? 'ga_definition_id'
        : ($table === 'obe_peos' ? 'peo_definition_id' : 'so_definition_id');

    $nextVerNum = function (string $defId, string $itemId) use ($pdo, $table, $defCol): int {
        $cur = $pdo->prepare("SELECT item_version_number FROM {$table} WHERE id = ? LIMIT 1");
        $cur->execute([$itemId]);
        $existingNum = $cur->fetchColumn();
        if ($existingNum !== false && $existingNum !== null) {
            return (int)$existingNum;
        }
        $mx = $pdo->prepare("SELECT COALESCE(MAX(item_version_number), 0) FROM {$table} WHERE {$defCol} = ?");
        $mx->execute([$defId]);
        return (int)$mx->fetchColumn() + 1;
    };

    if ($table === 'obe_graduate_attributes') {
        $upsertSql = is_mysql()
            ? 'INSERT INTO obe_graduate_attributes (id, ga_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, domain, title, description, governing_level, core_value_focus, status, is_locked, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE
                 letter_code = VALUES(letter_code), code = VALUES(code), domain = VALUES(domain), title = VALUES(title), description = VALUES(description),
                 governing_level = VALUES(governing_level), core_value_focus = VALUES(core_value_focus), status = VALUES(status), sort_order = VALUES(sort_order)'
            : 'INSERT INTO obe_graduate_attributes (id, ga_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, domain, title, description, governing_level, core_value_focus, status, is_locked, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET
                 letter_code = excluded.letter_code, code = excluded.code, domain = excluded.domain, title = excluded.title, description = excluded.description,
                 governing_level = excluded.governing_level, core_value_focus = excluded.core_value_focus, status = excluded.status, sort_order = excluded.sort_order';
        $stmt = $pdo->prepare($upsertSql);
        foreach ($items as $idx => $it) {
            $k = (string)($it['id'] ?? ($idx + 1));
            $let = resolve_letter_code($k);
            $defId = ensure_outcome_definition($pdo, $table, $versionId, $let, $idx);
            $itemId = $versionId . ':' . $k;
            $vNum = $nextVerNum($defId, $itemId);
            $codeStr = (string)($it['code'] ?? "GA-{$let}");
            $stmt->execute([
                $itemId, $defId, $versionId, $k, $let, $codeStr, $vNum, "{$codeStr} v{$vNum}", $verYear,
                (string)($it['domain'] ?? $it['category'] ?? ''),
                (string)($it['title'] ?? ''),
                (string)($it['desc'] ?? $it['description'] ?? ''),
                (string)($it['governingLevel'] ?? 'Institutional'),
                (string)($it['coreValueFocus'] ?? ''),
                (string)($it['status'] ?? 'Active'),
                $isLocked,
                $idx,
            ]);
        }
        return;
    }

    if ($table === 'obe_student_outcomes') {
        $upsertSql = is_mysql()
            ? 'INSERT INTO obe_student_outcomes (id, so_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, domain, title, description, target_horizon, statutory_basis, status, is_locked, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE
                 letter_code = VALUES(letter_code), code = VALUES(code), domain = VALUES(domain), title = VALUES(title), description = VALUES(description),
                 target_horizon = VALUES(target_horizon), statutory_basis = VALUES(statutory_basis), status = VALUES(status), sort_order = VALUES(sort_order)'
            : 'INSERT INTO obe_student_outcomes (id, so_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, domain, title, description, target_horizon, statutory_basis, status, is_locked, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET
                 letter_code = excluded.letter_code, code = excluded.code, domain = excluded.domain, title = excluded.title, description = excluded.description,
                 target_horizon = excluded.target_horizon, statutory_basis = excluded.statutory_basis, status = excluded.status, sort_order = excluded.sort_order';
        $stmt = $pdo->prepare($upsertSql);
        foreach ($items as $idx => $it) {
            $k = (string)($it['id'] ?? ($idx + 1));
            $let = resolve_letter_code($k);
            $defId = ensure_outcome_definition($pdo, $table, $versionId, $let, $idx);
            $itemId = $versionId . ':' . $k;
            $vNum = $nextVerNum($defId, $itemId);
            $codeStr = (string)($it['code'] ?? "SO-{$let}");
            $stmt->execute([
                $itemId, $defId, $versionId, $k, $let, $codeStr, $vNum, "{$codeStr} v{$vNum}", $verYear,
                (string)($it['domain'] ?? ''),
                (string)($it['title'] ?? ''),
                (string)($it['desc'] ?? $it['description'] ?? ''),
                (string)($it['targetHorizon'] ?? 'By Graduation'),
                (string)($it['statutoryBasis'] ?? 'CHED CMO No. 92, s. 2017 § 6.2'),
                (string)($it['status'] ?? 'Active'),
                $isLocked,
                $idx,
            ]);
        }
        return;
    }

    $upsertSql = is_mysql()
        ? "INSERT INTO {$table} (id, peo_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, domain, title, description, status, is_locked, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             letter_code = VALUES(letter_code), code = VALUES(code), domain = VALUES(domain), title = VALUES(title), description = VALUES(description), status = VALUES(status), sort_order = VALUES(sort_order)"
        : "INSERT INTO {$table} (id, peo_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, domain, title, description, status, is_locked, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             letter_code = excluded.letter_code, code = excluded.code, domain = excluded.domain, title = excluded.title, description = excluded.description, status = excluded.status, sort_order = excluded.sort_order";
    $stmt = $pdo->prepare($upsertSql);

    foreach ($items as $idx => $it) {
        $k = (string)($it['id'] ?? ($idx + 1));
        $let = resolve_letter_code($k);
        $defId = ensure_outcome_definition($pdo, $table, $versionId, $let, $idx);
        $itemId = $versionId . ':' . $k;
        $vNum = $nextVerNum($defId, $itemId);
        $codeStr = (string)($it['code'] ?? "PEO-{$let}");
        $stmt->execute([
            $itemId, $defId, $versionId, $k, $let, $codeStr, $vNum, "{$codeStr} v{$vNum}", $verYear,
            (string)($it['domain'] ?? ''),
            (string)($it['title'] ?? ''),
            (string)($it['desc'] ?? $it['description'] ?? ''),
            (string)($it['status'] ?? 'Active'),
            $isLocked,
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
                'curriculumMapId' => $r['curriculum_map_id'],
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
                'curriculumMapId' => $r['curriculum_map_id'],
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

        $iedProgram = isset($_GET['program']) ? trim((string)$_GET['program']) : null;
        json_ok([
            'gas' => $itemsByVer['ga'][$activeGaId] ?? [],
            'peos' => $itemsByVer['peo'][$activePeoId] ?? [],
            'sos' => $itemsByVer['so'][$activeSoId] ?? [],
            'mvvStatements' => $mvvStatements,
            'soPeoMappings' => $soPeoMappings,
            'peoGaMappings' => $peoGaMappings,
            'iedAudit' => fetch_obe_ied_audit($pdo, $iedProgram),
        ]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $body = read_json_body();
        $action = (string)($body['action'] ?? '');

        if ($action === 'create_item_version') {
            $domain = strtolower(trim((string)($body['domain'] ?? '')));
            $defId = trim((string)($body['definitionId'] ?? ''));
            if (!in_array($domain, ['ga', 'peo', 'so', 'clo'], true) || $defId === '') {
                json_error('Valid domain (ga, peo, so, clo) and definitionId are required', 400);
            }
            $pdo->beginTransaction();
            $cfg = [
                'ga'  => ['def' => 'ga_definitions',  'tbl' => 'obe_graduate_attributes', 'col' => 'ga_definition_id'],
                'peo' => ['def' => 'peo_definitions', 'tbl' => 'obe_peos',                'col' => 'peo_definition_id'],
                'so'  => ['def' => 'so_definitions',  'tbl' => 'obe_student_outcomes',    'col' => 'so_definition_id'],
                'clo' => ['def' => 'clo_definitions', 'tbl' => 'course_learning_outcomes','col' => 'clo_definition_id'],
            ][$domain];
            $dStmt = $pdo->prepare("SELECT * FROM {$cfg['def']} WHERE id = ? LIMIT 1");
            $dStmt->execute([$defId]);
            $defRow = $dStmt->fetch();
            if (!$defRow) {
                $pdo->rollBack();
                json_error("Definition '{$defId}' not found", 404);
            }
            $mxStmt = $pdo->prepare("SELECT COALESCE(MAX(item_version_number), 0) FROM {$cfg['tbl']} WHERE {$cfg['col']} = ?");
            $mxStmt->execute([$defId]);
            $nextNum = (int)$mxStmt->fetchColumn() + 1;
            $code = (string)$defRow['code'];
            $let = (string)$defRow['letter_code'];
            $newLabel = "{$code} v{$nextNum}";
            $newId = "{$defId}:v{$nextNum}";
            $verYear = isset($body['versionYear']) && is_numeric($body['versionYear']) ? (int)$body['versionYear'] : (int)date('Y');
            $parentItemId = !empty($body['parentItemId']) ? (string)$body['parentItemId'] : null;

            if ($domain === 'clo') {
                $courseId = (int)$defRow['course_id'];
                $cloVerId = !empty($body['versionId']) ? (string)$body['versionId'] : null;
                $ins = $pdo->prepare(
                    "INSERT INTO course_learning_outcomes
                     (id, clo_definition_id, clo_version_id, course_id, item_key, letter_code, code,
                      item_version_number, item_version_label, version_year, parent_item_id, statement, cognitive_level, status, is_locked, sort_order)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)"
                );
                $ins->execute([
                    $newId, $defId, $cloVerId, $courseId, $let, $let, $code,
                    $nextNum, $newLabel, $verYear, $parentItemId,
                    (string)($body['statement'] ?? $body['title'] ?? ''),
                    (string)($body['cognitiveLevel'] ?? 'Apply'),
                    (string)($body['status'] ?? 'Draft Variant'),
                    (int)$defRow['sort_order'],
                ]);
            } elseif ($domain === 'ga') {
                $ins = $pdo->prepare(
                    "INSERT INTO obe_graduate_attributes
                     (id, ga_definition_id, version_id, item_key, letter_code, code,
                      item_version_number, item_version_label, version_year, parent_item_id, domain, title, description, governing_level, core_value_focus, status, is_locked, sort_order)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)"
                );
                $ins->execute([
                    $newId, $defId, !empty($body['versionId']) ? (string)$body['versionId'] : null,
                    (string)($defRow['sort_order'] + 1), $let, $code,
                    $nextNum, $newLabel, $verYear, $parentItemId,
                    (string)($body['itemDomain'] ?? ''), (string)($body['title'] ?? ''), (string)($body['description'] ?? $body['desc'] ?? ''),
                    (string)($defRow['governing_level'] ?? 'Institutional'), (string)($body['coreValueFocus'] ?? ''),
                    (string)($body['status'] ?? 'Draft Variant'), (int)$defRow['sort_order'],
                ]);
            } elseif ($domain === 'peo') {
                $ins = $pdo->prepare(
                    "INSERT INTO obe_peos
                     (id, peo_definition_id, version_id, item_key, letter_code, code,
                      item_version_number, item_version_label, version_year, parent_item_id, domain, title, description, status, is_locked, sort_order)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)"
                );
                $ins->execute([
                    $newId, $defId, !empty($body['versionId']) ? (string)$body['versionId'] : null,
                    (string)($defRow['sort_order'] + 1), $let, $code,
                    $nextNum, $newLabel, $verYear, $parentItemId,
                    (string)($body['itemDomain'] ?? ''), (string)($body['title'] ?? ''), (string)($body['description'] ?? $body['desc'] ?? ''),
                    (string)($body['status'] ?? 'Draft Variant'), (int)$defRow['sort_order'],
                ]);
            } else {
                $ins = $pdo->prepare(
                    "INSERT INTO obe_student_outcomes
                     (id, so_definition_id, version_id, item_key, letter_code, code,
                      item_version_number, item_version_label, version_year, parent_item_id, domain, title, description, target_horizon, statutory_basis, status, is_locked, sort_order)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)"
                );
                $ins->execute([
                    $newId, $defId, !empty($body['versionId']) ? (string)$body['versionId'] : null,
                    $let, $let, $code,
                    $nextNum, $newLabel, $verYear, $parentItemId,
                    (string)($body['itemDomain'] ?? ''), (string)($body['title'] ?? ''), (string)($body['description'] ?? $body['desc'] ?? ''),
                    (string)($body['targetHorizon'] ?? 'By Graduation'), (string)($body['statutoryBasis'] ?? 'CHED CMO No. 92, s. 2017 § 6.2'),
                    (string)($body['status'] ?? 'Draft Variant'), (int)$defRow['sort_order'],
                ]);
            }

            $pdo->commit();
            json_ok(['created' => true, 'itemId' => $newId, 'itemVersionNumber' => $nextNum, 'itemVersionLabel' => $newLabel]);
        }

        $pdo->beginTransaction();

        if (isset($body['gas']) && is_array($body['gas'])) {
            $verId = (string)($body['gaVersionId'] ?? resolve_obe_active_version($pdo, 'ga', 'GA-2024'));
            assert_obe_version_unlocked($pdo, $verId);
            sync_obe_items_table($pdo, 'obe_graduate_attributes', $verId, $body['gas']);
        }
        if (isset($body['peos']) && is_array($body['peos'])) {
            $verId = (string)($body['peoVersionId'] ?? resolve_obe_active_version($pdo, 'peo', 'PEO-2026'));
            assert_obe_version_unlocked($pdo, $verId);
            sync_obe_items_table($pdo, 'obe_peos', $verId, $body['peos']);
        }
        if (isset($body['sos']) && is_array($body['sos'])) {
            $verId = (string)($body['soVersionId'] ?? resolve_obe_active_version($pdo, 'so', 'SO-2026'));
            assert_obe_version_unlocked($pdo, $verId);
            sync_obe_items_table($pdo, 'obe_student_outcomes', $verId, $body['sos']);
        }

        if (isset($body['mvvStatements']) && is_array($body['mvvStatements'])) {
            $mvvVerId = (string)($body['mvvVersionId'] ?? resolve_obe_active_version($pdo, 'mvv', 'MVV-2025'));
            assert_obe_version_unlocked($pdo, $mvvVerId);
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
            $mapId = trim((string)($body['curriculumMapId'] ?? ''));
            if ($mapId === '') {
                $mStmt = $pdo->prepare('SELECT id FROM curriculum_maps WHERE so_version_id = ? AND peo_version_id = ? ORDER BY map_year DESC LIMIT 1');
                $mStmt->execute([$soVer, $peoVer]);
                $mapId = (string)($mStmt->fetchColumn() ?: 'CM-BSCpE-2026');
            }
            assert_curriculum_map_unlocked($pdo, $mapId);

            $soMap = [];
            $st = $pdo->prepare('SELECT id, item_key FROM obe_student_outcomes WHERE version_id = ?');
            $st->execute([$soVer]);
            foreach ($st->fetchAll() as $r) $soMap[strtolower((string)$r['item_key'])] = $r['id'];

            $peoMap = [];
            $st = $pdo->prepare('SELECT id, item_key FROM obe_peos WHERE version_id = ?');
            $st->execute([$peoVer]);
            foreach ($st->fetchAll() as $r) $peoMap[(string)$r['item_key']] = $r['id'];

            if (!empty($soMap) && !empty($peoMap)) {
                $pdo->prepare('DELETE FROM so_peo_mappings WHERE curriculum_map_id = ?')->execute([$mapId]);

                $insSql = is_mysql()
                    ? 'INSERT INTO so_peo_mappings (curriculum_map_id, so_id, peo_id, alignment_notes) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE alignment_notes = VALUES(alignment_notes)'
                    : 'INSERT INTO so_peo_mappings (curriculum_map_id, so_id, peo_id, alignment_notes) VALUES (?, ?, ?, ?) ON CONFLICT(curriculum_map_id, so_id, peo_id) DO UPDATE SET alignment_notes = excluded.alignment_notes';
                $ins = $pdo->prepare($insSql);
                foreach ($body['soPeoLinks'] as $soKey => $peoKeys) {
                    $soId = $soMap[strtolower((string)$soKey)] ?? ($soMap[$soKey] ?? null);
                    if (!$soId || !is_array($peoKeys)) continue;
                    foreach ($peoKeys as $pk) {
                        $peoId = $peoMap[(string)$pk] ?? null;
                        if ($peoId) {
                            $ins->execute([$mapId, $soId, $peoId, 'UI matrix mapping']);
                        }
                    }
                }
            }
        }

        if (isset($body['peoGaLinks']) && is_array($body['peoGaLinks'])) {
            $peoVer = (string)($body['peoVersionId'] ?? resolve_obe_active_version($pdo, 'peo', 'PEO-2026'));
            $gaVer = (string)($body['gaVersionId'] ?? resolve_obe_active_version($pdo, 'ga', 'GA-2024'));
            $mapId = trim((string)($body['curriculumMapId'] ?? ''));
            if ($mapId === '') {
                $mStmt = $pdo->prepare('SELECT id FROM curriculum_maps WHERE peo_version_id = ? AND ga_version_id = ? ORDER BY map_year DESC LIMIT 1');
                $mStmt->execute([$peoVer, $gaVer]);
                $mapId = (string)($mStmt->fetchColumn() ?: 'CM-BSCpE-2026');
            }
            assert_curriculum_map_unlocked($pdo, $mapId);

            $peoMap = [];
            $st = $pdo->prepare('SELECT id, item_key FROM obe_peos WHERE version_id = ?');
            $st->execute([$peoVer]);
            foreach ($st->fetchAll() as $r) $peoMap[(string)$r['item_key']] = $r['id'];

            $gaMap = [];
            $st = $pdo->prepare('SELECT id, item_key FROM obe_graduate_attributes WHERE version_id = ?');
            $st->execute([$gaVer]);
            foreach ($st->fetchAll() as $r) $gaMap[(string)$r['item_key']] = $r['id'];

            if (!empty($peoMap) && !empty($gaMap)) {
                $pdo->prepare('DELETE FROM peo_ga_mappings WHERE curriculum_map_id = ?')->execute([$mapId]);

                $insSql = is_mysql()
                    ? 'INSERT INTO peo_ga_mappings (curriculum_map_id, peo_id, ga_id, alignment_notes) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE alignment_notes = VALUES(alignment_notes)'
                    : 'INSERT INTO peo_ga_mappings (curriculum_map_id, peo_id, ga_id, alignment_notes) VALUES (?, ?, ?, ?) ON CONFLICT(curriculum_map_id, peo_id, ga_id) DO UPDATE SET alignment_notes = excluded.alignment_notes';
                $ins = $pdo->prepare($insSql);
                foreach ($body['peoGaLinks'] as $peoKey => $gaKeys) {
                    $peoId = $peoMap[(string)$peoKey] ?? null;
                    if (!$peoId || !is_array($gaKeys)) continue;
                    foreach ($gaKeys as $gk) {
                        $gaId = $gaMap[(string)$gk] ?? null;
                        if ($gaId) {
                            $ins->execute([$mapId, $peoId, $gaId, 'UI matrix mapping']);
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
