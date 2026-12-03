<?php
declare(strict_types=1);

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$fullPath = __DIR__ . $uriPath;

// Route /api/*.php directly
if (str_starts_with($uriPath, '/api/') && is_file($fullPath) && str_ends_with($fullPath, '.php')) {
    require $fullPath;
    return true;
}

// Serve static files directly
if ($uriPath !== '/' && is_file($fullPath)) {
    return false;
}

// SPA fallback to index.html
require __DIR__ . '/index.html';
return true;
