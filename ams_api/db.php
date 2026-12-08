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

function compute_audit_chain_hash(string $prevHash, string $ts, string $userId, string $action, string $entity, string $summary): string {
    return '0x' . substr(hash('sha256', "{$prevHash}|{$ts}|{$userId}|{$action}|{$entity}|{$summary}"), 0, 16);
}

function fetch_audit_chain_tip(PDO $pdo): string {
    $tip = $pdo->query('SELECT record_hash FROM audit_logs ORDER BY id DESC LIMIT 1')->fetchColumn();
    return ($tip !== false && $tip !== null && $tip !== '') ? (string)$tip : 'GENESIS';
}

function verify_audit_log_chain(PDO $pdo): array {
    $rows = $pdo->query(
        'SELECT id, record_hash, prev_record_hash, ts, user_id, action, entity, summary
         FROM audit_logs ORDER BY id ASC'
    )->fetchAll();
    $expectedPrev = 'GENESIS';
    $brokenIds = [];
    foreach ($rows as $r) {
        $storedPrev = (string)($r['prev_record_hash'] ?? '');
        $recomputed = compute_audit_chain_hash(
            $expectedPrev,
            (string)$r['ts'],
            (string)$r['user_id'],
            (string)$r['action'],
            (string)$r['entity'],
            (string)($r['summary'] ?? '')
        );
        if ($storedPrev !== $expectedPrev || !hash_equals($recomputed, (string)$r['record_hash'])) {
            $brokenIds[] = (int)$r['id'];
        }
        $expectedPrev = (string)$r['record_hash'];
    }
    return [
        'chainValid' => empty($brokenIds),
        'checkedCount' => count($rows),
        'tipHash' => $expectedPrev,
        'brokenIds' => $brokenIds,
    ];
}

function create_user_session(PDO $pdo, string $userId): array {
    $now = gmdate('Y-m-d H:i:s');
    $expiresAt = gmdate('Y-m-d H:i:s', time() + 86400);
    $rawToken = bin2hex(random_bytes(32));
    $tokenHash = hash('sha256', $rawToken);
    $sessionId = 'SES-' . strtoupper(substr(bin2hex(random_bytes(8)), 0, 16));
    $ip = isset($_SERVER['REMOTE_ADDR']) ? substr((string)$_SERVER['REMOTE_ADDR'], 0, 64) : null;
    $ua = isset($_SERVER['HTTP_USER_AGENT']) ? substr((string)$_SERVER['HTTP_USER_AGENT'], 0, 255) : null;

    $ins = $pdo->prepare(
        'INSERT INTO user_sessions (id, user_id, token_hash, ip_address, user_agent, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    $ins->execute([$sessionId, $userId, $tokenHash, $ip, $ua, $expiresAt, $now]);
    $pdo->prepare('UPDATE users SET last_login_at = ? WHERE id = ?')->execute([$now, $userId]);

    return [
        'sessionId' => $sessionId,
        'sessionToken' => $rawToken,
        'expiresAt' => $expiresAt,
        'lastLoginAt' => $now,
    ];
}

function resolve_session_user_id(PDO $pdo, string $rawToken): ?string {
    $tok = trim($rawToken);
    if ($tok === '') return null;
    $tokenHash = hash('sha256', $tok);
    $now = gmdate('Y-m-d H:i:s');
    $st = $pdo->prepare(
        'SELECT user_id FROM user_sessions
         WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?
         LIMIT 1'
    );
    $st->execute([$tokenHash, $now]);
    $uid = $st->fetchColumn();
    return ($uid !== false && $uid !== null) ? (string)$uid : null;
}

function fetch_obe_ied_audit(PDO $pdo, ?string $programCode = null): array {
    try {
        if ($programCode !== null && trim($programCode) !== '') {
            $st = $pdo->prepare('SELECT * FROM v_obe_ied_audit WHERE LOWER(program_code) = LOWER(?) ORDER BY program_code, issue_type, item_code');
            $st->execute([trim($programCode)]);
            $rows = $st->fetchAll();
        } else {
            $rows = $pdo->query('SELECT * FROM v_obe_ied_audit ORDER BY program_code, issue_type, item_code')->fetchAll();
        }
        return array_map(fn($r) => [
            'issueType' => $r['issue_type'],
            'programCode' => $r['program_code'],
            'curriculumMapId' => $r['curriculum_map_id'],
            'scopeRef' => $r['scope_ref'],
            'itemCode' => $r['item_code'],
            'itemTitle' => $r['item_title'],
            'detail' => $r['detail'],
        ], $rows);
    } catch (Throwable $e) {
        return [];
    }
}

function fetch_faculty_program_maps(PDO $pdo): array {
    $byUser = [];
    $byFac = [];
    try {
        $sql = 'SELECT fpa.faculty_id, fm.user_id, fpa.program_code, fpa.school_id, fpa.is_primary,
                       p.name AS program_name, s.short_code AS school_short_code
                FROM faculty_program_assignments fpa
                JOIN faculty_members fm ON fm.id = fpa.faculty_id
                LEFT JOIN programs p ON p.code = fpa.program_code
                LEFT JOIN schools s ON s.id = fpa.school_id
                ORDER BY fpa.is_primary DESC, fpa.school_id ASC, fpa.program_code ASC';
        foreach ($pdo->query($sql)->fetchAll() as $r) {
            $entry = [
                'programCode' => $r['program_code'],
                'programName' => $r['program_name'] ?? $r['program_code'],
                'schoolId' => $r['school_id'],
                'schoolShortCode' => $r['school_short_code'] ?? $r['school_id'],
                'isPrimary' => (int)$r['is_primary'] === 1,
            ];
            $byUser[$r['user_id']][] = $entry;
            $byFac[$r['faculty_id']][] = $entry;
        }
    } catch (Throwable $e) {
        // Table may not exist on older snapshots
    }
    return [$byUser, $byFac];
}

function resolve_actor_scope(PDO $pdo, array $body = []): ?array {
    $sessionToken = trim((string)($_SERVER['HTTP_X_APC_SESSION_TOKEN'] ?? ''));
    $actorId = '';
    if ($sessionToken !== '') {
        $resolvedUid = resolve_session_user_id($pdo, $sessionToken);
        if ($resolvedUid === null) {
            json_error('Invalid, expired, or revoked session token', 401);
        }
        $actorId = $resolvedUid;
    }
    if ($actorId === '') {
        $actorId = trim((string)($_SERVER['HTTP_X_APC_USER_ID'] ?? ''));
    }
    if ($actorId === '') {
        foreach (['actorUserId', 'reviewedByUserId', 'submittedByUserId', 'grantedByUserId', 'userId'] as $k) {
            if (!empty($body[$k]) && is_string($body[$k])) {
                $actorId = trim($body[$k]);
                break;
            }
        }
    }
    if ($actorId === '') {
        return null;
    }
    $st = $pdo->prepare('SELECT id, role_id, school_id, program_code, is_active FROM users WHERE id = ? LIMIT 1');
    $st->execute([$actorId]);
    $row = $st->fetch();
    if (!$row || (int)$row['is_active'] !== 1) {
        json_error("Unauthorized or inactive user '{$actorId}'", 401);
    }
    $roleId = strtolower((string)$row['role_id']);
    $schoolId = $row['school_id'] ? strtolower((string)$row['school_id']) : null;
    $progCode = $row['program_code'] ? (string)$row['program_code'] : null;

    $assignedPrograms = [];
    $assignedSchools = [];
    if ($roleId === 'faculty') {
        [$byUser] = fetch_faculty_program_maps($pdo);
        foreach (($byUser[$row['id']] ?? []) as $e) {
            $assignedPrograms[] = $e['programCode'];
            $assignedSchools[] = strtolower((string)$e['schoolId']);
        }
        // Also include any active delegation programs
        try {
            $dSt = $pdo->prepare(
                "SELECT DISTINCT cd.program_code, p.school_id
                 FROM curriculum_delegations cd
                 JOIN faculty_members fm ON fm.id = cd.faculty_id
                 JOIN programs p ON p.code = cd.program_code
                 WHERE fm.user_id = ? AND cd.status = 'Active'"
            );
            $dSt->execute([$row['id']]);
            foreach ($dSt->fetchAll() as $dr) {
                $assignedPrograms[] = $dr['program_code'];
                $assignedSchools[] = strtolower((string)$dr['school_id']);
            }
        } catch (Throwable $e) {}
        if ($progCode) $assignedPrograms[] = $progCode;
        if ($schoolId) $assignedSchools[] = $schoolId;
        $assignedPrograms = array_values(array_unique($assignedPrograms));
        $assignedSchools = array_values(array_unique($assignedSchools));
    } elseif ($roleId === 'pd' && $progCode) {
        $assignedPrograms = [$progCode];
        if ($schoolId) $assignedSchools = [$schoolId];
    } elseif ($roleId === 'exd' && $schoolId) {
        $assignedSchools = [$schoolId];
    }

    return [
        'id' => (string)$row['id'],
        'roleId' => $roleId,
        'schoolId' => $schoolId,
        'programCode' => $progCode,
        'assignedPrograms' => $assignedPrograms,
        'assignedSchoolIds' => $assignedSchools,
    ];
}

function assert_can_manage_school(PDO $pdo, ?array $actor, string $targetSchoolId): void {
    if ($actor === null) return;
    $role = $actor['roleId'];
    if ($role === 'admin' || $role === 'system') return;
    if ($role === 'exd') {
        if ($actor['schoolId'] !== null && strcasecmp($actor['schoolId'], $targetSchoolId) === 0) {
            return;
        }
        json_error("Forbidden: Executive Director ({$actor['id']}) can only manage school '{$actor['schoolId']}', not '{$targetSchoolId}'.", 403);
    }
    json_error("Forbidden: Role '{$role}' cannot manage school '{$targetSchoolId}'.", 403);
}

function assert_can_manage_program(PDO $pdo, ?array $actor, string $targetProgramCode, bool $allowFaculty = false): void {
    if ($actor === null) return;
    $role = $actor['roleId'];
    if ($role === 'admin' || $role === 'system') return;

    $pStmt = $pdo->prepare('SELECT code, school_id FROM programs WHERE LOWER(code) = LOWER(?) LIMIT 1');
    $pStmt->execute([$targetProgramCode]);
    $pRow = $pStmt->fetch();
    $canonCode = $pRow ? (string)$pRow['code'] : $targetProgramCode;
    $progSchool = $pRow ? strtolower((string)$pRow['school_id']) : '';

    if ($role === 'exd') {
        if ($progSchool !== '' && $actor['schoolId'] !== null && strcasecmp($actor['schoolId'], $progSchool) === 0) {
            return;
        }
        json_error("Forbidden: Executive Director can only manage programs under school '{$actor['schoolId']}' (target '{$canonCode}' belongs to '{$progSchool}').", 403);
    }
    if ($role === 'pd') {
        if ($actor['programCode'] !== null && strcasecmp($actor['programCode'], $canonCode) === 0) {
            return;
        }
        json_error("Forbidden: Program Director can only manage assigned program '{$actor['programCode']}', not '{$canonCode}'.", 403);
    }
    if ($role === 'faculty') {
        if ($allowFaculty) {
            foreach ($actor['assignedPrograms'] as $ap) {
                if (strcasecmp($ap, $canonCode) === 0) return;
            }
        }
        json_error("Forbidden: Faculty member is not authorized to modify program '{$canonCode}'.", 403);
    }
    json_error("Forbidden: Role '{$role}' cannot modify program '{$canonCode}'.", 403);
}

function assert_can_manage_edition(PDO $pdo, ?array $actor, string $editionCode, bool $allowFaculty = false): void {
    if ($actor === null) return;
    $role = $actor['roleId'];
    if ($role === 'admin' || $role === 'system') return;

    $st = $pdo->prepare('SELECT program_code FROM curriculum_editions WHERE code = ? LIMIT 1');
    $st->execute([$editionCode]);
    $prog = $st->fetchColumn();
    if (!$prog) {
        json_error("Edition '{$editionCode}' not found", 404);
    }
    assert_can_manage_program($pdo, $actor, (string)$prog, $allowFaculty);
}

function fetch_sanitized_users(PDO $pdo): array {
    [$fpaByUser] = fetch_faculty_program_maps($pdo);
    $sql = 'SELECT u.id, u.email, u.first_name, u.last_name, u.avatar_initials,
                   u.role_id, u.school_id, u.program_code, u.department, u.is_active,
                   u.last_login_at, u.must_change_password, u.archived_at, u.created_at, u.updated_at,
                   r.name AS role_name, r.clearance_level, r.access_scope, r.default_home,
                   s.short_code AS school_short_code, s.name AS school_name,
                   p.name AS program_name
            FROM users u
            JOIN roles r ON r.id = u.role_id
            LEFT JOIN schools s ON s.id = u.school_id
            LEFT JOIN programs p ON p.code = u.program_code
            ORDER BY r.clearance_level DESC, u.id ASC';
    return array_map(function ($r) use ($fpaByUser) {
        $fullName = trim((string)($r['first_name'] ?? '') . ' ' . (string)($r['last_name'] ?? ''));
        $fpaList = $fpaByUser[$r['id']] ?? [];
        $assignedPrograms = array_values(array_unique(array_filter(array_merge(
            array_map(fn($x) => $x['programCode'], $fpaList),
            $r['program_code'] ? [$r['program_code']] : []
        ))));
        $assignedSchools = array_values(array_unique(array_filter(array_merge(
            array_map(fn($x) => strtolower((string)$x['schoolId']), $fpaList),
            $r['school_id'] ? [strtolower((string)$r['school_id'])] : []
        ))));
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
            'assignedPrograms' => $assignedPrograms,
            'assignedSchoolIds' => $assignedSchools,
            'programAssignments' => $fpaList,
            'department' => $r['department'] ?? '',
            'isActive' => (int)$r['is_active'] === 1,
            'lastLoginAt' => $r['last_login_at'] ?? null,
            'mustChangePassword' => (int)($r['must_change_password'] ?? 0) === 1,
            'archivedAt' => $r['archived_at'] ?? null,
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
            'requirementSource' => $r['requirement_source'] ?? ($r['ched_benchmark_id'] ? 'CHED_CORE' : 'APC_ENHANCEMENT'),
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
    [, $fpaByFac] = fetch_faculty_program_maps($pdo);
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
        $progAssigns = $fpaByFac[$r['id']] ?? [];
        $assignedPrograms = array_values(array_unique(array_filter(array_merge(
            array_map(fn($x) => $x['programCode'], $progAssigns),
            $r['program_code'] ? [$r['program_code']] : []
        ))));
        $assignedSchools = array_values(array_unique(array_filter(array_merge(
            array_map(fn($x) => strtolower((string)$x['schoolId']), $progAssigns),
            $r['school_id'] ? [strtolower((string)$r['school_id'])] : []
        ))));
        $rows[] = [
            'id' => $r['id'],
            'userId' => $r['user_id'],
            'name' => $r['full_name'],
            'email' => $r['email'] ?? '',
            'avatarInitials' => $r['avatar_initials'] ?? '',
            'school' => $r['school_id'] ?? 'soe',
            'schoolShortCode' => $r['school_short_code'] ?? 'SoE',
            'programCode' => $r['program_code'] ?? 'BSCpE',
            'assignedPrograms' => $assignedPrograms,
            'assignedSchoolIds' => $assignedSchools,
            'programAssignments' => $progAssigns,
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
            'prevHash' => $r['prev_record_hash'] ?? 'GENESIS',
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
            'programName' => $r['program_name'] ?? $r['program_code'],
            'title' => $r['title'],
            'effectiveYear' => (int)$r['effective_year'],
            'sourceUrl' => $r['source_url'] ?? '',
            'importSource' => $r['import_source'],
            'status' => $r['status'],
            'supersedesCmoId' => $r['supersedes_cmo_id'] ?? null,
            'totalMinUnits' => (float)($r['total_min_units'] ?? 0),
            'sourceChecksum' => $r['source_checksum'] ?? null,
            'autoSyncEnabled' => (int)($r['auto_sync_enabled'] ?? 1) === 1,
            'lastCheckedAt' => $r['last_checked_at'] ?? null,
            'importedAt' => $r['imported_at'],
            'benchmarkCount' => (int)($r['benchmark_count'] ?? 0),
            'pendingStagingCount' => (int)($r['pending_staging_count'] ?? 0),
        ];
    }, $pdo->query('SELECT * FROM v_ched_cmo_status ORDER BY program_code ASC, effective_year DESC, id ASC')->fetchAll());
}

function fetch_ched_import_staging(PDO $pdo, ?string $programCode = null): array {
    if ($programCode !== null && $programCode !== '') {
        $stmt = $pdo->prepare('SELECT * FROM ched_import_staging WHERE program_code = ? ORDER BY created_at DESC, id DESC');
        $stmt->execute([$programCode]);
        $rows = $stmt->fetchAll();
    } else {
        $rows = $pdo->query('SELECT * FROM ched_import_staging ORDER BY created_at DESC, id DESC LIMIT 100')->fetchAll();
    }
    return array_map(function ($r) {
        $parsed = json_decode((string)$r['parsed_benchmarks_json'], true);
        $diff = $r['diff_summary_json'] ? json_decode((string)$r['diff_summary_json'], true) : null;
        return [
            'id' => (int)$r['id'],
            'programCode' => $r['program_code'],
            'targetCmoId' => $r['target_cmo_id'] ?? null,
            'cmoReference' => $r['cmo_reference'],
            'title' => $r['title'],
            'effectiveYear' => (int)$r['effective_year'],
            'sourceType' => $r['source_type'],
            'sourceUrl' => $r['source_url'] ?? '',
            'sourceFilename' => $r['source_filename'] ?? '',
            'sourceChecksum' => $r['source_checksum'] ?? '',
            'parsedBenchmarks' => is_array($parsed) ? $parsed : [],
            'benchmarkCount' => is_array($parsed) ? count($parsed) : 0,
            'diffSummary' => is_array($diff) ? $diff : null,
            'parseStatus' => $r['parse_status'],
            'importedByUserId' => $r['imported_by_user_id'] ?? null,
            'createdAt' => $r['created_at'],
            'publishedAt' => $r['published_at'] ?? null,
        ];
    }, $rows);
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
