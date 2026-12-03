<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = get_db();

try {
    if ($method === 'GET') {
        $sheet = isset($_GET['sheet']) ? (int)$_GET['sheet'] : null;
        if ($sheet !== null && $sheet >= 1 && $sheet <= 7) {
            $stmt = $pdo->prepare(
                'SELECT rd.*, ce.title AS edition_title, ce.academic_years
                 FROM registrar_documents rd
                 JOIN curriculum_editions ce ON ce.code = rd.edition_code
                 WHERE rd.sheet_index = ?'
            );
            $stmt->execute([$sheet]);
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
                'updatedAt' => $row['updated_at'],
            ]);
        }

        $stmt = $pdo->prepare(
            'SELECT rd.*, ce.title AS edition_title, ce.academic_years
             FROM registrar_documents rd
             JOIN curriculum_editions ce ON ce.code = rd.edition_code
             ORDER BY rd.sheet_index ASC'
        );
        $stmt->execute();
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
                'updatedAt' => $r['updated_at'],
            ];
        }
        json_ok([
            'registrarDocs' => $docs,
            'officialExcelSheets' => $excelSheets,
            'registrarDocsMeta' => $meta,
        ]);
    }

    if ($method === 'PUT' || $method === 'POST') {
        $body = read_json_body();
        $sheet = (int)($body['sheet'] ?? 0);
        if ($sheet < 1 || $sheet > 7) {
            json_error('Valid sheet index (1..7) required', 400);
        }
        $nowExpr = is_mysql() ? 'NOW()' : "datetime('now')";
        $stmt = $pdo->prepare(
            "UPDATE registrar_documents
             SET doc_html = COALESCE(?, doc_html),
                 excel_sheet_json = COALESCE(?, excel_sheet_json),
                 updated_at = {$nowExpr}
             WHERE sheet_index = ?"
        );
        $stmt->execute([
            isset($body['docHtml']) ? (string)$body['docHtml'] : null,
            isset($body['excelSheet']) ? json_encode($body['excelSheet'], JSON_UNESCAPED_UNICODE) : null,
            $sheet,
        ]);
        if (isset($body['docHtml'])) {
            $cachedPdfPath = __DIR__ . '/../database/pdf_cache/sheet_' . $sheet . '.pdf';
            if (is_file($cachedPdfPath)) {
                @unlink($cachedPdfPath);
            }
        }
        json_ok(['sheet' => $sheet, 'updated' => true]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    json_error($e->getMessage(), 500);
}
