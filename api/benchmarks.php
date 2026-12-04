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
            'cmoRegistry' => fetch_ched_cmo_registry($pdo),
            'benchmarks' => $benchmarks,
            'complianceSummary' => $complianceSummary,
            'totalBenchmarkUnits' => $totalMinUnits,
            'totalActualMappedUnits' => $totalActualMappedUnits,
            'enhancementCourses' => $enhancementCourses,
            'enhancementUnits' => $enhUnits,
            'totalEditionUnits' => $totalEditionUnits,
        ]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $body = read_json_body();
        $action = strtolower(trim((string)($body['action'] ?? 'import_cmo')));

        if ($action === 'parse_cmo_text') {
            $rawText = (string)($body['rawText'] ?? '');
            $programCode = trim((string)($body['programCode'] ?? 'BSCpE'));
            $lines = preg_split('/\r?\n/', $rawText) ?: [];
            $parsed = [];
            foreach ($lines as $idx => $line) {
                $line = trim($line);
                if ($line === '' || str_starts_with($line, '#')) continue;
                $parts = preg_split('/\t|\s*\|\s*|,\s*/', $line);
                if (!$parts || count($parts) < 3) continue;
                $title = trim($parts[0]);
                $classification = count($parts) >= 5 ? trim($parts[1]) : 'Professional Core';
                $lec = is_numeric($parts[count($parts) - 3] ?? null) ? (float)$parts[count($parts) - 3] : 0.0;
                $lab = is_numeric($parts[count($parts) - 2] ?? null) ? (float)$parts[count($parts) - 2] : 0.0;
                $units = is_numeric($parts[count($parts) - 1] ?? null) ? (float)$parts[count($parts) - 1] : 0.0;
                if ($title === '' || $units <= 0) continue;
                $lowerCls = strtolower($classification);
                $catId = str_contains($lowerCls, 'general') ? 'cat-gened'
                    : (str_contains($lowerCls, 'basic') || str_contains($lowerCls, 'math') ? 'cat-eng'
                    : (str_contains($lowerCls, 'allied') ? 'cat-allied'
                    : (str_contains($lowerCls, 'elective') ? 'cat-elec' : 'cat-core')));
                $secGroup = $catId === 'cat-gened' ? 'Non-Technical' : 'Technical';
                $parsed[] = [
                    'courseTitle' => $title,
                    'courseClassification' => $classification,
                    'categoryId' => $catId,
                    'sectionGroup' => $secGroup,
                    'minLecHours' => $lec,
                    'minLabHours' => $lab,
                    'minCreditUnits' => $units,
                    'programCode' => $programCode,
                    'sortOrder' => $idx,
                ];
            }
            json_ok(['items' => $parsed, 'count' => count($parsed)]);
        }

        $cmoRef = trim((string)($body['cmoReference'] ?? ''));
        $programCode = trim((string)($body['programCode'] ?? ''));
        $title = trim((string)($body['title'] ?? $cmoRef));
        $effectiveYear = (int)($body['effectiveYear'] ?? date('Y'));
        $items = $body['items'] ?? [];
        if ($cmoRef === '' || $programCode === '' || !is_array($items)) {
            json_error('cmoReference, programCode, and items array are required', 400);
        }

        $regId = (string)($body['id'] ?? ('cmo-' . strtolower(preg_replace('/[^a-z0-9]+/i', '-', $cmoRef . '-' . $programCode))));
        $sourceUrl = (string)($body['sourceUrl'] ?? '');
        $importSource = in_array((string)($body['importSource'] ?? 'manual'), ['manual', 'ched_catalog', 'pdf_extract', 'api_sync'], true)
            ? (string)$body['importSource'] : 'manual';
        $actorId = trim((string)($body['userId'] ?? 'usr-pd-bscpe'));

        $pdo->beginTransaction();
        $regSql = is_mysql()
            ? 'INSERT INTO ched_cmo_registry (id, cmo_reference, program_code, title, effective_year, source_url, import_source, status, imported_by_user_id, imported_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, \'Active\', ?, NOW())
               ON DUPLICATE KEY UPDATE
                 title = VALUES(title), effective_year = VALUES(effective_year), source_url = VALUES(source_url),
                 import_source = VALUES(import_source), status = \'Active\', imported_by_user_id = VALUES(imported_by_user_id), imported_at = NOW()'
            : 'INSERT INTO ched_cmo_registry (id, cmo_reference, program_code, title, effective_year, source_url, import_source, status, imported_by_user_id, imported_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, \'Active\', ?, datetime(\'now\'))
               ON CONFLICT(cmo_reference) DO UPDATE SET
                 title = excluded.title, effective_year = excluded.effective_year, source_url = excluded.source_url,
                 import_source = excluded.import_source, status = \'Active\', imported_by_user_id = excluded.imported_by_user_id, imported_at = datetime(\'now\')';
        $pdo->prepare($regSql)->execute([$regId, $cmoRef, $programCode, $title, $effectiveYear, $sourceUrl, $importSource, $actorId]);

        $bmSql = is_mysql()
            ? 'INSERT INTO ched_benchmarks (id, cmo_registry_id, cmo_reference, program_code, category_id, section_group, course_classification, course_title, min_lec_hours, min_lab_hours, min_credit_units, notes, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE
                 cmo_registry_id = VALUES(cmo_registry_id), category_id = VALUES(category_id), section_group = VALUES(section_group),
                 min_lec_hours = VALUES(min_lec_hours), min_lab_hours = VALUES(min_lab_hours), min_credit_units = VALUES(min_credit_units),
                 notes = VALUES(notes), sort_order = VALUES(sort_order)'
            : 'INSERT INTO ched_benchmarks (id, cmo_registry_id, cmo_reference, program_code, category_id, section_group, course_classification, course_title, min_lec_hours, min_lab_hours, min_credit_units, notes, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(cmo_reference, program_code, course_classification, course_title) DO UPDATE SET
                 cmo_registry_id = excluded.cmo_registry_id, category_id = excluded.category_id, section_group = excluded.section_group,
                 min_lec_hours = excluded.min_lec_hours, min_lab_hours = excluded.min_lab_hours, min_credit_units = excluded.min_credit_units,
                 notes = excluded.notes, sort_order = excluded.sort_order';
        $insBm = $pdo->prepare($bmSql);
        foreach ($items as $idx => $it) {
            $bmId = (string)($it['id'] ?? ($regId . '-' . ($idx + 1)));
            $insBm->execute([
                $bmId,
                $regId,
                $cmoRef,
                $programCode,
                (string)($it['categoryId'] ?? 'cat-core'),
                in_array((string)($it['sectionGroup'] ?? 'Technical'), ['Technical', 'Non-Technical'], true) ? (string)$it['sectionGroup'] : 'Technical',
                (string)($it['courseClassification'] ?? 'Professional Core'),
                (string)($it['courseTitle'] ?? "Item {$idx}"),
                (float)($it['minLecHours'] ?? 0),
                (float)($it['minLabHours'] ?? 0),
                (float)($it['minCreditUnits'] ?? 0),
                (string)($it['notes'] ?? ''),
                (int)($it['sortOrder'] ?? $idx),
            ]);
        }
        $pdo->commit();
        json_ok(['cmoRegistryId' => $regId, 'cmoReference' => $cmoRef, 'importedCount' => count($items)]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    json_error($e->getMessage(), 500);
}
