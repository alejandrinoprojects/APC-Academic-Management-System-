<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/ched_parser.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

function ched_parse_items_from_raw(string $rawText, string $programCode): array {
    $res = ched_parse_and_validate($rawText, $programCode);
    return $res['items'] ?? [];
}

function ched_compute_diff(PDO $pdo, string $programCode, array $newItems, string $newRef, int $newYear): array {
    $curStmt = $pdo->prepare("SELECT * FROM ched_cmo_registry WHERE program_code = ? AND status = 'Active' ORDER BY effective_year DESC LIMIT 1");
    $curStmt->execute([$programCode]);
    $curCmo = $curStmt->fetch();

    $newTotal = 0.0;
    $newKeys = [];
    foreach ($newItems as $it) {
        $newTotal += (float)($it['minCreditUnits'] ?? 0);
        $newKeys[strtolower(trim((string)($it['courseClassification'] ?? '')) . '|' . trim((string)($it['courseTitle'] ?? '')))] = (float)($it['minCreditUnits'] ?? 0);
    }

    if (!$curCmo) {
        return [
            'previousCmoId' => null,
            'previousCmoReference' => null,
            'previousEffectiveYear' => null,
            'previousMinUnits' => 0.0,
            'newCmoReference' => $newRef,
            'newEffectiveYear' => $newYear,
            'newMinUnits' => round($newTotal, 2),
            'unitDelta' => round($newTotal, 2),
            'addedCount' => count($newItems),
            'updatedCount' => 0,
            'removedCount' => 0,
            'isSuperseding' => false,
        ];
    }

    $bmStmt = $pdo->prepare('SELECT course_classification, course_title, min_credit_units FROM ched_benchmarks WHERE cmo_registry_id = ?');
    $bmStmt->execute([$curCmo['id']]);
    $oldKeys = [];
    $oldTotal = 0.0;
    foreach ($bmStmt->fetchAll() as $b) {
        $u = (float)$b['min_credit_units'];
        $oldTotal += $u;
        $oldKeys[strtolower(trim((string)$b['course_classification']) . '|' . trim((string)$b['course_title']))] = $u;
    }

    $added = 0; $updated = 0; $removed = 0;
    foreach ($newKeys as $k => $u) {
        if (!array_key_exists($k, $oldKeys)) $added++;
        elseif (abs($oldKeys[$k] - $u) > 0.01) $updated++;
    }
    foreach ($oldKeys as $k => $_) {
        if (!array_key_exists($k, $newKeys)) $removed++;
    }

    return [
        'previousCmoId' => $curCmo['id'],
        'previousCmoReference' => $curCmo['cmo_reference'],
        'previousEffectiveYear' => (int)$curCmo['effective_year'],
        'previousMinUnits' => round($oldTotal, 2),
        'newCmoReference' => $newRef,
        'newEffectiveYear' => $newYear,
        'newMinUnits' => round($newTotal, 2),
        'unitDelta' => round($newTotal - $oldTotal, 2),
        'addedCount' => $added,
        'updatedCount' => $updated,
        'removedCount' => $removed,
        'isSuperseding' => strcasecmp((string)$curCmo['cmo_reference'], $newRef) !== 0,
    ];
}

function ched_program_keywords_map(): array {
    return [
        'BSCpE' => ['computer engineering', 'bscpe'],
        'BSCE' => ['civil engineering', 'bsce'],
        'BSECE' => ['electronics engineering', 'bsece'],
        'BSCS' => ['computer science', 'bscs'],
        'BSIT' => ['information technology', 'bsit'],
        'ACT' => ['associate in computer technology'],
        'BSMA' => ['management accounting', 'bsma'],
        'BSA' => ['accountancy', 'bsa'],
        'BSFM' => ['financial management', 'finance management', 'bsfm'],
        'BSTM' => ['tourism management', 'bstm'],
        'BSBA' => ['business administration', 'bsba'],
        'BMMA' => ['multimedia arts', 'bmma'],
        'BAPsych' => ['psychology', 'bapsych'],
        'BSArch' => ['architecture', 'bsarch'],
    ];
}

function ched_scrape_html_for_program(string $html, string $baseUrl, ?string $targetProg = null): array {
    $kwMap = ched_program_keywords_map();
    $progsToMatch = ($targetProg && isset($kwMap[$targetProg])) ? [$targetProg => $kwMap[$targetProg]] : $kwMap;
    $matched = [];

    if (!preg_match_all('/<a\b[^>]*href=["\']([^"\']+\.pdf[^"\']*)["\'][^>]*>(.*?)<\/a>/is', $html, $matches, PREG_SET_ORDER)) {
        return [];
    }
    foreach ($matches as $m) {
        $href = html_entity_decode(trim($m[1]), ENT_QUOTES);
        $linkText = trim(preg_replace('/\s+/', ' ', strip_tags(html_entity_decode($m[2], ENT_QUOTES))));
        $haystack = strtolower($href . ' ' . $linkText);
        if (!str_contains($haystack, 'cmo') && !str_contains($haystack, 'memorandum') && !str_contains($haystack, 'policies')) {
            continue;
        }
        $hitProg = null;
        foreach ($progsToMatch as $pCode => $kws) {
            foreach ($kws as $kw) {
                if (str_contains($haystack, $kw)) {
                    $hitProg = $pCode;
                    break 2;
                }
            }
        }
        if (!$hitProg) continue;

        if (!preg_match('#^https?://#i', $href)) {
            $parsed = parse_url($baseUrl);
            $origin = ($parsed['scheme'] ?? 'https') . '://' . ($parsed['host'] ?? '');
            $href = str_starts_with($href, '/') ? ($origin . $href) : (rtrim($baseUrl, '/') . '/' . ltrim($href, './'));
        }
        $yr = 2017;
        if (preg_match('/\b(20\d{2})\b/', $linkText . ' ' . $href, $ym)) {
            $yr = (int)$ym[1];
        }
        $cmoRef = "CMO ({$yr})";
        if (preg_match('/CMO\s*(?:No\.?|Number)?\s*(\d+)/i', $linkText . ' ' . $href, $cm)) {
            $cmoRef = "CHED CMO No. {$cm[1]}, s. {$yr}";
        }
        if (!isset($matched[$hitProg]) || $yr > ($matched[$hitProg]['effectiveYear'] ?? 0)) {
            $matched[$hitProg] = [
                'programCode' => $hitProg,
                'cmoReference' => $cmoRef,
                'effectiveYear' => $yr,
                'title' => $linkText !== '' ? $linkText : "{$hitProg} {$cmoRef}",
                'sourceUrl' => $href,
            ];
        }
    }
    return array_values($matched);
}

function ched_load_catalog(?string $feedUrl = null, ?string $targetProg = null): array {
    if ($feedUrl && preg_match('#^https?://#i', $feedUrl)) {
        $ctx = stream_context_create([
            'http' => ['timeout' => 8, 'method' => 'GET', 'header' => "User-Agent: APC-AMS-CHED-Sync/1.0\r\nAccept: application/json, text/html\r\n"],
            'ssl' => ['verify_peer' => false, 'verify_peer_name' => false],
        ]);
        $raw = @file_get_contents($feedUrl, false, $ctx);
        if (is_string($raw) && $raw !== '') {
            $dec = json_decode($raw, true);
            if (is_array($dec) && isset($dec['programs']) && is_array($dec['programs'])) {
                $dec['_source'] = $feedUrl;
                return $dec;
            }
            // HTML page scraper fallback: extract & filter CHED CMO PDF links by program keywords
            if (stripos($raw, '<html') !== false || stripos($raw, '<a ') !== false) {
                $scraped = ched_scrape_html_for_program($raw, $feedUrl, $targetProg);
                if (!empty($scraped)) {
                    $enriched = [];
                    foreach ($scraped as $entry) {
                        $pdfBytes = @file_get_contents($entry['sourceUrl'], false, $ctx, 0, 12 * 1024 * 1024);
                        if (is_string($pdfBytes) && strlen($pdfBytes) > 200) {
                            $ext = ched_extract_text_from_pdf_bytes($pdfBytes);
                            if ($ext['ok']) {
                                $parsed = ched_parse_and_validate($ext['text'], $entry['programCode'], 'pdf_text');
                                if (!empty($parsed['items'])) {
                                    $entry['benchmarks'] = $parsed['items'];
                                    $entry['totalMinUnits'] = $parsed['summary']['totalMinUnits'] ?? 0;
                                }
                            }
                        }
                        if (!empty($entry['benchmarks'])) {
                            $enriched[] = $entry;
                        }
                    }
                    if (!empty($enriched)) {
                        return ['catalogVersion' => gmdate('Y.m.d'), 'programs' => $enriched, '_source' => $feedUrl . ' (scraped)'];
                    }
                }
            }
        }
    }
    $localPath = __DIR__ . '/../database/ched_catalog.json';
    if (is_file($localPath)) {
        $dec = json_decode((string)file_get_contents($localPath), true);
        if (is_array($dec)) {
            $dec['_source'] = 'database/ched_catalog.json';
            return $dec;
        }
    }
    return ['catalogVersion' => '0', 'programs' => [], '_source' => 'none'];
}

function ched_probe_remote_url(string $url): array {
    if ($url === '' || !preg_match('#^https?://#i', $url)) {
        return ['reachable' => false, 'status' => 0, 'etag' => null, 'lastModified' => null];
    }
    $ctx = stream_context_create([
        'http' => ['method' => 'HEAD', 'timeout' => 3, 'ignore_errors' => true, 'header' => "User-Agent: APC-AMS-CHED-Sync/1.0\r\n"],
        'ssl' => ['verify_peer' => false, 'verify_peer_name' => false],
    ]);
    $headers = @get_headers($url, true, $ctx);
    if (!is_array($headers)) {
        return ['reachable' => false, 'status' => 0, 'etag' => null, 'lastModified' => null];
    }
    $statusLine = (string)($headers[0] ?? '');
    preg_match('/\s(\d{3})\s/', $statusLine, $m);
    $code = isset($m[1]) ? (int)$m[1] : 0;
    $etag = $headers['ETag'] ?? ($headers['etag'] ?? null);
    $lm = $headers['Last-Modified'] ?? ($headers['last-modified'] ?? null);
    if (is_array($etag)) $etag = end($etag);
    if (is_array($lm)) $lm = end($lm);
    return [
        'reachable' => $code >= 200 && $code < 400,
        'status' => $code,
        'etag' => $etag ? (string)$etag : null,
        'lastModified' => $lm ? (string)$lm : null,
    ];
}

function ched_publish_cmo_tx(PDO $pdo, array $opts): array {
    $programCode = trim((string)$opts['programCode']);
    $cmoRef = trim((string)$opts['cmoReference']);
    $title = trim((string)($opts['title'] ?? $cmoRef));
    $effectiveYear = (int)($opts['effectiveYear'] ?? date('Y'));
    $items = $opts['items'] ?? [];
    $sourceUrl = (string)($opts['sourceUrl'] ?? '');
    $importSource = in_array((string)($opts['importSource'] ?? 'manual'), ['manual', 'ched_catalog', 'pdf_extract', 'api_sync'], true)
        ? (string)$opts['importSource'] : 'manual';
    $actorId = trim((string)($opts['userId'] ?? 'usr-pd-bscpe'));
    $supersedeExisting = (bool)($opts['supersedeExisting'] ?? true);

    $regId = trim((string)($opts['id'] ?? ('cmo-' . strtolower(preg_replace('/[^a-z0-9]+/i', '-', $cmoRef . '-' . $programCode)))));
    $checksum = (string)($opts['checksum'] ?? substr(hash('sha256', json_encode([$cmoRef, $programCode, $effectiveYear, $items])), 0, 16));

    // Check for an existing active CMO to supersede if reference differs
    $prevStmt = $pdo->prepare("SELECT id, cmo_reference FROM ched_cmo_registry WHERE program_code = ? AND status = 'Active' ORDER BY effective_year DESC LIMIT 1");
    $prevStmt->execute([$programCode]);
    $prev = $prevStmt->fetch();
    $supersedesId = null;

    if ($prev && strcasecmp((string)$prev['cmo_reference'], $cmoRef) !== 0 && $supersedeExisting) {
        $supersedesId = (string)$prev['id'];
        $pdo->prepare("UPDATE ched_cmo_registry SET status = 'Superseded' WHERE id = ?")->execute([$supersedesId]);
    } elseif ($prev && strcasecmp((string)$prev['cmo_reference'], $cmoRef) === 0) {
        $regId = (string)$prev['id'];
    }

    $totalUnits = 0.0;
    foreach ($items as $it) $totalUnits += (float)($it['minCreditUnits'] ?? 0);

    $nowExpr = is_mysql() ? 'NOW()' : "datetime('now')";
    $regSql = is_mysql()
        ? "INSERT INTO ched_cmo_registry (id, cmo_reference, program_code, title, effective_year, source_url, import_source, status, imported_by_user_id, imported_at, supersedes_cmo_id, total_min_units, source_checksum, auto_sync_enabled, last_checked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?, NOW(), ?, ?, ?, 1, NOW())
           ON DUPLICATE KEY UPDATE
             title = VALUES(title), effective_year = VALUES(effective_year), source_url = VALUES(source_url),
             import_source = VALUES(import_source), status = 'Active', imported_by_user_id = VALUES(imported_by_user_id),
             imported_at = NOW(), supersedes_cmo_id = COALESCE(VALUES(supersedes_cmo_id), supersedes_cmo_id),
             total_min_units = VALUES(total_min_units), source_checksum = VALUES(source_checksum), last_checked_at = NOW()"
        : "INSERT INTO ched_cmo_registry (id, cmo_reference, program_code, title, effective_year, source_url, import_source, status, imported_by_user_id, imported_at, supersedes_cmo_id, total_min_units, source_checksum, auto_sync_enabled, last_checked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?, datetime('now'), ?, ?, ?, 1, datetime('now'))
           ON CONFLICT(cmo_reference) DO UPDATE SET
             title = excluded.title, effective_year = excluded.effective_year, source_url = excluded.source_url,
             import_source = excluded.import_source, status = 'Active', imported_by_user_id = excluded.imported_by_user_id,
             imported_at = datetime('now'), supersedes_cmo_id = COALESCE(excluded.supersedes_cmo_id, ched_cmo_registry.supersedes_cmo_id),
             total_min_units = excluded.total_min_units, source_checksum = excluded.source_checksum, last_checked_at = datetime('now')";
    $pdo->prepare($regSql)->execute([$regId, $cmoRef, $programCode, $title, $effectiveYear, $sourceUrl, $importSource, $actorId, $supersedesId, round($totalUnits, 2), $checksum]);

    // Resolve actual canonical id
    $idRow = $pdo->prepare('SELECT id FROM ched_cmo_registry WHERE cmo_reference = ? LIMIT 1');
    $idRow->execute([$cmoRef]);
    $actualId = (string)($idRow->fetchColumn() ?: $regId);

    $bmSql = is_mysql()
        ? 'INSERT INTO ched_benchmarks (id, cmo_registry_id, cmo_reference, program_code, category_id, section_group, course_classification, course_title, min_lec_hours, min_lab_hours, min_credit_units, notes, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             cmo_registry_id = VALUES(cmo_registry_id), category_id = VALUES(category_id), section_group = VALUES(section_group),
             min_lec_hours = VALUES(min_lec_hours), min_lab_hours = VALUES(min_lab_hours), min_credit_units = VALUES(min_credit_units),
             notes = VALUES(notes), sort_order = VALUES(sort_order)'
        : 'INSERT INTO ched_benchmarks (id, cmo_registry_id, cmo_reference, program_code, category_id, section_group, course_classification, course_title, min_lec_hours, min_lab_hours, min_credit_units, notes, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(cmo_reference, program_code, course_classification, course_title) DO UPDATE SET
             cmo_registry_id = excluded.cmo_registry_id, category_id = excluded.category_id, section_group = excluded.section_group,
             min_lec_hours = excluded.min_lec_hours, min_lab_hours = excluded.min_lab_hours, min_credit_units = excluded.min_credit_units,
             notes = excluded.notes, sort_order = excluded.sort_order';
    $insBm = $pdo->prepare($bmSql);
    foreach ($items as $idx => $it) {
        $bmId = (string)($it['id'] ?? ($actualId . '-' . sprintf('%02d', $idx + 1)));
        $catId = ched_normalize_cat_id((string)($it['courseClassification'] ?? ''), (string)($it['categoryId'] ?? ''));
        $sec = in_array((string)($it['sectionGroup'] ?? ''), ['Technical', 'Non-Technical'], true)
            ? (string)$it['sectionGroup']
            : (in_array($catId, ['cat-gened', 'cat-inst'], true) ? 'Non-Technical' : 'Technical');
        $insBm->execute([
            $bmId, $actualId, $cmoRef, $programCode, $catId, $sec,
            (string)($it['courseClassification'] ?? 'Professional Core'),
            (string)($it['courseTitle'] ?? "Item {$idx}"),
            (float)($it['minLecHours'] ?? 0),
            (float)($it['minLabHours'] ?? 0),
            (float)($it['minCreditUnits'] ?? 0),
            (string)($it['notes'] ?? ''),
            (int)($it['sortOrder'] ?? ($idx + 1)),
        ]);
    }

    // Recompute authoritative total_min_units from persisted rows
    $totSt = $pdo->prepare('SELECT COALESCE(SUM(min_credit_units), 0) FROM ched_benchmarks WHERE cmo_registry_id = ?');
    $totSt->execute([$actualId]);
    $finalUnits = (float)$totSt->fetchColumn();
    $pdo->prepare("UPDATE ched_cmo_registry SET total_min_units = ?, last_checked_at = {$nowExpr} WHERE id = ?")->execute([$finalUnits, $actualId]);

    // Append chained audit log record
    $ts = gmdate('Y-m-d H:i:s');
    $summary = $supersedesId
        ? "Published {$cmoRef} ({$programCode}, {$finalUnits}u, " . count($items) . " benchmarks); superseded {$supersedesId}"
        : "Published {$cmoRef} ({$programCode}, {$finalUnits}u, " . count($items) . " benchmarks)";
    $uChk = $pdo->prepare('SELECT id, school_id FROM users WHERE id = ? LIMIT 1');
    $uChk->execute([$actorId]);
    $uRow = $uChk->fetch();
    $safeActor = $uRow ? $uRow['id'] : 'usr-admin';
    $schoolId = $uRow ? ($uRow['school_id'] ?? null) : null;
    $entityLabel = "{$programCode} — {$cmoRef}";
    $prevHash = fetch_audit_chain_tip($pdo);
    $hash = compute_audit_chain_hash($prevHash, $ts, $safeActor, 'CHED_CMO_PUBLISHED', $entityLabel, $summary);
    $pdo->prepare(
        "INSERT INTO audit_logs (record_hash, prev_record_hash, ts, user_id, user_role_snapshot, school_id, system_type_id, action, entity, target_type, record_id, summary, verification_status)
         VALUES (?, ?, ?, ?, 'CHED Standards Lead', ?, 'sys-cms', 'CHED_CMO_PUBLISHED', ?, 'ched_cmo', ?, ?, 'Verified')"
    )->execute([$hash, $prevHash, $ts, $safeActor, $schoolId, $entityLabel, $actualId, $summary]);

    return [
        'cmoRegistryId' => $actualId,
        'cmoReference' => $cmoRef,
        'programCode' => $programCode,
        'supersededCmoId' => $supersedesId,
        'totalMinUnits' => $finalUnits,
        'importedCount' => count($items),
        'checksum' => $checksum,
    ];
}

try {
    if ($method === 'GET') {
        $edition = trim((string)($_GET['edition'] ?? 'CPE2026'));
        $program = trim((string)($_GET['program'] ?? ''));

        $bmQuery = "SELECT cb.* FROM ched_benchmarks cb
                    LEFT JOIN ched_cmo_registry r ON r.id = cb.cmo_registry_id
                    WHERE (r.status = 'Active' OR r.id IS NULL)";
        $bmParams = [];
        if ($program !== '') {
            $bmQuery .= ' AND cb.program_code = ?';
            $bmParams[] = $program;
        }
        $bmQuery .= ' ORDER BY cb.sort_order ASC, cb.id ASC';
        $bmStmt = $pdo->prepare($bmQuery);
        $bmStmt->execute($bmParams);
        $benchmarks = array_map(function ($r) {
            return [
                'id' => $r['id'],
                'cmoRegistryId' => $r['cmo_registry_id'] ?? null,
                'cmoReference' => $r['cmo_reference'],
                'programCode' => $r['program_code'],
                'categoryId' => $r['category_id'],
                'sectionGroup' => $r['section_group'],
                'courseClassification' => $r['course_classification'],
                'courseTitle' => $r['course_title'],
                'minLecHours' => (float)$r['min_lec_hours'],
                'minLabHours' => (float)$r['min_lab_hours'],
                'minCreditUnits' => (float)$r['min_credit_units'],
                'notes' => $r['notes'] ?? '',
                'sortOrder' => (int)$r['sort_order'],
            ];
        }, $bmStmt->fetchAll());

        $sumStmt = $pdo->prepare('SELECT * FROM v_ched_compliance_summary WHERE edition_code = ? ORDER BY section_group DESC, course_classification ASC');
        $sumStmt->execute([$edition]);
        $totalMinUnits = 0.0;
        $totalActualMappedUnits = 0.0;
        $complianceSummary = [];
        foreach ($sumStmt->fetchAll() as $r) {
            $minU = (float)$r['benchmark_min_units'];
            $actU = (float)$r['actual_credit_units'];
            $totalMinUnits += $minU;
            $totalActualMappedUnits += $actU;
            $complianceSummary[] = [
                'editionCode' => $r['edition_code'],
                'programCode' => $r['program_code'],
                'sectionGroup' => $r['section_group'],
                'courseClassification' => $r['course_classification'],
                'categoryId' => $r['category_id'],
                'categoryName' => $r['category_name'],
                'benchmarkCount' => (int)$r['benchmark_count'],
                'benchmarkMinLec' => (float)$r['benchmark_min_lec'],
                'benchmarkMinLab' => (float)$r['benchmark_min_lab'],
                'benchmarkMinUnits' => $minU,
                'actualCourseCount' => (int)$r['actual_course_count'],
                'actualLecHours' => (float)$r['actual_lec_hours'],
                'actualLabHours' => (float)$r['actual_lab_hours'],
                'actualCreditUnits' => $actU,
                'unitVariance' => (float)$r['unit_variance'],
            ];
        }

        $enhStmt = $pdo->prepare(
            "SELECT c.id, c.code, c.title, c.units, c.lec, c.lab, c.year, c.term, c.category_id, c.requirement_source, cat.name AS category_name
             FROM courses c
             JOIN curriculum_categories cat ON cat.id = c.category_id
             WHERE c.edition_code = ? AND (c.ched_benchmark_id IS NULL OR c.requirement_source = 'APC_ENHANCEMENT')
             ORDER BY c.year ASC, c.term ASC, c.id ASC"
        );
        $enhStmt->execute([$edition]);
        $enhUnits = 0.0;
        $enhancementCourses = array_map(function ($r) use (&$enhUnits) {
            $u = (float)$r['units'];
            $enhUnits += $u;
            return [
                'id' => (int)$r['id'],
                'code' => $r['code'],
                'title' => $r['title'],
                'units' => $u,
                'lec' => (float)$r['lec'],
                'lab' => (float)$r['lab'],
                'year' => (int)$r['year'],
                'term' => (int)$r['term'],
                'categoryId' => $r['category_id'],
                'categoryName' => $r['category_name'],
                'requirementSource' => $r['requirement_source'] ?? 'APC_ENHANCEMENT',
            ];
        }, $enhStmt->fetchAll());

        // Breakdown by courses.requirement_source
        $reqStmt = $pdo->prepare('SELECT requirement_source, COUNT(*) AS cnt, COALESCE(SUM(units), 0) AS units FROM courses WHERE edition_code = ? GROUP BY requirement_source');
        $reqStmt->execute([$edition]);
        $reqBreakdown = [
            'CHED_CORE' => ['count' => 0, 'units' => 0.0],
            'APC_ENHANCEMENT' => ['count' => 0, 'units' => 0.0],
            'ELECTIVE' => ['count' => 0, 'units' => 0.0],
            'UNMATCHED' => ['count' => 0, 'units' => 0.0],
        ];
        foreach ($reqStmt->fetchAll() as $rr) {
            $k = (string)$rr['requirement_source'];
            $reqBreakdown[$k] = ['count' => (int)$rr['cnt'], 'units' => (float)$rr['units']];
        }

        $totStmt = $pdo->prepare('SELECT COALESCE(SUM(units), 0) FROM courses WHERE edition_code = ?');
        $totStmt->execute([$edition]);
        $totalEditionUnits = (float)$totStmt->fetchColumn();

        $feedRow = $pdo->query("SELECT setting_value FROM app_settings WHERE setting_key = 'ched_feed_url' LIMIT 1")->fetchColumn();

        json_ok([
            'edition' => $edition,
            'cmoRegistry' => fetch_ched_cmo_registry($pdo),
            'stagingQueue' => fetch_ched_import_staging($pdo, $program !== '' ? $program : null),
            'benchmarks' => $benchmarks,
            'complianceSummary' => $complianceSummary,
            'totalBenchmarkUnits' => $totalMinUnits,
            'totalActualMappedUnits' => $totalActualMappedUnits,
            'enhancementCourses' => $enhancementCourses,
            'enhancementUnits' => $enhUnits,
            'requirementSourceBreakdown' => $reqBreakdown,
            'totalEditionUnits' => $totalEditionUnits,
            'feedUrl' => $feedRow ? (string)$feedRow : '',
        ]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $body = read_json_body();
        $actor = resolve_actor_scope($pdo, $body);
        $action = strtolower(trim((string)($body['action'] ?? 'import_cmo')));

        // 1. Parse raw CHED CMO PDF text, CSV, TSV, Pipe, or JSON with full line-by-line validation
        if ($action === 'parse_cmo_text') {
            $rawText = (string)($body['rawText'] ?? '');
            $programCode = trim((string)($body['programCode'] ?? ''));
            $formatHint = trim((string)($body['formatHint'] ?? 'auto'));
            $report = ched_parse_and_validate($rawText, $programCode, $formatHint);
            $report['count'] = count($report['items']);
            json_ok($report);
        }

        // 1b. Parse binary PDF uploaded as base64 (or multipart)
        if ($action === 'parse_pdf_upload') {
            $programCode = trim((string)($body['programCode'] ?? ''));
            $b64 = (string)($body['pdfBase64'] ?? '');
            if ($b64 === '') json_error('pdfBase64 is required', 400);
            if (str_contains($b64, ',')) {
                $b64 = substr($b64, strpos($b64, ',') + 1);
            }
            $pdfBytes = base64_decode($b64, true);
            if (!is_string($pdfBytes) || strlen($pdfBytes) < 100) {
                json_error('Invalid base64 PDF payload', 400);
            }
            $ext = ched_extract_text_from_pdf_bytes($pdfBytes);
            if (!$ext['ok']) {
                http_response_code(422);
                header('Content-Type: application/json; charset=utf-8');
                echo json_encode([
                    'ok' => false,
                    'error' => $ext['error'],
                    'data' => [
                        'code' => $ext['code'],
                        'pageCount' => $ext['pageCount'],
                        'errors' => [['line' => 0, 'code' => $ext['code'], 'message' => $ext['error'], 'raw' => '']],
                        'warnings' => [],
                        'items' => [],
                    ],
                ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                exit;
            }
            $report = ched_parse_and_validate($ext['text'], $programCode, 'pdf_text');
            $report['format'] = 'pdf';
            $report['count'] = count($report['items']);
            $report['pageCount'] = $ext['pageCount'];
            $report['extractedText'] = substr($ext['text'], 0, 24000);
            json_ok($report);
        }

        // 1c. Fetch a real CHED CMO PDF URL (e.g. ched.gov.ph/.../CMO-87-s-2017.pdf), extract & parse
        if ($action === 'fetch_pdf_url') {
            $pdfUrl = trim((string)($body['pdfUrl'] ?? ''));
            $programCode = trim((string)($body['programCode'] ?? ''));
            $wantRaw = !empty($body['rawBytes']);
            if (!preg_match('#^https?://#i', $pdfUrl)) {
                json_error('Valid http:// or https:// CHED PDF URL is required', 400);
            }
            $ctx = stream_context_create([
                'http' => ['timeout' => 12, 'method' => 'GET', 'header' => "User-Agent: APC-AMS-CHED-Parser/1.0\r\n"],
                'ssl' => ['verify_peer' => false, 'verify_peer_name' => false],
            ]);
            $pdfBytes = @file_get_contents($pdfUrl, false, $ctx, 0, 15 * 1024 * 1024);
            if (!is_string($pdfBytes) || strlen($pdfBytes) < 100) {
                json_error("Could not download PDF from '{$pdfUrl}' (unreachable or empty response).", 502);
            }
            if ($wantRaw) {
                json_ok([
                    'ok' => true,
                    'format' => 'pdf_url_raw',
                    'sourceUrl' => $pdfUrl,
                    'filename' => basename(parse_url($pdfUrl, PHP_URL_PATH) ?: 'ched_cmo.pdf'),
                    'pdfBase64' => base64_encode($pdfBytes),
                ]);
            }
            $ext = ched_extract_text_from_pdf_bytes($pdfBytes);
            if (!$ext['ok']) {
                http_response_code(422);
                header('Content-Type: application/json; charset=utf-8');
                echo json_encode([
                    'ok' => false,
                    'error' => $ext['error'],
                    'data' => [
                        'code' => $ext['code'],
                        'pageCount' => $ext['pageCount'],
                        'errors' => [['line' => 0, 'code' => $ext['code'], 'message' => $ext['error'], 'raw' => $pdfUrl]],
                        'warnings' => [],
                        'items' => [],
                    ],
                ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                exit;
            }
            $report = ched_parse_and_validate($ext['text'], $programCode, 'pdf_text');
            $report['format'] = 'pdf_url';
            $report['count'] = count($report['items']);
            $report['pageCount'] = $ext['pageCount'];
            $report['sourceUrl'] = $pdfUrl;
            $report['extractedText'] = substr($ext['text'], 0, 24000);
            json_ok($report);
        }

        // 2. Stage a CHED CMO import with live diff & validation report (no live overwrite yet)
        if ($action === 'stage_import') {
            $programCode = trim((string)($body['programCode'] ?? ''));
            $cmoRef = trim((string)($body['cmoReference'] ?? ''));
            $title = trim((string)($body['title'] ?? $cmoRef));
            $effectiveYear = (int)($body['effectiveYear'] ?? date('Y'));
            $rawSourceType = (string)($body['sourceType'] ?? 'text');
            $sourceType = in_array($rawSourceType, ['catalog', 'url', 'pdf', 'csv', 'json', 'text'], true)
                ? $rawSourceType : 'text';
            $sourceUrl = trim((string)($body['sourceUrl'] ?? ''));
            $sourceFilename = trim((string)($body['sourceFilename'] ?? ''));
            $actorId = trim((string)($body['userId'] ?? 'usr-admin'));

            $parseReport = null;
            $items = is_array($body['items'] ?? null) ? $body['items'] : [];
            if (empty($items) && !empty($body['rawText'])) {
                $parseReport = ched_parse_and_validate((string)$body['rawText'], $programCode);
                $items = $parseReport['items'] ?? [];
                if ($cmoRef === '' && !empty($parseReport['metadata']['cmoReference'])) {
                    $cmoRef = (string)$parseReport['metadata']['cmoReference'];
                }
                if ($title === '' && !empty($parseReport['metadata']['title'])) {
                    $title = (string)$parseReport['metadata']['title'];
                }
                if ($programCode === '' && !empty($parseReport['metadata']['programCode'])) {
                    $programCode = (string)$parseReport['metadata']['programCode'];
                }
            }
            if ($programCode === '' || $cmoRef === '' || empty($items)) {
                $errs = ($parseReport && !empty($parseReport['errors']))
                    ? $parseReport['errors']
                    : [['line' => 0, 'code' => 'MISSING_REQUIRED', 'message' => 'programCode, cmoReference, and at least one valid benchmark item are required', 'raw' => '']];
                if ($programCode !== '' && !empty($body['logError'])) {
                    $pdo->prepare(
                        "INSERT INTO ched_import_staging
                         (program_code, target_cmo_id, cmo_reference, title, effective_year, source_type, source_url, source_filename,
                          source_checksum, raw_payload_json, parsed_benchmarks_json, diff_summary_json, parse_status, imported_by_user_id)
                         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, NULL, ?, '[]', ?, 'error', ?)"
                    )->execute([
                        $programCode, $cmoRef ?: 'UNPARSED-CMO', $title ?: 'Failed Parse Attempt', $effectiveYear,
                        $sourceType, $sourceUrl, $sourceFilename,
                        json_encode(['rawText' => substr((string)($body['rawText'] ?? ''), 0, 8000)]),
                        json_encode(['errors' => $errs, 'warnings' => $parseReport['warnings'] ?? []]),
                        $actorId,
                    ]);
                }
                http_response_code(422);
                header('Content-Type: application/json; charset=utf-8');
                echo json_encode([
                    'ok' => false,
                    'error' => $errs[0]['message'] ?? 'Validation failed',
                    'data' => ['errors' => $errs, 'warnings' => $parseReport['warnings'] ?? []],
                ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                exit;
            }

            assert_can_manage_program($pdo, $actor, $programCode, false);
            $diff = ched_compute_diff($pdo, $programCode, $items, $cmoRef, $effectiveYear);
            if ($parseReport) {
                $diff['parserErrors'] = $parseReport['errors'] ?? [];
                $diff['parserWarnings'] = $parseReport['warnings'] ?? [];
            }
            $checksum = substr(hash('sha256', json_encode([$cmoRef, $programCode, $effectiveYear, $items])), 0, 16);
            $rawJson = json_encode([
                'cmoReference' => $cmoRef,
                'title' => $title,
                'effectiveYear' => $effectiveYear,
                'sourceUrl' => $sourceUrl,
                'rawText' => isset($body['rawText']) ? substr((string)$body['rawText'], 0, 16000) : null,
            ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

            $pdo->prepare(
                "INSERT INTO ched_import_staging
                 (program_code, target_cmo_id, cmo_reference, title, effective_year, source_type, source_url, source_filename,
                  source_checksum, raw_payload_json, parsed_benchmarks_json, diff_summary_json, parse_status, imported_by_user_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'validated', ?)"
            )->execute([
                $programCode,
                $diff['previousCmoId'],
                $cmoRef,
                $title,
                $effectiveYear,
                $sourceType,
                $sourceUrl,
                $sourceFilename,
                $checksum,
                $rawJson,
                json_encode($items, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                json_encode($diff, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                $actorId,
            ]);
            $stgId = (int)$pdo->lastInsertId();
            json_ok([
                'stagingId' => $stgId,
                'diffSummary' => $diff,
                'benchmarkCount' => count($items),
                'errors' => $parseReport['errors'] ?? [],
                'warnings' => $parseReport['warnings'] ?? [],
                'stagingQueue' => fetch_ched_import_staging($pdo),
            ], 201);
        }

        // 3. Publish a staged import atomically (superseding older active CMO if requested)
        if ($action === 'publish_staging') {
            $stgId = (int)($body['stagingId'] ?? 0);
            if ($stgId <= 0) json_error('stagingId is required', 400);
            $st = $pdo->prepare('SELECT * FROM ched_import_staging WHERE id = ? LIMIT 1');
            $st->execute([$stgId]);
            $row = $st->fetch();
            if (!$row) json_error("Staging record #{$stgId} not found", 404);
            assert_can_manage_program($pdo, $actor, (string)$row['program_code'], false);
            if ($row['parse_status'] === 'published') json_error("Staging record #{$stgId} is already published", 409);

            $items = json_decode((string)$row['parsed_benchmarks_json'], true);
            if (!is_array($items) || empty($items)) json_error('Staging record has no valid benchmarks', 400);

            $srcMap = ['catalog' => 'ched_catalog', 'url' => 'api_sync', 'pdf' => 'pdf_extract', 'csv' => 'manual', 'json' => 'api_sync', 'text' => 'manual'];
            $nowExpr = is_mysql() ? 'NOW()' : "datetime('now')";

            $pdo->beginTransaction();
            $pub = ched_publish_cmo_tx($pdo, [
                'programCode' => $row['program_code'],
                'cmoReference' => $row['cmo_reference'],
                'title' => $row['title'],
                'effectiveYear' => (int)$row['effective_year'],
                'sourceUrl' => (string)($row['source_url'] ?? ''),
                'importSource' => $srcMap[$row['source_type']] ?? 'manual',
                'userId' => (string)($body['userId'] ?? ($row['imported_by_user_id'] ?? 'usr-admin')),
                'items' => $items,
                'checksum' => (string)($row['source_checksum'] ?? ''),
                'supersedeExisting' => $body['supersedeExisting'] ?? true,
            ]);
            $pdo->prepare("UPDATE ched_import_staging SET parse_status = 'published', target_cmo_id = ?, published_at = {$nowExpr} WHERE id = ?")
                ->execute([$pub['cmoRegistryId'], $stgId]);
            $pdo->commit();

            json_ok([
                'published' => $pub,
                'cmoRegistry' => fetch_ched_cmo_registry($pdo),
                'stagingQueue' => fetch_ched_import_staging($pdo),
            ]);
        }

        // 4. Reject / discard a staged import
        if ($action === 'reject_staging') {
            $stgId = (int)($body['stagingId'] ?? 0);
            if ($stgId <= 0) json_error('stagingId is required', 400);
            $pdo->prepare("UPDATE ched_import_staging SET parse_status = 'rejected' WHERE id = ?")->execute([$stgId]);
            json_ok(['stagingId' => $stgId, 'status' => 'rejected', 'stagingQueue' => fetch_ched_import_staging($pdo)]);
        }

        // 5. Auto-Check & Auto-Stage updates from official CHED catalog / remote JSON feed / remote PDF URL
        if ($action === 'auto_check') {
            $targetProg = trim((string)($body['programCode'] ?? ''));
            $probeRemote = (bool)($body['probeRemoteUrls'] ?? false);
            $autoStage = (bool)($body['autoStage'] ?? true);
            $actorId = trim((string)($body['userId'] ?? 'usr-admin'));

            $savedFeed = $pdo->query("SELECT setting_value FROM app_settings WHERE setting_key = 'ched_feed_url' LIMIT 1")->fetchColumn();
            $feedUrl = trim((string)($body['feedUrl'] ?? ($savedFeed ?: '')));
            $catalog = ched_load_catalog($feedUrl !== '' ? $feedUrl : null, $targetProg !== '' ? $targetProg : null);
            $catByProg = [];
            foreach ($catalog['programs'] ?? [] as $entry) {
                if (!empty($entry['programCode'])) {
                    $catByProg[strtoupper($entry['programCode'])] = $entry;
                }
            }

            $progSql = $targetProg !== ''
                ? 'SELECT code, name FROM programs WHERE is_archived = 0 AND code = ?'
                : 'SELECT code, name FROM programs WHERE is_archived = 0 ORDER BY school_id ASC, sort_order ASC';
            $pStmt = $pdo->prepare($progSql);
            $pStmt->execute($targetProg !== '' ? [$targetProg] : []);
            $progs = $pStmt->fetchAll();

            $nowExpr = is_mysql() ? 'NOW()' : "datetime('now')";
            $results = [];
            $updatesFound = 0;
            $newlyStagedIds = [];

            foreach ($progs as $pr) {
                $pCode = (string)$pr['code'];
                $cmoStmt = $pdo->prepare("SELECT * FROM ched_cmo_registry WHERE program_code = ? AND status = 'Active' ORDER BY effective_year DESC LIMIT 1");
                $cmoStmt->execute([$pCode]);
                $cur = $cmoStmt->fetch();

                if ($cur) {
                    $pdo->prepare("UPDATE ched_cmo_registry SET last_checked_at = {$nowExpr} WHERE id = ?")->execute([$cur['id']]);
                }

                $catEntry = $catByProg[strtoupper($pCode)] ?? null;
                $status = 'up_to_date';
                $reason = 'Matches latest official CHED catalog baseline';
                $stagedId = null;

                if ($catEntry) {
                    $catChecksum = substr(hash('sha256', json_encode($catEntry)), 0, 16);
                    $catYear = (int)($catEntry['effectiveYear'] ?? 2017);
                    $catRef = (string)$catEntry['cmoReference'];
                    $needsUpdate = !$cur
                        || $catYear > (int)$cur['effective_year']
                        || ($cur['source_checksum'] && $cur['source_checksum'] !== $catChecksum && strcasecmp((string)$cur['cmo_reference'], $catRef) !== 0);

                    if ($needsUpdate) {
                        $status = 'update_available';
                        $updatesFound++;
                        $reason = !$cur
                            ? "No active CHED CMO configured — official {$catRef} available"
                            : "Newer standard {$catRef} ({$catYear}) supersedes {$cur['cmo_reference']} ({$cur['effective_year']})";

                        if ($autoStage && !empty($catEntry['benchmarks'])) {
                            $dup = $pdo->prepare("SELECT id FROM ched_import_staging WHERE program_code = ? AND source_checksum = ? AND parse_status IN ('staged', 'validated') LIMIT 1");
                            $dup->execute([$pCode, $catChecksum]);
                            $existingStg = $dup->fetchColumn();
                            if ($existingStg) {
                                $stagedId = (int)$existingStg;
                            } else {
                                $diff = ched_compute_diff($pdo, $pCode, $catEntry['benchmarks'], $catRef, $catYear);
                                $pdo->prepare(
                                    "INSERT INTO ched_import_staging
                                     (program_code, target_cmo_id, cmo_reference, title, effective_year, source_type, source_url, source_filename,
                                      source_checksum, raw_payload_json, parsed_benchmarks_json, diff_summary_json, parse_status, imported_by_user_id)
                                     VALUES (?, ?, ?, ?, ?, 'catalog', ?, ?, ?, ?, ?, ?, 'validated', ?)"
                                )->execute([
                                    $pCode,
                                    $cur ? $cur['id'] : null,
                                    $catRef,
                                    (string)($catEntry['title'] ?? $catRef),
                                    $catYear,
                                    (string)($catEntry['sourceUrl'] ?? ''),
                                    (string)($catalog['_source'] ?? 'ched_catalog.json'),
                                    $catChecksum,
                                    json_encode($catEntry, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                                    json_encode($catEntry['benchmarks'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                                    json_encode($diff, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                                    $actorId,
                                ]);
                                $stagedId = (int)$pdo->lastInsertId();
                                $newlyStagedIds[] = $stagedId;
                            }
                        }
                    }
                } else {
                    $status = $cur ? 'custom_only' : 'no_standard';
                    $reason = $cur ? 'Custom CMO registered (not in catalog)' : 'No CHED CMO registered yet — import CSV/JSON';
                }

                $remoteProbe = null;
                if ($probeRemote && $cur && !empty($cur['source_url'])) {
                    $remoteProbe = ched_probe_remote_url((string)$cur['source_url']);
                }

                $results[] = [
                    'programCode' => $pCode,
                    'activeCmo' => $cur ? $cur['cmo_reference'] : null,
                    'effectiveYear' => $cur ? (int)$cur['effective_year'] : null,
                    'status' => $status,
                    'reason' => $reason,
                    'stagedId' => $stagedId,
                    'remoteProbe' => $remoteProbe,
                ];
            }

            json_ok([
                'catalogVersion' => $catalog['catalogVersion'] ?? '2026.1',
                'feedSource' => $catalog['_source'] ?? 'database/ched_catalog.json',
                'checkedCount' => count($results),
                'updatesFound' => $updatesFound,
                'upToDateCount' => count($results) - $updatesFound,
                'newlyStagedIds' => $newlyStagedIds,
                'results' => $results,
                'cmoRegistry' => fetch_ched_cmo_registry($pdo),
                'stagingQueue' => fetch_ched_import_staging($pdo),
            ]);
        }

        // 6. One-Click Official Catalog Sync for a program (or ALL)
        if ($action === 'auto_sync_program') {
            $targetProg = trim((string)($body['programCode'] ?? 'ALL'));
            $actorId = trim((string)($body['userId'] ?? 'usr-admin'));
            $savedFeed = $pdo->query("SELECT setting_value FROM app_settings WHERE setting_key = 'ched_feed_url' LIMIT 1")->fetchColumn();
            $feedUrl = trim((string)($body['feedUrl'] ?? ($savedFeed ?: '')));
            $catalog = ched_load_catalog($feedUrl !== '' ? $feedUrl : null, $targetProg !== '' ? $targetProg : null);

            $synced = [];
            $pdo->beginTransaction();
            foreach ($catalog['programs'] ?? [] as $entry) {
                $pCode = (string)($entry['programCode'] ?? '');
                if ($pCode === '') continue;
                if (strcasecmp($targetProg, 'ALL') !== 0 && strcasecmp($targetProg, $pCode) !== 0) continue;
                // Skip overwriting BSCpE's 59 detailed benchmarks unless explicitly forced
                if (!empty($entry['preserveDetailedBenchmarks']) && empty($body['forceOverwrite'])) {
                    $chk = $pdo->prepare('SELECT COUNT(*) FROM ched_benchmarks WHERE program_code = ?');
                    $chk->execute([$pCode]);
                    if ((int)$chk->fetchColumn() >= 20) {
                        $synced[] = ['programCode' => $pCode, 'cmoReference' => $entry['cmoReference'], 'status' => 'preserved_detailed'];
                        continue;
                    }
                }
                $pub = ched_publish_cmo_tx($pdo, [
                    'id' => $entry['id'] ?? null,
                    'programCode' => $pCode,
                    'cmoReference' => $entry['cmoReference'],
                    'title' => $entry['title'] ?? $entry['cmoReference'],
                    'effectiveYear' => (int)($entry['effectiveYear'] ?? 2017),
                    'sourceUrl' => (string)($entry['sourceUrl'] ?? ''),
                    'importSource' => 'ched_catalog',
                    'userId' => $actorId,
                    'items' => $entry['benchmarks'] ?? [],
                    'supersedeExisting' => true,
                ]);
                $synced[] = $pub;
            }
            $pdo->commit();
            json_ok([
                'syncedCount' => count($synced),
                'synced' => $synced,
                'cmoRegistry' => fetch_ched_cmo_registry($pdo),
            ]);
        }

        // 7. Configure Auto-Sync toggle & optional remote CHED JSON feed URL
        if ($action === 'set_auto_sync') {
            $nowExpr = is_mysql() ? 'NOW()' : "datetime('now')";
            if (isset($body['cmoId']) && trim((string)$body['cmoId']) !== '') {
                $enabled = !empty($body['enabled']) ? 1 : 0;
                $pdo->prepare('UPDATE ched_cmo_registry SET auto_sync_enabled = ? WHERE id = ?')
                    ->execute([$enabled, trim((string)$body['cmoId'])]);
            }
            if (array_key_exists('feedUrl', $body)) {
                $feedUrl = trim((string)$body['feedUrl']);
                $kvSql = is_mysql()
                    ? 'INSERT INTO app_settings (setting_key, setting_value, updated_at) VALUES (\'ched_feed_url\', ?, NOW()) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = NOW()'
                    : "INSERT INTO app_settings (setting_key, setting_value, updated_at) VALUES ('ched_feed_url', ?, datetime('now')) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')";
                $pdo->prepare($kvSql)->execute([$feedUrl]);
            }
            json_ok(['cmoRegistry' => fetch_ched_cmo_registry($pdo), 'feedUrl' => (string)($body['feedUrl'] ?? '')]);
        }

        // 8. Auto-Tag unlocked edition courses against program's active CHED benchmarks
        if ($action === 'auto_tag_courses') {
            $editionCode = trim((string)($body['editionCode'] ?? $body['edition'] ?? ''));
            if ($editionCode === '') json_error('editionCode is required', 400);
            assert_edition_unlocked($pdo, $editionCode);

            $edStmt = $pdo->prepare('SELECT program_code FROM curriculum_editions WHERE code = ? LIMIT 1');
            $edStmt->execute([$editionCode]);
            $progCode = (string)($edStmt->fetchColumn() ?: '');
            if ($progCode === '') json_error("Edition '{$editionCode}' not found", 404);

            $bmStmt = $pdo->prepare(
                "SELECT cb.id, cb.category_id, cb.course_title, cb.course_classification
                 FROM ched_benchmarks cb
                 LEFT JOIN ched_cmo_registry r ON r.id = cb.cmo_registry_id
                 WHERE cb.program_code = ? AND (r.status = 'Active' OR r.id IS NULL)
                 ORDER BY cb.sort_order ASC"
            );
            $bmStmt->execute([$progCode]);
            $bms = $bmStmt->fetchAll();

            $cStmt = $pdo->prepare('SELECT id, code, title, category_id, ched_benchmark_id, requirement_source FROM courses WHERE edition_code = ?');
            $cStmt->execute([$editionCode]);
            $courses = $cStmt->fetchAll();

            $upd = $pdo->prepare('UPDATE courses SET ched_benchmark_id = ?, requirement_source = ? WHERE id = ?');
            $updated = 0;
            $breakdown = ['CHED_CORE' => 0, 'APC_ENHANCEMENT' => 0, 'ELECTIVE' => 0, 'UNMATCHED' => 0];

            $pdo->beginTransaction();
            foreach ($courses as $c) {
                $bmId = $c['ched_benchmark_id'];
                if (!$bmId && !empty($bms)) {
                    $cTitle = strtolower(trim((string)$c['title']));
                    // Exact/substring title match first, then category fallback
                    foreach ($bms as $b) {
                        $bTitle = strtolower(trim((string)$b['course_title']));
                        if ($bTitle !== '' && (str_contains($bTitle, $cTitle) || str_contains($cTitle, $bTitle))) {
                            $bmId = $b['id'];
                            break;
                        }
                    }
                    if (!$bmId) {
                        foreach ($bms as $b) {
                            if ($b['category_id'] === $c['category_id']) {
                                $bmId = $b['id'];
                                break;
                            }
                        }
                    }
                }
                $reqSrc = $c['category_id'] === 'cat-elec'
                    ? 'ELECTIVE'
                    : ($bmId ? 'CHED_CORE' : 'APC_ENHANCEMENT');
                $breakdown[$reqSrc]++;
                if ($bmId !== $c['ched_benchmark_id'] || $reqSrc !== $c['requirement_source']) {
                    $upd->execute([$bmId, $reqSrc, (int)$c['id']]);
                    $updated++;
                }
            }
            $pdo->commit();
            json_ok(['editionCode' => $editionCode, 'programCode' => $progCode, 'updatedCount' => $updated, 'breakdown' => $breakdown]);
        }

        // 9. Direct import_cmo (backward compatible, now supports supersedes_cmo_id & checksum)
        $cmoRef = trim((string)($body['cmoReference'] ?? ''));
        $programCode = trim((string)($body['programCode'] ?? ''));
        $items = $body['items'] ?? [];
        if ($cmoRef === '' || $programCode === '' || !is_array($items)) {
            json_error('cmoReference, programCode, and items array are required', 400);
        }
        $pdo->beginTransaction();
        $pub = ched_publish_cmo_tx($pdo, [
            'id' => $body['id'] ?? null,
            'programCode' => $programCode,
            'cmoReference' => $cmoRef,
            'title' => (string)($body['title'] ?? $cmoRef),
            'effectiveYear' => (int)($body['effectiveYear'] ?? date('Y')),
            'sourceUrl' => (string)($body['sourceUrl'] ?? ''),
            'importSource' => (string)($body['importSource'] ?? 'manual'),
            'userId' => (string)($body['userId'] ?? 'usr-pd-bscpe'),
            'items' => $items,
            'supersedeExisting' => $body['supersedeExisting'] ?? true,
        ]);
        $pdo->commit();
        json_ok($pub);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    json_error($e->getMessage(), 500);
}
