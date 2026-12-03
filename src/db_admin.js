/**
 * Password-gated D1 Database Admin Console (/db-admin) for Cloudflare Workers.
 * Requires Worker secret/env var: ADMIN_PASSWORD
 */

const COOKIE_NAME = 'apc_db_admin';
const SESSION_TTL_SEC = 12 * 3600;

function jsonResp(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function htmlResp(html, status = 200) {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
    },
  });
}

function parseCookies(cookieHeader) {
  const map = {};
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return map;
}

async function hmacSign(secret, data) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function safeEqual(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

async function createSessionCookie(secret, isHttps) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  const payload = String(exp);
  const sig = await hmacSign(secret, payload);
  const val = encodeURIComponent(`${payload}.${sig}`);
  const secure = isHttps ? '; Secure' : '';
  return `${COOKIE_NAME}=${val}; Path=/db-admin; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_SEC}${secure}`;
}

async function verifySession(request, secret) {
  if (!secret) return false;
  const cookies = parseCookies(request.headers.get('Cookie'));
  const raw = cookies[COOKIE_NAME];
  if (!raw || !raw.includes('.')) return false;
  const [payload, sig] = raw.split('.', 2);
  const exp = Number(payload);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = await hmacSign(secret, payload);
  return safeEqual(sig, expected);
}

function renderAdminHtml(hasPassword, isAuthed) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>APC AMS — Database Admin (D1)</title>
  <style>
    :root {
      --navy: #002855;
      --navy-dark: #001a3a;
      --gold: #e5a823;
      --bg: #0b1220;
      --panel: #111a2e;
      --border: #1e2d4d;
      --text: #e2e8f0;
      --muted: #94a3b8;
      --danger: #ef4444;
      --ok: #22c55e;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
      background: var(--bg);
      color: var(--text);
      min-height: 100vh;
    }
    header {
      background: var(--navy);
      border-bottom: 3px solid var(--gold);
      padding: 12px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    header h1 { margin: 0; font-size: 16px; font-weight: 700; letter-spacing: 0.3px; }
    header .sub { font-size: 12px; color: #cbd5e1; }
    .btn {
      background: var(--navy);
      color: #fff;
      border: 1px solid var(--border);
      padding: 7px 14px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn:hover { background: #003a7a; }
    .btn-gold { background: var(--gold); color: #001a3a; border-color: var(--gold); }
    .btn-gold:hover { background: #f5b935; }
    .btn-danger { background: #7f1d1d; border-color: #991b1b; }
    .center-box {
      max-width: 440px;
      margin: 80px auto;
      background: var(--panel);
      border: 1px solid var(--border);
      padding: 24px;
    }
    .center-box h2 { margin: 0 0 8px; font-size: 18px; }
    .center-box p { color: var(--muted); font-size: 13px; line-height: 1.5; }
    input[type="password"], input[type="text"], textarea {
      width: 100%;
      background: #09101d;
      color: var(--text);
      border: 1px solid var(--border);
      padding: 9px 12px;
      font-family: inherit;
      font-size: 13px;
    }
    textarea { font-family: Consolas, monospace; min-height: 96px; resize: vertical; }
    .err { color: #fca5a5; font-size: 12px; margin-top: 8px; }
    .layout {
      display: grid;
      grid-template-columns: 260px 1fr;
      min-height: calc(100vh - 55px);
    }
    aside {
      background: var(--panel);
      border-right: 1px solid var(--border);
      padding: 12px;
      overflow-y: auto;
    }
    aside h3 {
      margin: 4px 6px 10px;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      color: var(--muted);
    }
    .tbl-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      width: 100%;
      text-align: left;
      background: transparent;
      color: var(--text);
      border: 1px solid transparent;
      padding: 7px 9px;
      font-size: 12.5px;
      cursor: pointer;
    }
    .tbl-item:hover { background: #16233d; }
    .tbl-item.active { background: var(--navy); border-color: var(--gold); color: #fff; font-weight: 600; }
    .cnt { font-size: 11px; color: var(--muted); font-family: Consolas, monospace; }
    main { padding: 16px 20px; overflow-x: auto; }
    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      padding: 14px;
      margin-bottom: 16px;
    }
    .row-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }
    th, td {
      border: 1px solid var(--border);
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
      max-width: 320px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    th { background: #0d1628; color: var(--gold); font-weight: 600; position: sticky; top: 0; }
    td.clickable { cursor: pointer; }
    td.clickable:hover { background: #1a2947; }
    .meta { font-size: 12px; color: var(--muted); }
    .modal-backdrop {
      position: fixed; inset: 0; background: rgba(0,0,0,0.7);
      display: none; align-items: center; justify-content: center; padding: 20px; z-index: 50;
    }
    .modal {
      background: var(--panel); border: 1px solid var(--gold); max-width: 820px; width: 100%;
      max-height: 85vh; display: flex; flex-direction: column;
    }
    .modal-head {
      padding: 10px 14px; background: var(--navy); display: flex; justify-content: space-between; align-items: center;
    }
    .modal-body {
      padding: 14px; overflow: auto; white-space: pre-wrap; word-break: break-word;
      font-family: Consolas, monospace; font-size: 12px;
    }
    @media (max-width: 860px) { .layout { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>APC Academic Management System — D1 Database Admin</h1>
      <div class="sub">Cloudflare D1 (<code>apc-ams-db</code>)</div>
    </div>
    <div style="display:flex;gap:8px;align-items:center;">
      <a href="/" class="btn" style="text-decoration:none;">Open App</a>
      ${isAuthed ? '<button id="logoutBtn" class="btn btn-danger">Sign Out</button>' : ''}
    </div>
  </header>
  ${
    !hasPassword
      ? `<div class="center-box">
          <h2>Setup Required</h2>
          <p><code>ADMIN_PASSWORD</code> is not configured on this Cloudflare Worker yet.</p>
          <p>In <strong>Cloudflare Dashboard → Workers &amp; Pages → apc-academic-management-system → Settings → Variables and Secrets</strong>, add a Secret named <code>ADMIN_PASSWORD</code>, then reload this page.</p>
        </div>`
      : !isAuthed
        ? `<div class="center-box">
            <h2>Database Admin Sign In</h2>
            <p>Enter your <code>ADMIN_PASSWORD</code> to inspect tables and run SQL queries on <code>apc-ams-db</code>.</p>
            <form id="loginForm" style="display:flex;flex-direction:column;gap:10px;margin-top:12px;">
              <input id="pwInput" type="password" placeholder="Admin password" required autofocus />
              <button type="submit" class="btn btn-gold">Unlock Database Console</button>
              <div id="loginErr" class="err"></div>
            </form>
          </div>
          <script>
            document.getElementById('loginForm').addEventListener('submit', async (e) => {
              e.preventDefault();
              const pw = document.getElementById('pwInput').value;
              const errEl = document.getElementById('loginErr');
              errEl.textContent = '';
              const res = await fetch('/db-admin/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: pw })
              });
              const j = await res.json().catch(() => ({}));
              if (res.ok && j.ok) location.reload();
              else errEl.textContent = j.error || 'Invalid password';
            });
          </script>`
        : `<div class="layout">
            <aside>
              <h3>Tables (<span id="tblCount">0</span>)</h3>
              <div id="tableList">Loading...</div>
            </aside>
            <main>
              <div class="card">
                <div class="row-bar">
                  <strong>SQL Query Runner</strong>
                  <div style="display:flex;gap:8px;">
                    <button id="runSqlBtn" class="btn btn-gold">Run SQL (Ctrl+Enter)</button>
                  </div>
                </div>
                <textarea id="sqlInput" placeholder="SELECT * FROM courses WHERE edition_code = 'CPE2026' LIMIT 25;">SELECT name, type FROM sqlite_master WHERE type IN ('table','index') ORDER BY type, name;</textarea>
                <div id="sqlMeta" class="meta" style="margin-top:8px;"></div>
                <div id="sqlResultWrap" style="margin-top:10px;overflow-x:auto;"></div>
              </div>

              <div class="card">
                <div class="row-bar">
                  <div>
                    <strong id="activeTableTitle">Select a table</strong>
                    <span id="activeTableMeta" class="meta" style="margin-left:8px;"></span>
                  </div>
                  <div style="display:flex;gap:8px;align-items:center;">
                    <input id="searchInput" type="text" placeholder="Filter rows..." style="width:180px;padding:6px 8px;" />
                    <button id="exportJsonBtn" class="btn">Export JSON</button>
                    <button id="prevPageBtn" class="btn">Prev</button>
                    <span id="pageLabel" class="meta">Page 1</span>
                    <button id="nextPageBtn" class="btn">Next</button>
                  </div>
                </div>
                <div id="tableWrap" style="overflow-x:auto;"></div>
              </div>
            </main>
          </div>
          <div id="cellModal" class="modal-backdrop">
            <div class="modal">
              <div class="modal-head">
                <strong id="modalTitle">Cell Value</strong>
                <button id="closeModalBtn" class="btn">Close</button>
              </div>
              <div id="modalBody" class="modal-body"></div>
            </div>
          </div>
          <script>
            let currentTable = null;
            let currentPage = 1;
            let totalRows = 0;
            let lastRows = [];
            const PAGE_SIZE = 50;

            function esc(v) {
              return String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
            }

            function renderGrid(container, cols, rows) {
              if (!rows.length) {
                container.innerHTML = '<div class="meta">No rows returned.</div>';
                return;
              }
              const keys = cols && cols.length ? cols : Object.keys(rows[0]);
              let html = '<table><thead><tr>' + keys.map(k => '<th>' + esc(k) + '</th>').join('') + '</tr></thead><tbody>';
              for (const r of rows) {
                html += '<tr>' + keys.map(k => {
                  const val = r[k];
                  const txt = val === null || val === undefined ? 'NULL' : (typeof val === 'object' ? JSON.stringify(val) : String(val));
                  return '<td class="clickable" data-col="' + esc(k) + '" title="Click to view full value">' + esc(txt.slice(0, 140)) + (txt.length > 140 ? '…' : '') + '</td>';
                }).join('') + '</tr>';
              }
              html += '</tbody></table>';
              container.innerHTML = html;
              container.querySelectorAll('td.clickable').forEach((td, idx) => {
                td.addEventListener('click', () => {
                  const rowIdx = Math.floor(idx / keys.length);
                  const colKey = keys[idx % keys.length];
                  const raw = rows[rowIdx][colKey];
                  document.getElementById('modalTitle').textContent = colKey;
                  document.getElementById('modalBody').textContent = raw === null || raw === undefined ? 'NULL' : String(raw);
                  document.getElementById('cellModal').style.display = 'flex';
                });
              });
            }

            async function loadTables() {
              const res = await fetch('/db-admin/api/tables');
              const j = await res.json();
              if (!j.ok) return;
              const list = document.getElementById('tableList');
              document.getElementById('tblCount').textContent = j.tables.length;
              list.innerHTML = j.tables.map(t =>
                '<button class="tbl-item" data-tbl="' + esc(t.name) + '"><span>' + esc(t.name) + '</span><span class="cnt">' + t.count + '</span></button>'
              ).join('');
              list.querySelectorAll('.tbl-item').forEach(btn => {
                btn.addEventListener('click', () => {
                  currentTable = btn.dataset.tbl;
                  currentPage = 1;
                  document.querySelectorAll('.tbl-item').forEach(b => b.classList.toggle('active', b === btn));
                  loadTableData();
                });
              });
              if (!currentTable && j.tables.length) {
                list.querySelector('.tbl-item').click();
              }
            }

            async function loadTableData() {
              if (!currentTable) return;
              const q = document.getElementById('searchInput').value.trim();
              const res = await fetch('/db-admin/api/table?name=' + encodeURIComponent(currentTable) + '&page=' + currentPage + '&limit=' + PAGE_SIZE + '&q=' + encodeURIComponent(q));
              const j = await res.json();
              if (!j.ok) {
                document.getElementById('tableWrap').innerHTML = '<div class="err">' + esc(j.error) + '</div>';
                return;
              }
              totalRows = j.total;
              lastRows = j.rows;
              document.getElementById('activeTableTitle').textContent = currentTable;
              document.getElementById('activeTableMeta').textContent = totalRows + ' rows • ' + j.columns.length + ' columns';
              document.getElementById('pageLabel').textContent = 'Page ' + currentPage + ' / ' + Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
              renderGrid(document.getElementById('tableWrap'), j.columns.map(c => c.name), j.rows);
            }

            async function runSql() {
              const sql = document.getElementById('sqlInput').value.trim();
              if (!sql) return;
              const metaEl = document.getElementById('sqlMeta');
              const wrap = document.getElementById('sqlResultWrap');
              metaEl.textContent = 'Running...';
              const res = await fetch('/db-admin/api/query', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sql })
              });
              const j = await res.json();
              if (!j.ok) {
                metaEl.innerHTML = '<span class="err">' + esc(j.error) + '</span>';
                wrap.innerHTML = '';
                return;
              }
              metaEl.textContent = (j.rows ? j.rows.length + ' rows' : 'OK') + ' • ' + j.durationMs + ' ms' + (j.meta && j.meta.changes ? ' • changes: ' + j.meta.changes : '');
              renderGrid(wrap, null, j.rows || []);
              if (!/^\\s*select/i.test(sql)) loadTables();
            }

            document.getElementById('runSqlBtn').addEventListener('click', runSql);
            document.getElementById('sqlInput').addEventListener('keydown', (e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') runSql();
            });
            document.getElementById('searchInput').addEventListener('input', () => { currentPage = 1; loadTableData(); });
            document.getElementById('prevPageBtn').addEventListener('click', () => { if (currentPage > 1) { currentPage--; loadTableData(); } });
            document.getElementById('nextPageBtn').addEventListener('click', () => { if (currentPage * PAGE_SIZE < totalRows) { currentPage++; loadTableData(); } });
            document.getElementById('exportJsonBtn').addEventListener('click', () => {
              if (!currentTable) return;
              const blob = new Blob([JSON.stringify(lastRows, null, 2)], { type: 'application/json' });
              const a = document.createElement('a');
              a.href = URL.createObjectURL(blob);
              a.download = currentTable + '_page_' + currentPage + '.json';
              a.click();
            });
            document.getElementById('closeModalBtn').addEventListener('click', () => { document.getElementById('cellModal').style.display = 'none'; });
            document.getElementById('cellModal').addEventListener('click', (e) => { if (e.target.id === 'cellModal') e.target.style.display = 'none'; });
            document.getElementById('logoutBtn').addEventListener('click', async () => {
              await fetch('/db-admin/logout', { method: 'POST' });
              location.reload();
            });

            loadTables();
          </script>`
  }
</body>
</html>`;
}

export async function handleDbAdmin(request, env, url) {
  const path = url.pathname;
  const secret = env.ADMIN_PASSWORD ? String(env.ADMIN_PASSWORD) : '';

  if (path === '/db-admin' || path === '/db-admin/') {
    const authed = await verifySession(request, secret);
    return htmlResp(renderAdminHtml(Boolean(secret), authed));
  }

  if (path === '/db-admin/login' && request.method === 'POST') {
    if (!secret) return jsonResp({ ok: false, error: 'ADMIN_PASSWORD is not configured' }, 503);
    const body = await request.json().catch(() => ({}));
    if (!safeEqual(body.password, secret)) {
      return jsonResp({ ok: false, error: 'Invalid password' }, 401);
    }
    const cookie = await createSessionCookie(secret, url.protocol === 'https:');
    return jsonResp({ ok: true }, 200, { 'Set-Cookie': cookie });
  }

  if (path === '/db-admin/logout' && request.method === 'POST') {
    return jsonResp({ ok: true }, 200, {
      'Set-Cookie': `${COOKIE_NAME}=; Path=/db-admin; HttpOnly; SameSite=Strict; Max-Age=0`,
    });
  }

  const authed = await verifySession(request, secret);
  if (!authed) {
    return jsonResp({ ok: false, error: 'Unauthorized' }, 401);
  }
  if (!env.DB) {
    return jsonResp({ ok: false, error: 'D1 binding DB not configured' }, 500);
  }

  if (path === '/db-admin/api/tables' && request.method === 'GET') {
    const tbls = (
      await env.DB.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name ASC"
      ).all()
    ).results || [];

    const tables = await Promise.all(
      tbls.map(async (t) => {
        const row = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM "${t.name.replace(/"/g, '""')}"`).first();
        return { name: t.name, count: Number((row && row.cnt) || 0) };
      })
    );
    return jsonResp({ ok: true, tables });
  }

  if (path === '/db-admin/api/table' && request.method === 'GET') {
    const name = url.searchParams.get('name') || '';
    const valid = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name = ?"
    )
      .bind(name)
      .first();
    if (!valid) return jsonResp({ ok: false, error: 'Table not found' }, 404);

    const safeName = `"${name.replace(/"/g, '""')}"`;
    const page = Math.max(1, Number(url.searchParams.get('page') || 1));
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 50)));
    const offset = (page - 1) * limit;
    const q = (url.searchParams.get('q') || '').trim();

    const cols = ((await env.DB.prepare(`PRAGMA table_info(${safeName})`).all()).results || []).map((c) => ({
      name: c.name,
      type: c.type,
      pk: Boolean(c.pk),
    }));

    let whereSql = '';
    const params = [];
    if (q && cols.length) {
      whereSql = ' WHERE ' + cols.map((c) => `CAST("${c.name.replace(/"/g, '""')}" AS TEXT) LIKE ?`).join(' OR ');
      for (let i = 0; i < cols.length; i++) params.push(`%${q}%`);
    }

    const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM ${safeName}${whereSql}`)
      .bind(...params)
      .first();
    const rows =
      (
        await env.DB.prepare(`SELECT * FROM ${safeName}${whereSql} LIMIT ? OFFSET ?`)
          .bind(...params, limit, offset)
          .all()
      ).results || [];

    return jsonResp({ ok: true, table: name, total: Number((totalRow && totalRow.cnt) || 0), columns: cols, rows });
  }

  if (path === '/db-admin/api/query' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const sql = String(body.sql || '').trim();
    if (!sql) return jsonResp({ ok: false, error: 'SQL query required' }, 400);
    const t0 = Date.now();
    try {
      const res = await env.DB.prepare(sql).all();
      return jsonResp({
        ok: true,
        rows: res.results || [],
        meta: res.meta || {},
        durationMs: Date.now() - t0,
      });
    } catch (e) {
      return jsonResp({ ok: false, error: e && e.message ? e.message : String(e) }, 400);
    }
  }

  return jsonResp({ ok: false, error: 'Not found' }, 404);
}
