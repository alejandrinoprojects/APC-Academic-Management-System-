<?php
declare(strict_types=1);

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$fullPath = __DIR__ . $uriPath;
$distDir = __DIR__ . '/dist';

// Route versioned AMS Integration & CMS Gateway /ams_api/v1/* (and /api/v1/* compatibility alias)
if (
    $uriPath === '/ams_api/v1' || str_starts_with($uriPath, '/ams_api/v1/') ||
    $uriPath === '/api/v1' || str_starts_with($uriPath, '/api/v1/')
) {
    require __DIR__ . '/ams_api/v1/index.php';
    return true;
}

// Route /ams_api/*.php directly
if (str_starts_with($uriPath, '/ams_api/') && is_file($fullPath) && str_ends_with($fullPath, '.php')) {
    require $fullPath;
    return true;
}

// Compatibility alias: route legacy /api/*.php to /ams_api/*.php
if (str_starts_with($uriPath, '/api/') && str_ends_with($uriPath, '.php')) {
    $aliasPath = __DIR__ . '/ams_api/' . ltrim(substr($uriPath, 5), '/');
    if (is_file($aliasPath)) {
        require $aliasPath;
        return true;
    }
}

// Serve built static assets from dist/ when available
$distFile = $distDir . $uriPath;
if ($uriPath !== '/' && is_file($distFile)) {
    $ext = strtolower(pathinfo($distFile, PATHINFO_EXTENSION));
    $mimeMap = [
        'js' => 'application/javascript; charset=utf-8',
        'mjs' => 'application/javascript; charset=utf-8',
        'css' => 'text/css; charset=utf-8',
        'html' => 'text/html; charset=utf-8',
        'json' => 'application/json; charset=utf-8',
        'svg' => 'image/svg+xml',
        'png' => 'image/png',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'ico' => 'image/x-icon',
        'woff2' => 'font/woff2',
        'pdf' => 'application/pdf',
        'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ];
    if (isset($mimeMap[$ext])) {
        header('Content-Type: ' . $mimeMap[$ext]);
    }
    readfile($distFile);
    return true;
}

// Fallback to public/ during local PHP-only dev
$publicFile = __DIR__ . '/public' . $uriPath;
if ($uriPath !== '/' && is_file($publicFile)) {
    return false;
}

// SPA fallback to built dist/index.html
if (is_file($distDir . '/index.html')) {
    header('Content-Type: text/html; charset=utf-8');
    readfile($distDir . '/index.html');
    return true;
}

http_response_code(503);
header('Content-Type: text/plain; charset=utf-8');
echo "Production bundle not built yet. Run 'npm run build' or access Vite dev server at http://127.0.0.1:5173";
return true;
