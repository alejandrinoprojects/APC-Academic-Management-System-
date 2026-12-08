<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

try {
    if ($method === 'GET') {
        $verify = !empty($_GET['verify_chain']) || !empty($_GET['verifyChain']);
        $payload = ['auditLogs' => fetch_audit_logs_full($pdo)];
        if ($verify) {
            $payload = array_merge(verify_audit_log_chain($pdo), $payload);
        }
        json_ok($payload);
    }

    if ($method === 'POST') {
        $body = read_json_body();
        $entry = $body['entry'] ?? $body;
        if (empty($entry['action']) || empty($entry['entity'])) {
            json_error('action and entity required', 400);
        }

        // Resolve actor user_id cleanly via userId, email, or role
        $userId = null;
        if (!empty($entry['userId'])) {
            $st = $pdo->prepare('SELECT id FROM users WHERE id = ? LIMIT 1');
            $st->execute([(string)$entry['userId']]);
            $userId = $st->fetchColumn() ?: null;
        }
        if (!$userId && !empty($entry['email'])) {
            $st = $pdo->prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1');
            $st->execute([trim((string)$entry['email'])]);
            $userId = $st->fetchColumn() ?: null;
        }
        if (!$userId && !empty($entry['role'])) {
            $roleStr = strtolower(trim((string)$entry['role']));
            $st = $pdo->prepare('SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE LOWER(r.id) = ? OR LOWER(r.name) = ? ORDER BY u.id ASC LIMIT 1');
            $st->execute([$roleStr, $roleStr]);
            $userId = $st->fetchColumn() ?: null;
            if (!$userId) {
                $userId = match (true) {
                    str_contains($roleStr, 'admin') => 'usr-admin',
                    str_contains($roleStr, 'executive') || $roleStr === 'exd' => 'usr-exd-soe',
                    str_contains($roleStr, 'program director') || $roleStr === 'pd' => 'usr-pd-bscpe',
                    str_contains($roleStr, 'faculty') => 'usr-fac-1',
                    str_contains($roleStr, 'student') => 'usr-student-1',
                    default => 'usr-system',
                };
            }
        }
        if (!$userId) $userId = 'usr-system';

        // Snapshot actor's role & school at write time (immutable historical record)
        $snapStmt = $pdo->prepare(
            'SELECT r.name AS role_name, COALESCE(u.school_id, p.school_id) AS school_id
             FROM users u
             JOIN roles r ON r.id = u.role_id
             LEFT JOIN programs p ON p.code = u.program_code
             WHERE u.id = ? LIMIT 1'
        );
        $snapStmt->execute([$userId]);
        $snapRow = $snapStmt->fetch();
        $userRoleSnapshot = (string)($snapRow['role_name'] ?? $entry['role'] ?? 'System');
        $schoolId = $snapRow['school_id'] ?? ($entry['schoolId'] ?? null);

        // Resolve system_type_id
        $sysTypeId = null;
        $sysCand = (string)($entry['systemTypeId'] ?? $entry['systemTypeCode'] ?? 'CMS');
        $stSys = $pdo->prepare('SELECT id FROM system_types WHERE id = ? OR UPPER(code) = UPPER(?) LIMIT 1');
        $stSys->execute([$sysCand, $sysCand]);
        $sysTypeId = $stSys->fetchColumn() ?: 'sys-cms';

        $ts = (string)($entry['ts'] ?? $entry['timestamp'] ?? date('Y-m-d H:i:s'));
        $targetType = (string)($entry['targetType'] ?? 'Curriculum');
        $recordId = isset($entry['recordId']) ? (string)$entry['recordId'] : null;
        $rawVerif = ucfirst(strtolower(trim((string)($entry['verificationStatus'] ?? 'Unverified'))));
        $verifStatus = in_array($rawVerif, ['Verified', 'Unverified', 'Flagged'], true) ? $rawVerif : 'Unverified';
        $actionText = (string)$entry['action'];
        $entityText = (string)$entry['entity'];
        $summaryText = (string)($entry['summary'] ?? $entry['description'] ?? '');

        $pdo->beginTransaction();
        $prevHash = fetch_audit_chain_tip($pdo);
        $hash = compute_audit_chain_hash($prevHash, $ts, $userId, $actionText, $entityText, $summaryText);
        $stmt = $pdo->prepare(
            'INSERT INTO audit_logs (record_hash, prev_record_hash, ts, user_id, user_role_snapshot, school_id, system_type_id, action, entity, target_type, record_id, summary, verification_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $hash,
            $prevHash,
            $ts,
            $userId,
            $userRoleSnapshot,
            $schoolId,
            $sysTypeId,
            $actionText,
            $entityText,
            $targetType,
            $recordId,
            $summaryText,
            $verifStatus,
        ]);
        $logId = (int)$pdo->lastInsertId();

        $diffs = $entry['diff'] ?? $entry['diffs'] ?? null;
        if (is_array($diffs)) {
            $dIns = $pdo->prepare(
                'INSERT INTO audit_log_diffs (audit_log_id, field_name, old_value, new_value, sort_order)
                 VALUES (?, ?, ?, ?, ?)'
            );
            foreach ($diffs as $idx => $d) {
                if (!is_array($d)) continue;
                $field = (string)($d['field'] ?? $d['fieldName'] ?? "field_{$idx}");
                $oldVal = $d['old'] ?? $d['oldVal'] ?? $d['oldValue'] ?? null;
                $newVal = $d['new'] ?? $d['newVal'] ?? $d['newValue'] ?? null;
                $dIns->execute([
                    $logId,
                    $field,
                    $oldVal !== null ? (string)$oldVal : null,
                    $newVal !== null ? (string)$newVal : null,
                    $idx,
                ]);
            }
        }
        $pdo->commit();

        json_ok(['id' => $logId, 'hash' => $hash, 'prevHash' => $prevHash, 'verificationStatus' => $verifStatus], 201);
    }

    if ($method === 'PATCH' || $method === 'PUT') {
        $body = read_json_body();
        $id = $body['id'] ?? null;
        $hash = isset($body['hash']) ? trim((string)$body['hash']) : null;
        $rawNew = ucfirst(strtolower(trim((string)($body['verificationStatus'] ?? 'Verified'))));
        $newStatus = in_array($rawNew, ['Verified', 'Unverified', 'Flagged'], true) ? $rawNew : 'Verified';

        if ($id !== null && is_numeric($id)) {
            $st = $pdo->prepare('UPDATE audit_logs SET verification_status = ? WHERE id = ?');
            $st->execute([$newStatus, (int)$id]);
        } elseif ($hash !== null && $hash !== '') {
            $st = $pdo->prepare('UPDATE audit_logs SET verification_status = ? WHERE record_hash = ?');
            $st->execute([$newStatus, $hash]);
        } else {
            json_error('id or hash required', 400);
        }

        if ($st->rowCount() === 0) {
            // Confirm record exists even if status was already Verified
            $chk = ($id !== null && is_numeric($id))
                ? $pdo->prepare('SELECT id FROM audit_logs WHERE id = ?')
                : $pdo->prepare('SELECT id FROM audit_logs WHERE record_hash = ?');
            $chk->execute([($id !== null && is_numeric($id)) ? (int)$id : $hash]);
            if (!$chk->fetch()) {
                json_error('Audit log entry not found', 404);
            }
        }

        $all = fetch_audit_logs_full($pdo);
        $updated = null;
        foreach ($all as $item) {
            if (($id !== null && is_numeric($id) && (int)$item['id'] === (int)$id) ||
                ($hash !== null && $hash !== '' && $item['hash'] === $hash)) {
                $updated = $item;
                break;
            }
        }
        json_ok(['verified' => true, 'entry' => $updated]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_error($e->getMessage(), 500);
}
