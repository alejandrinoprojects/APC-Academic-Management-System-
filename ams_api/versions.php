<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

function upsert_curriculum_edition(PDO $pdo, array $ed): string {
    $code = trim((string)($ed['code'] ?? ''));
    if ($code === '') {
        json_error('Edition code is required', 400);
    }

    $progCodes = [];
    foreach ($pdo->query('SELECT code FROM programs')->fetchAll(PDO::FETCH_COLUMN) as $pc) {
        $progCodes[$pc] = true;
    }
    $sysTypes = [];
    foreach ($pdo->query('SELECT id, code FROM system_types')->fetchAll() as $st) {
        $sysTypes[$st['id']] = $st['id'];
        $sysTypes[$st['code']] = $st['id'];
    }
    $edCodes = [];
    foreach ($pdo->query('SELECT code FROM curriculum_editions')->fetchAll(PDO::FETCH_COLUMN) as $ec) {
        $edCodes[$ec] = true;
    }

    $prog = (string)($ed['programCode'] ?? $ed['program_code'] ?? 'BSCpE');
    if (!isset($progCodes[$prog])) $prog = 'BSCpE';
    $sysRaw = (string)($ed['systemTypeId'] ?? $ed['system_type_id'] ?? $ed['systemTypeCode'] ?? 'sys-cms');
    $sysId = $sysTypes[$sysRaw] ?? 'sys-cms';
    $clonedFrom = !empty($ed['clonedFromCode']) && isset($edCodes[(string)$ed['clonedFromCode']])
        ? (string)$ed['clonedFromCode']
        : null;

    $curStmt = $pdo->prepare('SELECT is_locked, curriculum_map_id FROM curriculum_editions WHERE code = ? LIMIT 1');
    $curStmt->execute([$code]);
    $curRow = $curStmt->fetch();
    if ($curRow && (int)$curRow['is_locked'] === 1) {
        json_error("Curriculum edition '{$code}' is locked and cannot be modified. Create a new version instead.", 409);
    }

    $cmapId = $ed['curriculumMapId'] ?? $ed['curriculum_map_id'] ?? ($curRow['curriculum_map_id'] ?? null);
    if ($cmapId !== null && $cmapId !== '') {
        $chkMap = $pdo->prepare('SELECT id FROM curriculum_maps WHERE id = ? LIMIT 1');
        $chkMap->execute([(string)$cmapId]);
        if (!$chkMap->fetchColumn()) {
            $cmapId = null;
        }
    } else {
        $cmapId = null;
    }

    $verYear = isset($ed['versionYear']) && is_numeric($ed['versionYear']) ? (int)$ed['versionYear'] : null;
    if ($verYear === null && preg_match('/(\d{4})/', $code, $ym)) {
        $verYear = (int)$ym[1];
    }
    $revDesc = (string)($ed['revisionDescription'] ?? $ed['revision_description'] ?? '');
    $isLocked = !empty($ed['isLocked']) || !empty($ed['is_locked']) ? 1 : 0;
    $lockedAt = $isLocked ? (is_mysql() ? date('Y-m-d H:i:s') : date('Y-m-d H:i:s')) : null;

    $sql = is_mysql()
        ? 'INSERT INTO curriculum_editions (code, program_code, system_type_id, curriculum_map_id, version_year, title, academic_years, revision_description, status, is_locked, locked_at, cloned_from_code, description, effective_date, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
           ON DUPLICATE KEY UPDATE
             program_code = VALUES(program_code),
             system_type_id = VALUES(system_type_id),
             curriculum_map_id = VALUES(curriculum_map_id),
             version_year = VALUES(version_year),
             title = VALUES(title),
             academic_years = VALUES(academic_years),
             revision_description = VALUES(revision_description),
             status = VALUES(status),
             is_locked = VALUES(is_locked),
             locked_at = VALUES(locked_at),
             cloned_from_code = VALUES(cloned_from_code),
             description = VALUES(description),
             effective_date = VALUES(effective_date),
             updated_at = NOW()'
        : 'INSERT INTO curriculum_editions (code, program_code, system_type_id, curriculum_map_id, version_year, title, academic_years, revision_description, status, is_locked, locked_at, cloned_from_code, description, effective_date, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'), datetime(\'now\'))
           ON CONFLICT(code) DO UPDATE SET
             program_code = excluded.program_code,
             system_type_id = excluded.system_type_id,
             curriculum_map_id = excluded.curriculum_map_id,
             version_year = excluded.version_year,
             title = excluded.title,
             academic_years = excluded.academic_years,
             revision_description = excluded.revision_description,
             status = excluded.status,
             is_locked = excluded.is_locked,
             locked_at = excluded.locked_at,
             cloned_from_code = excluded.cloned_from_code,
             description = excluded.description,
             effective_date = excluded.effective_date,
             updated_at = datetime(\'now\')';

    $pdo->prepare($sql)->execute([
        $code,
        $prog,
        $sysId,
        $cmapId,
        $verYear,
        (string)($ed['title'] ?? "{$code} Curriculum"),
        (string)($ed['academicYears'] ?? $ed['academic_years'] ?? 'AY 2026–2030'),
        $revDesc !== '' ? $revDesc : null,
        (string)($ed['status'] ?? 'Draft'),
        $isLocked,
        $lockedAt,
        $clonedFrom,
        (string)($ed['description'] ?? ''),
        $ed['effectiveDate'] ?? $ed['effective_date'] ?? null,
    ]);

    $cloneSource = trim((string)($ed['cloneCoursesFrom'] ?? ''));
    if ($cloneSource !== '' && isset($edCodes[$cloneSource]) && $cloneSource !== $code) {
        $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM courses WHERE edition_code = ?');
        $cntStmt->execute([$code]);
        if ((int)$cntStmt->fetchColumn() === 0) {
            $srcCoursesStmt = $pdo->prepare('SELECT * FROM courses WHERE edition_code = ? ORDER BY id ASC');
            $srcCoursesStmt->execute([$cloneSource]);
            $srcCourses = $srcCoursesStmt->fetchAll();

            $insC = $pdo->prepare(
                'INSERT INTO courses (edition_code, category_id, ched_benchmark_id, row_num, year, term, col_num, code, title, description, units, lec, lab)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $oldToNewId = [];
            foreach ($srcCourses as $sc) {
                $insC->execute([
                    $code,
                    $sc['category_id'],
                    $sc['ched_benchmark_id'],
                    $sc['row_num'],
                    (int)$sc['year'],
                    (int)$sc['term'],
                    $sc['col_num'],
                    $sc['code'],
                    $sc['title'],
                    $sc['description'],
                    (float)$sc['units'],
                    (float)$sc['lec'],
                    (float)$sc['lab'],
                ]);
                $oldToNewId[(int)$sc['id']] = (int)$pdo->lastInsertId();
            }

            if (!empty($oldToNewId)) {
                $oldIds = array_keys($oldToNewId);
                $ph = implode(',', array_fill(0, count($oldIds), '?'));

                $insReq = $pdo->prepare('INSERT INTO course_requisites (course_id, target_course_id, kind, sort_order) VALUES (?, ?, ?, ?)');
                $reqStmt = $pdo->prepare("SELECT * FROM course_requisites WHERE course_id IN ({$ph})");
                $reqStmt->execute($oldIds);
                foreach ($reqStmt->fetchAll() as $rq) {
                    $newC = $oldToNewId[(int)$rq['course_id']] ?? null;
                    $newT = $oldToNewId[(int)$rq['target_course_id']] ?? null;
                    if ($newC && $newT) {
                        $insReq->execute([$newC, $newT, $rq['kind'], (int)$rq['sort_order']]);
                    }
                }

                $insCso = $pdo->prepare('INSERT INTO course_so_mappings (course_id, so_id, level) VALUES (?, ?, ?)');
                $csoStmt = $pdo->prepare("SELECT * FROM course_so_mappings WHERE course_id IN ({$ph})");
                $csoStmt->execute($oldIds);
                foreach ($csoStmt->fetchAll() as $cm) {
                    $newC = $oldToNewId[(int)$cm['course_id']] ?? null;
                    if ($newC) {
                        $insCso->execute([$newC, $cm['so_id'], $cm['level']]);
                    }
                }
            }
        }
    }

    return $code;
}

try {
    if ($method === 'GET') {
        $maps = fetch_curriculum_maps($pdo);
        [$versions, $_, $mvvStatements] = build_obe_versions_payload($pdo);
        $curriculumEditions = $pdo->query('SELECT * FROM v_curriculum_edition_summary ORDER BY code DESC')->fetchAll();
        $approvalRequests = fetch_approval_requests($pdo);
        json_ok([
            'curriculumMaps' => $maps,
            'versions' => $versions,
            'mvvStatements' => $mvvStatements,
            'curriculumEditions' => $curriculumEditions,
            'approvalRequests' => $approvalRequests,
        ]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $body = read_json_body();
        $actor = resolve_actor_scope($pdo, $body);
        $pdo->beginTransaction();

        $action = strtolower(trim((string)($body['action'] ?? '')));
        if (in_array($action, ['submit_approval', 'approve', 'return'], true)) {
            $targetType = (string)($body['targetType'] ?? 'curriculum_edition');
            $rawEditionCode = $targetType === 'curriculum_edition' ? trim((string)($body['editionCode'] ?? '')) : null;
            $editionCode = null;
            if ($targetType === 'curriculum_edition' && $rawEditionCode !== '') {
                $chkEd = $pdo->prepare('SELECT code, program_code, is_locked, status, curriculum_map_id FROM curriculum_editions WHERE code = ? LIMIT 1');
                $chkEd->execute([$rawEditionCode]);
                $edRow = $chkEd->fetch();
                if (!$edRow) {
                    $altCode = preg_replace('/^([A-Za-z]+)-(\d{4})$/', '$1$2', $rawEditionCode);
                    if ($altCode !== $rawEditionCode) {
                        $chkEd->execute([$altCode]);
                        $edRow = $chkEd->fetch();
                    }
                }
                if (!$edRow) {
                    $pdo->rollBack();
                    json_error("Curriculum edition '{$rawEditionCode}' not found", 404);
                }
                $editionCode = (string)$edRow['code'];
            } else {
                $edRow = null;
            }

            $cmapId = $targetType === 'curriculum_map' ? trim((string)($body['curriculumMapId'] ?? '')) : null;
            $mapRow = null;
            if ($targetType === 'curriculum_map' && $cmapId !== '') {
                $chkMap = $pdo->prepare('SELECT id, program_code, is_locked, status FROM curriculum_maps WHERE id = ? LIMIT 1');
                $chkMap->execute([$cmapId]);
                $mapRow = $chkMap->fetch();
                if (!$mapRow) {
                    $pdo->rollBack();
                    json_error("Curriculum map '{$cmapId}' not found", 404);
                }
            }

            if ($targetType === 'curriculum_edition' && !$editionCode) {
                $pdo->rollBack();
                json_error('editionCode is required for curriculum_edition approval', 400);
            }
            if ($targetType === 'curriculum_map' && !$cmapId) {
                $pdo->rollBack();
                json_error('curriculumMapId is required for curriculum_map approval', 400);
            }

            $actorId = $actor ? $actor['id'] : trim((string)($body['userId'] ?? 'usr-pd-bscpe'));
            $targetProg = $targetType === 'curriculum_edition'
                ? (string)($edRow['program_code'] ?? '')
                : (string)($mapRow['program_code'] ?? '');
            $resolvedSchoolId = '';
            if ($targetProg !== '') {
                $sSt = $pdo->prepare('SELECT school_id FROM programs WHERE code = ? LIMIT 1');
                $sSt->execute([$targetProg]);
                $resolvedSchoolId = (string)($sSt->fetchColumn() ?: '');
            }
            if ($action === 'submit_approval') {
                if ($targetProg !== '') {
                    if ($pdo->inTransaction()) {
                        // Validate before mutating
                    }
                    assert_can_manage_program($pdo, $actor, $targetProg, false);
                }
            } else {
                // approve / return strictly restricted to Admin or ExD of target school
                if ($resolvedSchoolId !== '') {
                    assert_can_manage_school($pdo, $actor, $resolvedSchoolId);
                } elseif ($actor !== null && !in_array($actor['roleId'], ['admin', 'system'], true)) {
                    $pdo->rollBack();
                    json_error('Forbidden: Unable to verify school ownership for approval review.', 403);
                }
            }
            $nowExpr = is_mysql() ? 'NOW()' : "datetime('now')";
            $nowIso = date('Y-m-d H:i:s');

            if ($action === 'submit_approval') {
                if (($edRow && (int)$edRow['is_locked'] === 1) || ($mapRow && (int)$mapRow['is_locked'] === 1)) {
                    $pdo->rollBack();
                    json_error('Locked records cannot be submitted for approval.', 409);
                }
                $schoolId = trim((string)($body['schoolId'] ?? 'soe'));
                $notes = (string)($body['notes'] ?? '');
                if ($targetType === 'curriculum_edition') {
                    $exStmt = $pdo->prepare("SELECT id FROM approval_requests WHERE target_type = 'curriculum_edition' AND edition_code = ? AND status = 'Pending' LIMIT 1");
                    $exStmt->execute([$editionCode]);
                } else {
                    $exStmt = $pdo->prepare("SELECT id FROM approval_requests WHERE target_type = 'curriculum_map' AND curriculum_map_id = ? AND status = 'Pending' LIMIT 1");
                    $exStmt->execute([$cmapId]);
                }
                $existingPendingId = $exStmt->fetchColumn();
                if ($existingPendingId) {
                    $reqId = (string)$existingPendingId;
                    $pdo->prepare("UPDATE approval_requests SET submitted_by_user_id = ?, submitted_at = {$nowExpr}, submission_notes = ? WHERE id = ?")
                        ->execute([$actorId, $notes, $reqId]);
                } else {
                    $reqId = 'APR-' . strtoupper(substr(bin2hex(random_bytes(4)), 0, 8));
                    $pdo->prepare(
                        "INSERT INTO approval_requests (id, target_type, edition_code, curriculum_map_id, school_id, submitted_by_user_id, submitted_at, status, submission_notes)
                         VALUES (?, ?, ?, ?, ?, ?, {$nowExpr}, 'Pending', ?)"
                    )->execute([$reqId, $targetType, $editionCode, $cmapId, $schoolId, $actorId, $notes]);
                }

                if ($targetType === 'curriculum_edition' && $editionCode) {
                    $pdo->prepare("UPDATE curriculum_editions SET status = 'Pending Approval', updated_at = {$nowExpr} WHERE code = ? AND is_locked = 0")->execute([$editionCode]);
                } elseif ($targetType === 'curriculum_map' && $cmapId) {
                    $pdo->prepare("UPDATE curriculum_maps SET status = 'Pending Approval' WHERE id = ? AND is_locked = 0")->execute([$cmapId]);
                }
                $pdo->commit();
                json_ok([
                    'id' => $reqId,
                    'status' => 'Pending',
                    'approvalRequests' => fetch_approval_requests($pdo),
                    'curriculumEditions' => $pdo->query('SELECT * FROM v_curriculum_edition_summary ORDER BY code DESC')->fetchAll(),
                    'curriculumMaps' => fetch_curriculum_maps($pdo),
                ]);
            } elseif ($action === 'approve') {
                $reqId = trim((string)($body['requestId'] ?? ''));
                $remarks = (string)($body['remarks'] ?? 'Approved and locked by Executive Director.');
                $schoolId = trim((string)($body['schoolId'] ?? 'soe'));
                $updatedRows = 0;
                if ($reqId !== '') {
                    $st = $pdo->prepare("UPDATE approval_requests SET status = 'Approved', reviewed_by_user_id = ?, reviewed_at = {$nowExpr}, review_remarks = ? WHERE id = ?");
                    $st->execute([$actorId, $remarks, $reqId]);
                    $updatedRows = $st->rowCount();
                } else {
                    if ($targetType === 'curriculum_edition') {
                        $st = $pdo->prepare("UPDATE approval_requests SET status = 'Approved', reviewed_by_user_id = ?, reviewed_at = {$nowExpr}, review_remarks = ? WHERE target_type = 'curriculum_edition' AND edition_code = ? AND status = 'Pending'");
                        $st->execute([$actorId, $remarks, $editionCode]);
                        $updatedRows = $st->rowCount();
                    } else {
                        $st = $pdo->prepare("UPDATE approval_requests SET status = 'Approved', reviewed_by_user_id = ?, reviewed_at = {$nowExpr}, review_remarks = ? WHERE target_type = 'curriculum_map' AND curriculum_map_id = ? AND status = 'Pending'");
                        $st->execute([$actorId, $remarks, $cmapId]);
                        $updatedRows = $st->rowCount();
                    }
                }
                if ($updatedRows === 0) {
                    $reqId = 'APR-' . strtoupper(substr(bin2hex(random_bytes(4)), 0, 8));
                    $pdo->prepare(
                        "INSERT INTO approval_requests (id, target_type, edition_code, curriculum_map_id, school_id, submitted_by_user_id, submitted_at, status, reviewed_by_user_id, reviewed_at, submission_notes, review_remarks)
                         VALUES (?, ?, ?, ?, ?, ?, {$nowExpr}, 'Approved', ?, {$nowExpr}, 'Direct Executive Director approval.', ?)"
                    )->execute([$reqId, $targetType, $editionCode, $cmapId, $schoolId, $actorId, $actorId, $remarks]);
                }

                if ($targetType === 'curriculum_edition' && $editionCode) {
                    $pdo->prepare("UPDATE curriculum_editions SET status = 'Active', is_locked = 1, locked_at = {$nowExpr}, updated_at = {$nowExpr} WHERE code = ?")
                        ->execute([$editionCode]);
                    if (!empty($body['approveLinkedMap']) && !empty($edRow['curriculum_map_id'])) {
                        $pdo->prepare("UPDATE curriculum_maps SET status = 'ACTIVE', is_locked = 1, locked_at = {$nowExpr}, approved_by_user_id = ? WHERE id = ?")
                            ->execute([$actorId, (string)$edRow['curriculum_map_id']]);
                    }
                } elseif ($targetType === 'curriculum_map' && $cmapId) {
                    $pdo->prepare("UPDATE curriculum_maps SET status = 'ACTIVE', is_locked = 1, locked_at = {$nowExpr}, approved_by_user_id = ? WHERE id = ?")
                        ->execute([$actorId, $cmapId]);
                }
                $pdo->commit();
                json_ok([
                    'status' => 'Approved',
                    'lockedAt' => $nowIso,
                    'approvalRequests' => fetch_approval_requests($pdo),
                    'curriculumEditions' => $pdo->query('SELECT * FROM v_curriculum_edition_summary ORDER BY code DESC')->fetchAll(),
                    'curriculumMaps' => fetch_curriculum_maps($pdo),
                ]);
            } else {
                $reqId = trim((string)($body['requestId'] ?? ''));
                $remarks = (string)($body['remarks'] ?? 'Returned for revision.');
                if ($reqId !== '') {
                    $pdo->prepare("UPDATE approval_requests SET status = 'Returned', reviewed_by_user_id = ?, reviewed_at = {$nowExpr}, review_remarks = ? WHERE id = ?")
                        ->execute([$actorId, $remarks, $reqId]);
                } elseif ($targetType === 'curriculum_edition') {
                    $pdo->prepare("UPDATE approval_requests SET status = 'Returned', reviewed_by_user_id = ?, reviewed_at = {$nowExpr}, review_remarks = ? WHERE target_type = 'curriculum_edition' AND edition_code = ? AND status = 'Pending'")
                        ->execute([$actorId, $remarks, $editionCode]);
                } else {
                    $pdo->prepare("UPDATE approval_requests SET status = 'Returned', reviewed_by_user_id = ?, reviewed_at = {$nowExpr}, review_remarks = ? WHERE target_type = 'curriculum_map' AND curriculum_map_id = ? AND status = 'Pending'")
                        ->execute([$actorId, $remarks, $cmapId]);
                }
                if ($targetType === 'curriculum_edition' && $editionCode) {
                    $pdo->prepare("UPDATE curriculum_editions SET status = 'Draft', updated_at = {$nowExpr} WHERE code = ? AND is_locked = 0")
                        ->execute([$editionCode]);
                } elseif ($targetType === 'curriculum_map' && $cmapId) {
                    $pdo->prepare("UPDATE curriculum_maps SET status = 'Draft' WHERE id = ? AND is_locked = 0")
                        ->execute([$cmapId]);
                }
                $pdo->commit();
                json_ok([
                    'status' => 'Returned',
                    'approvalRequests' => fetch_approval_requests($pdo),
                    'curriculumEditions' => $pdo->query('SELECT * FROM v_curriculum_edition_summary ORDER BY code DESC')->fetchAll(),
                    'curriculumMaps' => fetch_curriculum_maps($pdo),
                ]);
            }
        }

        if (isset($body['edition']) && is_array($body['edition'])) {
            $edProg = trim((string)($body['edition']['programCode'] ?? $body['edition']['program_code'] ?? ''));
            if ($edProg !== '') assert_can_manage_program($pdo, $actor, $edProg, false);
            upsert_curriculum_edition($pdo, $body['edition']);
        }
        if (isset($body['curriculumEditions']) && is_array($body['curriculumEditions'])) {
            foreach ($body['curriculumEditions'] as $ed) {
                if (is_array($ed)) {
                    $edProg = trim((string)($ed['programCode'] ?? $ed['program_code'] ?? ''));
                    if ($edProg !== '') assert_can_manage_program($pdo, $actor, $edProg, false);
                    upsert_curriculum_edition($pdo, $ed);
                }
            }
        }

        if (isset($body['curriculumMaps']) && is_array($body['curriculumMaps'])) {
            $progCodes = [];
            foreach ($pdo->query('SELECT code FROM programs')->fetchAll(PDO::FETCH_COLUMN) as $pc) {
                $progCodes[$pc] = true;
            }
            $verIds = [];
            foreach ($pdo->query('SELECT id FROM obe_versions')->fetchAll(PDO::FETCH_COLUMN) as $v) {
                $verIds[$v] = true;
            }
            $lockedMapIds = [];
            foreach ($pdo->query('SELECT id, is_locked FROM curriculum_maps')->fetchAll() as $mr) {
                if ((int)$mr['is_locked'] === 1) $lockedMapIds[$mr['id']] = true;
            }
            $userLookup = [];
            $userIds = [];
            foreach ($pdo->query('SELECT id, first_name, last_name FROM users')->fetchAll() as $u) {
                $userIds[$u['id']] = true;
                $full = strtolower(trim((string)$u['first_name'] . ' ' . (string)$u['last_name']));
                if ($full !== '') $userLookup[$full] = $u['id'];
            }

            $normVer = function (?string $rawId, ?string $lbl, string $fallback) use ($verIds): string {
                if ($rawId && isset($verIds[$rawId])) return $rawId;
                if ($lbl) {
                    $cand = str_replace(' ', '-', trim($lbl));
                    if (isset($verIds[$cand])) return $cand;
                }
                return $fallback;
            };

            $mapSql = is_mysql()
                ? 'INSERT INTO curriculum_maps (id, name, program_code, map_year, so_version_id, peo_version_id, ga_version_id, mvv_version_id, map_revision, status, is_locked, locked_at, created_at, notes, approved_by_user_id, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON DUPLICATE KEY UPDATE
                     name = VALUES(name), program_code = VALUES(program_code), map_year = VALUES(map_year),
                     so_version_id = VALUES(so_version_id), peo_version_id = VALUES(peo_version_id),
                     ga_version_id = VALUES(ga_version_id), mvv_version_id = VALUES(mvv_version_id),
                     map_revision = VALUES(map_revision), status = VALUES(status), is_locked = VALUES(is_locked),
                     locked_at = VALUES(locked_at), created_at = VALUES(created_at),
                     notes = VALUES(notes), approved_by_user_id = VALUES(approved_by_user_id), sort_order = VALUES(sort_order)'
                : 'INSERT INTO curriculum_maps (id, name, program_code, map_year, so_version_id, peo_version_id, ga_version_id, mvv_version_id, map_revision, status, is_locked, locked_at, created_at, notes, approved_by_user_id, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(id) DO UPDATE SET
                     name = excluded.name, program_code = excluded.program_code, map_year = excluded.map_year,
                     so_version_id = excluded.so_version_id, peo_version_id = excluded.peo_version_id,
                     ga_version_id = excluded.ga_version_id, mvv_version_id = excluded.mvv_version_id,
                     map_revision = excluded.map_revision, status = excluded.status, is_locked = excluded.is_locked,
                     locked_at = excluded.locked_at, created_at = excluded.created_at,
                     notes = excluded.notes, approved_by_user_id = excluded.approved_by_user_id, sort_order = excluded.sort_order';
            $insMap = $pdo->prepare($mapSql);

            foreach ($body['curriculumMaps'] as $idx => $cm) {
                $id = (string)($cm['id'] ?? "cm_{$idx}");
                if (isset($lockedMapIds[$id])) {
                    continue; // Locked curriculum maps are immutable
                }
                $progCand = (string)($cm['programCode'] ?? $cm['program'] ?? 'BSCpE');
                $progCode = isset($progCodes[$progCand]) ? $progCand : 'BSCpE';
                $mapYear = isset($cm['mapYear']) && is_numeric($cm['mapYear']) ? (int)$cm['mapYear'] : (preg_match('/(\d{4})/', $id, $my) ? (int)$my[1] : (int)date('Y'));

                $appUserId = null;
                if (!empty($cm['approvedByUserId']) && isset($userIds[(string)$cm['approvedByUserId']])) {
                    $appUserId = (string)$cm['approvedByUserId'];
                } elseif (!empty($cm['approvedBy']) && stripos((string)$cm['approvedBy'], 'Draft') === false) {
                    $k = strtolower(trim((string)$cm['approvedBy']));
                    $appUserId = $userLookup[$k] ?? 'usr-exd-soe';
                }
                $isLocked = !empty($cm['isLocked']) || !empty($cm['is_locked']) ? 1 : 0;
                $lockedAt = $isLocked ? ($cm['lockedAt'] ?? date('Y-m-d H:i:s')) : null;

                $insMap->execute([
                    $id,
                    (string)($cm['name'] ?? $id),
                    $progCode,
                    $mapYear,
                    $normVer($cm['soVersionId'] ?? null, $cm['soVersion'] ?? null, 'SO-2026'),
                    $normVer($cm['peoVersionId'] ?? null, $cm['peoVersion'] ?? null, 'PEO-2026'),
                    $normVer($cm['gaVersionId'] ?? null, $cm['gaVersion'] ?? null, 'GA-2024'),
                    $normVer($cm['mvvVersionId'] ?? null, $cm['mvvVersion'] ?? null, 'MVV-2025'),
                    $cm['mapRevision'] ?? null,
                    (string)($cm['status'] ?? 'Draft'),
                    $isLocked,
                    $lockedAt,
                    $cm['createdAt'] ?? null,
                    $cm['notes'] ?? null,
                    $appUserId,
                    $idx,
                ]);
            }
        }

        if (isset($body['domain']) && isset($body['items']) && is_array($body['items'])) {
            $domain = strtolower((string)$body['domain']);
            if (!in_array($domain, ['mvv', 'ga', 'peo', 'so'], true)) {
                json_error('Invalid OBE version domain', 400);
            }

            $verIds = [];
            foreach ($pdo->query('SELECT id FROM obe_versions')->fetchAll(PDO::FETCH_COLUMN) as $v) {
                $verIds[$v] = true;
            }
            $progCodes = [];
            foreach ($pdo->query('SELECT code FROM programs')->fetchAll(PDO::FETCH_COLUMN) as $pc) {
                $progCodes[$pc] = true;
            }
            $incomingVerIds = [];
            foreach ($body['items'] as $idx => $item) {
                $id = (string)($item['id'] ?? "{$domain}_{$idx}");
                $incomingVerIds[] = $id;
                $verIds[$id] = true;
            }

            if (empty($incomingVerIds)) {
                $pdo->prepare('DELETE FROM obe_versions WHERE domain = ? AND is_locked = 0')->execute([$domain]);
            } else {
                $placeholders = implode(',', array_fill(0, count($incomingVerIds), '?'));
                $pdo->prepare("DELETE FROM obe_versions WHERE domain = ? AND is_locked = 0 AND id NOT IN ({$placeholders})")
                    ->execute(array_merge([$domain], $incomingVerIds));
            }

            $upsertVerSql = is_mysql()
                ? 'INSERT INTO obe_versions (id, domain, program_code, version_year, name, standard, status, is_locked, locked_at, effective, notes, parent_version_id, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON DUPLICATE KEY UPDATE
                     program_code = VALUES(program_code), version_year = VALUES(version_year), name = VALUES(name), standard = VALUES(standard),
                     status = VALUES(status), is_locked = VALUES(is_locked), locked_at = VALUES(locked_at),
                     effective = VALUES(effective), notes = VALUES(notes), parent_version_id = VALUES(parent_version_id), sort_order = VALUES(sort_order)'
                : 'INSERT INTO obe_versions (id, domain, program_code, version_year, name, standard, status, is_locked, locked_at, effective, notes, parent_version_id, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(id) DO UPDATE SET
                     program_code = excluded.program_code, version_year = excluded.version_year, name = excluded.name, standard = excluded.standard,
                     status = excluded.status, is_locked = excluded.is_locked, locked_at = excluded.locked_at,
                     effective = excluded.effective, notes = excluded.notes, parent_version_id = excluded.parent_version_id, sort_order = excluded.sort_order';
            $insVer = $pdo->prepare($upsertVerSql);

            $lockedVerIds = [];
            foreach ($pdo->query("SELECT id FROM obe_versions WHERE is_locked = 1")->fetchAll(PDO::FETCH_COLUMN) as $lvid) {
                $lockedVerIds[$lvid] = true;
            }

            foreach ($body['items'] as $idx => $item) {
                $id = (string)($item['id'] ?? "{$domain}_{$idx}");
                if (isset($lockedVerIds[$id])) {
                    continue; // Locked OBE versions are immutable
                }
                $parent = $item['parentMvvId'] ?? $item['parentGaId'] ?? $item['parentPeoId'] ?? $item['parentVersionId'] ?? null;
                if ($parent && !isset($verIds[$parent])) $parent = null;
                $prog = isset($item['programCode']) && isset($progCodes[(string)$item['programCode']])
                    ? (string)$item['programCode']
                    : (in_array($domain, ['peo', 'so'], true) ? 'BSCpE' : null);
                $verYear = isset($item['versionYear']) && is_numeric($item['versionYear'])
                    ? (int)$item['versionYear']
                    : (preg_match('/(\d{4})/', $id, $ym) ? (int)$ym[1] : (int)date('Y'));
                $isLocked = !empty($item['isLocked']) || !empty($item['is_locked']) ? 1 : 0;
                $lockedAt = $isLocked ? ($item['lockedAt'] ?? date('Y-m-d H:i:s')) : null;

                $insVer->execute([
                    $id,
                    $domain,
                    $prog,
                    $verYear,
                    (string)($item['name'] ?? $id),
                    $item['standard'] ?? null,
                    (string)($item['status'] ?? 'ACTIVE'),
                    $isLocked,
                    $lockedAt,
                    $item['effective'] ?? null,
                    $item['notes'] ?? null,
                    $parent,
                    $idx,
                ]);

                if ($domain === 'mvv') {
                    $mvvUpSql = is_mysql()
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
                    $mvvStmt = $pdo->prepare($mvvUpSql);
                    $stmts = $item['statements'] ?? null;
                    if (is_array($stmts) && !empty($stmts)) {
                        foreach ($stmts as $sIdx => $ms) {
                            $ik = (string)($ms['itemKey'] ?? "stmt_{$sIdx}");
                            $mvvStmt->execute([
                                $id . ':' . $ik,
                                $id,
                                $ik,
                                (string)($ms['code'] ?? strtoupper($ik)),
                                (string)($ms['statementType'] ?? 'core_value'),
                                (string)($ms['title'] ?? ''),
                                (string)($ms['statementText'] ?? ''),
                                (string)($ms['status'] ?? 'Active'),
                                $sIdx,
                            ]);
                        }
                    } else {
                        $statusLbl = strtoupper((string)($item['status'] ?? '')) === 'ARCHIVED' ? 'Archived' : 'Active';
                        if (!empty($item['vision'])) {
                            $mvvStmt->execute(["{$id}:vision", $id, 'vision', 'VIS-' . substr($id, -4), 'vision', 'Institutional Vision', (string)$item['vision'], $statusLbl, 0]);
                        }
                        if (!empty($item['mission'])) {
                            $mvvStmt->execute(["{$id}:mission", $id, 'mission', 'MIS-' . substr($id, -4), 'mission', 'Institutional Mission', (string)$item['mission'], $statusLbl, 1]);
                        }
                        if (!empty($item['soeGoal'])) {
                            $mvvStmt->execute(["{$id}:soe_goal", $id, 'soe_goal', 'SOE-' . substr($id, -4), 'soe_goal', 'School of Engineering Goal', (string)$item['soeGoal'], $statusLbl, 2]);
                        }
                        if (!empty($item['values'])) {
                            foreach (array_filter(array_map('trim', explode(',', (string)$item['values']))) as $cIdx => $cvTitle) {
                                $ik = 'cv_' . strtolower((string)preg_replace('/[^a-z0-9]+/i', '_', $cvTitle));
                                $mvvStmt->execute(["{$id}:{$ik}", $id, $ik, 'VAL-' . ($cIdx + 1), 'core_value', $cvTitle, $cvTitle, $statusLbl, 3 + $cIdx]);
                            }
                        }
                    }
                    continue;
                }

                $subItems = $item['items'] ?? null;
                if (!is_array($subItems)) continue;
                $childTable = match ($domain) {
                    'ga' => 'obe_graduate_attributes',
                    'peo' => 'obe_peos',
                    'so' => 'obe_student_outcomes',
                };
                $subKeys = [];
                foreach ($subItems as $sIdx => $si) {
                    $subKeys[] = (string)($si['id'] ?? ($sIdx + 1));
                }
                if (empty($subKeys)) {
                    $pdo->prepare("DELETE FROM {$childTable} WHERE version_id = ?")->execute([$id]);
                } else {
                    $sp = implode(',', array_fill(0, count($subKeys), '?'));
                    $pdo->prepare("DELETE FROM {$childTable} WHERE version_id = ? AND item_key NOT IN ({$sp})")
                        ->execute(array_merge([$id], $subKeys));
                }

                if ($domain === 'ga') {
                    $upItemSql = is_mysql()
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
                    $insItem = $pdo->prepare($upItemSql);
                    foreach ($subItems as $sIdx => $si) {
                        $sk = (string)($si['id'] ?? ($sIdx + 1));
                        $insItem->execute([
                            $id . ':' . $sk, $id, $sk,
                            (string)($si['code'] ?? ''),
                            (string)($si['domain'] ?? ''),
                            (string)($si['title'] ?? ''),
                            (string)($si['desc'] ?? $si['description'] ?? ''),
                            (string)($si['governingLevel'] ?? 'Institutional'),
                            (string)($si['coreValueFocus'] ?? ''),
                            (string)($si['status'] ?? 'Active'),
                            $sIdx,
                        ]);
                    }
                } elseif ($domain === 'so') {
                    $upItemSql = is_mysql()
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
                    $insItem = $pdo->prepare($upItemSql);
                    foreach ($subItems as $sIdx => $si) {
                        $sk = (string)($si['id'] ?? ($sIdx + 1));
                        $insItem->execute([
                            $id . ':' . $sk, $id, $sk,
                            (string)($si['code'] ?? ''),
                            (string)($si['domain'] ?? ''),
                            (string)($si['title'] ?? ''),
                            (string)($si['desc'] ?? $si['description'] ?? ''),
                            (string)($si['targetHorizon'] ?? 'By Graduation'),
                            (string)($si['statutoryBasis'] ?? 'CHED CMO No. 92, s. 2017 § 6.2'),
                            $sIdx,
                        ]);
                    }
                } else {
                    $upItemSql = is_mysql()
                        ? 'INSERT INTO obe_peos (id, version_id, item_key, code, domain, title, description, sort_order)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                           ON DUPLICATE KEY UPDATE
                             code = VALUES(code), domain = VALUES(domain), title = VALUES(title), description = VALUES(description), sort_order = VALUES(sort_order)'
                        : 'INSERT INTO obe_peos (id, version_id, item_key, code, domain, title, description, sort_order)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                           ON CONFLICT(id) DO UPDATE SET
                             code = excluded.code, domain = excluded.domain, title = excluded.title, description = excluded.description, sort_order = excluded.sort_order';
                    $insItem = $pdo->prepare($upItemSql);
                    foreach ($subItems as $sIdx => $si) {
                        $sk = (string)($si['id'] ?? ($sIdx + 1));
                        $insItem->execute([
                            $id . ':' . $sk, $id, $sk,
                            (string)($si['code'] ?? ''),
                            (string)($si['domain'] ?? ''),
                            (string)($si['title'] ?? ''),
                            (string)($si['desc'] ?? $si['description'] ?? ''),
                            $sIdx,
                        ]);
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
