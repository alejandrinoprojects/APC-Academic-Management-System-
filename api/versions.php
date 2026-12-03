<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

try {
    if ($method === 'GET') {
        $maps = fetch_curriculum_maps($pdo);
        [$versions, $_] = build_obe_versions_payload($pdo);
        json_ok(['curriculumMaps' => $maps, 'versions' => $versions]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $body = read_json_body();
        $pdo->beginTransaction();

        if (isset($body['curriculumMaps']) && is_array($body['curriculumMaps'])) {
            $edCodes = [];
            foreach ($pdo->query('SELECT code FROM curriculum_editions')->fetchAll(PDO::FETCH_COLUMN) as $c) {
                $edCodes[$c] = true;
            }
            $progCodes = [];
            foreach ($pdo->query('SELECT code FROM programs')->fetchAll(PDO::FETCH_COLUMN) as $c) {
                $progCodes[$c] = true;
            }
            $verIds = [];
            foreach ($pdo->query('SELECT id FROM obe_versions')->fetchAll(PDO::FETCH_COLUMN) as $v) {
                $verIds[$v] = true;
            }

            $pdo->prepare('DELETE FROM curriculum_maps')->execute();
            $ins = $pdo->prepare(
                'INSERT INTO curriculum_maps (id, name, program_code, edition_code, curriculum_version_label, curriculum_label, so_version_id, so_version_label, so_count, peo_version_id, peo_version_label, peo_count, ga_version_id, ga_version_label, ga_count, mvv_version_id, mvv_version_label, map_revision, status, status_class, created_at, notes, approved_by, sort_order)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $normVer = function (?string $lbl) use ($verIds): ?string {
                if (!$lbl) return null;
                $cand = str_replace(' ', '-', trim($lbl));
                return isset($verIds[$cand]) ? $cand : null;
            };
            foreach ($body['curriculumMaps'] as $idx => $cm) {
                $id = (string)($cm['id'] ?? "cm_{$idx}");
                $prog = (string)($cm['program'] ?? 'BSCpE');
                if (!isset($progCodes[$prog])) $prog = 'BSCpE';
                $cvLbl = (string)($cm['curriculumVersion'] ?? '');
                $edCand = str_replace(' ', '', $cvLbl);
                $edCode = isset($edCodes[$edCand]) ? $edCand : 'CPE2026';

                $ins->execute([
                    $id,
                    (string)($cm['name'] ?? $id),
                    $prog,
                    $edCode,
                    $cvLbl,
                    $cm['curriculumLabel'] ?? null,
                    $normVer($cm['soVersion'] ?? null),
                    $cm['soVersion'] ?? null,
                    (int)($cm['soCount'] ?? 0),
                    $normVer($cm['peoVersion'] ?? null),
                    $cm['peoVersion'] ?? null,
                    (int)($cm['peoCount'] ?? 0),
                    $normVer($cm['gaVersion'] ?? null),
                    $cm['gaVersion'] ?? null,
                    (int)($cm['gaCount'] ?? 0),
                    $normVer($cm['mvvVersion'] ?? null),
                    $cm['mvvVersion'] ?? null,
                    $cm['mapRevision'] ?? null,
                    (string)($cm['status'] ?? 'ACTIVE'),
                    $cm['statusClass'] ?? null,
                    $cm['createdAt'] ?? null,
                    $cm['notes'] ?? null,
                    $cm['approvedBy'] ?? null,
                    $idx,
                ]);
            }
        }

        if (isset($body['domain']) && isset($body['items']) && is_array($body['items'])) {
            $domain = strtolower((string)$body['domain']);
            if (!in_array($domain, ['mvv', 'ga', 'peo', 'so'], true)) {
                json_error('Invalid OBE version domain', 400);
            }

            $verIds = [];
            foreach ($pdo->query('SELECT id FROM obe_versions')->fetchAll(PDO::FETCH_COLUMN) as $v) {
                $verIds[$v] = true;
            }
            $incomingVerIds = [];
            foreach ($body['items'] as $idx => $item) {
                $id = (string)($item['id'] ?? "{$domain}_{$idx}");
                $incomingVerIds[] = $id;
                $verIds[$id] = true;
            }

            if (empty($incomingVerIds)) {
                $pdo->prepare('DELETE FROM obe_versions WHERE domain = ?')->execute([$domain]);
            } else {
                $placeholders = implode(',', array_fill(0, count($incomingVerIds), '?'));
                $pdo->prepare("DELETE FROM obe_versions WHERE domain = ? AND id NOT IN ({$placeholders})")
                    ->execute(array_merge([$domain], $incomingVerIds));
            }

            $upsertVerSql = is_mysql()
                ? 'INSERT INTO obe_versions (id, domain, name, standard, item_count, status, status_class, effective, notes, parent_version_id, vision, mission, core_values, soe_goal, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON DUPLICATE KEY UPDATE
                     name = VALUES(name),
                     standard = VALUES(standard),
                     item_count = VALUES(item_count),
                     status = VALUES(status),
                     status_class = VALUES(status_class),
                     effective = VALUES(effective),
                     notes = VALUES(notes),
                     parent_version_id = VALUES(parent_version_id),
                     vision = VALUES(vision),
                     mission = VALUES(mission),
                     core_values = VALUES(core_values),
                     soe_goal = VALUES(soe_goal),
                     sort_order = VALUES(sort_order)'
                : 'INSERT INTO obe_versions (id, domain, name, standard, item_count, status, status_class, effective, notes, parent_version_id, vision, mission, core_values, soe_goal, sort_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(id) DO UPDATE SET
                     name = excluded.name,
                     standard = excluded.standard,
                     item_count = excluded.item_count,
                     status = excluded.status,
                     status_class = excluded.status_class,
                     effective = excluded.effective,
                     notes = excluded.notes,
                     parent_version_id = excluded.parent_version_id,
                     vision = excluded.vision,
                     mission = excluded.mission,
                     core_values = excluded.core_values,
                     soe_goal = excluded.soe_goal,
                     sort_order = excluded.sort_order';
            $insVer = $pdo->prepare($upsertVerSql);

            $childTable = match ($domain) {
                'ga' => 'obe_graduate_attributes',
                'peo' => 'obe_peos',
                'so' => 'obe_student_outcomes',
                default => null,
            };

            foreach ($body['items'] as $idx => $item) {
                $id = (string)($item['id'] ?? "{$domain}_{$idx}");
                $parent = $item['parentMvvId'] ?? $item['parentGaId'] ?? $item['parentPeoId'] ?? null;
                if ($parent && !isset($verIds[$parent])) $parent = null;
                $subItems = $item['items'] ?? [];
                $count = is_array($subItems) && !empty($subItems) ? count($subItems) : (int)($item['count'] ?? 0);

                $insVer->execute([
                    $id,
                    $domain,
                    (string)($item['name'] ?? $id),
                    $item['standard'] ?? null,
                    $count,
                    (string)($item['status'] ?? 'ACTIVE'),
                    $item['statusClass'] ?? null,
                    $item['effective'] ?? null,
                    $item['notes'] ?? null,
                    $parent,
                    $item['vision'] ?? null,
                    $item['mission'] ?? null,
                    $item['values'] ?? null,
                    $item['soeGoal'] ?? null,
                    $idx,
                ]);

                if ($childTable !== null && isset($item['items']) && is_array($item['items'])) {
                    $subKeys = [];
                    foreach ($subItems as $sIdx => $si) {
                        $subKeys[] = (string)($si['id'] ?? ($sIdx + 1));
                    }
                    if (empty($subKeys)) {
                        $pdo->prepare("DELETE FROM {$childTable} WHERE version_id = ?")->execute([$id]);
                    } else {
                        $sp = implode(',', array_fill(0, count($subKeys), '?'));
                        $pdo->prepare("DELETE FROM {$childTable} WHERE version_id = ? AND item_key NOT IN ({$sp})")
                            ->execute(array_merge([$id], $subKeys));
                    }
                    $upItemSql = is_mysql()
                        ? "INSERT INTO {$childTable} (id, version_id, item_key, code, domain, title, description, sort_order)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                           ON DUPLICATE KEY UPDATE
                             code = VALUES(code), domain = VALUES(domain), title = VALUES(title), description = VALUES(description), sort_order = VALUES(sort_order)"
                        : "INSERT INTO {$childTable} (id, version_id, item_key, code, domain, title, description, sort_order)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                           ON CONFLICT(id) DO UPDATE SET
                             code = excluded.code, domain = excluded.domain, title = excluded.title, description = excluded.description, sort_order = excluded.sort_order";
                    $insItem = $pdo->prepare($upItemSql);
                    foreach ($subItems as $sIdx => $si) {
                        $sk = (string)($si['id'] ?? ($sIdx + 1));
                        $insItem->execute([
                            $id . ':' . $sk,
                            $id,
                            $sk,
                            (string)($si['code'] ?? ''),
                            (string)($si['domain'] ?? ''),
                            (string)($si['title'] ?? ''),
                            (string)($si['desc'] ?? $si['description'] ?? ''),
                            $sIdx,
                        ]);
                    }
                }
            }
        }

        $pdo->commit();
        json_ok(['updated' => true]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_error($e->getMessage(), 500);
}
