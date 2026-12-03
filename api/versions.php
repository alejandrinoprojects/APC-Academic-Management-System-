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

    $sql = is_mysql()
        ? 'INSERT INTO curriculum_editions (code, program_code, system_type_id, title, academic_years, status, is_locked, cloned_from_code, description, effective_date, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
           ON DUPLICATE KEY UPDATE
             program_code = VALUES(program_code),
             system_type_id = VALUES(system_type_id),
             title = VALUES(title),
             academic_years = VALUES(academic_years),
             status = VALUES(status),
             is_locked = VALUES(is_locked),
             cloned_from_code = VALUES(cloned_from_code),
             description = VALUES(description),
             effective_date = VALUES(effective_date),
             updated_at = NOW()'
        : 'INSERT INTO curriculum_editions (code, program_code, system_type_id, title, academic_years, status, is_locked, cloned_from_code, description, effective_date, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'), datetime(\'now\'))
           ON CONFLICT(code) DO UPDATE SET
             program_code = excluded.program_code,
             system_type_id = excluded.system_type_id,
             title = excluded.title,
             academic_years = excluded.academic_years,
             status = excluded.status,
             is_locked = excluded.is_locked,
             cloned_from_code = excluded.cloned_from_code,
             description = excluded.description,
             effective_date = excluded.effective_date,
             updated_at = datetime(\'now\')';

    $pdo->prepare($sql)->execute([
        $code,
        $prog,
        $sysId,
        (string)($ed['title'] ?? "{$code} Curriculum"),
        (string)($ed['academicYears'] ?? $ed['academic_years'] ?? 'AY 2026–2030'),
        (string)($ed['status'] ?? 'Draft'),
        !empty($ed['isLocked']) || !empty($ed['is_locked']) ? 1 : 0,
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
        json_ok([
            'curriculumMaps' => $maps,
            'versions' => $versions,
            'mvvStatements' => $mvvStatements,
            'curriculumEditions' => $curriculumEditions,
        ]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $body = read_json_body();
        $pdo->beginTransaction();

        if (isset($body['edition']) && is_array($body['edition'])) {
            upsert_curriculum_edition($pdo, $body['edition']);
        }
        if (isset($body['curriculumEditions']) && is_array($body['curriculumEditions'])) {
            foreach ($body['curriculumEditions'] as $ed) {
                if (is_array($ed)) {
                    upsert_curriculum_edition($pdo, $ed);
                }
            }
        }

        if (isset($body['curriculumMaps']) && is_array($body['curriculumMaps'])) {
            $edCodes = [];
            foreach ($pdo->query('SELECT code FROM curriculum_editions')->fetchAll(PDO::FETCH_COLUMN) as $c) {
                $edCodes[$c] = true;
            }
            $verIds = [];
            foreach ($pdo->query('SELECT id FROM obe_versions')->fetchAll(PDO::FETCH_COLUMN) as $v) {
                $verIds[$v] = true;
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
                ? 'INSERT INTO curriculum_maps (id, name, edition_code, so_version_id, peo_version_id, ga_version_id, mvv_version_id, map_revision, status, created_at, notes, approved_by_user_id, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON DUPLICATE KEY UPDATE
                     name = VALUES(name), edition_code = VALUES(edition_code),
                     so_version_id = VALUES(so_version_id), peo_version_id = VALUES(peo_version_id),
                     ga_version_id = VALUES(ga_version_id), mvv_version_id = VALUES(mvv_version_id),
                     map_revision = VALUES(map_revision), status = VALUES(status), created_at = VALUES(created_at),
                     notes = VALUES(notes), approved_by_user_id = VALUES(approved_by_user_id), sort_order = VALUES(sort_order)'
                : 'INSERT INTO curriculum_maps (id, name, edition_code, so_version_id, peo_version_id, ga_version_id, mvv_version_id, map_revision, status, created_at, notes, approved_by_user_id, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(id) DO UPDATE SET
                     name = excluded.name, edition_code = excluded.edition_code,
                     so_version_id = excluded.so_version_id, peo_version_id = excluded.peo_version_id,
                     ga_version_id = excluded.ga_version_id, mvv_version_id = excluded.mvv_version_id,
                     map_revision = excluded.map_revision, status = excluded.status, created_at = excluded.created_at,
                     notes = excluded.notes, approved_by_user_id = excluded.approved_by_user_id, sort_order = excluded.sort_order';
            $insMap = $pdo->prepare($mapSql);

            $incomingMapIds = [];
            foreach ($body['curriculumMaps'] as $idx => $cm) {
                $id = (string)($cm['id'] ?? "cm_{$idx}");
                $incomingMapIds[] = $id;
                $edCand = (string)($cm['editionCode'] ?? str_replace(' ', '', (string)($cm['curriculumVersion'] ?? '')));
                $edCode = isset($edCodes[$edCand]) ? $edCand : 'CPE2026';

                $appUserId = null;
                if (!empty($cm['approvedByUserId']) && isset($userIds[(string)$cm['approvedByUserId']])) {
                    $appUserId = (string)$cm['approvedByUserId'];
                } elseif (!empty($cm['approvedBy']) && stripos((string)$cm['approvedBy'], 'Draft') === false) {
                    $k = strtolower(trim((string)$cm['approvedBy']));
                    $appUserId = $userLookup[$k] ?? 'usr-exd-soe';
                }

                $insMap->execute([
                    $id,
                    (string)($cm['name'] ?? $id),
                    $edCode,
                    $normVer($cm['soVersionId'] ?? null, $cm['soVersion'] ?? null, 'SO-2026'),
                    $normVer($cm['peoVersionId'] ?? null, $cm['peoVersion'] ?? null, 'PEO-2026'),
                    $normVer($cm['gaVersionId'] ?? null, $cm['gaVersion'] ?? null, 'GA-2024'),
                    $normVer($cm['mvvVersionId'] ?? null, $cm['mvvVersion'] ?? null, 'MVV-2025'),
                    $cm['mapRevision'] ?? null,
                    (string)($cm['status'] ?? 'ACTIVE'),
                    $cm['createdAt'] ?? null,
                    $cm['notes'] ?? null,
                    $appUserId,
                    $idx,
                ]);
            }
            if (!empty($incomingMapIds)) {
                $ph = implode(',', array_fill(0, count($incomingMapIds), '?'));
                $pdo->prepare("DELETE FROM curriculum_maps WHERE id NOT IN ({$ph})")->execute($incomingMapIds);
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
                $pdo->prepare('DELETE FROM obe_versions WHERE domain = ?')->execute([$domain]);
            } else {
                $placeholders = implode(',', array_fill(0, count($incomingVerIds), '?'));
                $pdo->prepare("DELETE FROM obe_versions WHERE domain = ? AND id NOT IN ({$placeholders})")
                    ->execute(array_merge([$domain], $incomingVerIds));
            }

            $upsertVerSql = is_mysql()
                ? 'INSERT INTO obe_versions (id, domain, program_code, name, standard, status, effective, notes, parent_version_id, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON DUPLICATE KEY UPDATE
                     program_code = VALUES(program_code), name = VALUES(name), standard = VALUES(standard),
                     status = VALUES(status), effective = VALUES(effective), notes = VALUES(notes),
                     parent_version_id = VALUES(parent_version_id), sort_order = VALUES(sort_order)'
                : 'INSERT INTO obe_versions (id, domain, program_code, name, standard, status, effective, notes, parent_version_id, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(id) DO UPDATE SET
                     program_code = excluded.program_code, name = excluded.name, standard = excluded.standard,
                     status = excluded.status, effective = excluded.effective, notes = excluded.notes,
                     parent_version_id = excluded.parent_version_id, sort_order = excluded.sort_order';
            $insVer = $pdo->prepare($upsertVerSql);

            foreach ($body['items'] as $idx => $item) {
                $id = (string)($item['id'] ?? "{$domain}_{$idx}");
                $parent = $item['parentMvvId'] ?? $item['parentGaId'] ?? $item['parentPeoId'] ?? $item['parentVersionId'] ?? null;
                if ($parent && !isset($verIds[$parent])) $parent = null;
                $prog = isset($item['programCode']) && isset($progCodes[(string)$item['programCode']])
                    ? (string)$item['programCode']
                    : (in_array($domain, ['peo', 'so'], true) ? 'BSCpE' : null);

                $insVer->execute([
                    $id,
                    $domain,
                    $prog,
                    (string)($item['name'] ?? $id),
                    $item['standard'] ?? null,
                    (string)($item['status'] ?? 'ACTIVE'),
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
