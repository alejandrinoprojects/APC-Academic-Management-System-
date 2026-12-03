<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

try {
    if ($method === 'GET') {
        $facCourses = [];
        foreach ($pdo->query('SELECT faculty_id, course_code FROM faculty_course_assignments ORDER BY sort_order ASC, id ASC')->fetchAll() as $fc) {
            $facCourses[$fc['faculty_id']][] = $fc['course_code'];
        }
        $rows = array_map(function ($r) use ($facCourses) {
            $assigned = $facCourses[$r['id']] ?? [];
            return [
                'id' => $r['id'],
                'name' => $r['name'],
                'email' => $r['email'] ?? '',
                'school' => $r['school_id'] ?? '',
                'rank' => $r['rank_title'] ?? '',
                'cluster' => $r['cluster'] ?? '',
                'status' => $r['status'] ?? 'Active',
                'courses' => $assigned,
                'assignedCourses' => $assigned,
            ];
        }, $pdo->query('SELECT * FROM faculty_members ORDER BY id ASC')->fetchAll());
        json_ok(['faculty' => $rows]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $body = read_json_body();
        $faculty = $body['faculty'] ?? null;
        if (!is_array($faculty)) {
            json_error('faculty array required', 400);
        }

        $pdo->beginTransaction();

        $schoolIds = [];
        foreach ($pdo->query('SELECT id FROM schools')->fetchAll(PDO::FETCH_COLUMN) as $sid) {
            $schoolIds[$sid] = true;
        }
        $courseIdMap = [];
        foreach ($pdo->query("SELECT id, code FROM courses ORDER BY CASE WHEN edition_code = 'CPE2026' THEN 0 ELSE 1 END, id ASC")->fetchAll() as $cr) {
            if (!isset($courseIdMap[$cr['code']])) {
                $courseIdMap[$cr['code']] = (int)$cr['id'];
            }
        }

        $pdo->prepare('DELETE FROM faculty_members')->execute();
        $ins = $pdo->prepare(
            'INSERT INTO faculty_members (id, name, email, school_id, rank_title, cluster, status)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        $insAssign = $pdo->prepare(
            'INSERT INTO faculty_course_assignments (faculty_id, course_id, course_code, sort_order)
             VALUES (?, ?, ?, ?)'
        );
        foreach ($faculty as $idx => $fm) {
            $id = (string)($fm['id'] ?? "fac_{$idx}");
            $sid = !empty($fm['school']) && isset($schoolIds[(string)$fm['school']]) ? (string)$fm['school'] : null;
            $ins->execute([
                $id,
                (string)($fm['name'] ?? ''),
                (string)($fm['email'] ?? ''),
                $sid,
                (string)($fm['rank'] ?? ''),
                (string)($fm['cluster'] ?? ''),
                (string)($fm['status'] ?? 'Active'),
            ]);
            $coursesList = $fm['assignedCourses'] ?? $fm['courses'] ?? [];
            $seen = [];
            foreach ($coursesList as $cIdx => $cc) {
                $cc = trim((string)$cc);
                if ($cc === '' || isset($seen[$cc])) continue;
                $seen[$cc] = true;
                $insAssign->execute([
                    $id,
                    $courseIdMap[$cc] ?? null,
                    $cc,
                    $cIdx,
                ]);
            }
        }
        $pdo->commit();
        json_ok(['count' => count($faculty)]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_error($e->getMessage(), 500);
}
