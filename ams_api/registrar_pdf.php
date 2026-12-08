<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$cacheDir = __DIR__ . '/../database/pdf_cache';
if (!is_dir($cacheDir) && !mkdir($cacheDir, 0775, true) && !is_dir($cacheDir)) {
    json_error('Failed to create PDF cache directory', 500);
}

$getPdfPath = static function (int $sheet) use ($cacheDir): string {
    return $cacheDir . '/sheet_' . $sheet . '.pdf';
};

try {
    if ($method === 'GET' || $method === 'HEAD') {
        if (isset($_GET['status'])) {
            $sheets = [];
            for ($i = 1; $i <= 7; $i++) {
                $path = $getPdfPath($i);
                $exists = is_file($path) && filesize($path) > 100;
                $mtime = $exists ? (int)filemtime($path) : 0;
                $sheets[(string)$i] = [
                    'cached' => $exists,
                    'size' => $exists ? (int)filesize($path) : 0,
                    'mtime' => $mtime,
                    'url' => $exists ? "/ams_api/v1/registrar-pdf?sheet={$i}&v={$mtime}" : null,
                ];
            }
            json_ok(['sheets' => $sheets]);
        }

        $sheet = (int)($_GET['sheet'] ?? 0);
        if ($sheet < 1 || $sheet > 7) {
            json_error('Valid sheet index (1..7) required', 400);
        }

        $pdfPath = $getPdfPath($sheet);
        if (!is_file($pdfPath) || filesize($pdfPath) <= 100) {
            json_error('Cached PDF not found', 404);
        }

        $download = isset($_GET['download']) && $_GET['download'] === '1';
        $disposition = $download ? 'attachment' : 'inline';
        $size = (int)filesize($pdfPath);

        http_response_code(200);
        header('Content-Type: application/pdf');
        header('Content-Disposition: ' . $disposition . '; filename="APC_Curriculum_Sheet_' . $sheet . '.pdf"');
        header('Content-Length: ' . $size);
        header('Cache-Control: public, max-age=3600');
        header('X-Content-Type-Options: nosniff');

        if ($method === 'HEAD') {
            exit;
        }
        readfile($pdfPath);
        exit;
    }

    if ($method === 'POST') {
        $sheet = (int)($_GET['sheet'] ?? 0);
        if ($sheet < 1 || $sheet > 7) {
            json_error('Valid sheet index (1..7) required', 400);
        }

        $raw = file_get_contents('php://input');
        if (!is_string($raw) || strlen($raw) < 100 || strlen($raw) > 25 * 1024 * 1024 || !str_starts_with($raw, '%PDF-')) {
            json_error('Invalid PDF payload', 400);
        }

        $pdfPath = $getPdfPath($sheet);
        $tmpPath = $pdfPath . '.tmp.' . getmypid();
        if (file_put_contents($tmpPath, $raw) === false || !rename($tmpPath, $pdfPath)) {
            if (is_file($tmpPath)) {
                @unlink($tmpPath);
            }
            json_error('Failed to write cached PDF', 500);
        }

        $mtime = (int)filemtime($pdfPath);
        json_ok([
            'sheet' => $sheet,
            'size' => strlen($raw),
            'mtime' => $mtime,
            'url' => "/ams_api/v1/registrar-pdf?sheet={$sheet}&v={$mtime}",
        ]);
    }

    if ($method === 'DELETE') {
        $sheet = (int)($_GET['sheet'] ?? 0);
        if ($sheet < 1 || $sheet > 7) {
            json_error('Valid sheet index (1..7) required', 400);
        }
        $pdfPath = $getPdfPath($sheet);
        if (is_file($pdfPath)) {
            @unlink($pdfPath);
        }
        json_ok(['sheet' => $sheet, 'cleared' => true]);
    }

    json_error('Method not allowed', 405);
} catch (Throwable $e) {
    json_error($e->getMessage(), 500);
}
