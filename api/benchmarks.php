<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

try {
    if ($method === 'GET') {
        $edition = trim((string)($_GET['edition'] ?? 'CPE2026'));

        $benchmarks = array_map(function ($r) {
            return [
                'id' => $r['id'],
                'cmoReference' => $r['cmo_reference'],
                'programCode' => $r['program_code'],
                'categoryId' => $r['category_id'],
                'sectionGroup' => $r['section_group'],
                'courseClassification' => $r['course_classification'],
                'courseTitle' => $r['course_title'],
                'minLecHours' => (float)$r['min_lec_hours'],
                'minLabHours' => (float)$r['min_lab_hours'],
                'minCreditUnits' => (float)$r['min_credit_units'],
                'notes' => $r['notes'] ?? '',
                'sortOrder' => (int)$r['sort_order'],
            ];
        }, $pdo->query('SELECT * FROM ched_benchmarks ORDER BY sort_order ASC, id ASC')->fetchAll());

        $sumStmt = $pdo->prepare('SELECT * FROM v_ched_compliance_summary WHERE edition_code = ? ORDER BY section_group DESC, course_classification ASC');
        $sumStmt->execute([$edition]);
        $totalMinUnits = 0.0;
        $totalActualMappedUnits = 0.0;
        $complianceSummary = [];
        foreach ($sumStmt->fetchAll() as $r) {
            $minU = (float)$r['benchmark_min_units'];
            $actU = (float)$r['actual_credit_units'];
            $totalMinUnits += $minU;
            $totalActualMappedUnits += $actU;
            $complianceSummary[] = [
                'editionCode' => $r['edition_code'],
                'programCode' => $r['program_code'],
                'sectionGroup' => $r['section_group'],
                'courseClassification' => $r['course_classification'],
                'categoryId' => $r['category_id'],
                'categoryName' => $r['category_name'],
                'benchmarkCount' => (int)$r['benchmark_count'],
                'benchmarkMinLec' => (float)$r['benchmark_min_lec'],
                'benchmarkMinLab' => (float)$r['benchmark_min_lab'],
                'benchmarkMinUnits' => $minU,
                'actualCourseCount' => (int)$r['actual_course_count'],
                'actualLecHours' => (float)$r['actual_lec_hours'],
                'actualLabHours' => (float)$r['actual_lab_hours'],
                'actualCreditUnits' => $actU,
                'unitVariance' => (float)$r['unit_variance'],
            ];
        }

        $enhStmt = $pdo->prepare(
            'SELECT c.id, c.code, c.title, c.units, c.lec, c.lab, c.year, c.term, c.category_id, cat.name AS category_name
             FROM courses c
             JOIN curriculum_categories cat ON cat.id = c.category_id
             WHERE c.edition_code = ? AND c.ched_benchmark_id IS NULL
             ORDER BY c.year ASC, c.term ASC, c.id ASC'
        );
        $enhStmt->execute([$edition]);
        $enhRows = $enhStmt->fetchAll();
        $enhUnits = 0.0;
        $enhancementCourses = array_map(function ($r) use (&$enhUnits) {
            $u = (float)$r['units'];
            $enhUnits += $u;
            return [
                'id' => (int)$r['id'],
                'code' => $r['code'],
                'title' => $r['title'],
                'units' => $u,
                'lec' => (float)$r['lec'],
                'lab' => (float)$r['lab'],
                'year' => (int)$r['year'],
                'term' => (int)$r['term'],
                'categoryId' => $r['category_id'],
                'categoryName' => $r['category_name'],
            ];
        }, $enhRows);

        $totStmt = $pdo->prepare('SELECT COALESCE(SUM(units), 0) FROM courses WHERE edition_code = ?');
        $totStmt->execute([$edition]);
        $totalEditionUnits = (float)$totStmt->fetchColumn();

        json_ok([
            'edition' => $edition,
            'benchmarks' => $benchmarks,
            'complianceSummary' => $complianceSummary,
            'totalBenchmarkUnits' => $totalMinUnits,
            'totalActualMappedUnits' => $totalActualMappedUnits,
            'enhancementCourses' => $enhancementCourses,
            'enhancementUnits' => $enhUnits,
            'totalEditionUnits' => $totalEditionUnits,
        ]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    json_error($e->getMessage(), 500);
}
