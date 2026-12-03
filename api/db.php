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

/**
 * Fetch normalized courses for one or more curriculum editions, reconstructing
 * prereqs, coreqs, softPrereqs, soMap, and sos from junction tables.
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
        "SELECT c.*, cat.name AS category_name
         FROM courses c
         JOIN curriculum_categories cat ON cat.id = c.category_id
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
    foreach (['ga' => 'obe_graduate_attributes', 'peo' => 'obe_peos', 'so' => 'obe_student_outcomes'] as $dom => $tbl) {
        $stmt = $pdo->query("SELECT * FROM {$tbl} ORDER BY sort_order ASC");
        foreach ($stmt->fetchAll() as $it) {
            $k = $it['item_key'];
            $itemsByVer[$dom][$it['version_id']][] = [
                'id' => ctype_digit((string)$k) ? (int)$k : $k,
                'code' => $it['code'],
                'domain' => $it['domain'] ?? '',
                'title' => $it['title'],
                'desc' => $it['description'] ?? '',
            ];
        }
    }

    $versions = ['so' => [], 'peo' => [], 'ga' => [], 'mvv' => []];
    foreach ($verRows as $v) {
        $dom = $v['domain'];
        $entry = [
            'id' => $v['id'],
            'name' => $v['name'],
            'status' => $v['status'],
            'statusClass' => $v['status_class'] ?? '',
            'effective' => $v['effective'] ?? '',
            'notes' => $v['notes'] ?? '',
        ];
        if ($dom === 'mvv') {
            $entry['vision'] = $v['vision'] ?? '';
            $entry['mission'] = $v['mission'] ?? '';
            $entry['values'] = $v['core_values'] ?? '';
            $entry['soeGoal'] = $v['soe_goal'] ?? '';
        } else {
            $items = $itemsByVer[$dom][$v['id']] ?? [];
            $entry['count'] = count($items) ?: (int)$v['item_count'];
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

    return [$versions, $itemsByVer];
}

function fetch_curriculum_maps(PDO $pdo): array {
    $rows = $pdo->query('SELECT * FROM curriculum_maps ORDER BY sort_order ASC')->fetchAll();
    return array_map(function ($r) {
        return [
            'id' => $r['id'],
            'name' => $r['name'],
            'curriculumVersion' => $r['curriculum_version_label'],
            'curriculumLabel' => $r['curriculum_label'] ?? '',
            'soVersion' => $r['so_version_label'] ?? ($r['so_version_id'] ? str_replace('-', ' ', $r['so_version_id']) : ''),
            'soCount' => (int)$r['so_count'],
            'peoVersion' => $r['peo_version_label'] ?? ($r['peo_version_id'] ? str_replace('-', ' ', $r['peo_version_id']) : ''),
            'peoCount' => (int)$r['peo_count'],
            'gaVersion' => $r['ga_version_label'] ?? ($r['ga_version_id'] ? str_replace('-', ' ', $r['ga_version_id']) : ''),
            'gaCount' => (int)$r['ga_count'],
            'mvvVersion' => $r['mvv_version_label'] ?? ($r['mvv_version_id'] ? str_replace('-', ' ', $r['mvv_version_id']) : ''),
            'mapRevision' => $r['map_revision'] ?? '',
            'status' => $r['status'],
            'statusClass' => $r['status_class'] ?? '',
            'createdAt' => $r['created_at'] ?? '',
            'program' => $r['program_code'],
            'notes' => $r['notes'] ?? '',
            'approvedBy' => $r['approved_by'] ?? '',
        ];
    }, $rows);
}
