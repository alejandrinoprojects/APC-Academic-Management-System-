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
                'color' => $row['color'] ?? '#002855',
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

    if ($method === 'POST' || $method === 'PUT') {
        $body = read_json_body();
        $schools = $body['schools'] ?? null;
        if (!is_array($schools)) {
            json_error('schools array required', 400);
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
        foreach ($pdo->query('SELECT id, short_code, full_name, executive_director_user_id FROM schools')->fetchAll() as $es) {
            $existingSchools[$es['id']] = $es;
        }
        $existingProgs = [];
        foreach ($pdo->query('SELECT code, slug, program_director_user_id FROM programs')->fetchAll() as $ep) {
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
            ? 'INSERT INTO schools (id, short_code, name, full_name, banner_title, color, badge_border, badge_bg, banner_grad, executive_director_user_id, is_archived, banner_image, logo_image, sort_order, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, NOW())
               ON DUPLICATE KEY UPDATE
                 short_code = VALUES(short_code),
                 name = VALUES(name),
                 full_name = VALUES(full_name),
                 banner_title = VALUES(banner_title),
                 color = VALUES(color),
                 badge_border = VALUES(badge_border),
                 badge_bg = VALUES(badge_bg),
                 banner_grad = VALUES(banner_grad),
                 executive_director_user_id = VALUES(executive_director_user_id),
                 is_archived = 0,
                 banner_image = VALUES(banner_image),
                 logo_image = VALUES(logo_image),
                 sort_order = VALUES(sort_order),
                 updated_at = NOW()'
            : 'INSERT INTO schools (id, short_code, name, full_name, banner_title, color, badge_border, badge_bg, banner_grad, executive_director_user_id, is_archived, banner_image, logo_image, sort_order, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, datetime(\'now\'))
               ON CONFLICT(id) DO UPDATE SET
                 short_code = excluded.short_code,
                 name = excluded.name,
                 full_name = excluded.full_name,
                 banner_title = excluded.banner_title,
                 color = excluded.color,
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
            ? 'INSERT INTO programs (code, school_id, slug, name, program_director_user_id, is_archived, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE
                 school_id = VALUES(school_id),
                 slug = VALUES(slug),
                 name = VALUES(name),
                 program_director_user_id = VALUES(program_director_user_id),
                 is_archived = VALUES(is_archived),
                 sort_order = VALUES(sort_order)'
            : 'INSERT INTO programs (code, school_id, slug, name, program_director_user_id, is_archived, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(code) DO UPDATE SET
                 school_id = excluded.school_id,
                 slug = excluded.slug,
                 name = excluded.name,
                 program_director_user_id = excluded.program_director_user_id,
                 is_archived = excluded.is_archived,
                 sort_order = excluded.sort_order';
        $progStmt = $pdo->prepare($progSql);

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

            $ins->execute([
                $sid,
                $shortCode,
                $name,
                $fullName,
                $bannerTitle,
                $s['color'] ?? '#002855',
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

                $progStmt->execute([
                    $pCode,
                    $sid,
                    $pSlug,
                    $pName,
                    $pdUserId,
                    $pArch,
                    $pOrder,
                ]);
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
