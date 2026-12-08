<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

try {
    if ($method === 'GET') {
        $edition = trim((string)($_GET['edition'] ?? 'CPE2026'));
        $sheet = isset($_GET['sheet']) ? (int)$_GET['sheet'] : null;
        if ($sheet !== null && $sheet >= 1 && $sheet <= 7) {
            $stmt = $pdo->prepare(
                'SELECT rd.*, ce.title AS edition_title, ce.academic_years
                 FROM registrar_documents rd
                 JOIN curriculum_editions ce ON ce.code = rd.edition_code
                 WHERE rd.edition_code = ? AND rd.sheet_index = ?'
            );
            $stmt->execute([$edition, $sheet]);
            $row = $stmt->fetch();
            if (!$row) json_error('Sheet not found', 404);
            json_ok([
                'sheet' => (int)$row['sheet_index'],
                'editionCode' => $row['edition_code'],
                'docType' => $row['doc_type'],
                'editionTitle' => $row['edition_title'],
                'academicYears' => $row['academic_years'],
                'title' => $row['title'],
                'docHtml' => $row['doc_html'],
                'excelSheet' => json_decode($row['excel_sheet_json'], true),
                'chedValidationStatus' => $row['ched_validation_status'] ?? 'Pending',
                'isCustomEdited' => (int)($row['is_custom_edited'] ?? 0) === 1,
                'updatedAt' => $row['updated_at'],
            ]);
        }

        $stmt = $pdo->prepare(
            'SELECT rd.*, ce.title AS edition_title, ce.academic_years
             FROM registrar_documents rd
             JOIN curriculum_editions ce ON ce.code = rd.edition_code
             WHERE rd.edition_code = ?
             ORDER BY rd.sheet_index ASC'
        );
        $stmt->execute([$edition]);
        $docs = [];
        $excelSheets = [];
        $meta = [];
        foreach ($stmt->fetchAll() as $r) {
            $idx = (string)$r['sheet_index'];
            $docs[$idx] = $r['doc_html'];
            $excelSheets[$idx] = json_decode($r['excel_sheet_json'], true);
            $meta[] = [
                'sheetIndex' => (int)$r['sheet_index'],
                'editionCode' => $r['edition_code'],
                'docType' => $r['doc_type'],
                'editionTitle' => $r['edition_title'],
                'academicYears' => $r['academic_years'],
                'title' => $r['title'],
                'chedValidationStatus' => $r['ched_validation_status'] ?? 'Pending',
                'isCustomEdited' => (int)($r['is_custom_edited'] ?? 0) === 1,
                'updatedAt' => $r['updated_at'],
            ];
        }
        json_ok([
            'edition' => $edition,
            'registrarDocs' => $docs,
            'officialExcelSheets' => $excelSheets,
            'registrarDocsMeta' => $meta,
        ]);
    }

    if ($method === 'PUT' || $method === 'POST') {
        $body = read_json_body();
        $edition = trim((string)($body['editionCode'] ?? $body['edition'] ?? 'CPE2026'));
        $sheet = (int)($body['sheet'] ?? 0);
        if ($sheet < 1 || $sheet > 7) {
            json_error('Valid sheet index (1..7) required', 400);
        }
        $docTypes = [1 => 'flowchart', 2 => 'prospectus', 3 => 'prerequisites', 4 => 'syllabi', 5 => 'obe_matrix', 6 => 'ched_comparison', 7 => 'unit_summary'];
        $docType = (string)($body['docType'] ?? ($docTypes[$sheet] ?? "sheet_{$sheet}"));
        $title = (string)($body['title'] ?? "Sheet {$sheet}");
        $chedVal = (string)($body['chedValidationStatus'] ?? 'Pending');
        $isCustom = !empty($body['isCustomEdited']) ? 1 : 0;
        $nowExpr = is_mysql() ? 'NOW()' : "datetime('now')";

        $sql = is_mysql()
            ? "INSERT INTO registrar_documents (edition_code, sheet_index, doc_type, title, doc_html, excel_sheet_json, ched_validation_status, is_custom_edited, generated_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
               ON DUPLICATE KEY UPDATE
                 doc_html = COALESCE(VALUES(doc_html), doc_html),
                 excel_sheet_json = COALESCE(VALUES(excel_sheet_json), excel_sheet_json),
                 ched_validation_status = VALUES(ched_validation_status),
                 is_custom_edited = VALUES(is_custom_edited),
                 updated_at = NOW()"
            : "INSERT INTO registrar_documents (edition_code, sheet_index, doc_type, title, doc_html, excel_sheet_json, ched_validation_status, is_custom_edited, generated_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
               ON CONFLICT(edition_code, sheet_index) DO UPDATE SET
                 doc_html = COALESCE(excluded.doc_html, doc_html),
                 excel_sheet_json = COALESCE(excluded.excel_sheet_json, excel_sheet_json),
                 ched_validation_status = excluded.ched_validation_status,
                 is_custom_edited = excluded.is_custom_edited,
                 updated_at = datetime('now')";

        $pdo->prepare($sql)->execute([
            $edition,
            $sheet,
            $docType,
            $title,
            isset($body['docHtml']) ? (string)$body['docHtml'] : '',
            isset($body['excelSheet']) ? json_encode($body['excelSheet'], JSON_UNESCAPED_UNICODE) : '{}',
            $chedVal,
            $isCustom,
        ]);
        if (isset($body['docHtml']) && $edition === 'CPE2026') {
            $cachedPdfPath = __DIR__ . '/../database/pdf_cache/sheet_' . $sheet . '.pdf';
            if (is_file($cachedPdfPath)) {
                @unlink($cachedPdfPath);
            }
        }
        json_ok(['editionCode' => $edition, 'sheet' => $sheet, 'updated' => true]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    json_error($e->getMessage(), 500);
}
