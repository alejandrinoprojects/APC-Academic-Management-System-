<?php
declare(strict_types=1);

function is_mysql(): bool {
    $driver = getenv('DB_DRIVER') ?: ($_SERVER['DB_DRIVER'] ?? 'sqlite');
    return strtolower((string)$driver) === 'mysql';
}

function get_db(): PDO {
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }

    if (is_mysql()) {
        $host = getenv('DB_HOST') ?: ($_SERVER['DB_HOST'] ?? '127.0.0.1');
        $port = getenv('DB_PORT') ?: ($_SERVER['DB_PORT'] ?? '3306');
        $name = getenv('DB_NAME') ?: ($_SERVER['DB_NAME'] ?? 'apc_ams');
        $user = getenv('DB_USER') ?: ($_SERVER['DB_USER'] ?? 'root');
        $pass = getenv('DB_PASS') ?: ($_SERVER['DB_PASS'] ?? '');
        $dsn = "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4";
        $pdo = new PDO($dsn, $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        return $pdo;
    }

    $dbPath = __DIR__ . '/../database/apc_ams.sqlite';
    $pdo = new PDO('sqlite:' . $dbPath, null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    $pdo->exec('PRAGMA foreign_keys = ON');
    $pdo->exec('PRAGMA journal_mode = WAL');
    $pdo->exec('PRAGMA busy_timeout = 5000');
    return $pdo;
}

function json_ok(mixed $data = null, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => true, 'data' => $data], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function json_error(string $message, int $status = 400): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => false, 'error' => $message], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function read_json_body(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        json_error('Invalid JSON request body', 400);
    }
    return $decoded;
}

function status_badge_class(string $status): string {
    $u = strtoupper(trim($status));
    if ($u === 'ACTIVE') {
        return 'bg-emerald-950/50 text-emerald-400 border-emerald-800/60';
    }
    if (str_contains($u, 'DRAFT')) {
        return 'bg-amber-950/50 text-amber-400 border-amber-800/60';
    }
    return 'bg-slate-800 text-slate-400 border-slate-700';
}

function make_password_hash_php(string $userId, string $password): string {
    $salt = substr(hash('sha256', 'apc_ams_salt:' . $userId), 0, 16);
    $digest = hash('sha256', $salt . ':' . $password);
    return "sha256\${$salt}\${$digest}";
}

function verify_user_password(string $password, string $storedHash): bool {
    if (str_starts_with($storedHash, 'sha256$')) {
        $parts = explode('$', $storedHash, 3);
        if (count($parts) === 3) {
            $calc = hash('sha256', $parts[1] . ':' . $password);
            return hash_equals($parts[2], $calc);
        }
        return false;
    }
    if (str_starts_with($storedHash, '$2') || str_starts_with($storedHash, '$argon')) {
        return password_verify($password, $storedHash);
    }
    return false;
}

function fetch_sanitized_users(PDO $pdo): array {
    $sql = 'SELECT u.id, u.email, u.first_name, u.last_name, u.avatar_initials,
                   u.role_id, u.school_id, u.program_code, u.department, u.is_active, u.created_at, u.updated_at,
                   r.name AS role_name, r.clearance_level, r.access_scope, r.default_home,
                   s.short_code AS school_short_code, s.name AS school_name,
                   p.name AS program_name
            FROM users u
            JOIN roles r ON r.id = u.role_id
            LEFT JOIN schools s ON s.id = u.school_id
            LEFT JOIN programs p ON p.code = u.program_code
            ORDER BY r.clearance_level DESC, u.id ASC';
    return array_map(function ($r) {
        $fullName = trim((string)($r['first_name'] ?? '') . ' ' . (string)($r['last_name'] ?? ''));
        return [
            'id' => $r['id'],
            'email' => $r['email'],
            'firstName' => $r['first_name'],
            'lastName' => $r['last_name'],
            'fullName' => $fullName,
            'avatarInitials' => $r['avatar_initials'],
            'roleId' => $r['role_id'],
            'roleName' => $r['role_name'],
            'clearanceLevel' => (int)$r['clearance_level'],
            'accessScope' => $r['access_scope'],
            'defaultHome' => $r['default_home'],
            'schoolId' => $r['school_id'],
            'schoolShortCode' => $r['school_short_code'],
            'schoolName' => $r['school_name'],
            'programCode' => $r['program_code'],
            'programName' => $r['program_name'],
            'department' => $r['department'] ?? '',
            'isActive' => (int)$r['is_active'] === 1,
        ];
    }, $pdo->query($sql)->fetchAll());
}

/**
 * Fetch normalized courses for one or more curriculum editions, reconstructing
 * prereqs, coreqs, softPrereqs, soMap, sos, and CHED benchmark links.
 */
function fetch_courses_by_editions(PDO $pdo, array $editions): array {
    $result = [];
    foreach ($editions as $ed) {
        $result[$ed] = [];
    }
    if (empty($editions)) {
        return $result;
    }

    $placeholders = implode(',', array_fill(0, count($editions), '?'));
    $stmt = $pdo->prepare(
        "SELECT c.*, cat.name AS category_name,
                cb.course_classification AS ched_classification,
                cb.section_group AS ched_section_group
         FROM courses c
         JOIN curriculum_categories cat ON cat.id = c.category_id
         LEFT JOIN ched_benchmarks cb ON cb.id = c.ched_benchmark_id
         WHERE c.edition_code IN ({$placeholders})
         ORDER BY c.year ASC, c.term ASC, c.row_num ASC, c.id ASC"
    );
    $stmt->execute(array_values($editions));
    $rows = $stmt->fetchAll();
    if (empty($rows)) {
        return $result;
    }

    $courseIds = array_map(fn($r) => (int)$r['id'], $rows);
    $idPlaceholders = implode(',', array_fill(0, count($courseIds), '?'));

    $reqsByCourse = [];
    $reqStmt = $pdo->prepare(
        "SELECT cr.course_id, cr.kind, tc.code AS target_code
         FROM course_requisites cr
         JOIN courses tc ON tc.id = cr.target_course_id
         WHERE cr.course_id IN ({$idPlaceholders})
         ORDER BY cr.sort_order ASC, cr.id ASC"
    );
    $reqStmt->execute($courseIds);
    foreach ($reqStmt->fetchAll() as $rr) {
        $reqsByCourse[(int)$rr['course_id']][$rr['kind']][] = $rr['target_code'];
    }

    $soMapsByCourse = [];
    $soStmt = $pdo->prepare(
        "SELECT csm.course_id, so.item_key, csm.level
         FROM course_so_mappings csm
         JOIN obe_student_outcomes so ON so.id = csm.so_id
         WHERE csm.course_id IN ({$idPlaceholders})
         ORDER BY so.sort_order ASC"
    );
    $soStmt->execute($courseIds);
    foreach ($soStmt->fetchAll() as $sr) {
        $soMapsByCourse[(int)$sr['course_id']][$sr['item_key']] = $sr['level'];
    }

    $soLetters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'];
    foreach ($rows as $r) {
        $cid = (int)$r['id'];
        $reqs = $reqsByCourse[$cid] ?? [];
        $soMap = $soMapsByCourse[$cid] ?? [];
        $sosArr = [];
        foreach ($soLetters as $l) {
            $sosArr[] = $soMap[$l] ?? '-';
        }
        $desc = $r['description'] ?? '';
        $cat = $r['category_name'] ?? '';
        $result[$r['edition_code']][] = [
            'id' => $cid,
            'row' => $r['row_num'] !== null ? (int)$r['row_num'] : null,
            'year' => (int)$r['year'],
            'term' => (int)$r['term'],
            'col' => $r['col_num'] !== null ? (int)$r['col_num'] : null,
            'code' => $r['code'],
            'title' => $r['title'],
            'description' => $desc,
            'desc' => $desc,
            'units' => (float)$r['units'],
            'lec' => (float)$r['lec'],
            'lab' => (float)$r['lab'],
            'category' => $cat,
            'group' => $cat,
            'categoryId' => $r['category_id'],
            'chedBenchmarkId' => $r['ched_benchmark_id'] ?? null,
            'chedClassification' => $r['ched_classification'] ?? null,
            'chedSectionGroup' => $r['ched_section_group'] ?? null,
            'prereqs' => $reqs['prereq'] ?? [],
            'coreqs' => $reqs['coreq'] ?? [],
            'softPrereqs' => $reqs['soft_prereq'] ?? [],
            'soMap' => !empty($soMap) ? $soMap : new stdClass(),
            'sos' => $sosArr,
        ];
    }

    return $result;
}

function resolve_obe_active_version(PDO $pdo, string $domain, string $defaultId): string {
    $stmt = $pdo->prepare("SELECT id FROM obe_versions WHERE domain = ? AND UPPER(status) = 'ACTIVE' ORDER BY sort_order DESC LIMIT 1");
    $stmt->execute([$domain]);
    $row = $stmt->fetch();
    if ($row && !empty($row['id'])) {
        return (string)$row['id'];
    }
    return $defaultId;
}

function build_obe_versions_payload(PDO $pdo): array {
    $verRows = $pdo->query('SELECT * FROM obe_versions ORDER BY sort_order ASC')->fetchAll();

    $itemsByVer = [];
    foreach ($pdo->query('SELECT * FROM obe_graduate_attributes ORDER BY sort_order ASC, item_version_number ASC')->fetchAll() as $it) {
        if (empty($it['version_id'])) continue;
        $k = $it['item_key'];
        $itemsByVer['ga'][$it['version_id']][] = [
            'id' => ctype_digit((string)$k) ? (int)$k : $k,
            'dbId' => $it['id'],
            'definitionId' => $it['ga_definition_id'],
            'letterCode' => $it['letter_code'],
            'code' => $it['code'],
            'itemVersionNumber' => (int)($it['item_version_number'] ?? 1),
            'itemVersionLabel' => $it['item_version_label'] ?? ($it['code'] . ' v1'),
            'versionYear' => isset($it['version_year']) ? (int)$it['version_year'] : null,
            'parentItemId' => $it['parent_item_id'] ?? null,
            'isLocked' => (int)($it['is_locked'] ?? 0) === 1,
            'domain' => $it['domain'] ?? '',
            'title' => $it['title'],
            'desc' => $it['description'] ?? '',
            'governingLevel' => $it['governing_level'] ?? 'Institutional',
            'coreValueFocus' => $it['core_value_focus'] ?? '',
            'status' => $it['status'] ?? 'Active',
        ];
    }
    foreach ($pdo->query('SELECT * FROM obe_peos ORDER BY sort_order ASC, item_version_number ASC')->fetchAll() as $it) {
        if (empty($it['version_id'])) continue;
        $k = $it['item_key'];
        $itemsByVer['peo'][$it['version_id']][] = [
            'id' => ctype_digit((string)$k) ? (int)$k : $k,
            'dbId' => $it['id'],
            'definitionId' => $it['peo_definition_id'],
            'letterCode' => $it['letter_code'],
            'code' => $it['code'],
            'itemVersionNumber' => (int)($it['item_version_number'] ?? 1),
            'itemVersionLabel' => $it['item_version_label'] ?? ($it['code'] . ' v1'),
            'versionYear' => isset($it['version_year']) ? (int)$it['version_year'] : null,
            'parentItemId' => $it['parent_item_id'] ?? null,
            'isLocked' => (int)($it['is_locked'] ?? 0) === 1,
            'status' => $it['status'] ?? 'Active',
            'domain' => $it['domain'] ?? '',
            'title' => $it['title'],
            'desc' => $it['description'] ?? '',
        ];
    }
    foreach ($pdo->query('SELECT * FROM obe_student_outcomes ORDER BY sort_order ASC, item_version_number ASC')->fetchAll() as $it) {
        if (empty($it['version_id'])) continue;
        $k = $it['item_key'];
        $itemsByVer['so'][$it['version_id']][] = [
            'id' => ctype_digit((string)$k) ? (int)$k : $k,
            'dbId' => $it['id'],
            'definitionId' => $it['so_definition_id'],
            'letterCode' => $it['letter_code'],
            'code' => $it['code'],
            'itemVersionNumber' => (int)($it['item_version_number'] ?? 1),
            'itemVersionLabel' => $it['item_version_label'] ?? ($it['code'] . ' v1'),
            'versionYear' => isset($it['version_year']) ? (int)$it['version_year'] : null,
            'parentItemId' => $it['parent_item_id'] ?? null,
            'isLocked' => (int)($it['is_locked'] ?? 0) === 1,
            'status' => $it['status'] ?? 'Active',
            'domain' => $it['domain'] ?? '',
            'title' => $it['title'],
            'desc' => $it['description'] ?? '',
            'targetHorizon' => $it['target_horizon'] ?? 'By Graduation',
            'statutoryBasis' => $it['statutory_basis'] ?? '',
        ];
    }

    $mvvStatements = [];
    $mvvByVer = [];
    foreach ($pdo->query('SELECT * FROM obe_mvv_statements ORDER BY sort_order ASC, id ASC')->fetchAll() as $st) {
        $item = [
            'id' => $st['id'],
            'versionId' => $st['version_id'],
            'itemKey' => $st['item_key'],
            'code' => $st['code'],
            'statementType' => $st['statement_type'],
            'title' => $st['title'],
            'statementText' => $st['statement_text'],
            'status' => $st['status'],
            'sortOrder' => (int)$st['sort_order'],
        ];
        $mvvStatements[] = $item;
        $mvvByVer[$st['version_id']][] = $item;
    }

    $versions = ['so' => [], 'peo' => [], 'ga' => [], 'mvv' => []];
    foreach ($verRows as $v) {
        $dom = $v['domain'];
        $entry = [
            'id' => $v['id'],
            'programCode' => $v['program_code'] ?? null,
            'versionYear' => isset($v['version_year']) ? (int)$v['version_year'] : null,
            'name' => $v['name'],
            'status' => $v['status'],
            'isLocked' => (int)($v['is_locked'] ?? 0) === 1,
            'lockedAt' => $v['locked_at'] ?? null,
            'statusClass' => status_badge_class((string)$v['status']),
            'effective' => $v['effective'] ?? '',
            'notes' => $v['notes'] ?? '',
        ];
        if ($dom === 'mvv') {
            $stmts = $mvvByVer[$v['id']] ?? [];
            $vision = '';
            $mission = '';
            $soeGoal = '';
            $coreTitles = [];
            foreach ($stmts as $st) {
                if ($st['statementType'] === 'vision') $vision = $st['statementText'];
                elseif ($st['statementType'] === 'mission') $mission = $st['statementText'];
                elseif ($st['statementType'] === 'soe_goal') $soeGoal = $st['statementText'];
                elseif ($st['statementType'] === 'core_value') $coreTitles[] = $st['title'];
            }
            $entry['vision'] = $vision;
            $entry['mission'] = $mission;
            $entry['values'] = implode(', ', $coreTitles);
            $entry['soeGoal'] = $soeGoal;
            $entry['statements'] = $stmts;
            $entry['count'] = count($stmts);
        } else {
            $items = $itemsByVer[$dom][$v['id']] ?? [];
            $entry['count'] = count($items);
            if ($dom === 'so' && $v['standard'] !== null) {
                $entry['standard'] = $v['standard'];
            }
            if ($dom === 'ga') $entry['parentMvvId'] = $v['parent_version_id'];
            if ($dom === 'peo') $entry['parentGaId'] = $v['parent_version_id'];
            if ($dom === 'so') $entry['parentPeoId'] = $v['parent_version_id'];
            $entry['items'] = $items;
        }
        $versions[$dom][] = $entry;
    }

    return [$versions, $itemsByVer, $mvvStatements];
}

function fetch_outcome_item_versions_payload(PDO $pdo): array {
    $defs = [
        'ga' => array_map(fn($r) => [
            'id' => $r['id'],
            'letterCode' => $r['letter_code'],
            'code' => $r['code'],
            'governingLevel' => $r['governing_level'],
            'sortOrder' => (int)$r['sort_order'],
        ], $pdo->query('SELECT * FROM ga_definitions ORDER BY sort_order ASC')->fetchAll()),
        'peo' => array_map(fn($r) => [
            'id' => $r['id'],
            'programCode' => $r['program_code'],
            'letterCode' => $r['letter_code'],
            'code' => $r['code'],
            'sortOrder' => (int)$r['sort_order'],
        ], $pdo->query('SELECT * FROM peo_definitions ORDER BY sort_order ASC')->fetchAll()),
        'so' => array_map(fn($r) => [
            'id' => $r['id'],
            'programCode' => $r['program_code'],
            'letterCode' => $r['letter_code'],
            'code' => $r['code'],
            'sortOrder' => (int)$r['sort_order'],
        ], $pdo->query('SELECT * FROM so_definitions ORDER BY sort_order ASC')->fetchAll()),
        'clo' => array_map(fn($r) => [
            'id' => $r['id'],
            'courseId' => (int)$r['course_id'],
            'letterCode' => $r['letter_code'],
            'code' => $r['code'],
            'sortOrder' => (int)$r['sort_order'],
        ], $pdo->query('SELECT * FROM clo_definitions ORDER BY course_id ASC, sort_order ASC')->fetchAll()),
    ];

    $itemVersions = [];
    foreach ($pdo->query('SELECT * FROM v_outcome_item_versions ORDER BY domain ASC, definition_id ASC, item_version_number ASC')->fetchAll() as $r) {
        $itemVersions[$r['definition_id']][] = [
            'domain' => $r['domain'],
            'definitionId' => $r['definition_id'],
            'letterCode' => $r['letter_code'],
            'code' => $r['code'],
            'itemId' => $r['item_id'],
            'itemVersionNumber' => (int)$r['item_version_number'],
            'itemVersionLabel' => $r['item_version_label'],
            'versionId' => $r['version_id'],
            'versionYear' => isset($r['version_year']) ? (int)$r['version_year'] : null,
            'parentItemId' => $r['parent_item_id'],
            'isLocked' => (int)($r['is_locked'] ?? 0) === 1,
            'status' => $r['status'],
            'titleOrStatement' => $r['title_or_statement'],
        ];
    }

    $cloVersions = array_map(fn($r) => [
        'id' => $r['id'],
        'courseId' => (int)$r['course_id'],
        'versionYear' => (int)$r['version_year'],
        'status' => $r['status'],
        'isLocked' => (int)($r['is_locked'] ?? 0) === 1,
        'lockedAt' => $r['locked_at'],
        'notes' => $r['notes'] ?? '',
    ], $pdo->query('SELECT * FROM clo_versions ORDER BY course_id ASC, version_year ASC')->fetchAll());

    $clos = array_map(fn($r) => [
        'id' => $r['id'],
        'definitionId' => $r['clo_definition_id'],
        'cloVersionId' => $r['clo_version_id'],
        'courseId' => (int)$r['course_id'],
        'itemKey' => $r['item_key'],
        'letterCode' => $r['letter_code'],
        'code' => $r['code'],
        'itemVersionNumber' => (int)$r['item_version_number'],
        'itemVersionLabel' => $r['item_version_label'],
        'versionYear' => isset($r['version_year']) ? (int)$r['version_year'] : null,
        'parentItemId' => $r['parent_item_id'],
        'statement' => $r['statement'],
        'cognitiveLevel' => $r['cognitive_level'] ?? '',
        'status' => $r['status'],
        'isLocked' => (int)($r['is_locked'] ?? 0) === 1,
    ], $pdo->query('SELECT * FROM course_learning_outcomes ORDER BY course_id ASC, sort_order ASC, item_version_number ASC')->fetchAll());

    $cloSoMappings = array_map(fn($r) => [
        'cloId' => $r['clo_id'],
        'soId' => $r['so_id'],
        'level' => $r['level'],
        'alignmentNotes' => $r['alignment_notes'] ?? '',
    ], $pdo->query('SELECT * FROM clo_so_mappings')->fetchAll());

    return [$defs, $itemVersions, $cloVersions, $clos, $cloSoMappings];
}

function build_pillars_from_mvv(PDO $pdo): array {
    $mvvVerId = resolve_obe_active_version($pdo, 'mvv', 'MVV-2025');
    $gaVerId = resolve_obe_active_version($pdo, 'ga', 'GA-2024');

    $stStmt = $pdo->prepare('SELECT * FROM obe_mvv_statements WHERE version_id = ? ORDER BY sort_order ASC, id ASC');
    $stStmt->execute([$mvvVerId]);

    $vision = '';
    $mission = '';
    $soeGoal = '';
    $coreLines = [];
    $statements = [];
    foreach ($stStmt->fetchAll() as $st) {
        $statements[] = [
            'id' => $st['id'],
            'itemKey' => $st['item_key'],
            'code' => $st['code'],
            'statementType' => $st['statement_type'],
            'title' => $st['title'],
            'statementText' => $st['statement_text'],
            'status' => $st['status'],
        ];
        if ($st['statement_type'] === 'vision') {
            $vision = $st['statement_text'];
        } elseif ($st['statement_type'] === 'mission') {
            $mission = $st['statement_text'];
        } elseif ($st['statement_type'] === 'soe_goal') {
            $soeGoal = $st['statement_text'];
        } elseif ($st['statement_type'] === 'core_value') {
            $coreLines[] = $st['title'] . ': ' . $st['statement_text'];
        }
    }

    $gaStmt = $pdo->prepare('SELECT * FROM obe_graduate_attributes WHERE version_id = ? ORDER BY sort_order ASC');
    $gaStmt->execute([$gaVerId]);
    $gas = array_map(function ($r) {
        $k = $r['item_key'];
        return [
            'id' => ctype_digit((string)$k) ? (int)$k : $k,
            'dbId' => $r['id'],
            'code' => $r['code'],
            'category' => $r['domain'] ?? '',
            'domain' => $r['domain'] ?? '',
            'title' => $r['title'],
            'desc' => $r['description'] ?? '',
            'governingLevel' => $r['governing_level'] ?? 'Institutional',
            'coreValueFocus' => $r['core_value_focus'] ?? '',
            'status' => $r['status'] ?? 'Active',
        ];
    }, $gaStmt->fetchAll());

    return [
        'mvvVersionId' => $mvvVerId,
        'vision' => $vision,
        'mission' => $mission,
        'soeGoal' => $soeGoal,
        'values' => implode("\n", $coreLines),
        'statements' => $statements,
        'gas' => $gas,
    ];
}

function fetch_curriculum_maps(PDO $pdo): array {
    $rows = $pdo->query('SELECT * FROM v_curriculum_maps_full ORDER BY sort_order ASC, map_year DESC')->fetchAll();
    return array_map(function ($r) {
        $edCode = (string)($r['edition_code'] ?? '');
        $curricVer = $edCode !== '' ? (preg_replace('/^(CPE)(\d{4})$/', '$1 $2', $edCode) ?? $edCode) : '';
        return [
            'id' => $r['id'],
            'name' => $r['name'],
            'programCode' => $r['program_code'],
            'programName' => $r['program_name'] ?? $r['program_code'],
            'mapYear' => (int)($r['map_year'] ?? 0),
            'editionCode' => $edCode,
            'linkedEditionCount' => (int)($r['linked_edition_count'] ?? 0),
            'curriculumVersion' => $curricVer,
            'curriculumLabel' => trim((string)($r['program_name'] ?? $r['program_code']) . ' (' . (string)($r['map_year'] ?? '') . ')'),
            'courseCount' => (int)$r['course_count'],
            'totalUnits' => (float)$r['total_units'],
            'soVersionId' => $r['so_version_id'],
            'soVersion' => str_replace('-', ' ', (string)$r['so_version_id']),
            'soVersionName' => $r['so_version_name'],
            'soCount' => (int)$r['so_count'],
            'peoVersionId' => $r['peo_version_id'],
            'peoVersion' => str_replace('-', ' ', (string)$r['peo_version_id']),
            'peoVersionName' => $r['peo_version_name'],
            'peoCount' => (int)$r['peo_count'],
            'gaVersionId' => $r['ga_version_id'],
            'gaVersion' => str_replace('-', ' ', (string)$r['ga_version_id']),
            'gaVersionName' => $r['ga_version_name'],
            'gaCount' => (int)$r['ga_count'],
            'mvvVersionId' => $r['mvv_version_id'],
            'mvvVersion' => str_replace('-', ' ', (string)$r['mvv_version_id']),
            'mvvVersionName' => $r['mvv_version_name'],
            'mapRevision' => $r['map_revision'] ?? '',
            'status' => $r['status'],
            'isLocked' => (int)($r['is_locked'] ?? 0) === 1,
            'lockedAt' => $r['locked_at'] ?? null,
            'statusClass' => status_badge_class((string)$r['status']),
            'createdAt' => $r['created_at'] ?? '',
            'program' => $r['program_code'],
            'notes' => $r['notes'] ?? '',
            'approvedBy' => $r['approved_by_name'] ?? 'Draft in Progress',
            'approvedByUserId' => $r['approved_by_user_id'],
        ];
    }, $rows);
}

function fetch_faculty_full(PDO $pdo): array {
    $assignByFac = [];
    $assignSql = 'SELECT fca.*, c.code AS course_code, c.title AS course_title,
                         c.units, c.lec, c.lab, c.year, c.term, c.edition_code,
                         au.first_name AS ab_first, au.last_name AS ab_last
                  FROM faculty_course_assignments fca
                  JOIN courses c ON c.id = fca.course_id
                  LEFT JOIN users au ON au.id = fca.assigned_by_user_id
                  ORDER BY fca.sort_order ASC, fca.id ASC';
    foreach ($pdo->query($assignSql)->fetchAll() as $a) {
        $abName = trim((string)($a['ab_first'] ?? '') . ' ' . (string)($a['ab_last'] ?? ''));
        $assignByFac[$a['faculty_id']][] = [
            'id' => (int)$a['id'],
            'courseId' => (int)$a['course_id'],
            'courseCode' => $a['course_code'],
            'title' => $a['course_title'],
            'units' => (float)$a['units'],
            'lec' => (float)$a['lec'],
            'lab' => (float)$a['lab'],
            'year' => (int)$a['year'],
            'term' => (int)$a['term'],
            'editionCode' => $a['edition_code'],
            'delegationStatus' => $a['delegation_status'],
            'accessScope' => $a['access_scope'],
            'assignedByUserId' => $a['assigned_by_user_id'],
            'assignedByName' => $abName !== '' ? $abName : 'Program Director',
            'updatedAt' => $a['updated_at'],
        ];
    }

    $rows = [];
    foreach ($pdo->query('SELECT * FROM v_faculty_directory ORDER BY id ASC')->fetchAll() as $r) {
        $assignments = $assignByFac[$r['id']] ?? [];
        $codes = array_values(array_unique(array_map(fn($a) => $a['courseCode'], $assignments)));
        $rows[] = [
            'id' => $r['id'],
            'userId' => $r['user_id'],
            'name' => $r['full_name'],
            'email' => $r['email'] ?? '',
            'avatarInitials' => $r['avatar_initials'] ?? '',
            'school' => $r['school_id'] ?? 'soe',
            'schoolShortCode' => $r['school_short_code'] ?? 'SoE',
            'programCode' => $r['program_code'] ?? 'BSCpE',
            'rank' => $r['rank_title'] ?? '',
            'cluster' => $r['cluster'] ?? '',
            'status' => $r['status'] ?? 'Active',
            'courses' => $codes,
            'assignedCourses' => $codes,
            'assignments' => $assignments,
            'assignedCourseCount' => (int)$r['assigned_course_count'],
            'activeDelegationCount' => (int)$r['active_delegation_count'],
            'activeWindowCount' => (int)($r['active_window_count'] ?? 0),
            'delegationEndsAt' => $r['delegation_ends_at'] ?? null,
        ];
    }
    return $rows;
}

function fetch_audit_logs_full(PDO $pdo): array {
    $diffsByLog = [];
    foreach ($pdo->query('SELECT * FROM audit_log_diffs ORDER BY audit_log_id ASC, sort_order ASC, id ASC')->fetchAll() as $d) {
        $diffsByLog[(int)$d['audit_log_id']][] = [
            'field' => $d['field_name'],
            'old' => $d['old_value'],
            'new' => $d['new_value'],
            'oldVal' => $d['old_value'],
            'newVal' => $d['new_value'],
        ];
    }

    $sql = 'SELECT al.*, u.first_name, u.last_name, u.role_id,
                   r.name AS role_name, st.code AS system_type_code, st.name AS system_type_name
            FROM audit_logs al
            LEFT JOIN users u ON u.id = al.user_id
            LEFT JOIN roles r ON r.id = u.role_id
            LEFT JOIN system_types st ON st.id = al.system_type_id
            ORDER BY al.id ASC';
    return array_map(function ($r) use ($diffsByLog) {
        $lid = (int)$r['id'];
        $userName = trim((string)($r['first_name'] ?? '') . ' ' . (string)($r['last_name'] ?? ''));
        $diffs = $diffsByLog[$lid] ?? [];
        $snapRole = !empty($r['user_role_snapshot']) ? $r['user_role_snapshot'] : ($r['role_name'] ?? 'System');
        return [
            'id' => $lid,
            'hash' => $r['record_hash'] ?? '',
            'ts' => $r['ts'],
            'role' => $snapRole,
            'userRoleSnapshot' => $snapRole,
            'roleId' => $r['role_id'] ?? 'system',
            'schoolId' => $r['school_id'] ?? null,
            'userId' => $r['user_id'],
            'userName' => $userName !== '' ? $userName : $snapRole,
            'systemTypeId' => $r['system_type_id'] ?? 'sys-cms',
            'systemTypeCode' => $r['system_type_code'] ?? 'CMS',
            'systemTypeName' => $r['system_type_name'] ?? 'Curriculum Management',
            'action' => $r['action'],
            'entity' => $r['entity'],
            'targetType' => $r['target_type'] ?? 'Curriculum',
            'recordId' => $r['record_id'] ?? '',
            'summary' => $r['summary'] ?? '',
            'verificationStatus' => $r['verification_status'] ?? 'Verified',
            'diff' => !empty($diffs) ? $diffs : null,
        ];
    }, $pdo->query($sql)->fetchAll());
}

function fetch_permissions_payload(PDO $pdo): array {
    $permissions = array_map(function ($r) {
        return [
            'id' => $r['id'],
            'code' => $r['code'],
            'category' => $r['category'],
            'name' => $r['name'],
            'description' => $r['description'] ?? '',
            'minClearanceLevel' => (int)$r['min_clearance_level'],
        ];
    }, $pdo->query('SELECT * FROM permissions ORDER BY sort_order ASC, id ASC')->fetchAll());

    $rolePermissions = [];
    foreach ($pdo->query(
        'SELECT rp.role_id, p.code
         FROM role_permissions rp
         JOIN permissions p ON p.id = rp.permission_id
         ORDER BY p.sort_order ASC'
    )->fetchAll() as $rp) {
        $rolePermissions[$rp['role_id']][] = $rp['code'];
    }
    return [$permissions, $rolePermissions];
}

function fetch_program_system_types(PDO $pdo): array {
    return array_map(function ($r) {
        return [
            'programCode' => $r['program_code'],
            'systemTypeId' => $r['system_type_id'],
            'code' => $r['code'],
            'name' => $r['name'],
            'description' => $r['description'] ?? '',
            'routeView' => $r['route_view'],
            'isEnabled' => (int)$r['is_enabled'] === 1,
            'status' => $r['status'],
        ];
    }, $pdo->query(
        'SELECT pst.*, st.code, st.name, st.description, st.route_view
         FROM program_system_types pst
         JOIN system_types st ON st.id = pst.system_type_id
         ORDER BY pst.program_code ASC, st.sort_order ASC'
    )->fetchAll());
}

function fetch_approval_requests(PDO $pdo): array {
    return array_map(function ($r) {
        return [
            'id' => $r['id'],
            'targetType' => $r['target_type'],
            'editionCode' => $r['edition_code'],
            'curriculumMapId' => $r['curriculum_map_id'],
            'schoolId' => $r['school_id'],
            'submittedByUserId' => $r['submitted_by_user_id'],
            'submittedByName' => trim((string)($r['sub_first'] ?? '') . ' ' . (string)($r['sub_last'] ?? '')),
            'submittedAt' => $r['submitted_at'],
            'status' => $r['status'],
            'reviewedByUserId' => $r['reviewed_by_user_id'],
            'reviewedByName' => trim((string)($r['rev_first'] ?? '') . ' ' . (string)($r['rev_last'] ?? '')),
            'reviewedAt' => $r['reviewed_at'],
            'submissionNotes' => $r['submission_notes'] ?? '',
            'reviewRemarks' => $r['review_remarks'] ?? '',
        ];
    }, $pdo->query(
        'SELECT ar.*, su.first_name AS sub_first, su.last_name AS sub_last,
                ru.first_name AS rev_first, ru.last_name AS rev_last
         FROM approval_requests ar
         LEFT JOIN users su ON su.id = ar.submitted_by_user_id
         LEFT JOIN users ru ON ru.id = ar.reviewed_by_user_id
         ORDER BY ar.submitted_at DESC, ar.id DESC'
    )->fetchAll());
}

function fetch_curriculum_delegations(PDO $pdo): array {
    return array_map(function ($r) {
        return [
            'id' => $r['id'],
            'editionCode' => $r['edition_code'],
            'programCode' => $r['program_code'],
            'facultyId' => $r['faculty_id'],
            'facultyUserId' => $r['faculty_user_id'],
            'facultyName' => trim((string)($r['fac_first'] ?? '') . ' ' . (string)($r['fac_last'] ?? '')),
            'grantedByUserId' => $r['granted_by_user_id'],
            'startsAt' => $r['starts_at'],
            'endsAt' => $r['ends_at'],
            'canSubmitApproval' => false,
            'status' => $r['status'],
            'notes' => $r['notes'] ?? '',
            'createdAt' => $r['created_at'],
            'updatedAt' => $r['updated_at'],
        ];
    }, $pdo->query(
        'SELECT cd.*, fm.user_id AS faculty_user_id, u.first_name AS fac_first, u.last_name AS fac_last
         FROM curriculum_delegations cd
         JOIN faculty_members fm ON fm.id = cd.faculty_id
         JOIN users u ON u.id = fm.user_id
         ORDER BY cd.created_at DESC, cd.id DESC'
    )->fetchAll());
}

function fetch_ched_cmo_registry(PDO $pdo): array {
    return array_map(function ($r) {
        return [
            'id' => $r['id'],
            'cmoReference' => $r['cmo_reference'],
            'programCode' => $r['program_code'],
            'title' => $r['title'],
            'effectiveYear' => (int)$r['effective_year'],
            'sourceUrl' => $r['source_url'] ?? '',
            'importSource' => $r['import_source'],
            'status' => $r['status'],
            'importedByUserId' => $r['imported_by_user_id'],
            'importedAt' => $r['imported_at'],
        ];
    }, $pdo->query('SELECT * FROM ched_cmo_registry ORDER BY effective_year DESC, id ASC')->fetchAll());
}

function assert_edition_unlocked(PDO $pdo, string $editionCode): void {
    $st = $pdo->prepare('SELECT is_locked, status FROM curriculum_editions WHERE code = ? LIMIT 1');
    $st->execute([$editionCode]);
    $row = $st->fetch();
    if ($row && (int)$row['is_locked'] === 1) {
        json_error("Curriculum edition '{$editionCode}' is locked ({$row['status']}) and immutable. Create a new version to make changes.", 409);
    }
}

function assert_obe_version_unlocked(PDO $pdo, string $versionId): void {
    $st = $pdo->prepare('SELECT is_locked, status FROM obe_versions WHERE id = ? LIMIT 1');
    $st->execute([$versionId]);
    $row = $st->fetch();
    if ($row && (int)$row['is_locked'] === 1) {
        json_error("OBE version '{$versionId}' is locked ({$row['status']}) and immutable. Create a new version for a new year.", 409);
    }
}

function assert_curriculum_map_unlocked(PDO $pdo, string $mapId): void {
    $st = $pdo->prepare('SELECT is_locked, status FROM curriculum_maps WHERE id = ? LIMIT 1');
    $st->execute([$mapId]);
    $row = $st->fetch();
    if ($row && (int)$row['is_locked'] === 1) {
        json_error("Curriculum Map '{$mapId}' is locked ({$row['status']}) and immutable. Create a new map version for a new year.", 409);
    }
}
