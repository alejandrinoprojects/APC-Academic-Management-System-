<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

try {
    if ($method === 'GET') {
        json_ok([
            'faculty' => fetch_faculty_full($pdo),
            'delegations' => fetch_curriculum_delegations($pdo),
        ]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $body = read_json_body();
        $actor = resolve_actor_scope($pdo, $body);
        $action = strtolower(trim((string)($body['action'] ?? '')));

        if ($action === 'assign_programs') {
            $facId = trim((string)($body['facultyId'] ?? ''));
            $progList = $body['programCodes'] ?? $body['programs'] ?? null;
            if ($facId === '' || !is_array($progList)) {
                json_error('facultyId and programCodes array are required', 400);
            }
            $facChk = $pdo->prepare('SELECT id, user_id FROM faculty_members WHERE id = ? LIMIT 1');
            $facChk->execute([$facId]);
            $facRow = $facChk->fetch();
            if (!$facRow) json_error("Faculty member '{$facId}' not found", 404);

            $progSchoolMap = [];
            foreach ($pdo->query('SELECT code, school_id FROM programs')->fetchAll() as $pr) {
                $progSchoolMap[strtolower((string)$pr['code'])] = ['code' => (string)$pr['code'], 'schoolId' => (string)$pr['school_id']];
            }

            $cleanProgs = [];
            foreach ($progList as $pc) {
                $k = strtolower(trim((string)$pc));
                if ($k !== '' && isset($progSchoolMap[$k])) {
                    $entry = $progSchoolMap[$k];
                    assert_can_manage_program($pdo, $actor, $entry['code'], false);
                    $cleanProgs[$entry['code']] = $entry['schoolId'];
                }
            }
            if (empty($cleanProgs)) {
                json_error('At least one valid programCode is required', 400);
            }

            $replaceMode = !empty($body['replace']);
            $pdo->beginTransaction();
            if ($replaceMode) {
                // Only remove assignments the actor has authority over (Admin: all, ExD: own school, PD: own program)
                $existing = $pdo->prepare('SELECT program_code FROM faculty_program_assignments WHERE faculty_id = ?');
                $existing->execute([$facId]);
                foreach ($existing->fetchAll(PDO::FETCH_COLUMN) as $oldPc) {
                    if (isset($cleanProgs[$oldPc])) continue;
                    if ($actor === null || in_array($actor['roleId'], ['admin', 'system'], true)) {
                        $pdo->prepare('DELETE FROM faculty_program_assignments WHERE faculty_id = ? AND program_code = ?')->execute([$facId, $oldPc]);
                    } elseif ($actor['roleId'] === 'exd' && isset($progSchoolMap[strtolower($oldPc)]) && strcasecmp($progSchoolMap[strtolower($oldPc)]['schoolId'], (string)$actor['schoolId']) === 0) {
                        $pdo->prepare('DELETE FROM faculty_program_assignments WHERE faculty_id = ? AND program_code = ?')->execute([$facId, $oldPc]);
                    } elseif ($actor['roleId'] === 'pd' && strcasecmp((string)$actor['programCode'], $oldPc) === 0) {
                        $pdo->prepare('DELETE FROM faculty_program_assignments WHERE faculty_id = ? AND program_code = ?')->execute([$facId, $oldPc]);
                    }
                }
            }
            $insFpa = is_mysql()
                ? 'INSERT INTO faculty_program_assignments (faculty_id, program_code, school_id, is_primary, assigned_by_user_id, assigned_at)
                   VALUES (?, ?, ?, ?, ?, NOW())
                   ON DUPLICATE KEY UPDATE school_id = VALUES(school_id), assigned_by_user_id = VALUES(assigned_by_user_id)'
                : "INSERT INTO faculty_program_assignments (faculty_id, program_code, school_id, is_primary, assigned_by_user_id, assigned_at)
                   VALUES (?, ?, ?, ?, ?, datetime('now'))
                   ON CONFLICT(faculty_id, program_code) DO UPDATE SET school_id = excluded.school_id, assigned_by_user_id = excluded.assigned_by_user_id";
            $stFpa = $pdo->prepare($insFpa);
            $actorId = $actor ? $actor['id'] : 'usr-admin';
            $idx = 0;
            foreach ($cleanProgs as $code => $sid) {
                $stFpa->execute([$facId, $code, $sid, $idx === 0 ? 1 : 0, $actorId]);
                $idx++;
            }
            $pdo->commit();
            json_ok(['facultyId' => $facId, 'assignedPrograms' => array_keys($cleanProgs), 'faculty' => fetch_faculty_full($pdo)]);
        }

        if ($action === 'delegate') {
            $rawEdCode = trim((string)($body['editionCode'] ?? ''));
            $facId = trim((string)($body['facultyId'] ?? ''));
            $grantedBy = trim((string)($body['grantedByUserId'] ?? 'usr-pd-bscpe'));
            $startsAt = trim((string)($body['startsAt'] ?? date('Y-m-d')));
            $endsAt = trim((string)($body['endsAt'] ?? date('Y-m-d', strtotime('+30 days'))));
            if ($rawEdCode === '' || $facId === '') {
                json_error('editionCode and facultyId are required', 400);
            }
            if (substr($startsAt, 0, 10) > substr($endsAt, 0, 10)) {
                json_error('startsAt must be on or before endsAt', 400);
            }
            $edStmt = $pdo->prepare('SELECT code, program_code FROM curriculum_editions WHERE code = ? LIMIT 1');
            $edStmt->execute([$rawEdCode]);
            $edRow = $edStmt->fetch();
            if (!$edRow) {
                $altCode = preg_replace('/^([A-Za-z]+)-(\d{4})$/', '$1$2', $rawEdCode);
                if ($altCode !== $rawEdCode) {
                    $edStmt->execute([$altCode]);
                    $edRow = $edStmt->fetch();
                }
            }
            if (!$edRow) {
                json_error("Curriculum edition '{$rawEdCode}' not found", 400);
            }
            $edCode = (string)$edRow['code'];
            $progCode = trim((string)($body['programCode'] ?? $edRow['program_code'] ?? 'BSCpE'));
            assert_can_manage_program($pdo, $actor, $progCode, false);
            $facChk = $pdo->prepare('SELECT id FROM faculty_members WHERE id = ? LIMIT 1');
            $facChk->execute([$facId]);
            if (!$facChk->fetchColumn()) {
                json_error("Faculty member '{$facId}' not found", 400);
            }
            $delId = trim((string)($body['id'] ?? ('DEL-' . strtoupper(substr(bin2hex(random_bytes(4)), 0, 8)))));
            $sql = is_mysql()
                ? "INSERT INTO curriculum_delegations (id, edition_code, program_code, faculty_id, granted_by_user_id, starts_at, ends_at, can_submit_approval, status, notes, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'Active', ?, NOW(), NOW())
                   ON DUPLICATE KEY UPDATE starts_at = VALUES(starts_at), ends_at = VALUES(ends_at), status = 'Active', notes = VALUES(notes), updated_at = NOW()"
                : "INSERT INTO curriculum_delegations (id, edition_code, program_code, faculty_id, granted_by_user_id, starts_at, ends_at, can_submit_approval, status, notes, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'Active', ?, datetime('now'), datetime('now'))
                   ON CONFLICT(id) DO UPDATE SET starts_at = excluded.starts_at, ends_at = excluded.ends_at, status = 'Active', notes = excluded.notes, updated_at = datetime('now')";
            $pdo->prepare($sql)->execute([$delId, $edCode, $progCode, $facId, $grantedBy, $startsAt, $endsAt, (string)($body['notes'] ?? '')]);
            json_ok(['id' => $delId, 'canSubmitApproval' => false, 'delegations' => fetch_curriculum_delegations($pdo)]);
        }

        if ($action === 'revoke_delegation') {
            $delId = trim((string)($body['id'] ?? ''));
            $facId = trim((string)($body['facultyId'] ?? ''));
            $edCode = trim((string)($body['editionCode'] ?? ''));
            if ($delId === '' && $facId === '') {
                json_error('Delegation id or facultyId is required', 400);
            }
            $nowExpr = is_mysql() ? 'NOW()' : "datetime('now')";
            if ($delId !== '') {
                $dProg = $pdo->prepare('SELECT program_code FROM curriculum_delegations WHERE id = ? LIMIT 1');
                $dProg->execute([$delId]);
                $dp = $dProg->fetchColumn();
                if ($dp) assert_can_manage_program($pdo, $actor, (string)$dp, false);
                $pdo->prepare("UPDATE curriculum_delegations SET status = 'Revoked', updated_at = {$nowExpr} WHERE id = ?")->execute([$delId]);
            } elseif ($edCode !== '') {
                assert_can_manage_edition($pdo, $actor, $edCode, false);
                $pdo->prepare("UPDATE curriculum_delegations SET status = 'Revoked', updated_at = {$nowExpr} WHERE faculty_id = ? AND edition_code = ? AND status = 'Active'")
                    ->execute([$facId, $edCode]);
            } else {
                if ($actor !== null && !in_array($actor['roleId'], ['admin', 'system', 'exd', 'pd'], true)) {
                    json_error('Forbidden: Cannot revoke delegations.', 403);
                }
                $pdo->prepare("UPDATE curriculum_delegations SET status = 'Revoked', updated_at = {$nowExpr} WHERE faculty_id = ? AND status = 'Active'")
                    ->execute([$facId]);
            }
            json_ok(['id' => $delId, 'facultyId' => $facId, 'status' => 'Revoked', 'delegations' => fetch_curriculum_delegations($pdo)]);
        }

        $faculty = $body['faculty'] ?? null;
        if (!is_array($faculty)) {
            json_error('faculty array required', 400);
        }

        $pdo->beginTransaction();

        $schoolIds = [];
        foreach ($pdo->query('SELECT id FROM schools')->fetchAll(PDO::FETCH_COLUMN) as $sid) {
            $schoolIds[$sid] = true;
        }
        $progCodes = [];
        foreach ($pdo->query('SELECT code FROM programs')->fetchAll(PDO::FETCH_COLUMN) as $pc) {
            $progCodes[$pc] = true;
        }
        $userIds = [];
        $userByEmail = [];
        foreach ($pdo->query('SELECT id, email FROM users')->fetchAll() as $ur) {
            $userIds[$ur['id']] = true;
            if (!empty($ur['email'])) $userByEmail[strtolower((string)$ur['email'])] = $ur['id'];
        }
        $existingFacUser = [];
        foreach ($pdo->query('SELECT id, user_id FROM faculty_members')->fetchAll() as $fr) {
            $existingFacUser[$fr['id']] = $fr['user_id'];
        }

        // Preserve existing course_id mapping (preferring CPE2026, fallback to any edition)
        $courseIdMap = [];
        $validCourseIds = [];
        $cRows = $pdo->query("SELECT id, code FROM courses ORDER BY CASE WHEN edition_code = 'CPE2026' THEN 0 ELSE 1 END, id ASC")->fetchAll();
        foreach ($cRows as $cr) {
            $cid = (int)$cr['id'];
            $validCourseIds[$cid] = true;
            if (!isset($courseIdMap[$cr['code']])) {
                $courseIdMap[$cr['code']] = $cid;
            }
        }

        // Snapshot prior assignment metadata so toggling/re-saving preserves status/scope/assignedBy
        $priorAssignMeta = [];
        foreach ($pdo->query('SELECT faculty_id, course_id, assigned_by_user_id, delegation_status, access_scope FROM faculty_course_assignments')->fetchAll() as $pa) {
            $priorAssignMeta[$pa['faculty_id'] . ':' . (int)$pa['course_id']] = $pa;
        }

        $nowExpr = is_mysql() ? 'NOW()' : "datetime('now')";
        $userUpsertSql = is_mysql()
            ? "INSERT INTO users (id, email, password_hash, first_name, last_name, avatar_initials, role_id, school_id, program_code, is_active, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, 'faculty', ?, ?, 1, NOW(), NOW())
               ON DUPLICATE KEY UPDATE
                 email = VALUES(email),
                 first_name = VALUES(first_name),
                 last_name = VALUES(last_name),
                 school_id = VALUES(school_id),
                 program_code = VALUES(program_code),
                 updated_at = NOW()"
            : "INSERT INTO users (id, email, password_hash, first_name, last_name, avatar_initials, role_id, school_id, program_code, is_active, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, 'faculty', ?, ?, 1, datetime('now'), datetime('now'))
               ON CONFLICT(id) DO UPDATE SET
                 email = excluded.email,
                 first_name = excluded.first_name,
                 last_name = excluded.last_name,
                 school_id = excluded.school_id,
                 program_code = excluded.program_code,
                 updated_at = datetime('now')";
        $insUser = $pdo->prepare($userUpsertSql);

        $facUpsertSql = is_mysql()
            ? 'INSERT INTO faculty_members (id, user_id, rank_title, cluster, status)
               VALUES (?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE
                 user_id = VALUES(user_id),
                 rank_title = VALUES(rank_title),
                 cluster = VALUES(cluster),
                 status = VALUES(status)'
            : 'INSERT INTO faculty_members (id, user_id, rank_title, cluster, status)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET
                 user_id = excluded.user_id,
                 rank_title = excluded.rank_title,
                 cluster = excluded.cluster,
                 status = excluded.status';
        $insFac = $pdo->prepare($facUpsertSql);

        $delAssign = $pdo->prepare('DELETE FROM faculty_course_assignments WHERE faculty_id = ?');
        $insAssign = $pdo->prepare(
            "INSERT INTO faculty_course_assignments (faculty_id, course_id, assigned_by_user_id, delegation_status, access_scope, sort_order, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, {$nowExpr})"
        );

        $incomingFacIds = [];
        foreach ($faculty as $idx => $fm) {
            $id = (string)($fm['id'] ?? "fac_{$idx}");
            $incomingFacIds[] = $id;
            $email = trim((string)($fm['email'] ?? "{$id}@apc.edu.ph"));
            $userId = (string)($fm['userId'] ?? $existingFacUser[$id] ?? $userByEmail[strtolower($email)] ?? ("usr-" . preg_replace('/[^a-z0-9_-]+/i', '-', $id)));

            $fullName = trim((string)($fm['name'] ?? 'Faculty Member'));
            $nameParts = preg_split('/\s+/', $fullName, 2) ?: ['Faculty', 'Member'];
            $firstName = (string)($fm['firstName'] ?? $nameParts[0]);
            $lastName = (string)($fm['lastName'] ?? ($nameParts[1] ?? ''));
            $initials = strtoupper(substr($firstName, 0, 1) . substr($lastName !== '' ? $lastName : $firstName, 0, 1));
            $sid = !empty($fm['school']) && isset($schoolIds[(string)$fm['school']]) ? (string)$fm['school'] : 'soe';
            $prog = !empty($fm['programCode']) && isset($progCodes[(string)$fm['programCode']]) ? (string)$fm['programCode'] : 'BSCpE';

            $insUser->execute([
                $userId,
                $email,
                make_password_hash_php($userId, 'apc2026'),
                $firstName,
                $lastName,
                $initials,
                $sid,
                $prog,
            ]);
            $userIds[$userId] = true;

            $insFac->execute([
                $id,
                $userId,
                (string)($fm['rank'] ?? ''),
                (string)($fm['cluster'] ?? ''),
                (string)($fm['status'] ?? 'Active'),
            ]);

            $delAssign->execute([$id]);

            $seenCourseIds = [];
            if (!empty($fm['assignments']) && is_array($fm['assignments'])) {
                foreach ($fm['assignments'] as $cIdx => $as) {
                    $cc = trim((string)($as['courseCode'] ?? ''));
                    $cid = isset($as['courseId']) && isset($validCourseIds[(int)$as['courseId']])
                        ? (int)$as['courseId']
                        : ($courseIdMap[$cc] ?? null);
                    if (!$cid || isset($seenCourseIds[$cid])) continue;
                    $seenCourseIds[$cid] = true;
                    $prev = $priorAssignMeta["{$id}:{$cid}"] ?? [];
                    $ab = (string)($as['assignedByUserId'] ?? $prev['assigned_by_user_id'] ?? 'usr-pd-bscpe');
                    if (!isset($userIds[$ab])) $ab = 'usr-pd-bscpe';
                    $insAssign->execute([
                        $id,
                        $cid,
                        $ab,
                        (string)($as['delegationStatus'] ?? $prev['delegation_status'] ?? 'Assigned'),
                        (string)($as['accessScope'] ?? $prev['access_scope'] ?? 'SO_Mapping'),
                        $cIdx,
                    ]);
                }
            } else {
                $coursesList = $fm['assignedCourses'] ?? $fm['courses'] ?? [];
                foreach ($coursesList as $cIdx => $cc) {
                    $cc = trim((string)$cc);
                    $cid = $courseIdMap[$cc] ?? null;
                    if (!$cid || isset($seenCourseIds[$cid])) continue;
                    $seenCourseIds[$cid] = true;
                    $prev = $priorAssignMeta["{$id}:{$cid}"] ?? [];
                    $ab = (string)($prev['assigned_by_user_id'] ?? 'usr-pd-bscpe');
                    if (!isset($userIds[$ab])) $ab = 'usr-pd-bscpe';
                    $insAssign->execute([
                        $id,
                        $cid,
                        $ab,
                        (string)($prev['delegation_status'] ?? 'Assigned'),
                        (string)($prev['access_scope'] ?? 'SO_Mapping'),
                        $cIdx,
                    ]);
                }
            }
        }

        // Prune removed faculty members cleanly
        if (!empty($incomingFacIds)) {
            $ph = implode(',', array_fill(0, count($incomingFacIds), '?'));
            $pdo->prepare("DELETE FROM faculty_members WHERE id NOT IN ({$ph})")->execute($incomingFacIds);
        } else {
            $pdo->prepare('DELETE FROM faculty_members')->execute();
        }

        $pdo->commit();
        json_ok(['count' => count($faculty), 'faculty' => fetch_faculty_full($pdo)]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_error($e->getMessage(), 500);
}
