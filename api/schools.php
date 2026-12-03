<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

try {
    if ($method === 'GET') {
        $progsBySchool = [];
        foreach ($pdo->query('SELECT * FROM programs WHERE is_archived = 0 ORDER BY sort_order ASC, code ASC')->fetchAll() as $p) {
            $progsBySchool[$p['school_id']][] = [
                'code' => $p['code'],
                'name' => $p['name'],
                'archived' => false,
            ];
        }
        $stmt = $pdo->query('SELECT * FROM schools WHERE is_archived = 0 ORDER BY sort_order ASC, id ASC');
        $rows = array_map(function ($row) use ($progsBySchool) {
            return [
                'id' => $row['id'],
                'name' => $row['name'],
                'bannerTitle' => $row['banner_title'] ?? 'SCHOOL OF',
                'color' => $row['color'] ?? '#002855',
                'badgeBorder' => $row['badge_border'] ?? '',
                'badgeBg' => $row['badge_bg'] ?? '',
                'bannerGrad' => $row['banner_grad'] ?? '',
                'director' => $row['director'] ?? '',
                'bannerImage' => $row['banner_image'] ?? null,
                'logoImage' => $row['logo_image'] ?? null,
                'programs' => $progsBySchool[$row['id']] ?? [],
            ];
        }, $stmt->fetchAll());
        json_ok(['schools' => $rows]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $body = read_json_body();
        $schools = $body['schools'] ?? null;
        if (!is_array($schools)) {
            json_error('schools array required', 400);
        }

        $pdo->beginTransaction();

        $insSql = is_mysql()
            ? 'INSERT INTO schools (id, name, banner_title, color, badge_border, badge_bg, banner_grad, director, is_archived, banner_image, logo_image, sort_order, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, NOW())
               ON DUPLICATE KEY UPDATE
                 name = VALUES(name),
                 banner_title = VALUES(banner_title),
                 color = VALUES(color),
                 badge_border = VALUES(badge_border),
                 badge_bg = VALUES(badge_bg),
                 banner_grad = VALUES(banner_grad),
                 director = VALUES(director),
                 is_archived = 0,
                 banner_image = VALUES(banner_image),
                 logo_image = VALUES(logo_image),
                 sort_order = VALUES(sort_order),
                 updated_at = NOW()'
            : 'INSERT INTO schools (id, name, banner_title, color, badge_border, badge_bg, banner_grad, director, is_archived, banner_image, logo_image, sort_order, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, datetime(\'now\'))
               ON CONFLICT(id) DO UPDATE SET
                 name = excluded.name,
                 banner_title = excluded.banner_title,
                 color = excluded.color,
                 badge_border = excluded.badge_border,
                 badge_bg = excluded.badge_bg,
                 banner_grad = excluded.banner_grad,
                 director = excluded.director,
                 is_archived = 0,
                 banner_image = excluded.banner_image,
                 logo_image = excluded.logo_image,
                 sort_order = excluded.sort_order,
                 updated_at = datetime(\'now\')';
        $ins = $pdo->prepare($insSql);

        $progSql = is_mysql()
            ? 'INSERT INTO programs (code, school_id, name, director, is_archived, sort_order)
               VALUES (?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE
                 school_id = VALUES(school_id),
                 name = VALUES(name),
                 director = VALUES(director),
                 is_archived = VALUES(is_archived),
                 sort_order = VALUES(sort_order)'
            : 'INSERT INTO programs (code, school_id, name, director, is_archived, sort_order)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(code) DO UPDATE SET
                 school_id = excluded.school_id,
                 name = excluded.name,
                 director = excluded.director,
                 is_archived = excluded.is_archived,
                 sort_order = excluded.sort_order';
        $progStmt = $pdo->prepare($progSql);

        $incomingIds = [];
        foreach ($schools as $order => $s) {
            if (empty($s['id'])) continue;
            $sid = (string)$s['id'];
            $incomingIds[] = $sid;
            $ins->execute([
                $sid,
                $s['name'] ?? '',
                $s['bannerTitle'] ?? 'SCHOOL OF',
                $s['color'] ?? '#002855',
                $s['badgeBorder'] ?? '',
                $s['badgeBg'] ?? '',
                $s['bannerGrad'] ?? '',
                $s['director'] ?? '',
                $s['bannerImage'] ?? null,
                $s['logoImage'] ?? null,
                $order,
            ]);
            foreach (($s['programs'] ?? []) as $pOrder => $p) {
                $pCode = is_array($p) ? ($p['code'] ?? $p['name'] ?? '') : (string)$p;
                $pName = is_array($p) ? ($p['name'] ?? $pCode) : (string)$p;
                $pArch = is_array($p) && !empty($p['archived']) ? 1 : 0;
                if ($pCode === '') continue;
                $progStmt->execute([
                    $pCode,
                    $sid,
                    $pName,
                    $s['director'] ?? '',
                    $pArch,
                    $pOrder,
                ]);
            }
        }

        // Archive previously-active schools omitted from payload without breaking FK constraints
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
