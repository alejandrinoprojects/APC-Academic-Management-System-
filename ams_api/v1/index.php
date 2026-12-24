<?php
declare(strict_types=1);
require_once __DIR__ . '/../db.php';

// CORS & preflight support for same-server / local dev subsystem apps
header('Access-Control-Allow-Origin: ' . ($_SERVER['HTTP_ORIGIN'] ?? '*'));
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-API-Key, Authorization, X-APC-Handoff-Token, X-APC-Subsystem');
header('Access-Control-Max-Age: 3600');

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function v1_hmac_secret(): string {
    return getenv('APC_HANDOFF_SECRET') ?: 'apc-ams-same-server-handoff-secret-2026';
}

function v1_b64url_encode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function v1_b64url_decode(string $data): string|false {
    $pad = strlen($data) % 4;
    if ($pad > 0) $data .= str_repeat('=', 4 - $pad);
    return base64_decode(strtr($data, '-_', '+/'), true);
}

function v1_sign_handoff(array $payload): string {
    $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $b64 = v1_b64url_encode((string)$json);
    $sig = v1_b64url_encode(hash_hmac('sha256', $b64, v1_hmac_secret(), true));
    return $b64 . '.' . $sig;
}

function v1_verify_handoff(string $token): ?array {
    $parts = explode('.', trim($token), 2);
    if (count($parts) !== 2) return null;
    [$b64, $sig] = $parts;
    $expected = v1_b64url_encode(hash_hmac('sha256', $b64, v1_hmac_secret(), true));
    if (!hash_equals($expected, $sig)) return null;
    $raw = v1_b64url_decode($b64);
    if ($raw === false) return null;
    $data = json_decode($raw, true);
    if (!is_array($data)) return null;
    if (isset($data['exp']) && time() > (int)$data['exp']) return null;
    return $data;
}

function v1_authenticate_key(PDO $pdo): ?array {
    $rawKey = $_SERVER['HTTP_X_API_KEY'] ?? ($_GET['api_key'] ?? '');
    if (trim((string)$rawKey) === '') return null;
    $hash = hash('sha256', trim((string)$rawKey));
    $stmt = $pdo->prepare(
        'SELECT k.*, st.code AS system_code, st.name AS system_name, st.table_prefix
         FROM subsystem_api_keys k
         JOIN system_types st ON st.id = k.system_type_id
         WHERE k.key_hash = ? AND k.is_active = 1
         LIMIT 1'
    );
    $stmt->execute([$hash]);
    $row = $stmt->fetch();
    if (!$row) return null;
    if (!empty($row['expires_at']) && strtotime((string)$row['expires_at']) < time()) {
        return null;
    }
    $nowExpr = is_mysql() ? 'NOW()' : "datetime('now')";
    $pdo->prepare("UPDATE subsystem_api_keys SET last_used_at = {$nowExpr} WHERE id = ?")->execute([$row['id']]);
    $scopes = array_values(array_filter(array_map('trim', explode(',', (string)$row['scopes']))));
    $row['scope_list'] = $scopes;
    return $row;
}

function v1_has_scope(?array $keyRow, string $needed): bool {
    if (!$keyRow) return false;
    $scopes = $keyRow['scope_list'] ?? [];
    return in_array('*', $scopes, true) || in_array($needed, $scopes, true);
}

function v1_require_write_auth(PDO $pdo, ?array $keyRow, string $neededScope): array {
    if ($keyRow && v1_has_scope($keyRow, $neededScope)) {
        return ['mode' => 'api_key', 'key' => $keyRow, 'systemTypeId' => $keyRow['system_type_id']];
    }
    $handoffHeader = $_SERVER['HTTP_X_APC_HANDOFF_TOKEN'] ?? '';
    if ($handoffHeader !== '') {
        $claims = v1_verify_handoff($handoffHeader);
        if ($claims && in_array(strtolower((string)($claims['role'] ?? '')), ['admin', 'exd', 'pd', 'faculty'], true)) {
            return ['mode' => 'handoff', 'claims' => $claims, 'systemTypeId' => $claims['targetSubsystemId'] ?? 'sys-cms'];
        }
    }
    if ($keyRow) {
        json_error("API key lacks required scope '{$neededScope}'", 403);
    }
    json_error("Authentication required: provide X-API-Key (with '{$neededScope}' scope) or valid X-APC-Handoff-Token", 401);
}

try {
    $pdo = get_db();
    $uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $subPath = '';
    if (preg_match('#^/(?:ams_api|api)/v1(?:/(.*))?$#', $uriPath, $m)) {
        $subPath = trim((string)($m[1] ?? ''), '/');
    } elseif (isset($_GET['route'])) {
        $subPath = trim((string)$_GET['route'], '/');
    }
    $segments = $subPath === '' ? [] : explode('/', $subPath);
    $resource = strtolower($segments[0] ?? 'health');
    $action = strtolower($segments[1] ?? '');

    $apiKey = v1_authenticate_key($pdo);

    // 0. CMS Core Gateway Resources (delegating directly to normalized PHP handlers)
    if ($resource === 'bootstrap' && $method === 'GET') {
        require __DIR__ . '/../bootstrap.php';
        exit;
    }
    if ($resource === 'auth') {
        require __DIR__ . '/../auth.php';
        exit;
    }
    if ($resource === 'versions') {
        require __DIR__ . '/../versions.php';
        exit;
    }
    if ($resource === 'benchmarks') {
        require __DIR__ . '/../benchmarks.php';
        exit;
    }
    if ($resource === 'pillars') {
        require __DIR__ . '/../pillars.php';
        exit;
    }
    if ($resource === 'kv') {
        require __DIR__ . '/../kv.php';
        exit;
    }
    if ($resource === 'registrar') {
        require __DIR__ . '/../registrar.php';
        exit;
    }
    if ($resource === 'registrar-pdf' || $resource === 'registrar_pdf') {
        require __DIR__ . '/../registrar_pdf.php';
        exit;
    }

    // 1. GET /api/v1/health
    if ($resource === 'health' && $method === 'GET') {
        $tableCount = is_mysql()
            ? (int)$pdo->query("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'")->fetchColumn()
            : (int)$pdo->query("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")->fetchColumn();
        $viewCount = is_mysql()
            ? (int)$pdo->query("SELECT COUNT(*) FROM information_schema.views WHERE table_schema = DATABASE()")->fetchColumn()
            : (int)$pdo->query("SELECT COUNT(*) FROM sqlite_master WHERE type='view'")->fetchColumn();
        json_ok([
            'status' => 'ok',
            'service' => 'APC Academic Management System Integration Gateway',
            'apiVersion' => 'v1',
            'driver' => is_mysql() ? 'mysql' : 'sqlite',
            'tables' => $tableCount,
            'views' => $viewCount,
            'authenticated' => $apiKey !== null,
            'callerSystem' => $apiKey ? $apiKey['system_code'] : null,
            'timestamp' => gmdate('Y-m-d\TH:i:s\Z'),
        ]);
    }

    // 2. GET|POST /api/v1/subsystems
    if ($resource === 'subsystems') {
        if ($method === 'GET') {
            $rows = array_map(static function ($r) {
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
                    'sortOrder' => (int)$r['sort_order'],
                    'enabledProgramCount' => (int)($r['enabled_program_count'] ?? 0),
                    'activeApiKeyCount' => (int)($r['active_api_key_count'] ?? 0),
                    'appliedMigrationCount' => (int)($r['applied_migration_count'] ?? 0),
                ];
            }, $pdo->query('SELECT * FROM v_subsystem_registry')->fetchAll());
            json_ok(['subsystems' => $rows]);
        }

        if ($method === 'POST' || $method === 'PUT' || $method === 'PATCH') {
            v1_require_write_auth($pdo, $apiKey, 'admin:subsystems');
            $body = read_json_body();
            $code = strtoupper(trim((string)($body['code'] ?? '')));
            $name = trim((string)($body['name'] ?? ''));
            if ($code === '' || $name === '') {
                json_error('code and name are required', 400);
            }
            $id = trim((string)($body['id'] ?? ('sys-' . strtolower(preg_replace('/[^a-zA-Z0-9]+/', '', $code)))));
            $desc = (string)($body['description'] ?? '');
            $routeView = trim((string)($body['routeView'] ?? strtolower($code)));
            $tablePrefix = isset($body['tablePrefix']) && trim((string)$body['tablePrefix']) !== ''
                ? strtolower(rtrim(trim((string)$body['tablePrefix']), '_') . '_')
                : null;
            $baseUrl = isset($body['baseUrl']) && trim((string)$body['baseUrl']) !== '' ? trim((string)$body['baseUrl']) : null;
            $launchMode = strtolower(trim((string)($body['launchMode'] ?? ($baseUrl ? 'iframe' : 'internal'))));
            if (!in_array($launchMode, ['internal', 'iframe', 'redirect'], true)) {
                json_error('launchMode must be internal, iframe, or redirect', 400);
            }
            $healthUrl = isset($body['healthUrl']) && trim((string)$body['healthUrl']) !== '' ? trim((string)$body['healthUrl']) : null;
            $sortOrder = (int)($body['sortOrder'] ?? 10);

            $pdo->beginTransaction();
            $sql = is_mysql()
                ? "INSERT INTO system_types (id, code, name, description, route_view, sort_order, table_prefix, base_url, launch_mode, health_url, api_version, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'v1', NOW())
                   ON DUPLICATE KEY UPDATE
                     name = VALUES(name), description = VALUES(description), route_view = VALUES(route_view),
                     table_prefix = COALESCE(VALUES(table_prefix), table_prefix),
                     base_url = VALUES(base_url), launch_mode = VALUES(launch_mode), health_url = VALUES(health_url),
                     updated_at = NOW()"
                : "INSERT INTO system_types (id, code, name, description, route_view, sort_order, table_prefix, base_url, launch_mode, health_url, api_version, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'v1', datetime('now'))
                   ON CONFLICT(code) DO UPDATE SET
                     name = excluded.name, description = excluded.description, route_view = excluded.route_view,
                     table_prefix = COALESCE(excluded.table_prefix, system_types.table_prefix),
                     base_url = excluded.base_url, launch_mode = excluded.launch_mode, health_url = excluded.health_url,
                     updated_at = datetime('now')";
            $pdo->prepare($sql)->execute([$id, $code, $name, $desc, $routeView, $sortOrder, $tablePrefix, $baseUrl, $launchMode, $healthUrl]);

            // Resolve canonical id in case conflict matched existing code
            $sysRow = $pdo->prepare('SELECT id FROM system_types WHERE code = ? LIMIT 1');
            $sysRow->execute([$code]);
            $actualId = (string)$sysRow->fetchColumn();

            $pstSql = is_mysql()
                ? 'INSERT IGNORE INTO program_system_types (program_code, system_type_id, is_enabled, status, updated_at) VALUES (?, ?, 1, \'Active\', NOW())'
                : "INSERT OR IGNORE INTO program_system_types (program_code, system_type_id, is_enabled, status, updated_at) VALUES (?, ?, 1, 'Active', datetime('now'))";
            $pstStmt = $pdo->prepare($pstSql);
            foreach ($pdo->query('SELECT code FROM programs WHERE is_archived = 0')->fetchAll() as $pr) {
                $pstStmt->execute([$pr['code'], $actualId]);
            }
            $pdo->commit();
            json_ok(['id' => $actualId, 'code' => $code, 'launchMode' => $launchMode, 'baseUrl' => $baseUrl, 'tablePrefix' => $tablePrefix], 201);
        }
        json_error('Method not allowed', 405);
    }

    // 3. GET|POST|PUT /api/v1/schools
    if ($resource === 'schools') {
        if ($method !== 'GET') {
            require __DIR__ . '/../schools.php';
            exit;
        }
        $rows = array_map(static function ($r) {
            return [
                'id' => $r['id'],
                'shortCode' => $r['short_code'],
                'name' => $r['name'],
                'fullName' => $r['full_name'],
                'color' => $r['color'],
                'secondaryColor' => $r['secondary_color'] ?? null,
                'tertiaryColor' => $r['tertiary_color'] ?? null,
                'bannerStyle' => $r['banner_style'] ?? 'circuit',
                'executiveDirectorUserId' => $r['executive_director_user_id'],
                'director' => trim((string)($r['exd_first'] ?? '') . ' ' . (string)($r['exd_last'] ?? '')),
                'sortOrder' => (int)$r['sort_order'],
            ];
        }, $pdo->query(
            'SELECT s.*, u.first_name AS exd_first, u.last_name AS exd_last
             FROM schools s
             LEFT JOIN users u ON u.id = s.executive_director_user_id
             WHERE s.is_archived = 0
             ORDER BY s.sort_order ASC, s.id ASC'
        )->fetchAll());
        json_ok(['schools' => $rows]);
    }

    // 4. GET /api/v1/programs
    if ($resource === 'programs' && $method === 'GET') {
        $schoolId = trim((string)($_GET['schoolId'] ?? ''));
        if ($schoolId !== '') {
            $stmt = $pdo->prepare(
                'SELECT p.*, s.short_code AS school_short_code, u.first_name AS pd_first, u.last_name AS pd_last
                 FROM programs p
                 JOIN schools s ON s.id = p.school_id
                 LEFT JOIN users u ON u.id = p.program_director_user_id
                 WHERE p.is_archived = 0 AND p.school_id = ?
                 ORDER BY p.sort_order ASC, p.code ASC'
            );
            $stmt->execute([$schoolId]);
            $progs = $stmt->fetchAll();
        } else {
            $progs = $pdo->query(
                'SELECT p.*, s.short_code AS school_short_code, u.first_name AS pd_first, u.last_name AS pd_last
                 FROM programs p
                 JOIN schools s ON s.id = p.school_id
                 LEFT JOIN users u ON u.id = p.program_director_user_id
                 WHERE p.is_archived = 0
                 ORDER BY p.school_id ASC, p.sort_order ASC, p.code ASC'
            )->fetchAll();
        }
        $rows = array_map(static function ($p) {
            return [
                'code' => $p['code'],
                'schoolId' => $p['school_id'],
                'schoolShortCode' => $p['school_short_code'],
                'slug' => $p['slug'],
                'name' => $p['name'],
                'programDirectorUserId' => $p['program_director_user_id'],
                'director' => trim((string)($p['pd_first'] ?? '') . ' ' . (string)($p['pd_last'] ?? '')),
                'color' => $p['color'] ?? null,
                'secondaryColor' => $p['secondary_color'] ?? null,
                'tertiaryColor' => $p['tertiary_color'] ?? null,
                'bannerStyle' => $p['banner_style'] ?? null,
                'sortOrder' => (int)$p['sort_order'],
            ];
        }, $progs);
        json_ok(['programs' => $rows]);
    }

    // 5. GET /api/v1/editions
    if ($resource === 'editions' && $method === 'GET') {
        $prog = trim((string)($_GET['program'] ?? $_GET['programCode'] ?? ''));
        if ($prog !== '') {
            $stmt = $pdo->prepare('SELECT * FROM v_curriculum_edition_summary WHERE program_code = ? ORDER BY version_year DESC, code DESC');
            $stmt->execute([$prog]);
            $rows = $stmt->fetchAll();
        } else {
            $rows = $pdo->query('SELECT * FROM v_curriculum_edition_summary ORDER BY version_year DESC, code DESC')->fetchAll();
        }
        json_ok(['editions' => $rows]);
    }

    // 6. GET|POST|PUT|DELETE /api/v1/courses
    if ($resource === 'courses') {
        if ($method !== 'GET') {
            require __DIR__ . '/../courses.php';
            exit;
        }
        $edition = trim((string)($_GET['edition'] ?? $_GET['editionCode'] ?? ''));
        $prog = trim((string)($_GET['program'] ?? $_GET['programCode'] ?? ''));
        if ($edition === '' && $prog !== '') {
            $st = $pdo->prepare("SELECT code FROM curriculum_editions WHERE program_code = ? ORDER BY CASE WHEN status='Active' THEN 0 ELSE 1 END, version_year DESC LIMIT 1");
            $st->execute([$prog]);
            $edition = (string)($st->fetchColumn() ?: 'CPE2026');
        }
        if ($edition === '') $edition = 'CPE2026';
        $byEd = fetch_courses_by_editions($pdo, [$edition]);
        json_ok(['edition' => $edition, 'courses' => $byEd[$edition] ?? []]);
    }

    // 7. GET|PUT|POST /api/v1/obe
    if ($resource === 'obe') {
        if ($method !== 'GET') {
            require __DIR__ . '/../obe.php';
            exit;
        }
        [$versions, , $mvvStatements] = build_obe_versions_payload($pdo);
        $maps = fetch_curriculum_maps($pdo);
        $prog = trim((string)($_GET['program'] ?? $_GET['programCode'] ?? ''));
        if ($prog !== '') {
            $maps = array_values(array_filter($maps, static fn($m) => strcasecmp((string)($m['programCode'] ?? ''), $prog) === 0));
        }
        $soPeo = $pdo->query('SELECT curriculum_map_id, so_id, peo_id, alignment_notes FROM so_peo_mappings')->fetchAll();
        $peoGa = $pdo->query('SELECT curriculum_map_id, peo_id, ga_id, alignment_notes FROM peo_ga_mappings')->fetchAll();
        json_ok([
            'mvvStatements' => $mvvStatements,
            'versions' => $versions,
            'curriculumMaps' => $maps,
            'soPeoMappings' => $soPeo,
            'peoGaMappings' => $peoGa,
            'iedAudit' => fetch_obe_ied_audit($pdo, $prog !== '' ? $prog : null),
        ]);
    }

    // 8. GET|POST|PUT /api/v1/faculty
    if ($resource === 'faculty') {
        if ($method !== 'GET') {
            require __DIR__ . '/../faculty.php';
            exit;
        }
        $faculty = fetch_faculty_full($pdo);
        $delegations = fetch_curriculum_delegations($pdo);
        $prog = trim((string)($_GET['program'] ?? $_GET['programCode'] ?? ''));
        if ($prog !== '') {
            $faculty = array_values(array_filter($faculty, static fn($f) => strcasecmp((string)($f['programCode'] ?? ''), $prog) === 0));
            $delegations = array_values(array_filter($delegations, static fn($d) => strcasecmp((string)($d['programCode'] ?? ''), $prog) === 0));
        }
        json_ok(['faculty' => $faculty, 'delegations' => $delegations]);
    }

    // 9. GET|PUT /api/v1/clos  (Syllabus Management <-> AMS canonical CLO bridge)
    if ($resource === 'clos') {
        if ($method === 'GET') {
            $courseId = isset($_GET['courseId']) ? (int)$_GET['courseId'] : 0;
            $courseCode = trim((string)($_GET['courseCode'] ?? ''));
            $editionCode = trim((string)($_GET['edition'] ?? $_GET['editionCode'] ?? 'CPE2026'));
            if ($courseId <= 0 && $courseCode !== '') {
                $st = $pdo->prepare('SELECT id FROM courses WHERE edition_code = ? AND code = ? LIMIT 1');
                $st->execute([$editionCode, $courseCode]);
                $courseId = (int)($st->fetchColumn() ?: 0);
            }
            if ($courseId > 0) {
                $verStmt = $pdo->prepare('SELECT * FROM clo_versions WHERE course_id = ? ORDER BY version_year DESC');
                $verStmt->execute([$courseId]);
                $cloStmt = $pdo->prepare('SELECT * FROM course_learning_outcomes WHERE course_id = ? ORDER BY sort_order ASC, id ASC');
                $cloStmt->execute([$courseId]);
                $cloRows = $cloStmt->fetchAll();
                $cloIds = array_column($cloRows, 'id');
                $mappings = [];
                if (!empty($cloIds)) {
                    $ph = implode(',', array_fill(0, count($cloIds), '?'));
                    $mStmt = $pdo->prepare("SELECT * FROM clo_so_mappings WHERE clo_id IN ({$ph})");
                    $mStmt->execute($cloIds);
                    $mappings = $mStmt->fetchAll();
                }
                json_ok(['courseId' => $courseId, 'cloVersions' => $verStmt->fetchAll(), 'clos' => $cloRows, 'cloSoMappings' => $mappings]);
            }
            [, , $cloVersions, $clos, $cloSoMappings] = fetch_outcome_item_versions_payload($pdo);
            json_ok(['cloVersions' => $cloVersions, 'clos' => $clos, 'cloSoMappings' => $cloSoMappings]);
        }

        if ($method === 'PUT' || $method === 'POST') {
            v1_require_write_auth($pdo, $apiKey, 'write:clos');
            $body = read_json_body();
            $courseId = (int)($body['courseId'] ?? 0);
            $courseCode = trim((string)($body['courseCode'] ?? ''));
            $editionCode = trim((string)($body['editionCode'] ?? $body['edition'] ?? 'CPE2026'));
            if ($courseId <= 0 && $courseCode !== '') {
                $st = $pdo->prepare('SELECT id FROM courses WHERE edition_code = ? AND code = ? LIMIT 1');
                $st->execute([$editionCode, $courseCode]);
                $courseId = (int)($st->fetchColumn() ?: 0);
            }
            if ($courseId <= 0) {
                json_error('Valid courseId (or courseCode + editionCode) is required', 400);
            }
            $versionYear = (int)($body['versionYear'] ?? date('Y'));
            $items = $body['clos'] ?? null;
            if (!is_array($items)) {
                json_error('clos array is required', 400);
            }

            $pdo->beginTransaction();
            $verId = "CLO-{$courseId}-{$versionYear}";
            $vChk = $pdo->prepare('SELECT id, is_locked FROM clo_versions WHERE course_id = ? AND version_year = ? LIMIT 1');
            $vChk->execute([$courseId, $versionYear]);
            $vRow = $vChk->fetch();
            if ($vRow) {
                if ((int)$vRow['is_locked'] === 1) {
                    $pdo->rollBack();
                    json_error("CLO version {$vRow['id']} is locked and immutable", 409);
                }
                $verId = (string)$vRow['id'];
            } else {
                $pdo->prepare('INSERT INTO clo_versions (id, course_id, version_year, status, is_locked, notes) VALUES (?, ?, ?, ?, 0, ?)')
                    ->execute([$verId, $courseId, $versionYear, (string)($body['status'] ?? 'Draft'), (string)($body['notes'] ?? 'Synced via /ams_api/v1/clos')]);
            }

            $defSql = is_mysql()
                ? 'INSERT INTO clo_definitions (id, course_id, letter_code, code, sort_order) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE sort_order = VALUES(sort_order)'
                : 'INSERT INTO clo_definitions (id, course_id, letter_code, code, sort_order) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET sort_order = excluded.sort_order';
            $defStmt = $pdo->prepare($defSql);

            $cloSql = is_mysql()
                ? 'INSERT INTO course_learning_outcomes (id, clo_definition_id, clo_version_id, course_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, statement, cognitive_level, status, is_locked, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, \'Active\', 0, ?)
                   ON DUPLICATE KEY UPDATE statement = VALUES(statement), cognitive_level = VALUES(cognitive_level), sort_order = VALUES(sort_order)'
                : "INSERT INTO course_learning_outcomes (id, clo_definition_id, clo_version_id, course_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, statement, cognitive_level, status, is_locked, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 'Active', 0, ?)
                   ON CONFLICT(id) DO UPDATE SET statement = excluded.statement, cognitive_level = excluded.cognitive_level, sort_order = excluded.sort_order";
            $cloStmt = $pdo->prepare($cloSql);

            $delMapStmt = $pdo->prepare('DELETE FROM clo_so_mappings WHERE clo_id = ?');
            $insMapSql = is_mysql()
                ? 'INSERT INTO clo_so_mappings (clo_id, so_id, level, alignment_notes) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE level = VALUES(level), alignment_notes = VALUES(alignment_notes)'
                : 'INSERT INTO clo_so_mappings (clo_id, so_id, level, alignment_notes) VALUES (?, ?, ?, ?) ON CONFLICT(clo_id, so_id) DO UPDATE SET level = excluded.level, alignment_notes = excluded.alignment_notes';
            $insMapStmt = $pdo->prepare($insMapSql);

            $savedIds = [];
            foreach ($items as $idx => $item) {
                $letter = strtolower(trim((string)($item['letterCode'] ?? chr(97 + $idx))));
                $code = trim((string)($item['code'] ?? ('CLO-' . $letter)));
                $stmtText = trim((string)($item['statement'] ?? ''));
                if ($stmtText === '') continue;
                $defId = "CLOD-{$courseId}-{$letter}";
                $cloId = trim((string)($item['id'] ?? "CLO-{$courseId}-{$letter}-v1"));
                $verLabel = "{$code} v1";
                $cog = isset($item['cognitiveLevel']) ? (string)$item['cognitiveLevel'] : null;

                $defStmt->execute([$defId, $courseId, $letter, $code, $idx]);
                $cloStmt->execute([$cloId, $defId, $verId, $courseId, $letter, $letter, $code, $verLabel, $versionYear, $stmtText, $cog, $idx]);
                $savedIds[] = $cloId;

                if (isset($item['soMappings']) && is_array($item['soMappings'])) {
                    $delMapStmt->execute([$cloId]);
                    foreach ($item['soMappings'] as $mp) {
                        $soId = trim((string)($mp['soId'] ?? ''));
                        $lvl = strtoupper(trim((string)($mp['level'] ?? 'I')));
                        if ($soId === '' || !in_array($lvl, ['I', 'E', 'D'], true)) continue;
                        $insMapStmt->execute([$cloId, $soId, $lvl, (string)($mp['notes'] ?? '')]);
                    }
                }
            }
            $pdo->commit();
            json_ok(['courseId' => $courseId, 'cloVersionId' => $verId, 'savedCloIds' => $savedIds]);
        }
        json_error('Method not allowed', 405);
    }

    // 10. GET|POST|PATCH /api/v1/audit (Unified central audit trail for CMS + external subsystems)
    if ($resource === 'audit') {
        if ($method === 'GET' || $method === 'PATCH') {
            require __DIR__ . '/../audit.php';
            exit;
        }
        if ($method === 'POST') {
            $body = read_json_body();
            // Internal CMS shell audit entries ({ entry: {...} }) without an external X-API-Key
            if ($apiKey === null && isset($body['entry']) && is_array($body['entry'])) {
                require __DIR__ . '/../audit.php';
                exit;
            }
            $auth = v1_require_write_auth($pdo, $apiKey, 'write:audit');
            $actionName = trim((string)($body['action'] ?? 'SUBSYSTEM_EVENT'));
            $entity = trim((string)($body['entity'] ?? 'Subsystem Record'));
            $targetType = trim((string)($body['targetType'] ?? 'subsystem'));
            $recordId = isset($body['recordId']) ? (string)$body['recordId'] : null;
            $summary = trim((string)($body['summary'] ?? ''));
            $userId = trim((string)($body['userId'] ?? ($auth['claims']['userId'] ?? 'usr-system')));
            $schoolId = isset($body['schoolId']) ? trim((string)$body['schoolId']) : null;
            $sysTypeId = (string)($auth['systemTypeId'] ?? 'sys-cms');

            $uStmt = $pdo->prepare('SELECT u.id, u.school_id, r.name AS role_name FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? LIMIT 1');
            $uStmt->execute([$userId]);
            $uRow = $uStmt->fetch();
            if (!$uRow) {
                $userId = 'usr-system';
                $roleSnap = 'System';
            } else {
                $roleSnap = (string)$uRow['role_name'];
                if ($schoolId === null || $schoolId === '') $schoolId = $uRow['school_id'] ?? null;
            }
            $ts = gmdate('Y-m-d H:i:s');

            $pdo->beginTransaction();
            $prevHash = fetch_audit_chain_tip($pdo);
            $hash = compute_audit_chain_hash($prevHash, $ts, $userId, $actionName, $entity, $summary);
            $pdo->prepare(
                'INSERT INTO audit_logs (record_hash, prev_record_hash, ts, user_id, user_role_snapshot, school_id, system_type_id, action, entity, target_type, record_id, summary, verification_status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, \'Verified\')'
            )->execute([$hash, $prevHash, $ts, $userId, $roleSnap, $schoolId, $sysTypeId, $actionName, $entity, $targetType, $recordId, $summary]);
            $logId = (int)$pdo->lastInsertId();

            if (!empty($body['diffs']) && is_array($body['diffs'])) {
                $dStmt = $pdo->prepare('INSERT INTO audit_log_diffs (audit_log_id, field_name, old_value, new_value, sort_order) VALUES (?, ?, ?, ?, ?)');
                foreach ($body['diffs'] as $idx => $d) {
                    if (!is_array($d) || empty($d['field'])) continue;
                    $dStmt->execute([$logId, (string)$d['field'], (string)($d['old'] ?? ''), (string)($d['new'] ?? ''), $idx]);
                }
            }
            $pdo->commit();
            json_ok(['id' => $logId, 'recordHash' => $hash, 'prevHash' => $prevHash, 'systemTypeId' => $sysTypeId, 'ts' => $ts], 201);
        }
        json_error('Method not allowed', 405);
    }

    // 11. POST /api/v1/handoff & GET /api/v1/handoff/verify  (Same-server signed SSO token)
    if ($resource === 'handoff') {
        if ($method === 'POST' && ($action === '' || $action === 'create')) {
            $body = read_json_body();
            $userId = trim((string)($body['userId'] ?? 'usr-pd-bscpe'));
            $uStmt = $pdo->prepare('SELECT u.id, u.email, u.first_name, u.last_name, u.role_id, r.name AS role_name, r.clearance_level, u.school_id, u.program_code FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? LIMIT 1');
            $uStmt->execute([$userId]);
            $u = $uStmt->fetch();
            $claims = [
                'iss' => 'apc-ams',
                'userId' => $u ? $u['id'] : $userId,
                'email' => $u ? $u['email'] : (string)($body['email'] ?? ''),
                'name' => $u ? trim($u['first_name'] . ' ' . $u['last_name']) : (string)($body['name'] ?? 'AMS User'),
                'role' => strtolower((string)($body['role'] ?? ($u ? $u['role_id'] : 'pd'))),
                'roleName' => $u ? $u['role_name'] : 'Program Director',
                'clearanceLevel' => $u ? (int)$u['clearance_level'] : 50,
                'schoolId' => (string)($body['schoolId'] ?? ($u['school_id'] ?? 'soe')),
                'programCode' => (string)($body['programCode'] ?? ($u['program_code'] ?? 'BSCpE')),
                'editionCode' => (string)($body['editionCode'] ?? 'CPE2026'),
                'targetSubsystem' => strtoupper((string)($body['targetSubsystem'] ?? 'SMS')),
                'iat' => time(),
                'exp' => time() + 900,
            ];
            json_ok(['token' => v1_sign_handoff($claims), 'expiresIn' => 900, 'claims' => $claims]);
        }

        if ($method === 'GET' && ($action === 'verify' || isset($_GET['token']))) {
            $token = trim((string)($_GET['token'] ?? ($_SERVER['HTTP_X_APC_HANDOFF_TOKEN'] ?? '')));
            if ($token === '') json_error('token is required', 400);
            $claims = v1_verify_handoff($token);
            if (!$claims) json_error('Invalid or expired handoff token', 401);
            json_ok(['valid' => true, 'claims' => $claims]);
        }
        json_error('Method not allowed', 405);
    }

    json_error("Unknown /ams_api/v1 resource '{$resource}'", 404);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    json_error($e->getMessage(), 500);
}
