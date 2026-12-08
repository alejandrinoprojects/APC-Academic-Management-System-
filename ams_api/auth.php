<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

try {
    if ($method === 'GET') {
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
        [$permissions, $rolePermissions] = fetch_permissions_payload($pdo);
        json_ok([
            'users' => fetch_sanitized_users($pdo),
            'roles' => $roles,
            'permissions' => $permissions,
            'rolePermissions' => $rolePermissions,
        ]);
    }

    if ($method === 'POST') {
        $body = read_json_body();
        $action = strtolower(trim((string)($body['action'] ?? 'login')));

        if ($action === 'logout') {
            $rawToken = trim((string)($body['sessionToken'] ?? $_SERVER['HTTP_X_APC_SESSION_TOKEN'] ?? ''));
            if ($rawToken === '') {
                json_ok(['loggedOut' => true, 'revoked' => false]);
            }
            $tokenHash = hash('sha256', $rawToken);
            $st = $pdo->prepare('UPDATE user_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL');
            $st->execute([gmdate('Y-m-d H:i:s'), $tokenHash]);
            json_ok(['loggedOut' => true, 'revoked' => $st->rowCount() > 0]);
        }

        $userId = trim((string)($body['userId'] ?? ''));
        $email = trim((string)($body['email'] ?? ''));
        $password = (string)($body['password'] ?? '');

        if ($action === 'verify_session') {
            $rawToken = trim((string)($body['sessionToken'] ?? $_SERVER['HTTP_X_APC_SESSION_TOKEN'] ?? ''));
            $resolvedUid = resolve_session_user_id($pdo, $rawToken);
            if ($resolvedUid === null) {
                json_error('Invalid, expired, or revoked session token', 401);
            }
            $userId = $resolvedUid;
        } elseif ($userId === '' && $email === '') {
            json_error('email or userId is required', 400);
        }

        $sql = 'SELECT u.*, r.name AS role_name, r.clearance_level, r.access_scope, r.default_home,
                       s.short_code AS school_short_code, s.name AS school_name, p.name AS program_name
                FROM users u
                JOIN roles r ON r.id = u.role_id
                LEFT JOIN schools s ON s.id = u.school_id
                LEFT JOIN programs p ON p.code = u.program_code
                WHERE ' . ($userId !== '' ? 'u.id = ?' : 'LOWER(u.email) = LOWER(?)') . ' LIMIT 1';
        $stmt = $pdo->prepare($sql);
        $stmt->execute([$userId !== '' ? $userId : $email]);
        $row = $stmt->fetch();

        if (!$row || (int)$row['is_active'] !== 1) {
            json_error('Invalid credentials or inactive account', 401);
        }

        $passwordUpgraded = false;
        if ($action !== 'switch' && $action !== 'verify_session') {
            if ($password === '' || !verify_user_password($password, (string)$row['password_hash'])) {
                json_error('Invalid email or password', 401);
            }
            // Transparently upgrade legacy sha256$ password hashes to bcrypt on login
            if (str_starts_with((string)$row['password_hash'], 'sha256$') && defined('PASSWORD_BCRYPT')) {
                $newHash = password_hash($password, PASSWORD_BCRYPT);
                if (is_string($newHash) && $newHash !== '') {
                    $pdo->prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
                        ->execute([$newHash, gmdate('Y-m-d H:i:s'), $row['id']]);
                    $passwordUpgraded = true;
                }
            }
        }

        $sessionInfo = null;
        if ($action !== 'verify_session') {
            $sessionInfo = create_user_session($pdo, (string)$row['id']);
            $row['last_login_at'] = $sessionInfo['lastLoginAt'];
        }

        $permStmt = $pdo->prepare(
            'SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = ? ORDER BY p.sort_order ASC'
        );
        $permStmt->execute([$row['role_id']]);
        $perms = $permStmt->fetchAll(PDO::FETCH_COLUMN);

        $delStmt = $pdo->prepare(
            "SELECT cd.* FROM curriculum_delegations cd
             JOIN faculty_members fm ON fm.id = cd.faculty_id
             WHERE fm.user_id = ? AND cd.status = 'Active'"
        );
        $delStmt->execute([$row['id']]);
        $activeDelegations = $delStmt->fetchAll();

        [$fpaByUser] = fetch_faculty_program_maps($pdo);
        $fpaList = $fpaByUser[$row['id']] ?? [];
        $assignedPrograms = array_values(array_unique(array_filter(array_merge(
            array_map(fn($x) => $x['programCode'], $fpaList),
            $row['program_code'] ? [$row['program_code']] : []
        ))));
        $assignedSchools = array_values(array_unique(array_filter(array_merge(
            array_map(fn($x) => strtolower((string)$x['schoolId']), $fpaList),
            $row['school_id'] ? [strtolower((string)$row['school_id'])] : []
        ))));

        // Explicitly omit password_hash from response
        $fullName = trim((string)($row['first_name'] ?? '') . ' ' . (string)($row['last_name'] ?? ''));
        $payload = [
            'authenticated' => true,
            'mode' => $action === 'verify_session' ? 'session' : ($action === 'switch' ? 'switch' : 'password'),
            'passwordUpgraded' => $passwordUpgraded,
            'user' => [
                'id' => $row['id'],
                'email' => $row['email'],
                'firstName' => $row['first_name'],
                'lastName' => $row['last_name'],
                'fullName' => $fullName,
                'avatarInitials' => $row['avatar_initials'],
                'roleId' => $row['role_id'],
                'roleName' => $row['role_name'],
                'clearanceLevel' => (int)$row['clearance_level'],
                'accessScope' => $row['access_scope'],
                'defaultHome' => $row['default_home'],
                'schoolId' => $row['school_id'],
                'schoolShortCode' => $row['school_short_code'],
                'schoolName' => $row['school_name'],
                'programCode' => $row['program_code'],
                'programName' => $row['program_name'],
                'assignedPrograms' => $assignedPrograms,
                'assignedSchoolIds' => $assignedSchools,
                'programAssignments' => $fpaList,
                'department' => $row['department'] ?? '',
                'permissions' => $perms,
                'activeDelegations' => $activeDelegations,
                'isActive' => true,
                'lastLoginAt' => $row['last_login_at'] ?? null,
                'mustChangePassword' => (int)($row['must_change_password'] ?? 0) === 1,
            ],
        ];
        if ($sessionInfo !== null) {
            $payload['sessionId'] = $sessionInfo['sessionId'];
            $payload['sessionToken'] = $sessionInfo['sessionToken'];
            $payload['sessionExpiresAt'] = $sessionInfo['expiresAt'];
        }
        json_ok($payload);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    json_error($e->getMessage(), 500);
}
