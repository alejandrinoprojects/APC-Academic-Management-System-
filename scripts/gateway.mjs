#!/usr/bin/env node
/**
 * APC AMS — Local Async Reverse Proxy & Static SPA Gateway
 *
 * Non-blocking Node.js gateway used by Tailscale Serve and Cloudflare Tunnel hosts:
 *   - /*          -> Built Vite SPA static files from dist/ (with SPA fallback)
 *   - /ams_api/*  -> PHP + MySQL API server (default http://127.0.0.1:8080)
 *   - /api/*      -> Legacy PHP API alias   (default http://127.0.0.1:8080)
 *   - /ai_api/*   -> Python Qwen3.5-2B AI backend (default http://127.0.0.1:8091, prefix stripped)
 *   - /phpmyadmin -> Optional (ONLY enabled with --with-phpmyadmin; disabled by default for public tunnels)
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');

function parseArgs(argv) {
  const opts = {
    host: process.env.GATEWAY_HOST || '127.0.0.1',
    port: Number(process.env.GATEWAY_PORT || 8088),
    phpTarget: process.env.PHP_TARGET || 'http://127.0.0.1:8080',
    aiTarget: process.env.AI_TARGET || 'http://127.0.0.1:8091',
    pmaTarget: process.env.PHPMYADMIN_TARGET || 'http://127.0.0.1:80',
    withPhpMyAdmin: process.env.GATEWAY_WITH_PHPMYADMIN === '1',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--host' && argv[i + 1]) opts.host = argv[++i];
    else if (a === '--port' && argv[i + 1]) opts.port = Number(argv[++i]);
    else if (a === '--php-target' && argv[i + 1]) opts.phpTarget = argv[++i];
    else if (a === '--ai-target' && argv[i + 1]) opts.aiTarget = argv[++i];
    else if (a === '--phpmyadmin-target' && argv[i + 1]) opts.pmaTarget = argv[++i];
    else if (a === '--with-phpmyadmin') opts.withPhpMyAdmin = true;
  }
  return opts;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.pdf': 'application/pdf',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.txt': 'text/plain; charset=utf-8',
};

function proxyHttp(req, res, targetBase, rewritePath, timeoutMs = 120_000) {
  const upstream = new URL(targetBase);
  const incomingUrl = req.url || '/';
  const targetPath = rewritePath ? rewritePath(incomingUrl) : incomingUrl;

  const headers = { ...req.headers };
  headers.host = upstream.host;
  headers['x-forwarded-host'] = req.headers.host || upstream.host;
  headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] || 'http';
  headers['x-forwarded-for'] = req.headers['x-forwarded-for']
    ? `${req.headers['x-forwarded-for']}, ${req.socket.remoteAddress || ''}`
    : (req.socket.remoteAddress || '127.0.0.1');

  const proxyReq = http.request(
    {
      hostname: upstream.hostname,
      port: upstream.port || 80,
      path: targetPath,
      method: req.method,
      headers,
      timeout: timeoutMs,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on('timeout', () => {
    proxyReq.destroy(new Error('Upstream request timed out'));
  });

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          ok: false,
          error: `Upstream unavailable (${targetBase}): ${err.message}`,
        }),
      );
    } else {
      res.end();
    }
  });

  req.pipe(proxyReq);
}

function serveStatic(req, res, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const normalized = path.normalize(decoded).replace(/^(\.\.(\/|\\|$))+/, '');
  let candidate = path.join(DIST_DIR, normalized);

  if (!candidate.startsWith(DIST_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
    candidate = path.join(candidate, 'index.html');
  }

  let isSpaFallback = false;
  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
    const ext = path.extname(pathname);
    if (ext && ext !== '.html') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    candidate = path.join(DIST_DIR, 'index.html');
    isSpaFallback = true;
  }

  if (!fs.existsSync(candidate)) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end("Production bundle not built yet. Run 'npm run build' first.");
    return;
  }

  const ext = path.extname(candidate).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const stat = fs.statSync(candidate);
  const isImmutableAsset = !isSpaFallback && pathname.startsWith('/assets/') && ext !== '.html';

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Cache-Control': isImmutableAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(candidate).pipe(res);
}

const opts = parseArgs(process.argv.slice(2));

const server = http.createServer((req, res) => {
  const rawUrl = req.url || '/';
  const pathname = rawUrl.split('?', 1)[0] || '/';

  if (pathname === '/gateway/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'apc-ams-gateway',
        distReady: fs.existsSync(path.join(DIST_DIR, 'index.html')),
        phpTarget: opts.phpTarget,
        aiTarget: opts.aiTarget,
        phpmyadminEnabled: opts.withPhpMyAdmin,
      }),
    );
    return;
  }

  if (
    pathname === '/ams_api' ||
    pathname.startsWith('/ams_api/') ||
    pathname === '/api' ||
    pathname.startsWith('/api/')
  ) {
    proxyHttp(req, res, opts.phpTarget, null, 120_000);
    return;
  }

  if (pathname === '/ai_api' || pathname.startsWith('/ai_api/')) {
    proxyHttp(
      req,
      res,
      opts.aiTarget,
      (u) => {
        const stripped = u.replace(/^\/ai_api/, '');
        return stripped.startsWith('/') ? stripped : `/${stripped}`;
      },
      600_000,
    );
    return;
  }

  if (opts.withPhpMyAdmin && (pathname === '/phpmyadmin' || pathname.startsWith('/phpmyadmin/'))) {
    proxyHttp(req, res, opts.pmaTarget, null, 120_000);
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
    return;
  }

  serveStatic(req, res, pathname);
});

server.requestTimeout = 600_000;
server.headersTimeout = 65_000;

server.listen(opts.port, opts.host, () => {
  console.log(`[APC Gateway] http://${opts.host}:${opts.port}`);
  console.log(`  Static SPA : ${DIST_DIR}`);
  console.log(`  PHP API    : /ams_api/*, /api/* -> ${opts.phpTarget}`);
  console.log(`  AI Backend : /ai_api/* -> ${opts.aiTarget}`);
  if (opts.withPhpMyAdmin) {
    console.log(`  phpMyAdmin : /phpmyadmin/* -> ${opts.pmaTarget}`);
  }
});
