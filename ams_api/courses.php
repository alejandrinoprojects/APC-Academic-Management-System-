<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

function build_category_lookup(PDO $pdo): array {
    $map = [];
    foreach ($pdo->query('SELECT id, name FROM curriculum_categories')->fetchAll() as $r) {
        $map[$r['id']] = $r['id'];
        $map[$r['name']] = $r['id'];
        $map[strtolower($r['name'])] = $r['id'];
    }
    return $map;
}

function build_benchmark_set(PDO $pdo): array {
    $set = [];
    foreach ($pdo->query('SELECT id FROM ched_benchmarks')->fetchAll(PDO::FETCH_COLUMN) as $id) {
        $set[$id] = true;
    }
    return $set;
}

function build_so_lookup_for_edition(PDO $pdo, string $edition): array {
    $mapStmt = $pdo->prepare(
        'SELECT cm.so_version_id
         FROM curriculum_editions ce
         LEFT JOIN curriculum_maps cm ON cm.id = ce.curriculum_map_id
         WHERE ce.code = ?
         LIMIT 1'
    );
    $mapStmt->execute([$edition]);
    $mappedSoVer = $mapStmt->fetchColumn();
    $prefVer = (is_string($mappedSoVer) && $mappedSoVer !== '')
        ? $mappedSoVer
        : match (true) {
            $edition === 'CPE2027' => 'SO-2027',
            $edition === 'CPE2025' => 'SO-2025',
            $edition === 'CPE2021' || str_starts_with($edition, 'BSCpE-') => 'SO-2021',
            default => 'SO-2026',
        };
    $lookup = [];
    $stmt = $pdo->prepare("SELECT id, version_id, item_key FROM obe_student_outcomes WHERE version_id IN (?, 'SO-2026')");
    $stmt->execute([$prefVer]);
    foreach ($stmt->fetchAll() as $r) {
        $k = strtolower((string)$r['item_key']);
        if ($r['version_id'] === $prefVer || !isset($lookup[$k])) {
            $lookup[$k] = $r['id'];
        }
    }
    return $lookup;
}

function extract_course_so_map(array $c): array {
    $soLetters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'];
    $soMap = $c['soMap'] ?? null;
    if ((!is_array($soMap) || empty($soMap)) && !empty($c['sos']) && is_array($c['sos'])) {
        $soMap = [];
        foreach ($c['sos'] as $sIdx => $val) {
            if (isset($soLetters[$sIdx]) && in_array(strtoupper((string)$val), ['I', 'E', 'D'], true)) {
                $soMap[$soLetters[$sIdx]] = strtoupper((string)$val);
            }
        }
    }
    return is_array($soMap) ? $soMap : [];
}

function resolve_course_benchmark_id(array $c, array $bmSet, ?string $existingBmId): ?string {
    $hasKey = array_key_exists('chedBenchmarkId', $c) || array_key_exists('ched_benchmark_id', $c);
    if (!$hasKey) {
        return $existingBmId;
    }
    $cand = trim((string)($c['chedBenchmarkId'] ?? $c['ched_benchmark_id'] ?? ''));
    if ($cand === '') {
        return null;
    }
    return isset($bmSet[$cand]) ? $cand : $existingBmId;
}

try {
    if ($method === 'GET') {
        $edition = $_GET['edition'] ?? 'CPE2026';
        $all = fetch_courses_by_editions($pdo, [$edition]);
        json_ok(['edition' => $edition, 'courses' => $all[$edition] ?? []]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $body = read_json_body();
        $actor = resolve_actor_scope($pdo, $body);
        $action = $body['action'] ?? 'upsert';
        $edition = (string)($body['edition'] ?? 'CPE2026');
        assert_can_manage_edition($pdo, $actor, $edition, true);
        assert_edition_unlocked($pdo, $edition);

        $catLookup = build_category_lookup($pdo);
        $bmSet = build_benchmark_set($pdo);
        $soLookup = build_so_lookup_for_edition($pdo, $edition);

        $existingBmStmt = $pdo->prepare('SELECT code, ched_benchmark_id FROM courses WHERE edition_code = ?');
        $existingBmStmt->execute([$edition]);
        $existingBmMap = [];
        foreach ($existingBmStmt->fetchAll() as $er) {
            $existingBmMap[$er['code']] = $er['ched_benchmark_id'] ?? null;
        }

        $upsertSql = is_mysql()
            ? 'INSERT INTO courses (edition_code, category_id, ched_benchmark_id, row_num, year, term, col_num, code, title, description, units, lec, lab)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE
                 category_id = VALUES(category_id),
                 ched_benchmark_id = VALUES(ched_benchmark_id),
                 row_num = VALUES(row_num),
                 year = VALUES(year),
                 term = VALUES(term),
                 col_num = VALUES(col_num),
                 title = VALUES(title),
                 description = VALUES(description),
                 units = VALUES(units),
                 lec = VALUES(lec),
                 lab = VALUES(lab)'
            : 'INSERT INTO courses (edition_code, category_id, ched_benchmark_id, row_num, year, term, col_num, code, title, description, units, lec, lab)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(edition_code, code) DO UPDATE SET
                 category_id = excluded.category_id,
                 ched_benchmark_id = excluded.ched_benchmark_id,
                 row_num = excluded.row_num,
                 year = excluded.year,
                 term = excluded.term,
                 col_num = excluded.col_num,
                 title = excluded.title,
                 description = excluded.description,
                 units = excluded.units,
                 lec = excluded.lec,
                 lab = excluded.lab';

        if ($action === 'bulk_sync') {
            $courses = $body['courses'] ?? [];
            if (!is_array($courses)) {
                json_error('courses array required', 400);
            }
            $pdo->beginTransaction();

            $incomingCodes = [];
            foreach ($courses as $c) {
                if (!empty($c['code'])) $incomingCodes[] = (string)$c['code'];
            }

            if (empty($incomingCodes)) {
                $pdo->prepare('DELETE FROM courses WHERE edition_code = ?')->execute([$edition]);
            } else {
                $placeholders = implode(',', array_fill(0, count($incomingCodes), '?'));
                $delStmt = $pdo->prepare("DELETE FROM courses WHERE edition_code = ? AND code NOT IN ({$placeholders})");
                $delStmt->execute(array_merge([$edition], $incomingCodes));
            }

            $insStmt = $pdo->prepare($upsertSql);
            foreach ($courses as $idx => $c) {
                if (empty($c['code'])) continue;
                $code = (string)$c['code'];
                $catRaw = trim((string)($c['category'] ?? $c['group'] ?? ''));
                $catId = $catLookup[$catRaw] ?? $catLookup[strtolower($catRaw)] ?? 'cat-core';
                $bmId = resolve_course_benchmark_id($c, $bmSet, $existingBmMap[$code] ?? null);
                $insStmt->execute([
                    $edition,
                    $catId,
                    $bmId,
                    $c['row'] ?? ($idx + 1),
                    (int)($c['year'] ?? 1),
                    (int)($c['term'] ?? 1),
                    $c['col'] ?? null,
                    $code,
                    (string)($c['title'] ?? ''),
                    (string)($c['description'] ?? $c['desc'] ?? ''),
                    (float)($c['units'] ?? 0),
                    (float)($c['lec'] ?? 0),
                    (float)($c['lab'] ?? 0),
                ]);
            }

            $idStmt = $pdo->prepare('SELECT id, code FROM courses WHERE edition_code = ?');
            $idStmt->execute([$edition]);
            $codeToId = [];
            foreach ($idStmt->fetchAll() as $r) {
                $codeToId[$r['code']] = (int)$r['id'];
            }

            $delReq = $pdo->prepare('DELETE FROM course_requisites WHERE course_id = ?');
            $insReq = $pdo->prepare('INSERT INTO course_requisites (course_id, target_course_id, kind, sort_order) VALUES (?, ?, ?, ?)');
            $delCso = $pdo->prepare('DELETE FROM course_so_mappings WHERE course_id = ?');
            $insCso = $pdo->prepare('INSERT INTO course_so_mappings (course_id, so_id, level) VALUES (?, ?, ?)');

            foreach ($courses as $c) {
                $code = (string)($c['code'] ?? '');
                if ($code === '' || !isset($codeToId[$code])) continue;
                $cid = $codeToId[$code];
                $delReq->execute([$cid]);
                $delCso->execute([$cid]);

                foreach (['prereq' => 'prereqs', 'coreq' => 'coreqs', 'soft_prereq' => 'softPrereqs'] as $kind => $field) {
                    $seen = [];
                    foreach (($c[$field] ?? []) as $rIdx => $targetCode) {
                        $tId = $codeToId[(string)$targetCode] ?? null;
                        if ($tId && !isset($seen[$tId])) {
                            $seen[$tId] = true;
                            $insReq->execute([$cid, $tId, $kind, $rIdx]);
                        }
                    }
                }
                foreach (extract_course_so_map($c) as $letter => $lvl) {
                    $letter = strtolower((string)$letter);
                    $lvl = strtoupper((string)$lvl);
                    if (!in_array($lvl, ['I', 'E', 'D'], true)) continue;
                    if (isset($soLookup[$letter])) {
                        $insCso->execute([$cid, $soLookup[$letter], $lvl]);
                    }
                }
            }

            $pdo->commit();
            json_ok(['edition' => $edition, 'count' => count($courses)]);
        }

        // Single course upsert
        $c = $body['course'] ?? $body;
        if (empty($c['code'])) {
            json_error('Course code is required', 400);
        }
        $code = (string)$c['code'];
        $pdo->beginTransaction();
        $catRaw = trim((string)($c['category'] ?? $c['group'] ?? ''));
        $catId = $catLookup[$catRaw] ?? $catLookup[strtolower($catRaw)] ?? 'cat-core';
        $bmId = resolve_course_benchmark_id($c, $bmSet, $existingBmMap[$code] ?? null);

        $stmt = $pdo->prepare($upsertSql);
        $stmt->execute([
            $edition,
            $catId,
            $bmId,
            $c['row'] ?? null,
            (int)($c['year'] ?? 1),
            (int)($c['term'] ?? 1),
            $c['col'] ?? null,
            $code,
            (string)($c['title'] ?? ''),
            (string)($c['description'] ?? $c['desc'] ?? ''),
            (float)($c['units'] ?? 0),
            (float)($c['lec'] ?? 0),
            (float)($c['lab'] ?? 0),
        ]);

        $idStmt = $pdo->prepare('SELECT id, code FROM courses WHERE edition_code = ?');
        $idStmt->execute([$edition]);
        $codeToId = [];
        foreach ($idStmt->fetchAll() as $r) {
            $codeToId[$r['code']] = (int)$r['id'];
        }
        $cid = $codeToId[$code] ?? null;
        if ($cid) {
            $pdo->prepare('DELETE FROM course_requisites WHERE course_id = ?')->execute([$cid]);
            $insReq = $pdo->prepare('INSERT INTO course_requisites (course_id, target_course_id, kind, sort_order) VALUES (?, ?, ?, ?)');
            foreach (['prereq' => 'prereqs', 'coreq' => 'coreqs', 'soft_prereq' => 'softPrereqs'] as $kind => $field) {
                $seen = [];
                foreach (($c[$field] ?? []) as $rIdx => $targetCode) {
                    $tId = $codeToId[(string)$targetCode] ?? null;
                    if ($tId && !isset($seen[$tId])) {
                        $seen[$tId] = true;
                        $insReq->execute([$cid, $tId, $kind, $rIdx]);
                    }
                }
            }
            $pdo->prepare('DELETE FROM course_so_mappings WHERE course_id = ?')->execute([$cid]);
            $insCso = $pdo->prepare('INSERT INTO course_so_mappings (course_id, so_id, level) VALUES (?, ?, ?)');
            foreach (extract_course_so_map($c) as $letter => $lvl) {
                $letter = strtolower((string)$letter);
                $lvl = strtoupper((string)$lvl);
                if (!in_array($lvl, ['I', 'E', 'D'], true)) continue;
                if (isset($soLookup[$letter])) {
                    $insCso->execute([$cid, $soLookup[$letter], $lvl]);
                }
            }
        }

        $pdo->commit();
        json_ok(['code' => $code, 'edition' => $edition]);
    }

    if ($method === 'DELETE') {
        $edition = $_GET['edition'] ?? 'CPE2026';
        $code = $_GET['code'] ?? '';
        if ($code === '') {
            json_error('code query parameter required', 400);
        }
        assert_edition_unlocked($pdo, (string)$edition);
        $pdo->beginTransaction();
        $stmt = $pdo->prepare('DELETE FROM courses WHERE edition_code = ? AND code = ?');
        $stmt->execute([$edition, $code]);
        $pdo->commit();
        json_ok(['deleted' => $stmt->rowCount()]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_error($e->getMessage(), 500);
}
