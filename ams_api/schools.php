<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

try {
    if ($method === 'GET') {
        $progsBySchool = [];
        $progSql = 'SELECT p.*, u.first_name AS pd_first, u.last_name AS pd_last
                    FROM programs p
                    LEFT JOIN users u ON u.id = p.program_director_user_id
                    WHERE p.is_archived = 0
                    ORDER BY p.sort_order ASC, p.code ASC';
        foreach ($pdo->query($progSql)->fetchAll() as $p) {
            $pdName = trim((string)($p['pd_first'] ?? '') . ' ' . (string)($p['pd_last'] ?? ''));
            $progsBySchool[$p['school_id']][] = [
                'code' => $p['code'],
                'slug' => $p['slug'],
                'name' => $p['name'],
                'director' => $pdName,
                'programDirectorUserId' => $p['program_director_user_id'],
                'color' => $p['color'] ?? null,
                'secondaryColor' => $p['secondary_color'] ?? null,
                'tertiaryColor' => $p['tertiary_color'] ?? null,
                'bannerStyle' => $p['banner_style'] ?? null,
                'archived' => false,
            ];
        }
        $schoolSql = 'SELECT s.*, u.first_name AS exd_first, u.last_name AS exd_last
                      FROM schools s
                      LEFT JOIN users u ON u.id = s.executive_director_user_id
                      WHERE s.is_archived = 0
                      ORDER BY s.sort_order ASC, s.id ASC';
        $rows = array_map(function ($row) use ($progsBySchool) {
            $exdName = trim((string)($row['exd_first'] ?? '') . ' ' . (string)($row['exd_last'] ?? ''));
            return [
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
                'bannerImage' => $row['banner_image'] ?? null,
                'logoImage' => $row['logo_image'] ?? null,
                'programs' => $progsBySchool[$row['id']] ?? [],
            ];
        }, $pdo->query($schoolSql)->fetchAll());
        json_ok(['schools' => $rows]);
    }

    if ($method === 'POST' || $method === 'PUT' || $method === 'PATCH') {
        $body = read_json_body();
        $actor = resolve_actor_scope($pdo, $body);
        $action = strtolower(trim((string)($body['action'] ?? '')));

        if ($action === 'update_theme') {
            $targetType = strtolower(trim((string)($body['targetType'] ?? '')));
            $style = trim((string)($body['style'] ?? $body['bannerStyle'] ?? ''));
            $accent = trim((string)($body['accent'] ?? $body['color'] ?? ''));
            $secondary = trim((string)($body['secondary'] ?? $body['secondaryColor'] ?? ''));
            $tertiary = trim((string)($body['tertiary'] ?? $body['tertiaryColor'] ?? ''));
            $nowExpr = is_mysql() ? 'NOW()' : "datetime('now')";

            if ($targetType === 'school') {
                $sid = trim((string)($body['id'] ?? $body['schoolId'] ?? ''));
                if ($sid === '') json_error('school id is required', 400);
                assert_can_manage_school($pdo, $actor, $sid);
                $stmt = $pdo->prepare(
                    "UPDATE schools
                     SET banner_style = COALESCE(NULLIF(?, ''), banner_style),
                         color = COALESCE(NULLIF(?, ''), color),
                         secondary_color = COALESCE(NULLIF(?, ''), secondary_color),
                         tertiary_color = COALESCE(NULLIF(?, ''), tertiary_color),
                         updated_at = {$nowExpr}
                     WHERE id = ?"
                );
                $stmt->execute([$style, $accent, $secondary, $tertiary, $sid]);
                json_ok(['targetType' => 'school', 'id' => $sid, 'updated' => $stmt->rowCount()]);
            }
            if ($targetType === 'program') {
                $code = trim((string)($body['code'] ?? $body['id'] ?? ''));
                if ($code === '') json_error('program code is required', 400);
                assert_can_manage_program($pdo, $actor, $code, false);
                $stmt = $pdo->prepare(
                    "UPDATE programs
                     SET banner_style = COALESCE(NULLIF(?, ''), banner_style),
                         color = COALESCE(NULLIF(?, ''), color),
                         secondary_color = COALESCE(NULLIF(?, ''), secondary_color),
                         tertiary_color = COALESCE(NULLIF(?, ''), tertiary_color)
                     WHERE code = ?"
                );
                $stmt->execute([$style, $accent, $secondary, $tertiary, $code]);
                json_ok(['targetType' => 'program', 'code' => $code, 'updated' => $stmt->rowCount()]);
            }
            json_error('Invalid targetType (expected school or program)', 400);
        }

        if ($action === 'reorder_schools') {
            if ($actor !== null && !in_array($actor['roleId'], ['admin', 'system'], true)) {
                json_error('Forbidden: Only System Admin can reorder academic schools.', 403);
            }
            $order = $body['order'] ?? null;
            if (!is_array($order)) json_error('order array required', 400);
            $pdo->beginTransaction();
            $nowExpr = is_mysql() ? 'NOW()' : "datetime('now')";
            $stmt = $pdo->prepare("UPDATE schools SET sort_order = ?, updated_at = {$nowExpr} WHERE id = ?");
            foreach (array_values($order) as $idx => $sid) {
                $s = trim((string)$sid);
                if ($s !== '') $stmt->execute([$idx, $s]);
            }
            $pdo->commit();
            json_ok(['reordered' => count($order)]);
        }

        if ($action === 'reorder_programs') {
            $order = $body['order'] ?? null;
            $schoolId = trim((string)($body['schoolId'] ?? ''));
            if ($schoolId !== '') {
                assert_can_manage_school($pdo, $actor, $schoolId);
            } elseif ($actor !== null && !in_array($actor['roleId'], ['admin', 'system'], true)) {
                json_error('Forbidden: schoolId is required for non-admin program reordering.', 403);
            }
            if (!is_array($order)) json_error('order array required', 400);
            $pdo->beginTransaction();
            if ($schoolId !== '') {
                $stmt = $pdo->prepare('UPDATE programs SET sort_order = ? WHERE code = ? AND school_id = ?');
                foreach (array_values($order) as $idx => $pCode) {
                    $c = trim((string)$pCode);
                    if ($c !== '') $stmt->execute([$idx, $c, $schoolId]);
                }
            } else {
                $stmt = $pdo->prepare('UPDATE programs SET sort_order = ? WHERE code = ?');
                foreach (array_values($order) as $idx => $pCode) {
                    $c = trim((string)$pCode);
                    if ($c !== '') $stmt->execute([$idx, $c]);
                }
            }
            $pdo->commit();
            json_ok(['reordered' => count($order)]);
        }

        $schools = $body['schools'] ?? null;
        if (!is_array($schools)) {
            json_error('schools array required', 400);
        }

        if ($actor !== null && !in_array($actor['roleId'], ['admin', 'system'], true)) {
            if ($actor['roleId'] === 'exd' && $actor['schoolId']) {
                // ExD can ONLY persist changes to their own school; filter payload strictly to their school
                $schools = array_values(array_filter(
                    $schools,
                    fn($s) => is_array($s) && strcasecmp((string)($s['id'] ?? ''), $actor['schoolId']) === 0
                ));
                if (empty($schools)) {
                    json_error("Forbidden: Executive Director can only manage school '{$actor['schoolId']}'.", 403);
                }
            } else {
                json_error("Forbidden: Role '{$actor['roleId']}' cannot modify academic schools or programs.", 403);
            }
        }

        $pdo->beginTransaction();

        $userLookup = [];
        $userIds = [];
        foreach ($pdo->query('SELECT id, email, first_name, last_name FROM users')->fetchAll() as $u) {
            $userIds[$u['id']] = true;
            $full = strtolower(trim((string)$u['first_name'] . ' ' . (string)$u['last_name']));
            if ($full !== '') $userLookup[$full] = $u['id'];
            if (!empty($u['email'])) $userLookup[strtolower((string)$u['email'])] = $u['id'];
        }
        $existingSchools = [];
        foreach ($pdo->query('SELECT id, short_code, full_name, executive_director_user_id, banner_style, secondary_color, tertiary_color FROM schools')->fetchAll() as $es) {
            $existingSchools[$es['id']] = $es;
        }
        $existingProgs = [];
        foreach ($pdo->query('SELECT code, slug, program_director_user_id, color, secondary_color, tertiary_color, banner_style FROM programs')->fetchAll() as $ep) {
            $existingProgs[$ep['code']] = $ep;
        }

        $resolveUserId = static function (?string $rawId, ?string $rawName, ?string $fallbackId) use ($userIds, $userLookup): ?string {
            if ($rawId !== null && $rawId !== '' && isset($userIds[$rawId])) {
                return $rawId;
            }
            if ($rawName !== null && trim($rawName) !== '') {
                $k = strtolower(trim($rawName));
                if (isset($userLookup[$k])) return $userLookup[$k];
            }
            return ($fallbackId && isset($userIds[$fallbackId])) ? $fallbackId : null;
        };

        $insSql = is_mysql()
            ? 'INSERT INTO schools (id, short_code, name, full_name, banner_title, color, secondary_color, tertiary_color, banner_style, badge_border, badge_bg, banner_grad, executive_director_user_id, is_archived, banner_image, logo_image, sort_order, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, NOW())
               ON DUPLICATE KEY UPDATE
                 short_code = VALUES(short_code),
                 name = VALUES(name),
                 full_name = VALUES(full_name),
                 banner_title = VALUES(banner_title),
                 color = VALUES(color),
                 secondary_color = VALUES(secondary_color),
                 tertiary_color = VALUES(tertiary_color),
                 banner_style = VALUES(banner_style),
                 badge_border = VALUES(badge_border),
                 badge_bg = VALUES(badge_bg),
                 banner_grad = VALUES(banner_grad),
                 executive_director_user_id = VALUES(executive_director_user_id),
                 is_archived = 0,
                 banner_image = VALUES(banner_image),
                 logo_image = VALUES(logo_image),
                 sort_order = VALUES(sort_order),
                 updated_at = NOW()'
            : 'INSERT INTO schools (id, short_code, name, full_name, banner_title, color, secondary_color, tertiary_color, banner_style, badge_border, badge_bg, banner_grad, executive_director_user_id, is_archived, banner_image, logo_image, sort_order, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, datetime(\'now\'))
               ON CONFLICT(id) DO UPDATE SET
                 short_code = excluded.short_code,
                 name = excluded.name,
                 full_name = excluded.full_name,
                 banner_title = excluded.banner_title,
                 color = excluded.color,
                 secondary_color = excluded.secondary_color,
                 tertiary_color = excluded.tertiary_color,
                 banner_style = excluded.banner_style,
                 badge_border = excluded.badge_border,
                 badge_bg = excluded.badge_bg,
                 banner_grad = excluded.banner_grad,
                 executive_director_user_id = excluded.executive_director_user_id,
                 is_archived = 0,
                 banner_image = excluded.banner_image,
                 logo_image = excluded.logo_image,
                 sort_order = excluded.sort_order,
                 updated_at = datetime(\'now\')';
        $ins = $pdo->prepare($insSql);

        $progSql = is_mysql()
            ? 'INSERT INTO programs (code, school_id, slug, name, program_director_user_id, color, secondary_color, tertiary_color, banner_style, is_archived, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE
                 school_id = VALUES(school_id),
                 slug = VALUES(slug),
                 name = VALUES(name),
                 program_director_user_id = VALUES(program_director_user_id),
                 color = VALUES(color),
                 secondary_color = VALUES(secondary_color),
                 tertiary_color = VALUES(tertiary_color),
                 banner_style = VALUES(banner_style),
                 is_archived = VALUES(is_archived),
                 sort_order = VALUES(sort_order)'
            : 'INSERT INTO programs (code, school_id, slug, name, program_director_user_id, color, secondary_color, tertiary_color, banner_style, is_archived, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(code) DO UPDATE SET
                 school_id = excluded.school_id,
                 slug = excluded.slug,
                 name = excluded.name,
                 program_director_user_id = excluded.program_director_user_id,
                 color = excluded.color,
                 secondary_color = excluded.secondary_color,
                 tertiary_color = excluded.tertiary_color,
                 banner_style = excluded.banner_style,
                 is_archived = excluded.is_archived,
                 sort_order = excluded.sort_order';
        $progStmt = $pdo->prepare($progSql);

        $pstSql = is_mysql()
            ? 'INSERT IGNORE INTO program_system_types (program_code, system_type_id, is_enabled, status, updated_at) VALUES (?, ?, ?, ?, NOW())'
            : 'INSERT OR IGNORE INTO program_system_types (program_code, system_type_id, is_enabled, status, updated_at) VALUES (?, ?, ?, ?, datetime(\'now\'))';
        $pstStmt = $pdo->prepare($pstSql);

        $incomingIds = [];
        foreach ($schools as $order => $s) {
            if (empty($s['id'])) continue;
            $sid = (string)$s['id'];
            $incomingIds[] = $sid;
            $prevS = $existingSchools[$sid] ?? [];
            $bannerTitle = (string)($s['bannerTitle'] ?? 'SCHOOL OF');
            $name = (string)($s['name'] ?? strtoupper($sid));
            $shortCode = (string)($s['shortCode'] ?? ($prevS['short_code'] ?? ('So' . ucfirst(substr($sid, 2)))));
            if ($shortCode === 'So') $shortCode = strtoupper($sid);
            $fullName = (string)($s['fullName'] ?? ($prevS['full_name'] ?? trim($bannerTitle . ' ' . $name)));
            $exdUserId = $resolveUserId(
                $s['executiveDirectorUserId'] ?? null,
                $s['director'] ?? null,
                $prevS['executive_director_user_id'] ?? null
            );
            $sBannerStyle = (string)($s['bannerStyle'] ?? ($prevS['banner_style'] ?? 'circuit'));
            $sSecondary = $s['secondaryColor'] ?? ($prevS['secondary_color'] ?? null);
            $sTertiary = $s['tertiaryColor'] ?? ($prevS['tertiary_color'] ?? null);

            $ins->execute([
                $sid,
                $shortCode,
                $name,
                $fullName,
                $bannerTitle,
                $s['color'] ?? '#002855',
                $sSecondary,
                $sTertiary,
                $sBannerStyle,
                $s['badgeBorder'] ?? '',
                $s['badgeBg'] ?? '',
                $s['bannerGrad'] ?? '',
                $exdUserId,
                $s['bannerImage'] ?? null,
                $s['logoImage'] ?? null,
                $order,
            ]);
            foreach (($s['programs'] ?? []) as $pOrder => $p) {
                $pCode = is_array($p) ? ($p['code'] ?? $p['name'] ?? '') : (string)$p;
                $pName = is_array($p) ? ($p['name'] ?? $pCode) : (string)$p;
                $pArch = is_array($p) && !empty($p['archived']) ? 1 : 0;
                if ($pCode === '') continue;
                $prevP = $existingProgs[$pCode] ?? [];
                $pSlug = is_array($p) && !empty($p['slug'])
                    ? (string)$p['slug']
                    : ($prevP['slug'] ?? strtolower(trim((string)preg_replace('/[^a-zA-Z0-9]+/', '-', $pCode), '-')));
                $pdUserId = is_array($p)
                    ? $resolveUserId($p['programDirectorUserId'] ?? null, $p['director'] ?? null, $prevP['program_director_user_id'] ?? null)
                    : ($prevP['program_director_user_id'] ?? null);
                $pColor = is_array($p) && array_key_exists('color', $p) && $p['color'] !== '' ? $p['color'] : ($prevP['color'] ?? null);
                $pSecondary = is_array($p) && array_key_exists('secondaryColor', $p) && $p['secondaryColor'] !== '' ? $p['secondaryColor'] : ($prevP['secondary_color'] ?? null);
                $pTertiary = is_array($p) && array_key_exists('tertiaryColor', $p) && $p['tertiaryColor'] !== '' ? $p['tertiaryColor'] : ($prevP['tertiary_color'] ?? null);
                $pBannerStyle = is_array($p) && array_key_exists('bannerStyle', $p) && $p['bannerStyle'] !== '' ? $p['bannerStyle'] : ($prevP['banner_style'] ?? null);

                $progStmt->execute([
                    $pCode,
                    $sid,
                    $pSlug,
                    $pName,
                    $pdUserId,
                    $pColor,
                    $pSecondary,
                    $pTertiary,
                    $pBannerStyle,
                    $pArch,
                    $pOrder,
                ]);
                if (!isset($existingProgs[$pCode])) {
                    $pstStmt->execute([$pCode, 'sys-cms', 1, 'Active']);
                    $pstStmt->execute([$pCode, 'sys-sms', 0, 'Planned']);
                    $pstStmt->execute([$pCode, 'sys-course', 0, 'Planned']);
                }
            }
        }

        if (!empty($incomingIds)) {
            $placeholders = implode(',', array_fill(0, count($incomingIds), '?'));
            $archStmt = $pdo->prepare("UPDATE schools SET is_archived = 1 WHERE is_archived = 0 AND id NOT IN ({$placeholders})");
            $archStmt->execute($incomingIds);
        }

        $pdo->commit();
        json_ok(['count' => count($schools)]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_error($e->getMessage(), 500);
}
