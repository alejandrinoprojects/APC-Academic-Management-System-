<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

try {
    $pdo = get_db();

    // Schools & Programs (joined from normalized tables)
    $progsStmt = $pdo->query('SELECT * FROM programs ORDER BY sort_order ASC, code ASC');
    $activeProgsBySchool = [];
    $allProgsBySchool = [];
    foreach ($progsStmt->fetchAll() as $p) {
        $progItem = [
            'code' => $p['code'],
            'name' => $p['name'],
            'archived' => (int)$p['is_archived'] === 1,
        ];
        $allProgsBySchool[$p['school_id']][] = $progItem;
        if ((int)$p['is_archived'] === 0) {
            $activeProgsBySchool[$p['school_id']][] = $progItem;
        }
    }

    $schoolsStmt = $pdo->query('SELECT * FROM schools ORDER BY is_archived ASC, sort_order ASC, id ASC');
    $activeSchools = [];
    $archivedSchools = [];
    foreach ($schoolsStmt->fetchAll() as $row) {
        $isArch = (int)$row['is_archived'] === 1;
        $item = [
            'id' => $row['id'],
            'name' => $row['name'],
            'bannerTitle' => $row['banner_title'] ?? 'SCHOOL OF',
            'color' => $row['color'] ?? '#002855',
            'badgeBorder' => $row['badge_border'] ?? '',
            'badgeBg' => $row['badge_bg'] ?? '',
            'bannerGrad' => $row['banner_grad'] ?? '',
            'director' => $row['director'] ?? '',
            'programs' => $isArch ? ($allProgsBySchool[$row['id']] ?? []) : ($activeProgsBySchool[$row['id']] ?? []),
        ];
        if (!empty($row['banner_image'])) $item['bannerImage'] = $row['banner_image'];
        if (!empty($row['logo_image'])) $item['logoImage'] = $row['logo_image'];
        if ((int)$row['is_archived'] === 1) {
            $archivedSchools[] = $item;
        } else {
            $activeSchools[] = $item;
        }
    }

    // Pillars
    $pillars = [];
    foreach ($pdo->query('SELECT pillar_key, content_json FROM institutional_pillars')->fetchAll() as $r) {
        $pillars[$r['pillar_key']] = json_decode($r['content_json'], true);
    }

    // Categories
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

    // Cohorts
    $cohorts = array_map(function ($r) {
        return [
            'cohort' => (int)$r['cohort_num'],
            'label' => $r['label'],
            'curriculum' => $r['edition_code'],
            'baseAY' => (int)$r['base_ay'],
        ];
    }, $pdo->query('SELECT * FROM cohorts ORDER BY sort_order ASC, cohort_num ASC')->fetchAll());

    // Courses across all editions
    $activeEdKeys = ['CPE2027', 'CPE2026', 'CPE2025', 'CPE2024', 'CPE2023'];
    $pastEdKeys = ['BSCpE-2021', 'BSCpE-2018', 'BSCpE-2015', 'BSCpE-2010'];
    $allCourses = fetch_courses_by_editions($pdo, array_merge($activeEdKeys, ['CPE2021'], $pastEdKeys));

    $coursesByEdition = [];
    foreach ($activeEdKeys as $k) {
        $coursesByEdition[$k] = $allCourses[$k] ?? [];
    }
    $courses2026 = $coursesByEdition['CPE2026'] ?? [];
    $courses2021 = $allCourses['CPE2021'] ?? [];
    $pastEditionsData = [];
    foreach ($pastEdKeys as $k) {
        $pastEditionsData[$k] = $allCourses[$k] ?? [];
    }

    // Curriculum Editions
    $curriculumEditions = $pdo->query('SELECT * FROM curriculum_editions ORDER BY code DESC')->fetchAll();

    // Past Editions Meta + Year Headers
    $yearsByPast = [];
    foreach ($pdo->query('SELECT * FROM past_edition_years ORDER BY edition_key ASC, year_num ASC')->fetchAll() as $yr) {
        $yearsByPast[$yr['edition_key']][] = [
            'year' => (int)$yr['year_num'],
            'ay' => $yr['ay'],
            'title' => $yr['title'],
            'units' => $yr['units'] ?? '',
            'bg' => $yr['bg_class'] ?? '',
            'text' => $yr['text_class'] ?? '',
        ];
    }
    $pastEditionsMeta = [];
    foreach ($pdo->query('SELECT * FROM past_editions')->fetchAll() as $pe) {
        $pastEditionsMeta[$pe['edition_key']] = [
            'id' => $pe['edition_key'],
            'editionTitle' => $pe['edition_title'],
            'generation' => $pe['generation'] ?? '',
            'academicYears' => $pe['academic_years'] ?? '',
            'badge' => $pe['badge'] ?? '',
            'badgeColor' => $pe['badge_color'] ?? '',
            'bannerBorder' => $pe['banner_border'] ?? '',
            'totalYears' => (int)$pe['total_years'],
            'totalTerms' => (int)$pe['total_terms'],
            'totalUnits' => $pe['total_units'] ?? '',
            'totalCourses' => $pe['total_courses'] ?? '',
            'yearHeaders' => $yearsByPast[$pe['edition_key']] ?? [],
        ];
    }

    // OBE Versions & Active Flow Lists
    [$versions, $itemsByVer] = build_obe_versions_payload($pdo);
    $activeGaId = resolve_obe_active_version($pdo, 'ga', 'GA-2024');
    $activePeoId = resolve_obe_active_version($pdo, 'peo', 'PEO-2026');
    $activeSoId = resolve_obe_active_version($pdo, 'so', 'SO-2026');

    $flowGas = $itemsByVer['ga'][$activeGaId] ?? [];
    $flowPeos = $itemsByVer['peo'][$activePeoId] ?? [];
    $flowSos = $itemsByVer['so'][$activeSoId] ?? [];

    // Curriculum Maps
    $curriculumMaps = fetch_curriculum_maps($pdo);

    // Faculty + Assignments
    $facCourses = [];
    foreach ($pdo->query('SELECT faculty_id, course_code FROM faculty_course_assignments ORDER BY sort_order ASC, id ASC')->fetchAll() as $fc) {
        $facCourses[$fc['faculty_id']][] = $fc['course_code'];
    }
    $faculty = [];
    foreach ($pdo->query('SELECT * FROM faculty_members ORDER BY id ASC')->fetchAll() as $r) {
        $assigned = $facCourses[$r['id']] ?? [];
        $faculty[] = [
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
    }

    // Audit Logs
    $auditLogs = array_map(function ($r) {
        return [
            'id' => (int)$r['id'],
            'ts' => $r['ts'],
            'role' => $r['role'],
            'action' => $r['action'],
            'entity' => $r['entity'],
            'summary' => $r['summary'] ?? '',
            'diff' => $r['diff_json'] ? json_decode($r['diff_json'], true) : null,
            'hash' => $r['record_hash'] ?? '',
        ];
    }, $pdo->query('SELECT * FROM audit_logs ORDER BY id ASC')->fetchAll());

    // App Settings
    $settings = [];
    foreach ($pdo->query('SELECT setting_key, setting_value FROM app_settings')->fetchAll() as $r) {
        $decoded = json_decode($r['setting_value'], true);
        $settings[$r['setting_key']] = json_last_error() === JSON_ERROR_NONE ? $decoded : $r['setting_value'];
    }

    json_ok([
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
        'flowGas' => $flowGas,
        'flowPeos' => $flowPeos,
        'flowSos' => $flowSos,
        'versions' => $versions,
        'curriculumMaps' => $curriculumMaps,
        'faculty' => $faculty,
        'auditLogs' => $auditLogs,
        'settings' => $settings,
    ]);
} catch (Throwable $e) {
    json_error($e->getMessage(), 500);
}
