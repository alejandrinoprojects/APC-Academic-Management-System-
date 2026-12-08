<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

try {
    $pdo = get_db();

    // Roles
    $roles = array_map(function ($r) {
        return [
            'id' => $r['id'],
            'name' => $r['name'],
            'clearanceLevel' => (int)$r['clearance_level'],
            'accessScope' => $r['access_scope'],
            'defaultHome' => $r['default_home'],
            'description' => $r['description'] ?? '',
        ];
    }, $pdo->query('SELECT * FROM roles ORDER BY sort_order ASC, clearance_level DESC')->fetchAll());

    // Sanitized Users (never expose password_hash)
    $users = fetch_sanitized_users($pdo);

    // System Types
    $systemTypes = array_map(function ($r) {
        return [
            'id' => $r['id'],
            'code' => $r['code'],
            'name' => $r['name'],
            'description' => $r['description'] ?? '',
            'routeView' => $r['route_view'],
            'tablePrefix' => $r['table_prefix'] ?? null,
            'baseUrl' => $r['base_url'] ?? null,
            'launchMode' => $r['launch_mode'] ?? 'internal',
            'healthUrl' => $r['health_url'] ?? null,
            'apiVersion' => $r['api_version'] ?? 'v1',
        ];
    }, $pdo->query('SELECT * FROM system_types ORDER BY sort_order ASC')->fetchAll());

    // Schools & Programs joined with director users
    $progsStmt = $pdo->query(
        'SELECT p.*, u.first_name AS pd_first, u.last_name AS pd_last
         FROM programs p
         LEFT JOIN users u ON u.id = p.program_director_user_id
         ORDER BY p.sort_order ASC, p.code ASC'
    );
    $activeProgsBySchool = [];
    $allProgsBySchool = [];
    $programToSchoolMap = [];
    $archivedSoePrograms = [];
    foreach ($progsStmt->fetchAll() as $p) {
        $pdName = trim((string)($p['pd_first'] ?? '') . ' ' . (string)($p['pd_last'] ?? ''));
        $isProgArch = (int)$p['is_archived'] === 1;
        $progItem = [
            'code' => $p['code'],
            'slug' => $p['slug'],
            'name' => $p['name'],
            'director' => $pdName,
            'programDirectorUserId' => $p['program_director_user_id'],
            'color' => $p['color'] ?? null,
            'secondaryColor' => $p['secondary_color'] ?? null,
            'tertiaryColor' => $p['tertiary_color'] ?? null,
            'bannerStyle' => $p['banner_style'] ?? null,
            'archived' => $isProgArch,
        ];
        $allProgsBySchool[$p['school_id']][] = $progItem;
        if (!$isProgArch) {
            $activeProgsBySchool[$p['school_id']][] = $progItem;
        } elseif ($p['school_id'] === 'soe') {
            $archivedSoePrograms[] = $p['code'];
        }
    }

    $schoolsStmt = $pdo->query(
        'SELECT s.*, u.first_name AS exd_first, u.last_name AS exd_last
         FROM schools s
         LEFT JOIN users u ON u.id = s.executive_director_user_id
         ORDER BY s.is_archived ASC, s.sort_order ASC, s.id ASC'
    );
    $activeSchools = [];
    $archivedSchools = [];
    $schoolMetadata = [];
    foreach ($schoolsStmt->fetchAll() as $row) {
        $isArch = (int)$row['is_archived'] === 1;
        $exdName = trim((string)($row['exd_first'] ?? '') . ' ' . (string)($row['exd_last'] ?? ''));
        $progsForSchool = $isArch ? ($allProgsBySchool[$row['id']] ?? []) : ($activeProgsBySchool[$row['id']] ?? []);
        $item = [
            'id' => $row['id'],
            'shortCode' => $row['short_code'],
            'name' => $row['name'],
            'fullName' => $row['full_name'],
            'bannerTitle' => $row['banner_title'] ?? 'SCHOOL OF',
            'bannerStyle' => $row['banner_style'] ?? 'circuit',
            'color' => $row['color'] ?? '#002855',
            'secondaryColor' => $row['secondary_color'] ?? null,
            'tertiaryColor' => $row['tertiary_color'] ?? null,
            'badgeBorder' => $row['badge_border'] ?? '',
            'badgeBg' => $row['badge_bg'] ?? '',
            'bannerGrad' => $row['banner_grad'] ?? '',
            'director' => $exdName,
            'executiveDirectorUserId' => $row['executive_director_user_id'],
            'programs' => $progsForSchool,
        ];
        if (!empty($row['banner_image'])) $item['bannerImage'] = $row['banner_image'];
        if (!empty($row['logo_image'])) $item['logoImage'] = $row['logo_image'];

        $schoolFullName = trim((string)($row['banner_title'] ?? 'SCHOOL OF') . ' ' . (string)$row['name']);
        $metaObj = [
            'id' => $row['id'],
            'shortCode' => $row['short_code'],
            'name' => $schoolFullName,
            'fullName' => $row['full_name'],
            'director' => $exdName,
            'color' => $row['color'] ?? '#002855',
            'archived' => $isArch,
        ];
        $schoolMetadata[$row['id']] = $metaObj;
        $schoolMetadata[$row['short_code']] = $metaObj;

        foreach (($allProgsBySchool[$row['id']] ?? []) as $pr) {
            $programToSchoolMap[$pr['code']] = [
                'schoolId' => $row['id'],
                'schoolName' => $schoolFullName,
                'schoolShort' => $row['short_code'],
                'name' => $pr['name'],
                'director' => $pr['director'],
                'archived' => $pr['archived'],
            ];
        }
        if ($isArch) {
            $archivedSchools[] = $item;
        } else {
            $activeSchools[] = $item;
        }
    }

    // Pillars derived dynamically from active OBE MVV & GA statements
    $pillars = build_pillars_from_mvv($pdo);

    // Categories (taxonomy & styling only; CHED minimums come from ched_benchmarks)
    $categories = array_map(function ($r) {
        return [
            'id' => $r['id'],
            'name' => $r['name'],
            'short' => $r['short_label'] ?? $r['name'],
            'color' => $r['color'] ?? 'slate',
            'border' => $r['border_class'] ?? '',
            'bg' => $r['bg_class'] ?? '',
            'badgeBg' => $r['badge_bg_class'] ?? '',
            'dot' => $r['dot_class'] ?? '',
            'hex' => $r['hex_color'] ?? '#64748b',
        ];
    }, $pdo->query('SELECT * FROM curriculum_categories ORDER BY sort_order ASC')->fetchAll());

    // Cohorts (scoped by program_code)
    $cohorts = array_map(function ($r) {
        return [
            'id' => $r['id'],
            'programCode' => $r['program_code'] ?? 'BSCpE',
            'cohort' => (int)$r['cohort_num'],
            'label' => $r['label'],
            'curriculum' => $r['edition_code'],
            'baseAY' => (int)$r['base_ay'],
        ];
    }, $pdo->query('SELECT * FROM cohorts ORDER BY program_code ASC, sort_order ASC, cohort_num ASC')->fetchAll());

    // Curriculum Editions summary from view
    $edSummaryRows = $pdo->query('SELECT * FROM v_curriculum_edition_summary ORDER BY code DESC')->fetchAll();
    $edSummaryByCode = [];
    $allEdCodes = [];
    $pastEdCodes = [];
    $pastCodeSet = [];
    foreach ($pdo->query('SELECT edition_code FROM past_editions ORDER BY sort_order ASC')->fetchAll() as $peRow) {
        $pastEdCodes[] = $peRow['edition_code'];
        $pastCodeSet[$peRow['edition_code']] = true;
    }

    $curriculumEditions = array_map(function ($r) use (&$edSummaryByCode, &$allEdCodes) {
        $code = $r['code'];
        $allEdCodes[] = $code;
        $edSummaryByCode[$code] = $r;
        return [
            'code' => $code,
            'program_code' => $r['program_code'],
            'programCode' => $r['program_code'],
            'programName' => $r['program_name'],
            'schoolId' => $r['school_id'],
            'systemTypeId' => $r['system_type_id'],
            'systemTypeCode' => $r['system_type_code'],
            'curriculumMapId' => $r['curriculum_map_id'] ?? null,
            'curriculumMapName' => $r['curriculum_map_name'] ?? null,
            'mapRevision' => $r['map_revision'] ?? null,
            'versionYear' => isset($r['version_year']) ? (int)$r['version_year'] : null,
            'title' => $r['title'],
            'academic_years' => $r['academic_years'],
            'academicYears' => $r['academic_years'],
            'revisionDescription' => $r['revision_description'] ?? '',
            'status' => $r['status'],
            'is_locked' => (int)$r['is_locked'],
            'isLocked' => (int)$r['is_locked'] === 1,
            'lockedAt' => $r['locked_at'] ?? null,
            'clonedFromCode' => $r['cloned_from_code'],
            'description' => $r['description'] ?? '',
            'effectiveDate' => $r['effective_date'] ?? '',
            'course_count' => (int)$r['course_count'],
            'courseCount' => (int)$r['course_count'],
            'total_units' => (float)$r['total_units'],
            'totalUnits' => (float)$r['total_units'],
            'totalLec' => (float)$r['total_lec'],
            'totalLab' => (float)$r['total_lab'],
            'yearCount' => (int)$r['year_count'],
            'termCount' => (int)$r['term_count'],
        ];
    }, $edSummaryRows);

    // Fetch courses dynamically across all DB editions
    $allCourses = fetch_courses_by_editions($pdo, $allEdCodes);
    $coursesByEdition = [];
    $pastEditionsData = [];
    foreach ($allEdCodes as $code) {
        if (isset($pastCodeSet[$code])) {
            $pastEditionsData[$code] = $allCourses[$code] ?? [];
        } else {
            $coursesByEdition[$code] = $allCourses[$code] ?? [];
        }
    }
    $courses2026 = $coursesByEdition['CPE2026'] ?? [];
    $courses2021 = $pastEditionsData['BSCpE-2021'] ?? [];

    // Term unit loads (used both dynamically and for past_edition_years.units)
    $termUnitLoads = [];
    $yearUnitsByEdition = [];
    foreach ($pdo->query('SELECT * FROM v_term_unit_loads ORDER BY edition_code ASC, year ASC, term ASC')->fetchAll() as $tl) {
        $ed = $tl['edition_code'];
        $yr = (int)$tl['year'];
        $termUnitLoads[] = [
            'editionCode' => $ed,
            'year' => $yr,
            'term' => (int)$tl['term'],
            'courseCount' => (int)$tl['course_count'],
            'totalLec' => (float)$tl['total_lec'],
            'totalLab' => (float)$tl['total_lab'],
            'totalUnits' => (float)$tl['total_units'],
        ];
        $yearUnitsByEdition[$ed][$yr] = ($yearUnitsByEdition[$ed][$yr] ?? 0.0) + (float)$tl['total_units'];
    }

    // Past Editions Meta + dynamically summed Year Headers
    $yearsByPast = [];
    foreach ($pdo->query('SELECT * FROM past_edition_years ORDER BY edition_code ASC, year_num ASC')->fetchAll() as $yr) {
        $ed = $yr['edition_code'];
        $yNum = (int)$yr['year_num'];
        $yrSum = (float)($yearUnitsByEdition[$ed][$yNum] ?? 0);
        $yearsByPast[$ed][] = [
            'year' => $yNum,
            'ay' => $yr['ay'],
            'title' => $yr['title'],
            'units' => number_format($yrSum, 1, '.', '') . 'u',
            'totalUnits' => $yrSum,
            'bg' => $yr['bg_class'] ?? '',
            'text' => $yr['text_class'] ?? '',
        ];
    }
    $pastEditionsMeta = [];
    $peSql = 'SELECT pe.*, ce.title AS edition_title, ce.academic_years
              FROM past_editions pe
              JOIN curriculum_editions ce ON ce.code = pe.edition_code
              ORDER BY pe.sort_order ASC';
    foreach ($pdo->query($peSql)->fetchAll() as $pe) {
        $ed = $pe['edition_code'];
        $sumRow = $edSummaryByCode[$ed] ?? null;
        $totUnits = $sumRow ? (float)$sumRow['total_units'] : 0.0;
        $totCourses = $sumRow ? (int)$sumRow['course_count'] : 0;
        $totYears = $sumRow ? (int)$sumRow['year_count'] : 4;
        $totTerms = $sumRow ? (int)$sumRow['term_count'] : 12;
        $pastEditionsMeta[$ed] = [
            'id' => $ed,
            'editionTitle' => $pe['edition_title'],
            'generation' => $pe['generation'] ?? '',
            'academicYears' => $pe['academic_years'] ?? '',
            'badge' => $pe['badge'] ?? '',
            'badgeColor' => $pe['badge_color'] ?? '',
            'bannerBorder' => $pe['banner_border'] ?? '',
            'totalYears' => $totYears,
            'totalTerms' => $totTerms,
            'totalUnits' => number_format($totUnits, 1, '.', '') . ' u',
            'totalUnitsNum' => $totUnits,
            'totalCourses' => $totCourses . ' Subj',
            'totalCoursesNum' => $totCourses,
            'yearHeaders' => $yearsByPast[$ed] ?? [],
        ];
    }

    // OBE Versions, Per-Item Definitions/Versions, Active Flow Lists & Mappings
    [$versions, $itemsByVer, $mvvStatements] = build_obe_versions_payload($pdo);
    [$outcomeDefinitions, $outcomeItemVersions, $cloVersions, $clos, $cloSoMappings] = fetch_outcome_item_versions_payload($pdo);
    $activeGaId = resolve_obe_active_version($pdo, 'ga', 'GA-2024');
    $activePeoId = resolve_obe_active_version($pdo, 'peo', 'PEO-2026');
    $activeSoId = resolve_obe_active_version($pdo, 'so', 'SO-2026');

    $flowGas = $itemsByVer['ga'][$activeGaId] ?? [];
    $flowPeos = $itemsByVer['peo'][$activePeoId] ?? [];
    $flowSos = $itemsByVer['so'][$activeSoId] ?? [];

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
         JOIN obe_peos p ON p.id = m.peo_id
         ORDER BY m.curriculum_map_id ASC, so.sort_order ASC, p.sort_order ASC'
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
         JOIN obe_graduate_attributes ga ON ga.id = m.ga_id
         ORDER BY m.curriculum_map_id ASC, p.sort_order ASC, ga.sort_order ASC'
    )->fetchAll());

    // CHED CMO Registry, Import Staging & Active Benchmarks
    $chedCmoRegistry = fetch_ched_cmo_registry($pdo);
    $chedImportStaging = fetch_ched_import_staging($pdo);
    $chedBenchmarks = [];
    $chedCategoryMinimums = [];
    foreach ($pdo->query(
        "SELECT cb.* FROM ched_benchmarks cb
         LEFT JOIN ched_cmo_registry r ON r.id = cb.cmo_registry_id
         WHERE r.status = 'Active' OR r.id IS NULL
         ORDER BY cb.sort_order ASC, cb.id ASC"
    )->fetchAll() as $r) {
        $pCode = $r['program_code'];
        $catId = $r['category_id'];
        $minU = (float)$r['min_credit_units'];
        $chedCategoryMinimums[$pCode][$catId] = ($chedCategoryMinimums[$pCode][$catId] ?? 0.0) + $minU;
        $chedBenchmarks[] = [
            'id' => $r['id'],
            'cmoRegistryId' => $r['cmo_registry_id'] ?? null,
            'cmoReference' => $r['cmo_reference'],
            'programCode' => $pCode,
            'categoryId' => $catId,
            'sectionGroup' => $r['section_group'],
            'courseClassification' => $r['course_classification'],
            'courseTitle' => $r['course_title'],
            'minLecHours' => (float)$r['min_lec_hours'],
            'minLabHours' => (float)$r['min_lab_hours'],
            'minCreditUnits' => $minU,
            'notes' => $r['notes'] ?? '',
            'sortOrder' => (int)$r['sort_order'],
        ];
    }

    // Registrar Document metadata (without bulky HTML/JSON payloads)
    $registrarDocsMeta = array_map(function ($r) {
        return [
            'sheetIndex' => (int)$r['sheet_index'],
            'editionCode' => $r['edition_code'],
            'docType' => $r['doc_type'],
            'title' => $r['title'],
            'chedValidationStatus' => $r['ched_validation_status'] ?? 'Pending',
            'isCustomEdited' => (int)($r['is_custom_edited'] ?? 0) === 1,
            'updatedAt' => $r['updated_at'],
        ];
    }, $pdo->query('SELECT sheet_index, edition_code, doc_type, title, ched_validation_status, is_custom_edited, updated_at FROM registrar_documents ORDER BY edition_code ASC, sheet_index ASC')->fetchAll());

    // Curriculum Maps, Faculty, Audit Logs, RBAC Permissions, Delegations, Approvals, Subsystems
    $curriculumMaps = fetch_curriculum_maps($pdo);
    $faculty = fetch_faculty_full($pdo);
    $auditLogs = fetch_audit_logs_full($pdo);
    [$permissions, $rolePermissions] = fetch_permissions_payload($pdo);
    $programSystemTypes = fetch_program_system_types($pdo);
    $approvalRequests = fetch_approval_requests($pdo);
    $curriculumDelegations = fetch_curriculum_delegations($pdo);

    // App Settings + computed academic structure maps
    $settings = [];
    foreach ($pdo->query('SELECT setting_key, setting_value FROM app_settings')->fetchAll() as $r) {
        $decoded = json_decode($r['setting_value'], true);
        $settings[$r['setting_key']] = json_last_error() === JSON_ERROR_NONE ? $decoded : $r['setting_value'];
    }
    $settings['school_metadata'] = $schoolMetadata;
    $settings['program_to_school_map'] = $programToSchoolMap;
    $settings['archived_soe_programs'] = $archivedSoePrograms;

    json_ok([
        'roles' => $roles,
        'permissions' => $permissions,
        'rolePermissions' => $rolePermissions,
        'users' => $users,
        'systemTypes' => $systemTypes,
        'programSystemTypes' => $programSystemTypes,
        'schools' => $activeSchools,
        'archivedSchools' => $archivedSchools,
        'pillars' => $pillars,
        'categories' => $categories,
        'cohorts' => $cohorts,
        'courses2026' => $courses2026,
        'coursesByEdition' => $coursesByEdition,
        'pastCourses2021' => $courses2021,
        'pastEditionsData' => $pastEditionsData,
        'curriculumEditions' => $curriculumEditions,
        'pastEditionsMeta' => $pastEditionsMeta,
        'chedCmoRegistry' => $chedCmoRegistry,
        'chedImportStaging' => $chedImportStaging,
        'chedBenchmarks' => $chedBenchmarks,
        'chedCategoryMinimums' => $chedCategoryMinimums,
        'termUnitLoads' => $termUnitLoads,
        'registrarDocsMeta' => $registrarDocsMeta,
        'flowGas' => $flowGas,
        'flowPeos' => $flowPeos,
        'flowSos' => $flowSos,
        'mvvStatements' => $mvvStatements,
        'soPeoMappings' => $soPeoMappings,
        'peoGaMappings' => $peoGaMappings,
        'versions' => $versions,
        'obeItemsByVersion' => $itemsByVer,
        'outcomeDefinitions' => $outcomeDefinitions,
        'outcomeItemVersions' => $outcomeItemVersions,
        'cloVersions' => $cloVersions,
        'clos' => $clos,
        'cloSoMappings' => $cloSoMappings,
        'curriculumMaps' => $curriculumMaps,
        'faculty' => $faculty,
        'curriculumDelegations' => $curriculumDelegations,
        'approvalRequests' => $approvalRequests,
        'auditLogs' => $auditLogs,
        'settings' => $settings,
    ]);
} catch (Throwable $e) {
    json_error($e->getMessage(), 500);
}
