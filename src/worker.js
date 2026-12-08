/**
 * Cloudflare Worker backend for APC Academic Management System.
 * Mirrors api/*.php endpoints using Cloudflare D1 (SQLite) and Static Assets.
 */

const SO_LETTERS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'];

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function jsonOk(data = null, status = 200) {
  return jsonResponse({ ok: true, data }, status);
}

function jsonError(message, status = 400) {
  return jsonResponse({ ok: false, error: String(message || 'Unknown error') }, status);
}

class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

async function readJsonBody(request) {
  const raw = await request.text();
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid JSON request body');
    }
    return parsed;
  } catch {
    throw new HttpError('Invalid JSON request body', 400);
  }
}

function n(val) {
  return val === undefined ? null : val;
}

function tryJsonParse(str) {
  if (str === null || str === undefined) return null;
  try {
    return JSON.parse(str);
  } catch {
    return str;
  }
}

function chunkArray(arr, size = 50) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

async function runBatchChunked(db, stmts, size = 50) {
  const results = [];
  for (const chunk of chunkArray(stmts, size)) {
    if (!chunk.length) continue;
    const res = await db.batch(chunk);
    results.push(...res);
  }
  return results;
}

async function queryAll(db, sql, params = []) {
  const stmt = params.length ? db.prepare(sql).bind(...params.map(n)) : db.prepare(sql);
  const res = await stmt.all();
  return res.results || [];
}

async function queryFirst(db, sql, params = []) {
  const stmt = params.length ? db.prepare(sql).bind(...params.map(n)) : db.prepare(sql);
  return await stmt.first();
}

const queryOne = queryFirst;

async function execRun(db, sql, params = []) {
  const stmt = params.length ? db.prepare(sql).bind(...params.map(n)) : db.prepare(sql);
  return await stmt.run();
}

function statusBadgeClass(status) {
  const u = String(status || '').trim().toUpperCase();
  if (u === 'ACTIVE') {
    return 'bg-emerald-950/50 text-emerald-400 border-emerald-800/60';
  }
  if (u.includes('DRAFT')) {
    return 'bg-amber-950/50 text-amber-400 border-amber-800/60';
  }
  return 'bg-slate-800 text-slate-400 border-slate-700';
}

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(String(input));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function makePasswordHash(userId, password) {
  const salt = (await sha256Hex(`apc_ams_salt:${userId}`)).slice(0, 16);
  const digest = await sha256Hex(`${salt}:${password}`);
  return `sha256$${salt}$${digest}`;
}

function timingSafeEqual(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyUserPassword(password, storedHash) {
  const s = String(storedHash || '');
  if (!s.startsWith('sha256$')) return false;
  const rest = s.slice(7);
  const sep = rest.indexOf('$');
  if (sep === -1) return false;
  const salt = rest.slice(0, sep);
  const expected = rest.slice(sep + 1);
  if (!expected) return false;
  const calc = await sha256Hex(`${salt}:${password}`);
  return timingSafeEqual(expected, calc);
}

function formatSanitizedUserRow(r) {
  const fullName = `${String(r.first_name || '')} ${String(r.last_name || '')}`.trim();
  return {
    id: r.id,
    email: r.email,
    firstName: r.first_name,
    lastName: r.last_name,
    fullName,
    avatarInitials: r.avatar_initials,
    roleId: r.role_id,
    roleName: r.role_name,
    clearanceLevel: Number(r.clearance_level),
    accessScope: r.access_scope,
    defaultHome: r.default_home,
    schoolId: r.school_id,
    schoolShortCode: r.school_short_code,
    schoolName: r.school_name,
    programCode: r.program_code,
    programName: r.program_name,
    department: r.department || '',
    isActive: Number(r.is_active) === 1,
    lastLoginAt: r.last_login_at ?? null,
    mustChangePassword: Number(r.must_change_password ?? 0) === 1,
    archivedAt: r.archived_at ?? null,
  };
}

async function computeAuditChainHash(prevHash, ts, userId, action, entity, summary) {
  const hex = await sha256Hex(`${prevHash}|${ts}|${userId}|${action}|${entity}|${summary || ''}`);
  return `0x${hex.slice(0, 16)}`;
}

async function fetchAuditChainTip(db) {
  const row = await queryFirst(db, 'SELECT record_hash FROM audit_logs ORDER BY id DESC LIMIT 1');
  return (row && row.record_hash) ? String(row.record_hash) : 'GENESIS';
}

async function verifyAuditLogChain(db) {
  const rows = await queryAll(
    db,
    'SELECT id, record_hash, prev_record_hash, ts, user_id, action, entity, summary FROM audit_logs ORDER BY id ASC'
  );
  let expectedPrev = 'GENESIS';
  const brokenIds = [];
  for (const r of rows) {
    const storedPrev = String(r.prev_record_hash ?? '');
    const recomputed = await computeAuditChainHash(
      expectedPrev,
      String(r.ts),
      String(r.user_id),
      String(r.action),
      String(r.entity),
      String(r.summary ?? '')
    );
    if (storedPrev !== expectedPrev || !timingSafeEqual(recomputed, String(r.record_hash))) {
      brokenIds.push(Number(r.id));
    }
    expectedPrev = String(r.record_hash);
  }
  return {
    chainValid: brokenIds.length === 0,
    checkedCount: rows.length,
    tipHash: expectedPrev,
    brokenIds,
  };
}

async function createUserSession(db, userId, request) {
  const nowDate = new Date();
  const now = nowDate.toISOString().replace('T', ' ').slice(0, 19);
  const expiresAt = new Date(nowDate.getTime() + 86400 * 1000).toISOString().replace('T', ' ').slice(0, 19);
  const randBytes = crypto.getRandomValues(new Uint8Array(32));
  const rawToken = Array.from(randBytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  const tokenHash = await sha256Hex(rawToken);
  const sidBytes = crypto.getRandomValues(new Uint8Array(8));
  const sessionId = `SES-${Array.from(sidBytes).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  const ip = (request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '').slice(0, 64) || null;
  const ua = (request.headers.get('User-Agent') || '').slice(0, 255) || null;

  await execRun(
    db,
    `INSERT INTO user_sessions (id, user_id, token_hash, ip_address, user_agent, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [sessionId, userId, tokenHash, ip, ua, expiresAt, now]
  );
  await execRun(db, 'UPDATE users SET last_login_at = ? WHERE id = ?', [now, userId]);
  return { sessionId, sessionToken: rawToken, expiresAt, lastLoginAt: now };
}

async function resolveSessionUserId(db, rawToken) {
  const tok = String(rawToken || '').trim();
  if (!tok) return null;
  const tokenHash = await sha256Hex(tok);
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const row = await queryFirst(
    db,
    'SELECT user_id FROM user_sessions WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ? LIMIT 1',
    [tokenHash, now]
  );
  return (row && row.user_id) ? String(row.user_id) : null;
}

async function fetchObeIedAudit(db, programCode = '') {
  try {
    const clean = String(programCode || '').trim();
    const rows = clean
      ? await queryAll(db, 'SELECT * FROM v_obe_ied_audit WHERE LOWER(program_code) = LOWER(?) ORDER BY program_code, issue_type, item_code', [clean])
      : await queryAll(db, 'SELECT * FROM v_obe_ied_audit ORDER BY program_code, issue_type, item_code');
    return rows.map((r) => ({
      issueType: r.issue_type,
      programCode: r.program_code,
      curriculumMapId: r.curriculum_map_id,
      scopeRef: r.scope_ref,
      itemCode: r.item_code,
      itemTitle: r.item_title,
      detail: r.detail,
    }));
  } catch (_) {
    return [];
  }
}

async function fetchFacultyProgramMaps(db) {
  const byUser = {};
  const byFac = {};
  try {
    const rows = await queryAll(
      db,
      `SELECT fpa.faculty_id, fm.user_id, fpa.program_code, fpa.school_id, fpa.is_primary,
              p.name AS program_name, s.short_code AS school_short_code
       FROM faculty_program_assignments fpa
       JOIN faculty_members fm ON fm.id = fpa.faculty_id
       LEFT JOIN programs p ON p.code = fpa.program_code
       LEFT JOIN schools s ON s.id = fpa.school_id
       ORDER BY fpa.is_primary DESC, fpa.school_id ASC, fpa.program_code ASC`
    );
    for (const r of rows) {
      const entry = {
        programCode: r.program_code,
        programName: r.program_name || r.program_code,
        schoolId: r.school_id,
        schoolShortCode: r.school_short_code || r.school_id,
        isPrimary: Number(r.is_primary) === 1,
      };
      if (!byUser[r.user_id]) byUser[r.user_id] = [];
      if (!byFac[r.faculty_id]) byFac[r.faculty_id] = [];
      byUser[r.user_id].push(entry);
      byFac[r.faculty_id].push(entry);
    }
  } catch (_) {}
  return { byUser, byFac };
}

async function resolveActorScope(db, request, body = {}) {
  const sessionToken = String(request.headers.get('X-APC-Session-Token') || '').trim();
  let actorId = '';
  if (sessionToken) {
    const resolvedUid = await resolveSessionUserId(db, sessionToken);
    if (!resolvedUid) {
      throw Object.assign(new Error('Invalid, expired, or revoked session token'), { statusCode: 401 });
    }
    actorId = resolvedUid;
  }
  if (!actorId) {
    actorId = String(request.headers.get('X-APC-User-Id') || '').trim();
  }
  if (!actorId && body && typeof body === 'object') {
    for (const k of ['actorUserId', 'reviewedByUserId', 'submittedByUserId', 'grantedByUserId', 'userId']) {
      if (body[k] && typeof body[k] === 'string') { actorId = body[k].trim(); break; }
    }
  }
  if (!actorId) return null;
  const row = await queryFirst(db, 'SELECT id, role_id, school_id, program_code, is_active FROM users WHERE id = ? LIMIT 1', [actorId]);
  if (!row || Number(row.is_active) !== 1) {
    throw Object.assign(new Error(`Unauthorized or inactive user '${actorId}'`), { statusCode: 401 });
  }
  const roleId = String(row.role_id || '').toLowerCase();
  const schoolId = row.school_id ? String(row.school_id).toLowerCase() : null;
  const progCode = row.program_code ? String(row.program_code) : null;
  let assignedPrograms = [];
  let assignedSchools = [];
  if (roleId === 'faculty') {
    const { byUser } = await fetchFacultyProgramMaps(db);
    for (const e of byUser[row.id] || []) {
      assignedPrograms.push(e.programCode);
      assignedSchools.push(String(e.schoolId || '').toLowerCase());
    }
    try {
      const dRows = await queryAll(
        db,
        `SELECT DISTINCT cd.program_code, p.school_id
         FROM curriculum_delegations cd
         JOIN faculty_members fm ON fm.id = cd.faculty_id
         JOIN programs p ON p.code = cd.program_code
         WHERE fm.user_id = ? AND cd.status = 'Active'`,
        [row.id]
      );
      for (const dr of dRows) {
        assignedPrograms.push(dr.program_code);
        assignedSchools.push(String(dr.school_id || '').toLowerCase());
      }
    } catch (_) {}
    if (progCode) assignedPrograms.push(progCode);
    if (schoolId) assignedSchools.push(schoolId);
    assignedPrograms = Array.from(new Set(assignedPrograms.filter(Boolean)));
    assignedSchools = Array.from(new Set(assignedSchools.filter(Boolean)));
  } else if (roleId === 'pd' && progCode) {
    assignedPrograms = [progCode];
    if (schoolId) assignedSchools = [schoolId];
  } else if (roleId === 'exd' && schoolId) {
    assignedSchools = [schoolId];
  }
  return { id: String(row.id), roleId, schoolId, programCode: progCode, assignedPrograms, assignedSchoolIds: assignedSchools };
}

function assertCanManageSchool(actor, targetSchoolId) {
  if (!actor) return null;
  if (actor.roleId === 'admin' || actor.roleId === 'system') return null;
  if (actor.roleId === 'exd' && actor.schoolId && actor.schoolId.toLowerCase() === String(targetSchoolId || '').toLowerCase()) return null;
  return jsonError(`Forbidden: Role '${actor.roleId}' cannot manage school '${targetSchoolId}'.`, 403);
}

async function assertCanManageProgram(db, actor, targetProgramCode, allowFaculty = false) {
  if (!actor) return null;
  if (actor.roleId === 'admin' || actor.roleId === 'system') return null;
  const pRow = await queryFirst(db, 'SELECT code, school_id FROM programs WHERE LOWER(code) = LOWER(?) LIMIT 1', [targetProgramCode]);
  const canonCode = pRow ? String(pRow.code) : String(targetProgramCode || '');
  const progSchool = pRow ? String(pRow.school_id || '').toLowerCase() : '';
  if (actor.roleId === 'exd') {
    if (progSchool && actor.schoolId && actor.schoolId.toLowerCase() === progSchool) return null;
    return jsonError(`Forbidden: Executive Director can only manage programs under school '${actor.schoolId}'.`, 403);
  }
  if (actor.roleId === 'pd') {
    if (actor.programCode && actor.programCode.toLowerCase() === canonCode.toLowerCase()) return null;
    return jsonError(`Forbidden: Program Director can only manage assigned program '${actor.programCode}'.`, 403);
  }
  if (actor.roleId === 'faculty') {
    if (allowFaculty && actor.assignedPrograms.some((p) => p.toLowerCase() === canonCode.toLowerCase())) return null;
    return jsonError(`Forbidden: Faculty member is not assigned to program '${canonCode}'.`, 403);
  }
  return jsonError(`Forbidden: Role '${actor.roleId}' cannot modify program '${canonCode}'.`, 403);
}

async function assertCanManageEdition(db, actor, editionCode, allowFaculty = false) {
  if (!actor) return null;
  if (actor.roleId === 'admin' || actor.roleId === 'system') return null;
  const ed = await queryFirst(db, 'SELECT program_code FROM curriculum_editions WHERE code = ? LIMIT 1', [editionCode]);
  if (!ed) return jsonError(`Edition '${editionCode}' not found`, 404);
  return assertCanManageProgram(db, actor, String(ed.program_code), allowFaculty);
}

async function fetchSanitizedUsers(db) {
  const { byUser } = await fetchFacultyProgramMaps(db);
  const rows = await queryAll(
    db,
    `SELECT u.id, u.email, u.first_name, u.last_name, u.avatar_initials,
            u.role_id, u.school_id, u.program_code, u.department, u.is_active, u.created_at, u.updated_at,
            r.name AS role_name, r.clearance_level, r.access_scope, r.default_home,
            s.short_code AS school_short_code, s.name AS school_name,
            p.name AS program_name
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN schools s ON s.id = u.school_id
     LEFT JOIN programs p ON p.code = u.program_code
     ORDER BY r.clearance_level DESC, u.id ASC`
  );
  return rows.map((r) => {
    const u = formatSanitizedUserRow(r);
    const fpaList = byUser[r.id] || [];
    u.assignedPrograms = Array.from(new Set([...fpaList.map((x) => x.programCode), r.program_code].filter(Boolean)));
    u.assignedSchoolIds = Array.from(new Set([...fpaList.map((x) => String(x.schoolId || '').toLowerCase()), r.school_id ? String(r.school_id).toLowerCase() : null].filter(Boolean)));
    u.programAssignments = fpaList;
    return u;
  });
}

async function fetchRolesList(db) {
  const rows = await queryAll(db, 'SELECT * FROM roles ORDER BY sort_order ASC, clearance_level DESC');
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    clearanceLevel: Number(r.clearance_level),
    accessScope: r.access_scope,
    defaultHome: r.default_home,
    description: r.description || '',
  }));
}

async function fetchCoursesByEditions(db, editions) {
  const result = {};
  for (const ed of editions) result[ed] = [];
  if (!editions.length) return result;

  const placeholders = editions.map(() => '?').join(',');
  const rows = await queryAll(
    db,
    `SELECT c.*, cat.name AS category_name,
            cb.course_classification AS ched_classification,
            cb.section_group AS ched_section_group
     FROM courses c
     JOIN curriculum_categories cat ON cat.id = c.category_id
     LEFT JOIN ched_benchmarks cb ON cb.id = c.ched_benchmark_id
     WHERE c.edition_code IN (${placeholders})
     ORDER BY c.year ASC, c.term ASC, c.row_num ASC, c.id ASC`,
    editions
  );
  if (!rows.length) return result;

  const reqRows = await queryAll(
    db,
    `SELECT cr.course_id, cr.kind, tc.code AS target_code
     FROM course_requisites cr
     JOIN courses tc ON tc.id = cr.target_course_id
     JOIN courses c ON c.id = cr.course_id
     WHERE c.edition_code IN (${placeholders})
     ORDER BY cr.sort_order ASC, cr.id ASC`,
    editions
  );
  const reqsByCourse = {};
  for (const rr of reqRows) {
    const cid = Number(rr.course_id);
    if (!reqsByCourse[cid]) reqsByCourse[cid] = {};
    if (!reqsByCourse[cid][rr.kind]) reqsByCourse[cid][rr.kind] = [];
    reqsByCourse[cid][rr.kind].push(rr.target_code);
  }

  const soRows = await queryAll(
    db,
    `SELECT csm.course_id, so.item_key, csm.level
     FROM course_so_mappings csm
     JOIN obe_student_outcomes so ON so.id = csm.so_id
     JOIN courses c ON c.id = csm.course_id
     WHERE c.edition_code IN (${placeholders})
     ORDER BY so.sort_order ASC`,
    editions
  );
  const soMapsByCourse = {};
  for (const sr of soRows) {
    const cid = Number(sr.course_id);
    if (!soMapsByCourse[cid]) soMapsByCourse[cid] = {};
    soMapsByCourse[cid][sr.item_key] = sr.level;
  }

  for (const r of rows) {
    const cid = Number(r.id);
    const reqs = reqsByCourse[cid] || {};
    const soMap = soMapsByCourse[cid] || {};
    const sosArr = SO_LETTERS.map((l) => soMap[l] || '-');
    const desc = r.description || '';
    const cat = r.category_name || '';
    if (!result[r.edition_code]) result[r.edition_code] = [];
    result[r.edition_code].push({
      id: cid,
      row: r.row_num !== null && r.row_num !== undefined ? Number(r.row_num) : null,
      year: Number(r.year),
      term: Number(r.term),
      col: r.col_num !== null && r.col_num !== undefined ? Number(r.col_num) : null,
      code: r.code,
      title: r.title,
      description: desc,
      desc,
      units: Number(r.units),
      lec: Number(r.lec),
      lab: Number(r.lab),
      category: cat,
      group: cat,
      categoryId: r.category_id,
      chedBenchmarkId: r.ched_benchmark_id ?? null,
      chedClassification: r.ched_classification ?? null,
      chedSectionGroup: r.ched_section_group ?? null,
      requirementSource: r.requirement_source || (r.ched_benchmark_id ? 'CHED_CORE' : 'APC_ENHANCEMENT'),
      prereqs: reqs.prereq || [],
      coreqs: reqs.coreq || [],
      softPrereqs: reqs.soft_prereq || [],
      soMap,
      sos: sosArr,
    });
  }

  return result;
}

async function resolveObeActiveVersion(db, domain, defaultId) {
  const row = await queryFirst(
    db,
    "SELECT id FROM obe_versions WHERE domain = ? AND UPPER(status) = 'ACTIVE' ORDER BY sort_order DESC LIMIT 1",
    [domain]
  );
  return row && row.id ? String(row.id) : defaultId;
}

async function buildObeVersionsPayload(db) {
  const verRows = await queryAll(db, 'SELECT * FROM obe_versions ORDER BY sort_order ASC');
  const itemsByVer = { ga: {}, peo: {}, so: {} };

  for (const it of await queryAll(db, 'SELECT * FROM obe_graduate_attributes ORDER BY sort_order ASC, item_version_number ASC')) {
    if (!it.version_id) continue;
    const k = String(it.item_key);
    if (!itemsByVer.ga[it.version_id]) itemsByVer.ga[it.version_id] = [];
    itemsByVer.ga[it.version_id].push({
      id: /^\d+$/.test(k) ? Number(k) : k,
      dbId: it.id,
      definitionId: it.ga_definition_id,
      letterCode: it.letter_code,
      code: it.code,
      itemVersionNumber: Number(it.item_version_number ?? 1),
      itemVersionLabel: it.item_version_label || `${it.code} v1`,
      versionYear: it.version_year !== null && it.version_year !== undefined ? Number(it.version_year) : null,
      parentItemId: it.parent_item_id ?? null,
      isLocked: Number(it.is_locked ?? 0) === 1,
      domain: it.domain || '',
      title: it.title,
      desc: it.description || '',
      governingLevel: it.governing_level || 'Institutional',
      coreValueFocus: it.core_value_focus || '',
      status: it.status || 'Active',
    });
  }

  for (const it of await queryAll(db, 'SELECT * FROM obe_peos ORDER BY sort_order ASC, item_version_number ASC')) {
    if (!it.version_id) continue;
    const k = String(it.item_key);
    if (!itemsByVer.peo[it.version_id]) itemsByVer.peo[it.version_id] = [];
    itemsByVer.peo[it.version_id].push({
      id: /^\d+$/.test(k) ? Number(k) : k,
      dbId: it.id,
      definitionId: it.peo_definition_id,
      letterCode: it.letter_code,
      code: it.code,
      itemVersionNumber: Number(it.item_version_number ?? 1),
      itemVersionLabel: it.item_version_label || `${it.code} v1`,
      versionYear: it.version_year !== null && it.version_year !== undefined ? Number(it.version_year) : null,
      parentItemId: it.parent_item_id ?? null,
      isLocked: Number(it.is_locked ?? 0) === 1,
      status: it.status || 'Active',
      domain: it.domain || '',
      title: it.title,
      desc: it.description || '',
    });
  }

  for (const it of await queryAll(db, 'SELECT * FROM obe_student_outcomes ORDER BY sort_order ASC, item_version_number ASC')) {
    if (!it.version_id) continue;
    const k = String(it.item_key);
    if (!itemsByVer.so[it.version_id]) itemsByVer.so[it.version_id] = [];
    itemsByVer.so[it.version_id].push({
      id: /^\d+$/.test(k) ? Number(k) : k,
      dbId: it.id,
      definitionId: it.so_definition_id,
      letterCode: it.letter_code,
      code: it.code,
      itemVersionNumber: Number(it.item_version_number ?? 1),
      itemVersionLabel: it.item_version_label || `${it.code} v1`,
      versionYear: it.version_year !== null && it.version_year !== undefined ? Number(it.version_year) : null,
      parentItemId: it.parent_item_id ?? null,
      isLocked: Number(it.is_locked ?? 0) === 1,
      status: it.status || 'Active',
      domain: it.domain || '',
      title: it.title,
      desc: it.description || '',
      targetHorizon: it.target_horizon || 'By Graduation',
      statutoryBasis: it.statutory_basis || '',
    });
  }

  const mvvStatements = [];
  const mvvByVer = {};
  for (const st of await queryAll(db, 'SELECT * FROM obe_mvv_statements ORDER BY sort_order ASC, id ASC')) {
    const item = {
      id: st.id,
      versionId: st.version_id,
      itemKey: st.item_key,
      code: st.code,
      statementType: st.statement_type,
      title: st.title,
      statementText: st.statement_text,
      status: st.status,
      sortOrder: Number(st.sort_order),
    };
    mvvStatements.push(item);
    if (!mvvByVer[st.version_id]) mvvByVer[st.version_id] = [];
    mvvByVer[st.version_id].push(item);
  }

  const versions = { so: [], peo: [], ga: [], mvv: [] };
  for (const v of verRows) {
    const dom = v.domain;
    const entry = {
      id: v.id,
      programCode: v.program_code ?? null,
      versionYear: v.version_year !== null && v.version_year !== undefined ? Number(v.version_year) : null,
      name: v.name,
      status: v.status,
      isLocked: Number(v.is_locked || 0) === 1,
      lockedAt: v.locked_at ?? null,
      statusClass: statusBadgeClass(v.status),
      effective: v.effective || '',
      notes: v.notes || '',
    };
    if (dom === 'mvv') {
      const stmts = mvvByVer[v.id] || [];
      let vision = '';
      let mission = '';
      let soeGoal = '';
      const coreTitles = [];
      for (const st of stmts) {
        if (st.statementType === 'vision') vision = st.statementText;
        else if (st.statementType === 'mission') mission = st.statementText;
        else if (st.statementType === 'soe_goal') soeGoal = st.statementText;
        else if (st.statementType === 'core_value') coreTitles.push(st.title);
      }
      entry.vision = vision;
      entry.mission = mission;
      entry.values = coreTitles.join(', ');
      entry.soeGoal = soeGoal;
      entry.statements = stmts;
      entry.count = stmts.length;
    } else {
      const items = (itemsByVer[dom] && itemsByVer[dom][v.id]) || [];
      entry.count = items.length;
      if (dom === 'so' && v.standard !== null && v.standard !== undefined) {
        entry.standard = v.standard;
      }
      if (dom === 'ga') entry.parentMvvId = v.parent_version_id;
      if (dom === 'peo') entry.parentGaId = v.parent_version_id;
      if (dom === 'so') entry.parentPeoId = v.parent_version_id;
      entry.items = items;
    }
    if (!versions[dom]) versions[dom] = [];
    versions[dom].push(entry);
  }

  return [versions, itemsByVer, mvvStatements];
}

async function fetchOutcomeItemVersionsPayload(db) {
  const outcomeDefinitions = {
    ga: (await queryAll(db, 'SELECT * FROM ga_definitions ORDER BY sort_order ASC')).map((r) => ({
      id: r.id,
      letterCode: r.letter_code,
      code: r.code,
      governingLevel: r.governing_level,
      sortOrder: Number(r.sort_order),
    })),
    peo: (await queryAll(db, 'SELECT * FROM peo_definitions ORDER BY sort_order ASC')).map((r) => ({
      id: r.id,
      programCode: r.program_code,
      letterCode: r.letter_code,
      code: r.code,
      sortOrder: Number(r.sort_order),
    })),
    so: (await queryAll(db, 'SELECT * FROM so_definitions ORDER BY sort_order ASC')).map((r) => ({
      id: r.id,
      programCode: r.program_code,
      letterCode: r.letter_code,
      code: r.code,
      sortOrder: Number(r.sort_order),
    })),
    clo: (await queryAll(db, 'SELECT * FROM clo_definitions ORDER BY course_id ASC, sort_order ASC')).map((r) => ({
      id: r.id,
      courseId: Number(r.course_id),
      letterCode: r.letter_code,
      code: r.code,
      sortOrder: Number(r.sort_order),
    })),
  };

  const outcomeItemVersions = {};
  for (const r of await queryAll(db, 'SELECT * FROM v_outcome_item_versions ORDER BY domain ASC, definition_id ASC, item_version_number ASC')) {
    if (!outcomeItemVersions[r.definition_id]) outcomeItemVersions[r.definition_id] = [];
    outcomeItemVersions[r.definition_id].push({
      domain: r.domain,
      definitionId: r.definition_id,
      letterCode: r.letter_code,
      code: r.code,
      itemId: r.item_id,
      itemVersionNumber: Number(r.item_version_number),
      itemVersionLabel: r.item_version_label,
      versionId: r.version_id,
      versionYear: r.version_year !== null && r.version_year !== undefined ? Number(r.version_year) : null,
      parentItemId: r.parent_item_id,
      isLocked: Number(r.is_locked ?? 0) === 1,
      status: r.status,
      titleOrStatement: r.title_or_statement,
    });
  }

  const cloVersions = (await queryAll(db, 'SELECT * FROM clo_versions ORDER BY course_id ASC, version_year ASC')).map((r) => ({
    id: r.id,
    courseId: Number(r.course_id),
    versionYear: Number(r.version_year),
    status: r.status,
    isLocked: Number(r.is_locked ?? 0) === 1,
    lockedAt: r.locked_at,
    notes: r.notes || '',
  }));

  const clos = (await queryAll(db, 'SELECT * FROM course_learning_outcomes ORDER BY course_id ASC, sort_order ASC, item_version_number ASC')).map((r) => ({
    id: r.id,
    definitionId: r.clo_definition_id,
    cloVersionId: r.clo_version_id,
    courseId: Number(r.course_id),
    itemKey: r.item_key,
    letterCode: r.letter_code,
    code: r.code,
    itemVersionNumber: Number(r.item_version_number),
    itemVersionLabel: r.item_version_label,
    versionYear: r.version_year !== null && r.version_year !== undefined ? Number(r.version_year) : null,
    parentItemId: r.parent_item_id,
    statement: r.statement,
    cognitiveLevel: r.cognitive_level || '',
    status: r.status,
    isLocked: Number(r.is_locked ?? 0) === 1,
  }));

  const cloSoMappings = (await queryAll(db, 'SELECT * FROM clo_so_mappings')).map((r) => ({
    cloId: r.clo_id,
    soId: r.so_id,
    level: r.level,
    alignmentNotes: r.alignment_notes || '',
  }));

  return { outcomeDefinitions, outcomeItemVersions, cloVersions, clos, cloSoMappings };
}

async function buildPillarsFromMvv(db) {
  const mvvVerId = await resolveObeActiveVersion(db, 'mvv', 'MVV-2025');
  const gaVerId = await resolveObeActiveVersion(db, 'ga', 'GA-2024');

  const stRows = await queryAll(
    db,
    'SELECT * FROM obe_mvv_statements WHERE version_id = ? ORDER BY sort_order ASC, id ASC',
    [mvvVerId]
  );

  let vision = '';
  let mission = '';
  let soeGoal = '';
  const coreLines = [];
  const statements = [];
  for (const st of stRows) {
    statements.push({
      id: st.id,
      itemKey: st.item_key,
      code: st.code,
      statementType: st.statement_type,
      title: st.title,
      statementText: st.statement_text,
      status: st.status,
    });
    if (st.statement_type === 'vision') {
      vision = st.statement_text;
    } else if (st.statement_type === 'mission') {
      mission = st.statement_text;
    } else if (st.statement_type === 'soe_goal') {
      soeGoal = st.statement_text;
    } else if (st.statement_type === 'core_value') {
      coreLines.push(`${st.title}: ${st.statement_text}`);
    }
  }

  const gaRows = await queryAll(
    db,
    'SELECT * FROM obe_graduate_attributes WHERE version_id = ? ORDER BY sort_order ASC',
    [gaVerId]
  );
  const gas = gaRows.map((r) => {
    const k = String(r.item_key);
    return {
      id: /^\d+$/.test(k) ? Number(k) : k,
      dbId: r.id,
      code: r.code,
      category: r.domain || '',
      domain: r.domain || '',
      title: r.title,
      desc: r.description || '',
      governingLevel: r.governing_level || 'Institutional',
      coreValueFocus: r.core_value_focus || '',
      status: r.status || 'Active',
    };
  });

  return {
    mvvVersionId: mvvVerId,
    vision,
    mission,
    soeGoal,
    values: coreLines.join('\n'),
    statements,
    gas,
  };
}

async function fetchCurriculumMaps(db) {
  const rows = await queryAll(db, 'SELECT * FROM v_curriculum_maps_full ORDER BY sort_order ASC, map_year DESC');
  return rows.map((r) => {
    const edCode = String(r.edition_code || '');
    const curricVer = edCode !== '' ? edCode.replace(/^(CPE)(\d{4})$/, '$1 $2') : '';
    return {
      id: r.id,
      name: r.name,
      programCode: r.program_code,
      programName: r.program_name || r.program_code,
      mapYear: Number(r.map_year || 0),
      editionCode: edCode,
      linkedEditionCount: Number(r.linked_edition_count || 0),
      curriculumVersion: curricVer,
      curriculumLabel: `${String(r.program_name || r.program_code || '')} (${String(r.map_year || '')})`.trim(),
      courseCount: Number(r.course_count || 0),
      totalUnits: Number(r.total_units || 0),
      soVersionId: r.so_version_id,
      soVersion: String(r.so_version_id || '').replace(/-/g, ' '),
      soVersionName: r.so_version_name,
      soCount: Number(r.so_count || 0),
      peoVersionId: r.peo_version_id,
      peoVersion: String(r.peo_version_id || '').replace(/-/g, ' '),
      peoVersionName: r.peo_version_name,
      peoCount: Number(r.peo_count || 0),
      gaVersionId: r.ga_version_id,
      gaVersion: String(r.ga_version_id || '').replace(/-/g, ' '),
      gaVersionName: r.ga_version_name,
      gaCount: Number(r.ga_count || 0),
      mvvVersionId: r.mvv_version_id,
      mvvVersion: String(r.mvv_version_id || '').replace(/-/g, ' '),
      mvvVersionName: r.mvv_version_name,
      mapRevision: r.map_revision || '',
      status: r.status,
      isLocked: Number(r.is_locked || 0) === 1,
      lockedAt: r.locked_at ?? null,
      statusClass: statusBadgeClass(r.status),
      createdAt: r.created_at || '',
      program: r.program_code,
      notes: r.notes || '',
      approvedBy: r.approved_by_name || 'Draft in Progress',
      approvedByUserId: r.approved_by_user_id,
    };
  });
}

async function fetchFacultyFull(db) {
  const { byFac } = await fetchFacultyProgramMaps(db);
  const assignByFac = {};
  const assignRows = await queryAll(
    db,
    `SELECT fca.*, c.code AS course_code, c.title AS course_title,
            c.units, c.lec, c.lab, c.year, c.term, c.edition_code,
            au.first_name AS ab_first, au.last_name AS ab_last
     FROM faculty_course_assignments fca
     JOIN courses c ON c.id = fca.course_id
     LEFT JOIN users au ON au.id = fca.assigned_by_user_id
     ORDER BY fca.sort_order ASC, fca.id ASC`
  );
  for (const a of assignRows) {
    const abName = `${String(a.ab_first || '')} ${String(a.ab_last || '')}`.trim();
    if (!assignByFac[a.faculty_id]) assignByFac[a.faculty_id] = [];
    assignByFac[a.faculty_id].push({
      id: Number(a.id),
      courseId: Number(a.course_id),
      courseCode: a.course_code,
      title: a.course_title,
      units: Number(a.units),
      lec: Number(a.lec),
      lab: Number(a.lab),
      year: Number(a.year),
      term: Number(a.term),
      editionCode: a.edition_code,
      delegationStatus: a.delegation_status,
      accessScope: a.access_scope,
      assignedByUserId: a.assigned_by_user_id,
      assignedByName: abName !== '' ? abName : 'Program Director',
      updatedAt: a.updated_at,
    });
  }

  const dirRows = await queryAll(db, 'SELECT * FROM v_faculty_directory ORDER BY id ASC');
  return dirRows.map((r) => {
    const assignments = assignByFac[r.id] || [];
    const codes = Array.from(new Set(assignments.map((a) => a.courseCode)));
    const progAssigns = byFac[r.id] || [];
    const assignedPrograms = Array.from(new Set([...progAssigns.map((x) => x.programCode), r.program_code].filter(Boolean)));
    const assignedSchoolIds = Array.from(new Set([...progAssigns.map((x) => String(x.schoolId || '').toLowerCase()), r.school_id ? String(r.school_id).toLowerCase() : null].filter(Boolean)));
    return {
      id: r.id,
      userId: r.user_id,
      name: r.full_name,
      email: r.email || '',
      avatarInitials: r.avatar_initials || '',
      school: r.school_id || 'soe',
      schoolShortCode: r.school_short_code || 'SoE',
      programCode: r.program_code || 'BSCpE',
      assignedPrograms,
      assignedSchoolIds,
      programAssignments: progAssigns,
      rank: r.rank_title || '',
      cluster: r.cluster || '',
      status: r.status || 'Active',
      courses: codes,
      assignedCourses: codes,
      assignments,
      assignedCourseCount: Number(r.assigned_course_count || 0),
      activeDelegationCount: Number(r.active_delegation_count || 0),
      activeWindowCount: Number(r.active_window_count || 0),
      delegationEndsAt: r.delegation_ends_at ?? null,
    };
  });
}

async function fetchAuditLogsFull(db) {
  const diffsByLog = {};
  for (const d of await queryAll(
    db,
    'SELECT * FROM audit_log_diffs ORDER BY audit_log_id ASC, sort_order ASC, id ASC'
  )) {
    const lid = Number(d.audit_log_id);
    if (!diffsByLog[lid]) diffsByLog[lid] = [];
    diffsByLog[lid].push({
      field: d.field_name,
      old: d.old_value,
      new: d.new_value,
      oldVal: d.old_value,
      newVal: d.new_value,
    });
  }

  const rows = await queryAll(
    db,
    `SELECT al.*, u.first_name, u.last_name, u.role_id,
            r.name AS role_name, st.code AS system_type_code, st.name AS system_type_name
     FROM audit_logs al
     LEFT JOIN users u ON u.id = al.user_id
     LEFT JOIN roles r ON r.id = u.role_id
     LEFT JOIN system_types st ON st.id = al.system_type_id
     ORDER BY al.id ASC`
  );
  return rows.map((r) => {
    const lid = Number(r.id);
    const userName = `${String(r.first_name || '')} ${String(r.last_name || '')}`.trim();
    const diffs = diffsByLog[lid] || [];
    const snapRole = r.user_role_snapshot || r.role_name || 'System';
    return {
      id: lid,
      hash: r.record_hash || '',
      prevHash: r.prev_record_hash || 'GENESIS',
      ts: r.ts,
      role: snapRole,
      userRoleSnapshot: snapRole,
      roleId: r.role_id || 'system',
      schoolId: r.school_id ?? null,
      userId: r.user_id,
      userName: userName !== '' ? userName : snapRole,
      systemTypeId: r.system_type_id || 'sys-cms',
      systemTypeCode: r.system_type_code || 'CMS',
      systemTypeName: r.system_type_name || 'Curriculum Management',
      action: r.action,
      entity: r.entity,
      targetType: r.target_type || 'Curriculum',
      recordId: r.record_id ?? '',
      summary: r.summary || '',
      verificationStatus: r.verification_status || 'Verified',
      diff: diffs.length ? diffs : null,
    };
  });
}

async function fetchObeMappings(db) {
  const soPeoRows = await queryAll(
    db,
    `SELECT m.*, so.version_id AS so_version_id, so.item_key AS so_item_key,
            p.version_id AS peo_version_id, p.item_key AS peo_item_key
     FROM so_peo_mappings m
     JOIN obe_student_outcomes so ON so.id = m.so_id
     JOIN obe_peos p ON p.id = m.peo_id
     ORDER BY m.curriculum_map_id ASC, so.sort_order ASC, p.sort_order ASC`
  );
  const soPeoMappings = soPeoRows.map((r) => {
    const pk = String(r.peo_item_key);
    return {
      curriculumMapId: r.curriculum_map_id,
      soId: r.so_id,
      soVersionId: r.so_version_id,
      soKey: r.so_item_key,
      peoId: r.peo_id,
      peoVersionId: r.peo_version_id,
      peoKey: /^\d+$/.test(pk) ? Number(pk) : pk,
      alignmentNotes: r.alignment_notes || '',
    };
  });

  const peoGaRows = await queryAll(
    db,
    `SELECT m.*, p.version_id AS peo_version_id, p.item_key AS peo_item_key,
            ga.version_id AS ga_version_id, ga.item_key AS ga_item_key
     FROM peo_ga_mappings m
     JOIN obe_peos p ON p.id = m.peo_id
     JOIN obe_graduate_attributes ga ON ga.id = m.ga_id
     ORDER BY m.curriculum_map_id ASC, p.sort_order ASC, ga.sort_order ASC`
  );
  const peoGaMappings = peoGaRows.map((r) => {
    const pk = String(r.peo_item_key);
    const gk = String(r.ga_item_key);
    return {
      curriculumMapId: r.curriculum_map_id,
      peoId: r.peo_id,
      peoVersionId: r.peo_version_id,
      peoKey: /^\d+$/.test(pk) ? Number(pk) : pk,
      gaId: r.ga_id,
      gaVersionId: r.ga_version_id,
      gaKey: /^\d+$/.test(gk) ? Number(gk) : gk,
      alignmentNotes: r.alignment_notes || '',
    };
  });

  return { soPeoMappings, peoGaMappings };
}

async function fetchPermissionsPayload(db) {
  const permissions = (await queryAll(db, 'SELECT * FROM permissions ORDER BY sort_order ASC, id ASC')).map((r) => ({
    id: r.id,
    code: r.code,
    category: r.category,
    name: r.name,
    description: r.description || '',
    minClearanceLevel: Number(r.min_clearance_level || 0),
  }));
  const rolePermissions = {};
  for (const rp of await queryAll(
    db,
    `SELECT rp.role_id, p.code FROM role_permissions rp
     JOIN permissions p ON p.id = rp.permission_id ORDER BY p.sort_order ASC`
  )) {
    if (!rolePermissions[rp.role_id]) rolePermissions[rp.role_id] = [];
    rolePermissions[rp.role_id].push(rp.code);
  }
  return { permissions, rolePermissions };
}

async function fetchProgramSystemTypes(db) {
  return (await queryAll(
    db,
    `SELECT pst.*, st.code, st.name, st.description, st.route_view
     FROM program_system_types pst
     JOIN system_types st ON st.id = pst.system_type_id
     ORDER BY pst.program_code ASC, st.sort_order ASC`
  )).map((r) => ({
    programCode: r.program_code,
    systemTypeId: r.system_type_id,
    code: r.code,
    name: r.name,
    description: r.description || '',
    routeView: r.route_view,
    isEnabled: Number(r.is_enabled) === 1,
    status: r.status,
  }));
}

async function fetchApprovalRequests(db) {
  return (await queryAll(
    db,
    `SELECT ar.*, su.first_name AS sub_first, su.last_name AS sub_last,
            ru.first_name AS rev_first, ru.last_name AS rev_last
     FROM approval_requests ar
     LEFT JOIN users su ON su.id = ar.submitted_by_user_id
     LEFT JOIN users ru ON ru.id = ar.reviewed_by_user_id
     ORDER BY ar.submitted_at DESC, ar.id DESC`
  )).map((r) => ({
    id: r.id,
    targetType: r.target_type,
    editionCode: r.edition_code,
    curriculumMapId: r.curriculum_map_id,
    schoolId: r.school_id,
    submittedByUserId: r.submitted_by_user_id,
    submittedByName: `${String(r.sub_first || '')} ${String(r.sub_last || '')}`.trim(),
    submittedAt: r.submitted_at,
    status: r.status,
    reviewedByUserId: r.reviewed_by_user_id,
    reviewedByName: `${String(r.rev_first || '')} ${String(r.rev_last || '')}`.trim(),
    reviewedAt: r.reviewed_at,
    submissionNotes: r.submission_notes || '',
    reviewRemarks: r.review_remarks || '',
  }));
}

async function fetchCurriculumDelegations(db) {
  return (await queryAll(
    db,
    `SELECT cd.*, fm.user_id AS faculty_user_id, u.first_name AS fac_first, u.last_name AS fac_last
     FROM curriculum_delegations cd
     JOIN faculty_members fm ON fm.id = cd.faculty_id
     JOIN users u ON u.id = fm.user_id
     ORDER BY cd.created_at DESC, cd.id DESC`
  )).map((r) => ({
    id: r.id,
    editionCode: r.edition_code,
    programCode: r.program_code,
    facultyId: r.faculty_id,
    facultyUserId: r.faculty_user_id,
    facultyName: `${String(r.fac_first || '')} ${String(r.fac_last || '')}`.trim(),
    grantedByUserId: r.granted_by_user_id,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    canSubmitApproval: false,
    status: r.status,
    notes: r.notes || '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

async function fetchChedCmoRegistry(db) {
  return (await queryAll(db, 'SELECT * FROM v_ched_cmo_status ORDER BY program_code ASC, effective_year DESC, id ASC')).map((r) => ({
    id: r.id,
    cmoReference: r.cmo_reference,
    programCode: r.program_code,
    programName: r.program_name || r.program_code,
    title: r.title,
    effectiveYear: Number(r.effective_year),
    sourceUrl: r.source_url || '',
    importSource: r.import_source,
    status: r.status,
    supersedesCmoId: r.supersedes_cmo_id ?? null,
    totalMinUnits: Number(r.total_min_units || 0),
    sourceChecksum: r.source_checksum ?? null,
    autoSyncEnabled: Number(r.auto_sync_enabled ?? 1) === 1,
    lastCheckedAt: r.last_checked_at ?? null,
    importedAt: r.imported_at,
    benchmarkCount: Number(r.benchmark_count || 0),
    pendingStagingCount: Number(r.pending_staging_count || 0),
  }));
}

async function fetchChedImportStaging(db, programCode = '') {
  const rows = programCode
    ? await queryAll(db, 'SELECT * FROM ched_import_staging WHERE program_code = ? ORDER BY created_at DESC, id DESC', [programCode])
    : await queryAll(db, 'SELECT * FROM ched_import_staging ORDER BY created_at DESC, id DESC LIMIT 100');
  return rows.map((r) => {
    const parsed = tryJsonParse(r.parsed_benchmarks_json);
    const diff = r.diff_summary_json ? tryJsonParse(r.diff_summary_json) : null;
    return {
      id: Number(r.id),
      programCode: r.program_code,
      targetCmoId: r.target_cmo_id ?? null,
      cmoReference: r.cmo_reference,
      title: r.title,
      effectiveYear: Number(r.effective_year),
      sourceType: r.source_type,
      sourceUrl: r.source_url || '',
      sourceFilename: r.source_filename || '',
      sourceChecksum: r.source_checksum || '',
      parsedBenchmarks: Array.isArray(parsed) ? parsed : [],
      benchmarkCount: Array.isArray(parsed) ? parsed.length : 0,
      diffSummary: diff && typeof diff === 'object' ? diff : null,
      parseStatus: r.parse_status,
      importedByUserId: r.imported_by_user_id ?? null,
      createdAt: r.created_at,
      publishedAt: r.published_at ?? null,
    };
  });
}

async function assertEditionUnlocked(db, editionCode) {
  const row = await queryFirst(db, 'SELECT is_locked, status FROM curriculum_editions WHERE code = ? LIMIT 1', [editionCode]);
  if (row && Number(row.is_locked) === 1) {
    throw new HttpError(`Curriculum edition '${editionCode}' is locked (${row.status}) and immutable.`, 409);
  }
}

async function assertObeVersionUnlocked(db, versionId) {
  const row = await queryFirst(db, 'SELECT is_locked, status FROM obe_versions WHERE id = ? LIMIT 1', [versionId]);
  if (row && Number(row.is_locked) === 1) {
    throw new HttpError(`OBE version '${versionId}' is locked (${row.status}) and immutable.`, 409);
  }
}

async function assertCurriculumMapUnlocked(db, mapId) {
  const row = await queryFirst(db, 'SELECT is_locked, status FROM curriculum_maps WHERE id = ? LIMIT 1', [mapId]);
  if (row && Number(row.is_locked) === 1) {
    throw new HttpError(`Curriculum Map '${mapId}' is locked (${row.status}) and immutable.`, 409);
  }
}

function formatBenchmarkRow(r) {
  return {
    id: r.id,
    cmoReference: r.cmo_reference,
    programCode: r.program_code,
    categoryId: r.category_id,
    sectionGroup: r.section_group,
    courseClassification: r.course_classification,
    courseTitle: r.course_title,
    minLecHours: Number(r.min_lec_hours),
    minLabHours: Number(r.min_lab_hours),
    minCreditUnits: Number(r.min_credit_units),
    notes: r.notes || '',
    sortOrder: Number(r.sort_order),
  };
}

async function handleBootstrap(db) {
  const roles = await fetchRolesList(db);
  const users = await fetchSanitizedUsers(db);

  const systemTypes = (await queryAll(db, 'SELECT * FROM system_types ORDER BY sort_order ASC')).map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description || '',
    routeView: r.route_view,
    tablePrefix: r.table_prefix ?? null,
    baseUrl: r.base_url ?? null,
    launchMode: r.launch_mode || 'internal',
    healthUrl: r.health_url ?? null,
    apiVersion: r.api_version || 'v1',
  }));

  const progs = await queryAll(
    db,
    `SELECT p.*, u.first_name AS pd_first, u.last_name AS pd_last
     FROM programs p
     LEFT JOIN users u ON u.id = p.program_director_user_id
     ORDER BY p.sort_order ASC, p.code ASC`
  );
  const activeProgsBySchool = {};
  const allProgsBySchool = {};
  const programToSchoolMap = {};
  const archivedSoePrograms = [];
  for (const p of progs) {
    const pdName = `${String(p.pd_first || '')} ${String(p.pd_last || '')}`.trim();
    const isProgArch = Number(p.is_archived) === 1;
    const progItem = {
      code: p.code,
      slug: p.slug,
      name: p.name,
      director: pdName,
      programDirectorUserId: p.program_director_user_id,
      color: p.color ?? null,
      secondaryColor: p.secondary_color ?? null,
      tertiaryColor: p.tertiary_color ?? null,
      bannerStyle: p.banner_style ?? null,
      archived: isProgArch,
    };
    if (!allProgsBySchool[p.school_id]) allProgsBySchool[p.school_id] = [];
    allProgsBySchool[p.school_id].push(progItem);
    if (!isProgArch) {
      if (!activeProgsBySchool[p.school_id]) activeProgsBySchool[p.school_id] = [];
      activeProgsBySchool[p.school_id].push(progItem);
    } else if (p.school_id === 'soe') {
      archivedSoePrograms.push(p.code);
    }
  }

  const schoolRows = await queryAll(
    db,
    `SELECT s.*, u.first_name AS exd_first, u.last_name AS exd_last
     FROM schools s
     LEFT JOIN users u ON u.id = s.executive_director_user_id
     ORDER BY s.is_archived ASC, s.sort_order ASC, s.id ASC`
  );
  const activeSchools = [];
  const archivedSchools = [];
  const schoolMetadata = {};
  for (const row of schoolRows) {
    const isArch = Number(row.is_archived) === 1;
    const exdName = `${String(row.exd_first || '')} ${String(row.exd_last || '')}`.trim();
    const progsForSchool = isArch ? (allProgsBySchool[row.id] || []) : (activeProgsBySchool[row.id] || []);
    const item = {
      id: row.id,
      shortCode: row.short_code,
      name: row.name,
      fullName: row.full_name,
      bannerTitle: row.banner_title || 'SCHOOL OF',
      bannerStyle: row.banner_style || 'circuit',
      color: row.color || '#002855',
      secondaryColor: row.secondary_color ?? null,
      tertiaryColor: row.tertiary_color ?? null,
      badgeBorder: row.badge_border || '',
      badgeBg: row.badge_bg || '',
      bannerGrad: row.banner_grad || '',
      director: exdName,
      executiveDirectorUserId: row.executive_director_user_id,
      programs: progsForSchool,
    };
    if (row.banner_image) item.bannerImage = row.banner_image;
    if (row.logo_image) item.logoImage = row.logo_image;
    const schoolFullName = `${String(row.banner_title || 'SCHOOL OF')} ${String(row.name || '')}`.trim();
    const metaObj = {
      id: row.id,
      shortCode: row.short_code,
      name: schoolFullName,
      fullName: row.full_name,
      director: exdName,
      color: row.color || '#002855',
      archived: isArch,
    };
    schoolMetadata[row.id] = metaObj;
    if (row.short_code) schoolMetadata[row.short_code] = metaObj;
    for (const pr of allProgsBySchool[row.id] || []) {
      programToSchoolMap[pr.code] = {
        schoolId: row.id,
        schoolName: schoolFullName,
        schoolShort: row.short_code,
        name: pr.name,
        director: pr.director,
        archived: pr.archived,
      };
    }
    if (isArch) archivedSchools.push(item);
    else activeSchools.push(item);
  }

  const pillars = await buildPillarsFromMvv(db);

  const categories = (await queryAll(db, 'SELECT * FROM curriculum_categories ORDER BY sort_order ASC')).map((r) => ({
    id: r.id,
    name: r.name,
    short: r.short_label || r.name,
    color: r.color || 'slate',
    border: r.border_class || '',
    bg: r.bg_class || '',
    badgeBg: r.badge_bg_class || '',
    dot: r.dot_class || '',
    hex: r.hex_color || '#64748b',
  }));

  const cohorts = (await queryAll(db, 'SELECT * FROM cohorts ORDER BY program_code ASC, sort_order ASC, cohort_num ASC')).map((r) => ({
    id: r.id,
    programCode: r.program_code || 'BSCpE',
    cohort: Number(r.cohort_num),
    label: r.label,
    curriculum: r.edition_code,
    baseAY: Number(r.base_ay),
  }));

  const edSummaryRows = await queryAll(db, 'SELECT * FROM v_curriculum_edition_summary ORDER BY code DESC');
  const edSummaryByCode = {};
  const allEdCodes = [];
  const pastCodeSet = new Set();
  for (const peRow of await queryAll(db, 'SELECT edition_code FROM past_editions ORDER BY sort_order ASC')) {
    pastCodeSet.add(peRow.edition_code);
  }

  const curriculumEditions = edSummaryRows.map((r) => {
    const code = r.code;
    allEdCodes.push(code);
    edSummaryByCode[code] = r;
    return {
      code,
      program_code: r.program_code,
      programCode: r.program_code,
      programName: r.program_name,
      schoolId: r.school_id,
      systemTypeId: r.system_type_id,
      systemTypeCode: r.system_type_code,
      curriculumMapId: r.curriculum_map_id ?? null,
      curriculumMapName: r.curriculum_map_name ?? null,
      mapRevision: r.map_revision ?? null,
      versionYear: r.version_year !== null && r.version_year !== undefined ? Number(r.version_year) : null,
      title: r.title,
      academic_years: r.academic_years,
      academicYears: r.academic_years,
      revisionDescription: r.revision_description || '',
      status: r.status,
      is_locked: Number(r.is_locked),
      isLocked: Number(r.is_locked) === 1,
      lockedAt: r.locked_at ?? null,
      clonedFromCode: r.cloned_from_code,
      description: r.description || '',
      effectiveDate: r.effective_date || '',
      course_count: Number(r.course_count || 0),
      courseCount: Number(r.course_count || 0),
      total_units: Number(r.total_units || 0),
      totalUnits: Number(r.total_units || 0),
      totalLec: Number(r.total_lec || 0),
      totalLab: Number(r.total_lab || 0),
      yearCount: Number(r.year_count || 4),
      termCount: Number(r.term_count || 12),
    };
  });

  const allCourses = await fetchCoursesByEditions(db, allEdCodes);
  const coursesByEdition = {};
  const pastEditionsData = {};
  for (const code of allEdCodes) {
    if (pastCodeSet.has(code)) {
      pastEditionsData[code] = allCourses[code] || [];
    } else {
      coursesByEdition[code] = allCourses[code] || [];
    }
  }
  const courses2026 = coursesByEdition.CPE2026 || [];
  const courses2021 = pastEditionsData['BSCpE-2021'] || [];

  const termUnitLoads = [];
  const yearUnitsByEdition = {};
  for (const tl of await queryAll(db, 'SELECT * FROM v_term_unit_loads ORDER BY edition_code ASC, year ASC, term ASC')) {
    const ed = tl.edition_code;
    const yr = Number(tl.year);
    const totalU = Number(tl.total_units || 0);
    termUnitLoads.push({
      editionCode: ed,
      year: yr,
      term: Number(tl.term),
      courseCount: Number(tl.course_count || 0),
      totalLec: Number(tl.total_lec || 0),
      totalLab: Number(tl.total_lab || 0),
      totalUnits: totalU,
    });
    if (!yearUnitsByEdition[ed]) yearUnitsByEdition[ed] = {};
    yearUnitsByEdition[ed][yr] = (yearUnitsByEdition[ed][yr] || 0) + totalU;
  }

  const yearsByPast = {};
  for (const yr of await queryAll(db, 'SELECT * FROM past_edition_years ORDER BY edition_code ASC, year_num ASC')) {
    const ed = yr.edition_code;
    const yNum = Number(yr.year_num);
    const yrSum = Number((yearUnitsByEdition[ed] && yearUnitsByEdition[ed][yNum]) || 0);
    if (!yearsByPast[ed]) yearsByPast[ed] = [];
    yearsByPast[ed].push({
      year: yNum,
      ay: yr.ay,
      title: yr.title,
      units: `${yrSum.toFixed(1)}u`,
      totalUnits: yrSum,
      bg: yr.bg_class || '',
      text: yr.text_class || '',
    });
  }

  const pastEditionsMeta = {};
  const peRows = await queryAll(
    db,
    `SELECT pe.*, ce.title AS edition_title, ce.academic_years
     FROM past_editions pe
     JOIN curriculum_editions ce ON ce.code = pe.edition_code
     ORDER BY pe.sort_order ASC`
  );
  for (const pe of peRows) {
    const ed = pe.edition_code;
    const sumRow = edSummaryByCode[ed] || null;
    const totUnits = sumRow ? Number(sumRow.total_units || 0) : 0;
    const totCourses = sumRow ? Number(sumRow.course_count || 0) : 0;
    const totYears = sumRow ? Number(sumRow.year_count || 4) : 4;
    const totTerms = sumRow ? Number(sumRow.term_count || 12) : 12;
    pastEditionsMeta[ed] = {
      id: ed,
      editionTitle: pe.edition_title,
      generation: pe.generation || '',
      academicYears: pe.academic_years || '',
      badge: pe.badge || '',
      badgeColor: pe.badge_color || '',
      bannerBorder: pe.banner_border || '',
      totalYears: totYears,
      totalTerms: totTerms,
      totalUnits: `${totUnits.toFixed(1)} u`,
      totalUnitsNum: totUnits,
      totalCourses: `${totCourses} Subj`,
      totalCoursesNum: totCourses,
      yearHeaders: yearsByPast[ed] || [],
    };
  }

  const [versions, itemsByVer, mvvStatements] = await buildObeVersionsPayload(db);
  const activeGaId = await resolveObeActiveVersion(db, 'ga', 'GA-2024');
  const activePeoId = await resolveObeActiveVersion(db, 'peo', 'PEO-2026');
  const activeSoId = await resolveObeActiveVersion(db, 'so', 'SO-2026');

  const flowGas = (itemsByVer.ga && itemsByVer.ga[activeGaId]) || [];
  const flowPeos = (itemsByVer.peo && itemsByVer.peo[activePeoId]) || [];
  const flowSos = (itemsByVer.so && itemsByVer.so[activeSoId]) || [];

  const { soPeoMappings, peoGaMappings } = await fetchObeMappings(db);

  const chedCmoRegistry = await fetchChedCmoRegistry(db);
  const chedImportStaging = await fetchChedImportStaging(db);
  const chedBenchmarks = [];
  const chedCategoryMinimums = {};
  for (const r of await queryAll(
    db,
    `SELECT cb.* FROM ched_benchmarks cb
     LEFT JOIN ched_cmo_registry r ON r.id = cb.cmo_registry_id
     WHERE r.status = 'Active' OR r.id IS NULL
     ORDER BY cb.sort_order ASC, cb.id ASC`
  )) {
    const pCode = r.program_code;
    const catId = r.category_id;
    const minU = Number(r.min_credit_units || 0);
    if (!chedCategoryMinimums[pCode]) chedCategoryMinimums[pCode] = {};
    chedCategoryMinimums[pCode][catId] = (chedCategoryMinimums[pCode][catId] || 0) + minU;
    const bm = formatBenchmarkRow(r);
    bm.cmoRegistryId = r.cmo_registry_id ?? null;
    chedBenchmarks.push(bm);
  }

  const registrarDocsMeta = (
    await queryAll(
      db,
      'SELECT sheet_index, edition_code, doc_type, title, ched_validation_status, is_custom_edited, updated_at FROM registrar_documents ORDER BY edition_code ASC, sheet_index ASC'
    )
  ).map((r) => ({
    sheetIndex: Number(r.sheet_index),
    editionCode: r.edition_code,
    docType: r.doc_type,
    title: r.title,
    chedValidationStatus: r.ched_validation_status || 'Pending',
    isCustomEdited: Number(r.is_custom_edited || 0) === 1,
    updatedAt: r.updated_at,
  }));

  const curriculumMaps = await fetchCurriculumMaps(db);
  const faculty = await fetchFacultyFull(db);
  const auditLogs = await fetchAuditLogsFull(db);
  const { permissions, rolePermissions } = await fetchPermissionsPayload(db);
  const programSystemTypes = await fetchProgramSystemTypes(db);
  const approvalRequests = await fetchApprovalRequests(db);
  const curriculumDelegations = await fetchCurriculumDelegations(db);
  const { outcomeDefinitions, outcomeItemVersions, cloVersions, clos, cloSoMappings } = await fetchOutcomeItemVersionsPayload(db);

  const settings = {};
  for (const r of await queryAll(db, 'SELECT setting_key, setting_value FROM app_settings')) {
    settings[r.setting_key] = tryJsonParse(r.setting_value);
  }
  settings.school_metadata = schoolMetadata;
  settings.program_to_school_map = programToSchoolMap;
  settings.archived_soe_programs = archivedSoePrograms;

  return jsonOk({
    roles,
    permissions,
    rolePermissions,
    users,
    systemTypes,
    programSystemTypes,
    schools: activeSchools,
    archivedSchools,
    pillars,
    categories,
    cohorts,
    courses2026,
    coursesByEdition,
    pastCourses2021: courses2021,
    pastEditionsData,
    curriculumEditions,
    pastEditionsMeta,
    chedCmoRegistry,
    chedImportStaging,
    chedBenchmarks,
    chedCategoryMinimums,
    termUnitLoads,
    registrarDocsMeta,
    flowGas,
    flowPeos,
    flowSos,
    mvvStatements,
    soPeoMappings,
    peoGaMappings,
    versions,
    obeItemsByVersion: itemsByVer,
    outcomeDefinitions,
    outcomeItemVersions,
    cloVersions,
    clos,
    cloSoMappings,
    curriculumMaps,
    faculty,
    curriculumDelegations,
    approvalRequests,
    auditLogs,
    settings,
  });
}

async function handleAuth(db, request) {
  const method = request.method;
  if (method === 'GET') {
    const roles = await fetchRolesList(db);
    const users = await fetchSanitizedUsers(db);
    const { permissions, rolePermissions } = await fetchPermissionsPayload(db);
    return jsonOk({ users, roles, permissions, rolePermissions });
  }

  if (method === 'POST') {
    const body = await readJsonBody(request);
    const action = String(body.action ?? 'login').trim().toLowerCase();

    if (action === 'logout') {
      const rawToken = String(body.sessionToken ?? request.headers.get('X-APC-Session-Token') ?? '').trim();
      if (!rawToken) return jsonOk({ loggedOut: true, revoked: false });
      const tokenHash = await sha256Hex(rawToken);
      const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
      const res = await execRun(db, 'UPDATE user_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL', [now, tokenHash]);
      return jsonOk({ loggedOut: true, revoked: Number((res && res.meta && res.meta.changes) || 0) > 0 });
    }

    let userId = String(body.userId ?? '').trim();
    const email = String(body.email ?? '').trim();
    const password = String(body.password ?? '');

    if (action === 'verify_session') {
      const rawToken = String(body.sessionToken ?? request.headers.get('X-APC-Session-Token') ?? '').trim();
      const resolvedUid = await resolveSessionUserId(db, rawToken);
      if (!resolvedUid) {
        return jsonError('Invalid, expired, or revoked session token', 401);
      }
      userId = resolvedUid;
    } else if (!userId && !email) {
      return jsonError('email or userId is required', 400);
    }

    const sql = `SELECT u.*, r.name AS role_name, r.clearance_level, r.access_scope, r.default_home,
                        s.short_code AS school_short_code, s.name AS school_name, p.name AS program_name
                 FROM users u
                 JOIN roles r ON r.id = u.role_id
                 LEFT JOIN schools s ON s.id = u.school_id
                 LEFT JOIN programs p ON p.code = u.program_code
                 WHERE ${userId !== '' ? 'u.id = ?' : 'LOWER(u.email) = LOWER(?)'} LIMIT 1`;
    const row = await queryFirst(db, sql, [userId !== '' ? userId : email]);

    if (!row || Number(row.is_active) !== 1) {
      return jsonError('Invalid credentials or inactive account', 401);
    }

    if (action !== 'switch' && action !== 'verify_session') {
      if (!password || !(await verifyUserPassword(password, row.password_hash))) {
        return jsonError('Invalid email or password', 401);
      }
    }

    let sessionInfo = null;
    if (action !== 'verify_session') {
      sessionInfo = await createUserSession(db, String(row.id), request);
      row.last_login_at = sessionInfo.lastLoginAt;
    }

    const user = formatSanitizedUserRow(row);
    user.permissions = (await queryAll(
      db,
      'SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = ? ORDER BY p.sort_order ASC',
      [row.role_id]
    )).map((r) => r.code);
    user.activeDelegations = await queryAll(
      db,
      `SELECT cd.* FROM curriculum_delegations cd
       JOIN faculty_members fm ON fm.id = cd.faculty_id
       WHERE fm.user_id = ? AND cd.status = 'Active'`,
      [row.id]
    );
    const { byUser } = await fetchFacultyProgramMaps(db);
    const fpaList = byUser[row.id] || [];
    user.assignedPrograms = Array.from(new Set([...fpaList.map((x) => x.programCode), row.program_code].filter(Boolean)));
    user.assignedSchoolIds = Array.from(new Set([...fpaList.map((x) => String(x.schoolId || '').toLowerCase()), row.school_id ? String(row.school_id).toLowerCase() : null].filter(Boolean)));
    user.programAssignments = fpaList;
    user.isActive = true;
    const payload = {
      authenticated: true,
      mode: action === 'verify_session' ? 'session' : (action === 'switch' ? 'switch' : 'password'),
      user,
    };
    if (sessionInfo) {
      payload.sessionId = sessionInfo.sessionId;
      payload.sessionToken = sessionInfo.sessionToken;
      payload.sessionExpiresAt = sessionInfo.expiresAt;
    }
    return jsonOk(payload);
  }

  return jsonError('Method not allowed', 405);
}

function chedNormalizeCatId(classification, explicitCatId = '') {
  const valid = ['cat-core', 'cat-eng', 'cat-gened', 'cat-allied', 'cat-elec', 'cat-inst'];
  if (explicitCatId && valid.includes(explicitCatId)) return explicitCatId;
  const lower = String(classification || '').toLowerCase();
  if (/\b(general education|gen\.?\s*ed|ge\s+core|ge\s+elective)\b/.test(lower)) return 'cat-gened';
  if (/\b(pe|p\.e\.|physical education|nstp|mandated|institutional|pathfit)\b/.test(lower)) return 'cat-inst';
  if (/\b(math|mathematics|natural|physical science|basic engineering|common computing)\b/.test(lower)) return 'cat-eng';
  if (/\b(allied|common business|business core|foundation|graphics & history)\b/.test(lower)) return 'cat-allied';
  if (/\b(elective|specialization|track|cognate)\b/.test(lower)) return 'cat-elec';
  return 'cat-core';
}

function chedDetectProgramCode(text) {
  const map = [
    ['computer engineering', 'BSCpE'], ['bscpe', 'BSCpE'],
    ['civil engineering', 'BSCE'], ['bsce', 'BSCE'],
    ['electronics engineering', 'BSECE'], ['bsece', 'BSECE'],
    ['computer science', 'BSCS'], ['bscs', 'BSCS'],
    ['information technology', 'BSIT'], ['bsit', 'BSIT'],
    ['associate in computer technology', 'ACT'],
    ['management accounting', 'BSMA'], ['bsma', 'BSMA'],
    ['accountancy', 'BSA'],
    ['financial management', 'BSFM'], ['finance management', 'BSFM'],
    ['business administration', 'BSBA'], ['bsba', 'BSBA'],
    ['tourism management', 'BSTM'], ['bstm', 'BSTM'],
    ['multimedia arts', 'BMMA'], ['bmma', 'BMMA'],
    ['psychology', 'BAPsych'], ['bapsych', 'BAPsych'],
    ['architecture', 'BSArch'], ['bsarch', 'BSArch'],
  ];
  const lower = String(text || '').toLowerCase();
  for (const [needle, code] of map) {
    if (lower.includes(needle)) return code;
  }
  return null;
}

function chedExtractCmoMetadata(text) {
  const detectedProg = chedDetectProgramCode(text);
  let grandTotal = null, fallbackTotal = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const gm = line.match(/^(?:grand\s+total|total\s+minimum\s+(?:credit\s+)?units?|total\s+number\s+of\s+units?|minimum\s+total\s+units?)\b[^0-9]{0,35}(\d+(?:\.\d+)?)\s*(?:units?|u\.?)?$/i);
    if (gm) { const v = Number(gm[1]); if (v >= 50 && v <= 260) grandTotal = v; continue; }
    const gm2 = line.match(/^(?:grand\s+total|total\s+units?|total)\b.*?\s(\d+(?:\.\d+)?)\s*(?:units?)?$/i);
    if (gm2) { const v = Number(gm2[1]); if (v >= 50 && v <= 260) { if (/grand/i.test(line)) grandTotal = v; else if (fallbackTotal === null || v > fallbackTotal) fallbackTotal = v; } }
  }
  const meta = { cmoReference: null, effectiveYear: null, title: null, programCode: detectedProg, detectedProgramCode: detectedProg, statedGrandTotal: grandTotal !== null ? grandTotal : fallbackTotal, studentOutcomes: [] };
  const cmoM = text.match(/(?:CHED\s+Memorandum\s+Order|CMO)\s*(?:No\.?|#)?\s*(\d{1,3})\s*,?\s*(?:Series\s+of|s\.?)\s*(\d{4})/i);
  if (cmoM) {
    meta.cmoReference = `CHED CMO No. ${cmoM[1]}, s. ${cmoM[2]}`;
    meta.effectiveYear = Number(cmoM[2]);
  }
  const titleM = text.match(/(Policies,\s*Standards\s+and\s+Guidelines\s*\(?PSG\)?\s*for[^\r\n]{8,220})/i);
  if (titleM) {
    meta.title = titleM[1].replace(/\s+/g, ' ').trim();
  }
  const soRegex = /^\s*([a-m])[\.\)]\s+((?:Apply|Design|Function|Identify|Understand|Communicate|Recognize|Engage|Use|Analyze|Create|Demonstrate|Exhibit|Work|Evaluate|Formulate|Conduct|Solve)[^\r\n]{12,260})/gim;
  let m;
  const seenSo = new Set();
  while ((m = soRegex.exec(text)) !== null) {
    const code = m[1].toLowerCase();
    if (!seenSo.has(code)) {
      seenSo.add(code);
      const desc = m[2].replace(/\s+/g, ' ').trim();
      meta.studentOutcomes.push({ letterCode: code, code: `SO-${code}`, description: desc, statement: desc });
    }
  }
  return meta;
}

function chedParseCsvLine(line, delim) {
  const cols = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

function chedFinalizeValidation(items, errors, warnings, meta, format, totalLines) {
  const deduped = [];
  const seen = new Map();
  let totalUnits = 0;
  for (const it of items) {
    const key = `${String(it.courseClassification || '').trim().toLowerCase()}|${String(it.courseTitle || '').trim().toLowerCase()}`;
    if (seen.has(key)) {
      warnings.push({ line: it.line || null, code: 'DUPLICATE_ROW', message: `Duplicate entry '${it.courseTitle}' under '${it.courseClassification}' (first seen on line ${seen.get(key)}; kept first occurrence).` });
      continue;
    }
    seen.set(key, it.line || 0);
    const lec = Number(it.minLecHours || 0);
    const lab = Number(it.minLabHours || 0);
    const units = Number(it.minCreditUnits || 0);
    totalUnits += units;
    if ((lec > 0 || lab > 0) && units <= 12) {
      const exp3 = Math.round((lec + lab / 3) * 100) / 100;
      const exp1 = Math.round((lec + lab) * 100) / 100;
      if (Math.abs(exp3 - units) > 0.51 && Math.abs(exp1 - units) > 0.51) {
        warnings.push({ line: it.line || null, code: 'UNIT_FORMULA_MISMATCH', message: `'${it.courseTitle}': Lec (${lec}) + Lab/3 (${(lab / 3).toFixed(2)}) = ${exp3}u, listed as ${units}u — verify against CMO.` });
      }
    }
    const clean = { ...it, sortOrder: deduped.length + 1 };
    delete clean.line;
    deduped.push(clean);
  }
  const roundedTot = Math.round(totalUnits * 100) / 100;
  const statedTotal = meta && meta.statedGrandTotal != null ? Number(meta.statedGrandTotal) : null;
  let totalCheck = null;
  if (statedTotal !== null && deduped.length) {
    const delta = Math.round((roundedTot - statedTotal) * 100) / 100;
    const exactMatch = Math.abs(delta) <= 0.5;
    totalCheck = { statedTotal, parsedTotal: roundedTot, delta, exactMatch };
    if (!exactMatch) {
      warnings.push({ line: 0, code: 'TOTAL_MISMATCH', message: `Parsed total (${roundedTot}u) differs from CHED printed Grand Total (${statedTotal}u) by ${delta > 0 ? '+' : ''}${delta}u. Check for missing rows or subtotals.` });
    }
  } else if (deduped.length && (totalUnits < 70 || totalUnits > 235)) {
    warnings.push({ line: 0, code: 'IMPLAUSIBLE_TOTAL', message: `Parsed total is ${totalUnits.toFixed(1)} units across ${deduped.length} row(s). Standard CHED undergraduate degrees typically range from 75 to 230 units.` });
  }
  return {
    ok: deduped.length > 0,
    format,
    metadata: meta,
    items: deduped,
    count: deduped.length,
    studentOutcomes: meta.studentOutcomes || [],
    errors,
    warnings,
    totalCheck,
    stats: {
      totalLines,
      linesScanned: totalLines,
      parsedCount: deduped.length,
      totalUnits: roundedTot,
      totalMinUnits: roundedTot,
      statedGrandTotal: statedTotal,
      errorCount: errors.length,
      warningCount: warnings.length,
    },
  };
}

function chedParseAndValidate(rawText, programCode = 'BSCpE', formatHint = 'auto') {
  const trimmed = String(rawText || '').trim();
  const meta = chedExtractCmoMetadata(trimmed);
  const resolvedProg = programCode || meta.detectedProgramCode || 'BSCpE';
  const errors = [];
  const warnings = [];
  const items = [];

  if (!trimmed) {
    errors.push({ line: 1, code: 'EMPTY_INPUT', message: 'Input is empty. Upload a CHED CMO PDF, paste Article V curriculum tables, or upload CSV/Excel.', raw: '' });
    return chedFinalizeValidation(items, errors, warnings, meta, 'empty', 0);
  }

  // 1. JSON format
  if (formatHint === 'json' || trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const dec = JSON.parse(trimmed);
      const arr = Array.isArray(dec.benchmarks) ? dec.benchmarks : Array.isArray(dec.items) ? dec.items : Array.isArray(dec) ? dec : null;
      if (!arr) {
        errors.push({ line: 1, code: 'JSON_SCHEMA_MISMATCH', message: 'JSON must be an array or an object containing a "benchmarks" or "items" array.', raw: '' });
        return chedFinalizeValidation(items, errors, warnings, meta, 'json', 1);
      }
      if (!meta.cmoReference && dec.cmoReference) meta.cmoReference = String(dec.cmoReference);
      if (!meta.effectiveYear && dec.effectiveYear) meta.effectiveYear = Number(dec.effectiveYear);
      if (!meta.title && dec.title) meta.title = String(dec.title);
      arr.forEach((it, idx) => {
        const ln = idx + 1;
        const title = String((it && (it.courseTitle || it.title)) || '').trim();
        const units = Number((it && (it.minCreditUnits ?? it.units)) ?? NaN);
        if (!title) { errors.push({ line: ln, code: 'MISSING_TITLE', message: `JSON item #${ln} is missing courseTitle/title.`, raw: JSON.stringify(it) }); return; }
        if (Number.isNaN(units) || units <= 0) { errors.push({ line: ln, code: 'INVALID_UNITS', message: `JSON item #${ln} ('${title}') has invalid units.`, raw: JSON.stringify(it) }); return; }
        const cls = String(it.courseClassification || it.classification || 'Professional Core').trim();
        const catId = chedNormalizeCatId(cls, String(it.categoryId || ''));
        items.push({
          line: ln,
          courseTitle: title,
          courseClassification: cls,
          categoryId: catId,
          sectionGroup: ['Technical', 'Non-Technical'].includes(it.sectionGroup) ? it.sectionGroup : ['cat-gened', 'cat-inst'].includes(catId) ? 'Non-Technical' : 'Technical',
          minLecHours: Number(it.minLecHours ?? it.lec ?? units),
          minLabHours: Number(it.minLabHours ?? it.lab ?? 0),
          minCreditUnits: units,
          programCode: resolvedProg,
          notes: String(it.notes || ''),
          sortOrder: items.length + 1,
        });
      });
      return chedFinalizeValidation(items, errors, warnings, meta, 'json', arr.length);
    } catch (e) {
      errors.push({ line: 1, code: 'JSON_SYNTAX_ERROR', message: `Invalid JSON: ${e.message}`, raw: trimmed.slice(0, 120) });
      return chedFinalizeValidation(items, errors, warnings, meta, 'json', 1);
    }
  }

  const lines = trimmed.split(/\r?\n/);
  let tabLines = 0, pipeLines = 0, csvLines = 0;
  for (const l of lines.slice(0, 40)) {
    if (l.includes('\t')) tabLines++;
    if (l.includes('|')) pipeLines++;
    if ((l.match(/,/g) || []).length >= 2) csvLines++;
  }
  let delim = null;
  let fmtName = 'ched_cmo_text';
  if (formatHint === 'csv' || (formatHint === 'auto' && csvLines >= 2 && tabLines === 0 && pipeLines === 0)) { delim = ','; fmtName = 'csv'; }
  else if (formatHint === 'tsv' || (formatHint === 'auto' && tabLines >= 2)) { delim = '\t'; fmtName = 'tsv'; }
  else if (formatHint === 'pipe' || (formatHint === 'auto' && pipeLines >= 2)) { delim = '|'; fmtName = 'pipe'; }

  let currentClassification = 'Professional Core';
  let currentSection = 'Technical';

  // 2. Delimited CSV/TSV/Pipe
  if (delim !== null) {
    lines.forEach((rawLine, idx) => {
      const ln = idx + 1;
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) return;
      const cols = delim === ',' ? chedParseCsvLine(line, ',') : line.split(delim).map((c) => c.trim().replace(/^["']|["']$/g, ''));
      const n = cols.length;
      if (ln <= 3 && /^(course|title|subject|classification|category|section)/i.test(cols[0]) && Number.isNaN(Number(cols[n - 1]))) return;
      if (/^(sub-?total|grand\s+total|total\s+units?)/i.test(cols[0])) return;
      if (n < 2) { errors.push({ line: ln, code: 'TOO_FEW_COLUMNS', message: `Expected at least 3 columns (Title, Classification, Units or Title, Lec, Lab, Units), found ${n}.`, raw: line }); return; }

      let title, classification, lecRaw, labRaw, unitsRaw;
      if (n === 2) {
        if (cols[1] !== '' && !Number.isNaN(Number(cols[1]))) {
          title = cols[0]; classification = cols[0]; lecRaw = cols[1]; labRaw = '0'; unitsRaw = cols[1];
        } else {
          errors.push({ line: ln, code: 'TOO_FEW_COLUMNS', message: 'Expected numeric units or full columns (Title, Classification, Lec, Lab, Units), found 2 non-numeric columns.', raw: line }); return;
        }
      } else if (n === 3) {
        title = cols[0];
        if (Number.isNaN(Number(cols[1])) && cols[2] !== '' && !Number.isNaN(Number(cols[2]))) {
          classification = cols[1] || currentClassification; lecRaw = cols[2]; labRaw = '0'; unitsRaw = cols[2];
        } else if (cols[1] !== '' && !Number.isNaN(Number(cols[1])) && cols[2] !== '' && !Number.isNaN(Number(cols[2]))) {
          classification = currentClassification; lecRaw = cols[1]; labRaw = '0'; unitsRaw = cols[2];
        } else {
          errors.push({ line: ln, code: 'INVALID_UNITS', message: `Invalid credit units '${cols[2]}' for '${title}' (must be numeric > 0).`, raw: line }); return;
        }
      } else {
        title = cols[0];
        classification = n >= 5 ? (cols[1] || currentClassification) : currentClassification;
        lecRaw = cols[n - 3]; labRaw = cols[n - 2]; unitsRaw = cols[n - 1];
      }

      if (!title) { errors.push({ line: ln, code: 'MISSING_TITLE', message: 'Course/requirement title is empty.', raw: line }); return; }
      const units = Number(unitsRaw), lec = Number(lecRaw), lab = Number(labRaw);
      if (unitsRaw === '' || Number.isNaN(units) || units <= 0) { errors.push({ line: ln, code: 'INVALID_UNITS', message: `Invalid credit units '${unitsRaw}' for '${title}' (must be > 0).`, raw: line }); return; }
      if (lecRaw === '' || labRaw === '' || Number.isNaN(lec) || Number.isNaN(lab) || lec < 0 || lab < 0) { errors.push({ line: ln, code: 'INVALID_HOURS', message: `Invalid Lec ('${lecRaw}') or Lab ('${labRaw}') hours for '${title}'.`, raw: line }); return; }

      const catId = chedNormalizeCatId(classification);
      const sec = ['cat-gened', 'cat-inst'].includes(catId) ? 'Non-Technical' : 'Technical';
      currentClassification = classification;
      items.push({ line: ln, courseTitle: title, courseClassification: classification, categoryId: catId, sectionGroup: sec, minLecHours: lec, minLabHours: lab, minCreditUnits: units, programCode: resolvedProg, notes: '', sortOrder: items.length + 1 });
    });
    return chedFinalizeValidation(items, errors, warnings, meta, fmtName, lines.length);
  }

  // 3. Real CHED CMO PDF Text / Article V Table Parser
  lines.forEach((rawLine, idx) => {
    const ln = idx + 1;
    const line = rawLine.replace(/\s{2,}/g, '   ').trim();
    if (!line || line.startsWith('#')) return;

    const sm = line.match(/^(?:I{1,3}|[12])[\.\)]\s*(NON-?\s*TECHNICAL|TECHNICAL)\s+COURSES?/i);
    if (sm) { currentSection = /NON/i.test(sm[1]) ? 'Non-Technical' : 'Technical'; return; }

    const cmLetter = line.match(/^([A-F][\.\)]\s+[A-Za-z][A-Za-z\s\/,&-]{2,65})$/);
    if (cmLetter && !/\d+\s*$/.test(line)) { currentClassification = cmLetter[1].trim(); return; }

    const cmNamed = line.match(/^(General Education(?:\s+Courses)?|Mandated Courses|PE\s*(?:&|and)\s*NSTP|Common\s+(?:Computing|Business)[^0-9]{0,40}|Professional\s+(?:Core|Courses|Electives)[^0-9]{0,30}|Technical\s+Electives|Allied\s+Courses|Basic\s+Engineering[^0-9]{0,30})$/i);
    if (cmNamed) {
      currentClassification = cmNamed[1].trim();
      const catTmp = chedNormalizeCatId(currentClassification);
      currentSection = ['cat-gened', 'cat-inst'].includes(catTmp) ? 'Non-Technical' : 'Technical';
      return;
    }

    if (/^(?:sub-?total|grand\s+total|total\b|page\s+\d+|article\s+[ivx]+|section\s+\d+)/i.test(line)) return;

    const rm4 = line.match(/^([A-Za-z][A-Za-z0-9\s\-\/\(\),&\.\':]{2,140})\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)(?:\s{2,}[A-Za-z][A-Za-z0-9,\s\-\/]{1,40})?$/);
    if (rm4) {
      const title = rm4[1].replace(/^[\s.\-:]+|[\s.\-:]+$/g, '');
      const lec = Number(rm4[2]), lab = Number(rm4[3]), units = Number(rm4[4]);
      if (units <= 0 || units > 120) { errors.push({ line: ln, code: 'INVALID_UNITS', message: `Implausible unit value (${units}) on '${title}'.`, raw: line }); return; }
      const catId = chedNormalizeCatId(`${currentClassification} ${title}`);
      const sec = ['cat-gened', 'cat-inst'].includes(catId) ? 'Non-Technical' : currentSection;
      items.push({ line: ln, courseTitle: title, courseClassification: currentClassification, categoryId: catId, sectionGroup: sec, minLecHours: lec, minLabHours: lab, minCreditUnits: units, programCode: resolvedProg, notes: '', sortOrder: items.length + 1 });
      return;
    }

    const rm2 = line.match(/^((?:[A-F][\.\)]\s*)?[A-Za-z][A-Za-z0-9\s\-\/\(\),&]{3,90}?)(?:\s{2,}|\s*[:\.-]{2,}\s*|\s+)(\d+(?:\.\d+)?)\s*(?:units?|u\.?)?$/i);
    if (rm2) {
      const title = rm2[1].replace(/^[\s.\-:]+|[\s.\-:]+$/g, '');
      const units = Number(rm2[2]);
      if (/^(CMO|Series|No|Page|Section|Article|Figure|Table|Annex|Year)\b/i.test(title) || (units >= 1990 && units <= 2050)) return;
      if (units <= 0 || units > 180) { errors.push({ line: ln, code: 'INVALID_UNITS', message: `Implausible summary unit value (${units}) on '${title}'.`, raw: line }); return; }
      const catId = chedNormalizeCatId(title);
      const sec = ['cat-gened', 'cat-inst'].includes(catId) ? 'Non-Technical' : 'Technical';
      items.push({ line: ln, courseTitle: title, courseClassification: title, categoryId: catId, sectionGroup: sec, minLecHours: units, minLabHours: 0, minCreditUnits: units, programCode: resolvedProg, notes: 'Parsed from CHED summary table', sortOrder: items.length + 1 });
      return;
    }

    if (/\s+\d+\s+[A-Za-z]+\s+\d+$/.test(line)) {
      errors.push({ line: ln, code: 'MALFORMED_TABLE_ROW', message: 'Row appears to be a CHED table entry with non-numeric hours/units.', raw: line });
    }
  });

  if (!items.length && !errors.length) {
    errors.push({ line: 1, code: 'NO_ROWS_DETECTED', message: 'No CHED course rows or summary-of-units lines were detected. Paste Article V curriculum tables, upload a digital CHED PDF, or use CSV/TSV format.', raw: '' });
  }
  return chedFinalizeValidation(items, errors, warnings, meta, fmtName, lines.length);
}

function chedParseItemsFromRaw(rawText, programCode) {
  return chedParseAndValidate(rawText, programCode, 'auto').items;
}

async function chedComputeDiff(db, programCode, newItems, newRef, newYear) {
  const curCmo = await queryFirst(db, "SELECT * FROM ched_cmo_registry WHERE program_code = ? AND status = 'Active' ORDER BY effective_year DESC LIMIT 1", [programCode]);
  let newTotal = 0;
  const newKeys = new Map();
  for (const it of newItems) {
    const u = Number(it.minCreditUnits || 0);
    newTotal += u;
    newKeys.set(`${String(it.courseClassification || '').trim().toLowerCase()}|${String(it.courseTitle || '').trim().toLowerCase()}`, u);
  }
  if (!curCmo) {
    return {
      previousCmoId: null, previousCmoReference: null, previousEffectiveYear: null, previousMinUnits: 0,
      newCmoReference: newRef, newEffectiveYear: newYear, newMinUnits: Math.round(newTotal * 100) / 100,
      unitDelta: Math.round(newTotal * 100) / 100, addedCount: newItems.length, updatedCount: 0, removedCount: 0, isSuperseding: false,
    };
  }
  const oldRows = await queryAll(db, 'SELECT course_classification, course_title, min_credit_units FROM ched_benchmarks WHERE cmo_registry_id = ?', [curCmo.id]);
  let oldTotal = 0;
  const oldKeys = new Map();
  for (const b of oldRows) {
    const u = Number(b.min_credit_units || 0);
    oldTotal += u;
    oldKeys.set(`${String(b.course_classification || '').trim().toLowerCase()}|${String(b.course_title || '').trim().toLowerCase()}`, u);
  }
  let added = 0, updated = 0, removed = 0;
  for (const [k, u] of newKeys.entries()) {
    if (!oldKeys.has(k)) added++;
    else if (Math.abs(oldKeys.get(k) - u) > 0.01) updated++;
  }
  for (const k of oldKeys.keys()) {
    if (!newKeys.has(k)) removed++;
  }
  return {
    previousCmoId: curCmo.id,
    previousCmoReference: curCmo.cmo_reference,
    previousEffectiveYear: Number(curCmo.effective_year),
    previousMinUnits: Math.round(oldTotal * 100) / 100,
    newCmoReference: newRef,
    newEffectiveYear: newYear,
    newMinUnits: Math.round(newTotal * 100) / 100,
    unitDelta: Math.round((newTotal - oldTotal) * 100) / 100,
    addedCount: added, updatedCount: updated, removedCount: removed,
    isSuperseding: String(curCmo.cmo_reference || '').toLowerCase() !== String(newRef || '').toLowerCase(),
  };
}

async function chedPublishCmo(db, opts) {
  const programCode = String(opts.programCode || '').trim();
  const cmoRef = String(opts.cmoReference || '').trim();
  const title = String(opts.title || cmoRef).trim();
  const effectiveYear = Number(opts.effectiveYear || new Date().getFullYear());
  const items = Array.isArray(opts.items) ? opts.items : [];
  const sourceUrl = String(opts.sourceUrl || '');
  const importSource = ['manual', 'ched_catalog', 'pdf_extract', 'api_sync'].includes(String(opts.importSource || 'manual')) ? String(opts.importSource) : 'manual';
  const actorId = String(opts.userId || 'usr-admin').trim();
  const supersedeExisting = opts.supersedeExisting !== false;

  let regId = String(opts.id || `cmo-${`${cmoRef}-${programCode}`.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
  const checksum = String(opts.checksum || (await sha256Hex(JSON.stringify([cmoRef, programCode, effectiveYear, items]))).slice(0, 16));

  const prev = await queryFirst(db, "SELECT id, cmo_reference FROM ched_cmo_registry WHERE program_code = ? AND status = 'Active' ORDER BY effective_year DESC LIMIT 1", [programCode]);
  let supersedesId = null;
  if (prev && String(prev.cmo_reference).toLowerCase() !== cmoRef.toLowerCase() && supersedeExisting) {
    supersedesId = String(prev.id);
    await execRun(db, "UPDATE ched_cmo_registry SET status = 'Superseded' WHERE id = ?", [supersedesId]);
  } else if (prev && String(prev.cmo_reference).toLowerCase() === cmoRef.toLowerCase()) {
    regId = String(prev.id);
  }

  const totalUnits = Math.round(items.reduce((s, it) => s + Number(it.minCreditUnits || 0), 0) * 100) / 100;
  await execRun(
    db,
    `INSERT INTO ched_cmo_registry (id, cmo_reference, program_code, title, effective_year, source_url, import_source, status, imported_by_user_id, imported_at, supersedes_cmo_id, total_min_units, source_checksum, auto_sync_enabled, last_checked_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?, datetime('now'), ?, ?, ?, 1, datetime('now'))
     ON CONFLICT(cmo_reference) DO UPDATE SET
       title = excluded.title, effective_year = excluded.effective_year, source_url = excluded.source_url,
       import_source = excluded.import_source, status = 'Active', imported_by_user_id = excluded.imported_by_user_id,
       imported_at = datetime('now'), supersedes_cmo_id = COALESCE(excluded.supersedes_cmo_id, ched_cmo_registry.supersedes_cmo_id),
       total_min_units = excluded.total_min_units, source_checksum = excluded.source_checksum, last_checked_at = datetime('now')`,
    [regId, cmoRef, programCode, title, effectiveYear, sourceUrl, importSource, actorId, supersedesId, totalUnits, checksum]
  );

  const canonRow = await queryFirst(db, 'SELECT id FROM ched_cmo_registry WHERE cmo_reference = ? LIMIT 1', [cmoRef]);
  const actualId = String((canonRow && canonRow.id) || regId);

  const bmSql = `INSERT INTO ched_benchmarks (id, cmo_registry_id, cmo_reference, program_code, category_id, section_group, course_classification, course_title, min_lec_hours, min_lab_hours, min_credit_units, notes, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(cmo_reference, program_code, course_classification, course_title) DO UPDATE SET
       cmo_registry_id = excluded.cmo_registry_id, category_id = excluded.category_id, section_group = excluded.section_group,
       min_lec_hours = excluded.min_lec_hours, min_lab_hours = excluded.min_lab_hours, min_credit_units = excluded.min_credit_units,
       notes = excluded.notes, sort_order = excluded.sort_order`;
  const stmts = items.map((it, idx) => {
    const catId = chedNormalizeCatId(it.courseClassification, it.categoryId);
    const sec = ['Technical', 'Non-Technical'].includes(it.sectionGroup) ? it.sectionGroup : ['cat-gened', 'cat-inst'].includes(catId) ? 'Non-Technical' : 'Technical';
    return db.prepare(bmSql).bind(
      String(it.id || `${actualId}-${String(idx + 1).padStart(2, '0')}`),
      actualId, cmoRef, programCode, catId, sec,
      String(it.courseClassification || 'Professional Core'),
      String(it.courseTitle || `Item ${idx}`),
      Number(it.minLecHours || 0), Number(it.minLabHours || 0), Number(it.minCreditUnits || 0),
      String(it.notes || ''), Number(it.sortOrder ?? idx + 1)
    );
  });
  if (stmts.length) await runBatchChunked(db, stmts, 50);

  const totRow = await queryFirst(db, 'SELECT COALESCE(SUM(min_credit_units), 0) AS s FROM ched_benchmarks WHERE cmo_registry_id = ?', [actualId]);
  const finalUnits = Number((totRow && totRow.s) || totalUnits);
  await execRun(db, "UPDATE ched_cmo_registry SET total_min_units = ?, last_checked_at = datetime('now') WHERE id = ?", [finalUnits, actualId]);
  return { cmoRegistryId: actualId, cmoReference: cmoRef, programCode, supersededCmoId: supersedesId, totalMinUnits: finalUnits, importedCount: items.length, checksum };
}

async function chedLoadCatalogWorker(env, url, feedUrl = '') {
  if (feedUrl && /^https?:\/\//i.test(feedUrl)) {
    try {
      const r = await fetch(feedUrl, { headers: { Accept: 'application/json', 'User-Agent': 'APC-AMS-CHED-Sync/1.0' } });
      if (r.ok) {
        const j = await r.json();
        if (j && Array.isArray(j.programs)) return { ...j, _source: feedUrl };
      }
    } catch (_) {}
  }
  if (env && env.ASSETS) {
    try {
      const r = await env.ASSETS.fetch(new Request(`${url.origin}/database/ched_catalog.json`));
      if (r.ok) {
        const j = await r.json();
        if (j && Array.isArray(j.programs)) return { ...j, _source: 'database/ched_catalog.json' };
      }
    } catch (_) {}
  }
  return { catalogVersion: '2026.1', programs: [], _source: 'none' };
}

async function chedInflateBytes(bytes) {
  for (const algo of ['deflate', 'deflate-raw']) {
    try {
      const ds = new DecompressionStream(algo);
      const w = ds.writable.getWriter();
      w.write(bytes);
      w.close();
      const out = await new Response(ds.readable).arrayBuffer();
      return new Uint8Array(out);
    } catch (_) {}
  }
  return null;
}

function chedUnescapePdfString(s) {
  return s.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, seq) => {
    if (seq === 'n') return '\n';
    if (seq === 'r') return '\r';
    if (seq === 't') return '\t';
    if (seq === 'b') return '\b';
    if (seq === 'f') return '\f';
    if (seq === '(' || seq === ')' || seq === '\\') return seq;
    if (/^[0-7]{1,3}$/.test(seq)) return String.fromCharCode(parseInt(seq, 8));
    return seq;
  });
}

async function chedExtractTextFromPdfBytes(u8) {
  const decLatin = new TextDecoder('latin1');
  const raw = decLatin.decode(u8);
  if (u8.length < 100 || !raw.startsWith('%PDF-')) {
    return { ok: false, code: 'INVALID_PDF', error: 'File does not start with a valid %PDF- header.', text: '', pageCount: 0 };
  }
  const pageCount = (raw.match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
  const imageCount = (raw.match(/\/Subtype\s*\/Image\b/g) || []).length;
  const chunks = [];
  const streamRe = /<<([\s\S]*?)>>\s*stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m;
  while ((m = streamRe.exec(raw)) !== null) {
    const dict = m[1];
    let streamStr = m[2];
    if (/\/FlateDecode/i.test(dict)) {
      const buf = new Uint8Array(streamStr.length);
      for (let i = 0; i < streamStr.length; i++) buf[i] = streamStr.charCodeAt(i) & 0xff;
      const inf = await chedInflateBytes(buf);
      if (!inf) continue;
      streamStr = decLatin.decode(inf);
    }
    if (!streamStr.includes('BT') || (!streamStr.includes('Tj') && !streamStr.includes('TJ'))) continue;
    const btRe = /BT([\s\S]*?)ET/g;
    let bm;
    while ((bm = btRe.exec(streamStr)) !== null) {
      let lineText = '';
      let prevTmY = null;
      const opRe = /\((?:\\.|[^\\)])*\)\s*Tj|\[([\s\S]*?)\]\s*TJ|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+T[dD]|T\*|(?:(?:-?\d+(?:\.\d+)?)\s+){4}(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Tm/g;
      let om;
      while ((om = opRe.exec(bm[1])) !== null) {
        const tok = om[0];
        if (tok.endsWith('Tj')) {
          const inner = tok.slice(1, tok.lastIndexOf(')'));
          lineText += chedUnescapePdfString(inner);
        } else if (tok.endsWith('TJ')) {
          const partRe = /\((?:\\.|[^\\)])*\)|(-?\d+(?:\.\d+)?)/g;
          let pm;
          while ((pm = partRe.exec(om[1])) !== null) {
            if (pm[0].startsWith('(')) lineText += chedUnescapePdfString(pm[0].slice(1, -1));
            else if (Number(pm[0]) < -140) lineText += '   ';
            else if (Number(pm[0]) < -45) lineText += ' ';
          }
        } else if (tok === 'T*') {
          lineText += '\n';
        } else if (tok.endsWith('Td') || tok.endsWith('TD')) {
          const dx = Number(om[2] || 0), dy = Number(om[3] || 0);
          if (Math.abs(dy) > 1.5) lineText += '\n';
          else if (dx > 14 && lineText && !lineText.endsWith('\n')) lineText += '   ';
        } else if (tok.endsWith('Tm')) {
          const y = Number(om[5] || 0);
          if (prevTmY !== null && Math.abs(y - prevTmY) > 2.5) lineText += '\n';
          else if (prevTmY !== null && lineText && !lineText.endsWith('\n')) lineText += '   ';
          prevTmY = y;
        }
      }
      const clean = lineText.replace(/[^\x20-\x7E\r\n]/g, ' ').trim();
      if (clean) chunks.push(clean);
    }
  }
  const fullText = chunks.join('\n').trim();
  const alphaLen = (fullText.match(/[A-Za-z0-9]/g) || []).length;
  if (alphaLen < 40) {
    const reason = imageCount > 0
      ? `This PDF appears to be a scanned image-only CHED document (${imageCount} image object(s), ${pageCount} page(s)) with no selectable text layer. Run OCR or paste the Article V table rows manually.`
      : 'No selectable text could be extracted from this PDF (it may use unsupported compressed object streams or font encodings). Upload via the browser PDF extractor or paste the Article V table.';
    return { ok: false, code: 'SCANNED_OR_ENCODED_PDF', error: reason, text: fullText, pageCount };
  }
  return { ok: true, code: null, error: null, text: fullText, pageCount };
}

async function handleBenchmarks(db, request, url, env = null) {
  if (request.method === 'POST' || request.method === 'PUT') {
    const body = await readJsonBody(request);
    const action = String(body.action || 'import_cmo').trim().toLowerCase();

    if (action === 'parse_cmo_text') {
      const report = chedParseAndValidate(body.rawText, String(body.programCode || '').trim(), String(body.format || 'auto').trim());
      return jsonOk(report);
    }

    if (action === 'parse_pdf_upload') {
      const b64 = String(body.pdfBase64 || '').replace(/^data:application\/pdf;base64,/i, '').trim();
      if (!b64) return jsonError('pdfBase64 payload is required', 400);
      let u8;
      try {
        const bin = atob(b64);
        u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      } catch (_) {
        return jsonError('Invalid base64 PDF payload', 400);
      }
      const ext = await chedExtractTextFromPdfBytes(u8);
      if (!ext.ok) {
        return jsonResponse({
          ok: false,
          error: ext.error,
          data: {
            ok: false, format: 'pdf', extractedText: ext.text, pageCount: ext.pageCount,
            metadata: {}, items: [], studentOutcomes: [],
            errors: [{ line: 1, code: ext.code, message: ext.error, raw: String(body.filename || '') }],
            warnings: [], stats: { linesScanned: 0, parsedCount: 0, errorCount: 1, warningCount: 0, totalMinUnits: 0 },
          },
        }, 422);
      }
      const report = chedParseAndValidate(ext.text, String(body.programCode || '').trim(), 'ched_cmo_text');
      report.format = 'pdf';
      report.pageCount = ext.pageCount;
      report.extractedText = ext.text.slice(0, 20000);
      return jsonOk(report);
    }

    if (action === 'fetch_pdf_url') {
      const pdfUrl = String(body.pdfUrl || body.sourceUrl || '').trim();
      if (!pdfUrl || !/^https?:\/\//i.test(pdfUrl)) return jsonError('Valid http(s) CHED CMO PDF URL is required', 400);
      let resp;
      try {
        resp = await fetch(pdfUrl, { headers: { 'User-Agent': 'APC-AMS-CHED-Parser/1.0' } });
      } catch (e) {
        return jsonError(`Unable to download PDF from ${pdfUrl}: ${e.message}`, 502);
      }
      if (!resp.ok) return jsonError(`Remote server returned HTTP ${resp.status} for ${pdfUrl}`, 502);
      const u8 = new Uint8Array(await resp.arrayBuffer());
      if (body.rawBytes) {
        let bin = '';
        for (let i = 0; i < u8.length; i += 0x8000) {
          bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
        }
        return jsonOk({
          ok: true,
          format: 'pdf_url_raw',
          sourceUrl: pdfUrl,
          filename: pdfUrl.split('/').pop() || 'ched_cmo.pdf',
          pdfBase64: btoa(bin),
        });
      }
      const ext = await chedExtractTextFromPdfBytes(u8);
      if (!ext.ok) {
        return jsonResponse({
          ok: false, error: ext.error,
          data: {
            ok: false, format: 'pdf_url', sourceUrl: pdfUrl, pageCount: ext.pageCount,
            metadata: {}, items: [], studentOutcomes: [],
            errors: [{ line: 1, code: ext.code, message: ext.error, raw: pdfUrl }],
            warnings: [], stats: { linesScanned: 0, parsedCount: 0, errorCount: 1, warningCount: 0, totalMinUnits: 0 },
          },
        }, 422);
      }
      const report = chedParseAndValidate(ext.text, String(body.programCode || '').trim(), 'ched_cmo_text');
      report.format = 'pdf_url';
      report.sourceUrl = pdfUrl;
      report.pageCount = ext.pageCount;
      report.extractedText = ext.text.slice(0, 20000);
      return jsonOk(report);
    }

    if (action === 'stage_import') {
      const programCode = String(body.programCode || '').trim();
      const cmoRef = String(body.cmoReference || '').trim();
      const title = String(body.title || cmoRef).trim();
      const effectiveYear = Number(body.effectiveYear || new Date().getFullYear());
      const sourceType = ['catalog', 'url', 'pdf', 'csv', 'json', 'text'].includes(String(body.sourceType || 'text')) ? String(body.sourceType) : 'text';
      let items = Array.isArray(body.items) && body.items.length ? body.items : [];
      let validation = null;
      if (!items.length && body.rawText) {
        validation = chedParseAndValidate(body.rawText, programCode, 'auto');
        items = validation.items || [];
      }
      if (!programCode || !cmoRef) return jsonError('programCode and cmoReference are required', 400);
      if (!items.length) {
        const errs = (validation && validation.errors) || [{ line: 1, code: 'NO_VALID_ITEMS', message: 'No valid CHED benchmark rows were found.' }];
        if (body.logError) {
          await execRun(
            db,
            `INSERT INTO ched_import_staging (program_code, target_cmo_id, cmo_reference, title, effective_year, source_type, source_url, source_filename, source_checksum, raw_payload_json, parsed_benchmarks_json, diff_summary_json, parse_status, error_message, imported_by_user_id)
             VALUES (?, NULL, ?, ?, ?, ?, ?, ?, '', ?, '[]', '{}', 'error', ?, ?)`,
            [programCode, cmoRef, title, effectiveYear, sourceType, String(body.sourceUrl || ''), String(body.sourceFilename || ''), JSON.stringify({ cmoReference: cmoRef, title, effectiveYear }), JSON.stringify(errs), String(body.userId || 'usr-admin')]
          );
        }
        return jsonResponse({ ok: false, error: errs[0]?.message || 'No valid CHED benchmark rows could be parsed.', data: { errors: errs, warnings: (validation && validation.warnings) || [] } }, 422);
      }
      const diff = await chedComputeDiff(db, programCode, items, cmoRef, effectiveYear);
      diff.parserErrors = (validation && validation.errors) || [];
      diff.parserWarnings = (validation && validation.warnings) || [];
      const checksum = (await sha256Hex(JSON.stringify([cmoRef, programCode, effectiveYear, items]))).slice(0, 16);
      const res = await execRun(
        db,
        `INSERT INTO ched_import_staging (program_code, target_cmo_id, cmo_reference, title, effective_year, source_type, source_url, source_filename, source_checksum, raw_payload_json, parsed_benchmarks_json, diff_summary_json, parse_status, imported_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'validated', ?)`,
        [programCode, diff.previousCmoId, cmoRef, title, effectiveYear, sourceType, String(body.sourceUrl || ''), String(body.sourceFilename || ''), checksum, JSON.stringify({ cmoReference: cmoRef, title, effectiveYear }), JSON.stringify(items), JSON.stringify(diff), String(body.userId || 'usr-admin')]
      );
      return jsonOk({
        stagingId: Number((res && res.meta && res.meta.last_row_id) || 0),
        diffSummary: diff,
        benchmarkCount: items.length,
        parserErrors: diff.parserErrors,
        parserWarnings: diff.parserWarnings,
        stagingQueue: await fetchChedImportStaging(db),
      }, 201);
    }

    if (action === 'publish_staging') {
      const stgId = Number(body.stagingId || 0);
      if (!stgId) return jsonError('stagingId is required', 400);
      const row = await queryFirst(db, 'SELECT * FROM ched_import_staging WHERE id = ? LIMIT 1', [stgId]);
      if (!row) return jsonError(`Staging record #${stgId} not found`, 404);
      if (row.parse_status === 'published') return jsonError(`Staging record #${stgId} is already published`, 409);
      const items = tryJsonParse(row.parsed_benchmarks_json);
      if (!Array.isArray(items) || !items.length) return jsonError('Staging record has no valid benchmarks', 400);
      const pub = await chedPublishCmo(db, {
        programCode: row.program_code, cmoReference: row.cmo_reference, title: row.title,
        effectiveYear: Number(row.effective_year), sourceUrl: row.source_url || '',
        importSource: row.source_type === 'catalog' ? 'ched_catalog' : 'api_sync',
        userId: String(body.userId || row.imported_by_user_id || 'usr-admin'),
        items, checksum: row.source_checksum || '', supersedeExisting: body.supersedeExisting !== false,
      });
      await execRun(db, "UPDATE ched_import_staging SET parse_status = 'published', target_cmo_id = ?, published_at = datetime('now') WHERE id = ?", [pub.cmoRegistryId, stgId]);
      return jsonOk({ published: pub, cmoRegistry: await fetchChedCmoRegistry(db), stagingQueue: await fetchChedImportStaging(db) });
    }

    if (action === 'reject_staging') {
      const stgId = Number(body.stagingId || 0);
      if (!stgId) return jsonError('stagingId is required', 400);
      await execRun(db, "UPDATE ched_import_staging SET parse_status = 'rejected' WHERE id = ?", [stgId]);
      return jsonOk({ stagingId: stgId, status: 'rejected', stagingQueue: await fetchChedImportStaging(db) });
    }

    if (action === 'auto_check') {
      const targetProg = String(body.programCode || '').trim();
      const autoStage = body.autoStage !== false;
      const savedFeedRow = await queryFirst(db, "SELECT setting_value FROM app_settings WHERE setting_key = 'ched_feed_url' LIMIT 1");
      const feedUrl = String(body.feedUrl || (savedFeedRow && savedFeedRow.setting_value) || '').trim();
      const catalog = await chedLoadCatalogWorker(env, url, feedUrl);
      const catByProg = new Map((catalog.programs || []).map((e) => [String(e.programCode || '').toUpperCase(), e]));
      const progs = targetProg
        ? await queryAll(db, 'SELECT code, name FROM programs WHERE is_archived = 0 AND code = ?', [targetProg])
        : await queryAll(db, 'SELECT code, name FROM programs WHERE is_archived = 0 ORDER BY school_id ASC, sort_order ASC');
      const results = [];
      let updatesFound = 0;
      const newlyStagedIds = [];
      for (const pr of progs) {
        const cur = await queryFirst(db, "SELECT * FROM ched_cmo_registry WHERE program_code = ? AND status = 'Active' ORDER BY effective_year DESC LIMIT 1", [pr.code]);
        if (cur) await execRun(db, "UPDATE ched_cmo_registry SET last_checked_at = datetime('now') WHERE id = ?", [cur.id]);
        const catEntry = catByProg.get(String(pr.code).toUpperCase()) || null;
        let status = 'up_to_date', reason = 'Matches latest official CHED catalog baseline', stagedId = null;
        if (catEntry) {
          const catChecksum = (await sha256Hex(JSON.stringify(catEntry))).slice(0, 16);
          const catYear = Number(catEntry.effectiveYear || 2017);
          const needsUpdate = !cur || catYear > Number(cur.effective_year) || (cur.source_checksum && cur.source_checksum !== catChecksum && String(cur.cmo_reference).toLowerCase() !== String(catEntry.cmoReference).toLowerCase());
          if (needsUpdate) {
            status = 'update_available'; updatesFound++;
            reason = !cur ? `No active CHED CMO configured — official ${catEntry.cmoReference} available` : `Newer standard ${catEntry.cmoReference} (${catYear}) available`;
            if (autoStage && Array.isArray(catEntry.benchmarks) && catEntry.benchmarks.length) {
              const dup = await queryFirst(db, "SELECT id FROM ched_import_staging WHERE program_code = ? AND source_checksum = ? AND parse_status IN ('staged', 'validated') LIMIT 1", [pr.code, catChecksum]);
              if (dup) stagedId = Number(dup.id);
              else {
                const diff = await chedComputeDiff(db, pr.code, catEntry.benchmarks, catEntry.cmoReference, catYear);
                const ins = await execRun(
                  db,
                  `INSERT INTO ched_import_staging (program_code, target_cmo_id, cmo_reference, title, effective_year, source_type, source_url, source_filename, source_checksum, raw_payload_json, parsed_benchmarks_json, diff_summary_json, parse_status, imported_by_user_id)
                   VALUES (?, ?, ?, ?, ?, 'catalog', ?, ?, ?, ?, ?, ?, 'validated', ?)`,
                  [pr.code, cur ? cur.id : null, catEntry.cmoReference, catEntry.title || catEntry.cmoReference, catYear, catEntry.sourceUrl || '', catalog._source || 'ched_catalog.json', catChecksum, JSON.stringify(catEntry), JSON.stringify(catEntry.benchmarks), JSON.stringify(diff), String(body.userId || 'usr-admin')]
                );
                stagedId = Number((ins && ins.meta && ins.meta.last_row_id) || 0);
                newlyStagedIds.push(stagedId);
              }
            }
          }
        } else {
          status = cur ? 'custom_only' : 'no_standard';
          reason = cur ? 'Custom CMO registered' : 'No CHED CMO registered yet';
        }
        results.push({ programCode: pr.code, activeCmo: cur ? cur.cmo_reference : null, effectiveYear: cur ? Number(cur.effective_year) : null, status, reason, stagedId });
      }
      return jsonOk({ catalogVersion: catalog.catalogVersion || '2026.1', feedSource: catalog._source, checkedCount: results.length, updatesFound, upToDateCount: results.length - updatesFound, newlyStagedIds, results, cmoRegistry: await fetchChedCmoRegistry(db), stagingQueue: await fetchChedImportStaging(db) });
    }

    if (action === 'auto_sync_program') {
      const targetProg = String(body.programCode || 'ALL').trim();
      const savedFeedRow = await queryFirst(db, "SELECT setting_value FROM app_settings WHERE setting_key = 'ched_feed_url' LIMIT 1");
      const feedUrl = String(body.feedUrl || (savedFeedRow && savedFeedRow.setting_value) || '').trim();
      const catalog = await chedLoadCatalogWorker(env, url, feedUrl);
      const synced = [];
      for (const entry of catalog.programs || []) {
        if (targetProg.toUpperCase() !== 'ALL' && targetProg.toUpperCase() !== String(entry.programCode).toUpperCase()) continue;
        const pub = await chedPublishCmo(db, { ...entry, importSource: 'ched_catalog', items: entry.benchmarks || [], userId: body.userId || 'usr-admin' });
        synced.push(pub);
      }
      return jsonOk({ syncedCount: synced.length, synced, cmoRegistry: await fetchChedCmoRegistry(db) });
    }

    if (action === 'set_auto_sync') {
      if (body.cmoId) {
        await execRun(db, 'UPDATE ched_cmo_registry SET auto_sync_enabled = ? WHERE id = ?', [body.enabled ? 1 : 0, String(body.cmoId).trim()]);
      }
      if (Object.prototype.hasOwnProperty.call(body, 'feedUrl')) {
        await execRun(db, "INSERT INTO app_settings (setting_key, setting_value, updated_at) VALUES ('ched_feed_url', ?, datetime('now')) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')", [String(body.feedUrl || '').trim()]);
      }
      return jsonOk({ cmoRegistry: await fetchChedCmoRegistry(db), feedUrl: String(body.feedUrl || '') });
    }

    if (action === 'auto_tag_courses') {
      const editionCode = String(body.editionCode || body.edition || '').trim();
      if (!editionCode) return jsonError('editionCode is required', 400);
      await assertEditionUnlocked(db, editionCode);
      const edRow = await queryFirst(db, 'SELECT program_code FROM curriculum_editions WHERE code = ? LIMIT 1', [editionCode]);
      if (!edRow) return jsonError(`Edition '${editionCode}' not found`, 404);
      const bms = await queryAll(db, "SELECT cb.id, cb.category_id, cb.course_title FROM ched_benchmarks cb LEFT JOIN ched_cmo_registry r ON r.id = cb.cmo_registry_id WHERE cb.program_code = ? AND (r.status = 'Active' OR r.id IS NULL) ORDER BY cb.sort_order ASC", [edRow.program_code]);
      const courses = await queryAll(db, 'SELECT id, title, category_id, ched_benchmark_id, requirement_source FROM courses WHERE edition_code = ?', [editionCode]);
      const breakdown = { CHED_CORE: 0, APC_ENHANCEMENT: 0, ELECTIVE: 0, UNMATCHED: 0 };
      let updated = 0;
      for (const c of courses) {
        let bmId = c.ched_benchmark_id;
        if (!bmId && bms.length) {
          const ct = String(c.title || '').toLowerCase();
          const m = bms.find((b) => String(b.course_title || '').toLowerCase().includes(ct) || ct.includes(String(b.course_title || '').toLowerCase())) || bms.find((b) => b.category_id === c.category_id);
          if (m) bmId = m.id;
        }
        const reqSrc = c.category_id === 'cat-elec' ? 'ELECTIVE' : bmId ? 'CHED_CORE' : 'APC_ENHANCEMENT';
        breakdown[reqSrc]++;
        if (bmId !== c.ched_benchmark_id || reqSrc !== c.requirement_source) {
          await execRun(db, 'UPDATE courses SET ched_benchmark_id = ?, requirement_source = ? WHERE id = ?', [bmId, reqSrc, Number(c.id)]);
          updated++;
        }
      }
      return jsonOk({ editionCode, programCode: edRow.program_code, updatedCount: updated, breakdown });
    }

    const cmoRef = String(body.cmoReference || '').trim();
    const programCode = String(body.programCode || '').trim();
    const items = Array.isArray(body.items) ? body.items : null;
    if (!cmoRef || !programCode || !items) return jsonError('cmoReference, programCode, and items array are required', 400);
    const pub = await chedPublishCmo(db, { ...body, cmoReference: cmoRef, programCode, items });
    return jsonOk(pub);
  }

  if (request.method !== 'GET') {
    return jsonError('Method not allowed', 405);
  }

  const edition = (url.searchParams.get('edition') || 'CPE2026').trim();
  const program = (url.searchParams.get('program') || '').trim();
  const cmoRegistry = await fetchChedCmoRegistry(db);
  const stagingQueue = await fetchChedImportStaging(db, program);
  const bmSql = program
    ? "SELECT cb.* FROM ched_benchmarks cb LEFT JOIN ched_cmo_registry r ON r.id = cb.cmo_registry_id WHERE (r.status = 'Active' OR r.id IS NULL) AND cb.program_code = ? ORDER BY cb.sort_order ASC, cb.id ASC"
    : "SELECT cb.* FROM ched_benchmarks cb LEFT JOIN ched_cmo_registry r ON r.id = cb.cmo_registry_id WHERE (r.status = 'Active' OR r.id IS NULL) ORDER BY cb.sort_order ASC, cb.id ASC";
  const benchmarks = (await queryAll(db, bmSql, program ? [program] : [])).map(formatBenchmarkRow);

  const sumRows = await queryAll(
    db,
    'SELECT * FROM v_ched_compliance_summary WHERE edition_code = ? ORDER BY section_group DESC, course_classification ASC',
    [edition]
  );
  let totalMinUnits = 0;
  let totalActualMappedUnits = 0;
  const complianceSummary = sumRows.map((r) => {
    const minU = Number(r.benchmark_min_units || 0);
    const actU = Number(r.actual_credit_units || 0);
    totalMinUnits += minU;
    totalActualMappedUnits += actU;
    return {
      editionCode: r.edition_code, programCode: r.program_code, sectionGroup: r.section_group,
      courseClassification: r.course_classification, categoryId: r.category_id, categoryName: r.category_name,
      benchmarkCount: Number(r.benchmark_count || 0), benchmarkMinLec: Number(r.benchmark_min_lec || 0),
      benchmarkMinLab: Number(r.benchmark_min_lab || 0), benchmarkMinUnits: minU,
      actualCourseCount: Number(r.actual_course_count || 0), actualLecHours: Number(r.actual_lec_hours || 0),
      actualLabHours: Number(r.actual_lab_hours || 0), actualCreditUnits: actU, unitVariance: Number(r.unit_variance || 0),
    };
  });

  const enhRows = await queryAll(
    db,
    `SELECT c.id, c.code, c.title, c.units, c.lec, c.lab, c.year, c.term, c.category_id, c.requirement_source, cat.name AS category_name
     FROM courses c JOIN curriculum_categories cat ON cat.id = c.category_id
     WHERE c.edition_code = ? AND (c.ched_benchmark_id IS NULL OR c.requirement_source = 'APC_ENHANCEMENT')
     ORDER BY c.year ASC, c.term ASC, c.id ASC`,
    [edition]
  );
  let enhUnits = 0;
  const enhancementCourses = enhRows.map((r) => {
    const u = Number(r.units || 0);
    enhUnits += u;
    return {
      id: Number(r.id), code: r.code, title: r.title, units: u, lec: Number(r.lec || 0), lab: Number(r.lab || 0),
      year: Number(r.year || 1), term: Number(r.term || 1), categoryId: r.category_id, categoryName: r.category_name,
      requirementSource: r.requirement_source || 'APC_ENHANCEMENT',
    };
  });

  const reqBreakdown = { CHED_CORE: { count: 0, units: 0 }, APC_ENHANCEMENT: { count: 0, units: 0 }, ELECTIVE: { count: 0, units: 0 }, UNMATCHED: { count: 0, units: 0 } };
  for (const rr of await queryAll(db, 'SELECT requirement_source, COUNT(*) AS cnt, COALESCE(SUM(units), 0) AS units FROM courses WHERE edition_code = ? GROUP BY requirement_source', [edition])) {
    reqBreakdown[rr.requirement_source] = { count: Number(rr.cnt || 0), units: Number(rr.units || 0) };
  }

  const totRow = await queryFirst(db, 'SELECT COALESCE(SUM(units), 0) AS total_units FROM courses WHERE edition_code = ?', [edition]);
  const feedRow = await queryFirst(db, "SELECT setting_value FROM app_settings WHERE setting_key = 'ched_feed_url' LIMIT 1");

  return jsonOk({
    edition, cmoRegistry, stagingQueue, benchmarks, complianceSummary,
    totalBenchmarkUnits: totalMinUnits, totalActualMappedUnits, enhancementCourses,
    enhancementUnits: enhUnits, requirementSourceBreakdown: reqBreakdown,
    totalEditionUnits: Number((totRow && totRow.total_units) || 0),
    feedUrl: (feedRow && feedRow.setting_value) || '',
  });
}

function extractCourseSoMap(c) {
  let soMap = c.soMap && typeof c.soMap === 'object' && !Array.isArray(c.soMap) ? c.soMap : null;
  if ((!soMap || !Object.keys(soMap).length) && Array.isArray(c.sos) && c.sos.length) {
    soMap = {};
    c.sos.forEach((val, idx) => {
      const upper = String(val || '').toUpperCase();
      if (SO_LETTERS[idx] && ['I', 'E', 'D'].includes(upper)) {
        soMap[SO_LETTERS[idx]] = upper;
      }
    });
  }
  return soMap || {};
}

function resolveCourseBenchmarkId(c, bmSet, existingBmId) {
  const hasKey =
    Object.prototype.hasOwnProperty.call(c, 'chedBenchmarkId') ||
    Object.prototype.hasOwnProperty.call(c, 'ched_benchmark_id');
  if (!hasKey) return existingBmId ?? null;
  const cand = String(c.chedBenchmarkId ?? c.ched_benchmark_id ?? '').trim();
  if (!cand) return null;
  return bmSet.has(cand) ? cand : (existingBmId ?? null);
}

function buildCourseRelationStatements(db, cid, c, codeToId, soLookup) {
  const stmts = [
    db.prepare('DELETE FROM course_requisites WHERE course_id = ?').bind(cid),
    db.prepare('DELETE FROM course_so_mappings WHERE course_id = ?').bind(cid),
  ];

  for (const [kind, field] of [
    ['prereq', 'prereqs'],
    ['coreq', 'coreqs'],
    ['soft_prereq', 'softPrereqs'],
  ]) {
    const seen = new Set();
    const list = Array.isArray(c[field]) ? c[field] : [];
    list.forEach((targetCode, rIdx) => {
      const tId = codeToId[String(targetCode)];
      if (tId && tId !== cid && !seen.has(tId)) {
        seen.add(tId);
        stmts.push(
          db
            .prepare('INSERT INTO course_requisites (course_id, target_course_id, kind, sort_order) VALUES (?, ?, ?, ?)')
            .bind(cid, tId, kind, rIdx)
        );
      }
    });
  }

  for (const [letterRaw, lvlRaw] of Object.entries(extractCourseSoMap(c))) {
    const letter = String(letterRaw).toLowerCase();
    const lvl = String(lvlRaw).toUpperCase();
    if (['I', 'E', 'D'].includes(lvl) && soLookup[letter]) {
      stmts.push(
        db
          .prepare('INSERT INTO course_so_mappings (course_id, so_id, level) VALUES (?, ?, ?)')
          .bind(cid, soLookup[letter], lvl)
      );
    }
  }

  return stmts;
}

async function handleCourses(db, request, url) {
  const method = request.method;
  if (method === 'GET') {
    const edition = url.searchParams.get('edition') || 'CPE2026';
    const all = await fetchCoursesByEditions(db, [edition]);
    return jsonOk({ edition, courses: all[edition] || [] });
  }

  if (method === 'POST' || method === 'PUT') {
    const body = await readJsonBody(request);
    const actor = await resolveActorScope(db, request, body);
    const action = body.action || 'upsert';
    const edition = String(body.edition || 'CPE2026');
    const deny = await assertCanManageEdition(db, actor, edition, true);
    if (deny) return deny;
    await assertEditionUnlocked(db, edition);

    const catLookup = {};
    for (const r of await queryAll(db, 'SELECT id, name FROM curriculum_categories')) {
      catLookup[r.id] = r.id;
      catLookup[r.name] = r.id;
      catLookup[r.name.toLowerCase()] = r.id;
    }

    const bmSet = new Set((await queryAll(db, 'SELECT id FROM ched_benchmarks')).map((r) => r.id));

    const edMapRow = await queryFirst(
      db,
      `SELECT cm.so_version_id
       FROM curriculum_editions ce
       LEFT JOIN curriculum_maps cm ON cm.id = ce.curriculum_map_id
       WHERE ce.code = ?
       LIMIT 1`,
      [edition]
    );
    const prefVer =
      (edMapRow && edMapRow.so_version_id) ||
      (edition === 'CPE2027'
        ? 'SO-2027'
        : edition === 'CPE2025'
          ? 'SO-2025'
          : edition === 'CPE2021' || edition.startsWith('BSCpE-')
            ? 'SO-2021'
            : 'SO-2026');
    const soLookup = {};
    for (const r of await queryAll(
      db,
      "SELECT id, version_id, item_key FROM obe_student_outcomes WHERE version_id IN (?, 'SO-2026')",
      [prefVer]
    )) {
      const k = String(r.item_key).toLowerCase();
      if (r.version_id === prefVer || !(k in soLookup)) soLookup[k] = r.id;
    }

    const existingBmMap = {};
    for (const er of await queryAll(db, 'SELECT code, ched_benchmark_id FROM courses WHERE edition_code = ?', [edition])) {
      existingBmMap[er.code] = er.ched_benchmark_id ?? null;
    }

    const upsertSql = `INSERT INTO courses (edition_code, category_id, ched_benchmark_id, row_num, year, term, col_num, code, title, description, units, lec, lab)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(edition_code, code) DO UPDATE SET
         category_id = excluded.category_id,
         ched_benchmark_id = excluded.ched_benchmark_id,
         row_num = excluded.row_num,
         year = excluded.year,
         term = excluded.term,
         col_num = excluded.col_num,
         title = excluded.title,
         description = excluded.description,
         units = excluded.units,
         lec = excluded.lec,
         lab = excluded.lab`;

    if (action === 'bulk_sync') {
      const courses = body.courses;
      if (!Array.isArray(courses)) return jsonError('courses array required', 400);

      const incomingSet = new Set(courses.map((c) => String((c && c.code) || '')).filter(Boolean));
      if (!incomingSet.size) {
        await execRun(db, 'DELETE FROM courses WHERE edition_code = ?', [edition]);
      } else {
        const existing = await queryAll(db, 'SELECT code FROM courses WHERE edition_code = ?', [edition]);
        const toDelete = existing.map((r) => r.code).filter((code) => !incomingSet.has(code));
        for (const chunk of chunkArray(toDelete, 50)) {
          const ph = chunk.map(() => '?').join(',');
          await execRun(db, `DELETE FROM courses WHERE edition_code = ? AND code IN (${ph})`, [edition, ...chunk]);
        }
      }

      const upsertStmts = [];
      courses.forEach((c, idx) => {
        if (!c || !c.code) return;
        const code = String(c.code);
        const catRaw = String(c.category ?? c.group ?? '').trim();
        const catId = catLookup[catRaw] || catLookup[catRaw.toLowerCase()] || 'cat-core';
        const bmId = resolveCourseBenchmarkId(c, bmSet, existingBmMap[code] ?? null);
        upsertStmts.push(
          db.prepare(upsertSql).bind(
            edition,
            catId,
            bmId,
            c.row ?? idx + 1,
            Number(c.year ?? 1),
            Number(c.term ?? 1),
            c.col ?? null,
            code,
            String(c.title ?? ''),
            String(c.description ?? c.desc ?? ''),
            Number(c.units ?? 0),
            Number(c.lec ?? 0),
            Number(c.lab ?? 0)
          )
        );
      });
      await runBatchChunked(db, upsertStmts, 50);

      const codeToId = {};
      for (const r of await queryAll(db, 'SELECT id, code FROM courses WHERE edition_code = ?', [edition])) {
        codeToId[r.code] = Number(r.id);
      }

      const relStmts = [];
      for (const c of courses) {
        const code = String((c && c.code) || '');
        if (!code || !(code in codeToId)) continue;
        relStmts.push(...buildCourseRelationStatements(db, codeToId[code], c, codeToId, soLookup));
      }
      await runBatchChunked(db, relStmts, 50);

      return jsonOk({ edition, count: courses.length });
    }

    const c = body.course || body;
    if (!c.code) return jsonError('Course code is required', 400);
    const code = String(c.code);
    const catRaw = String(c.category ?? c.group ?? '').trim();
    const catId = catLookup[catRaw] || catLookup[catRaw.toLowerCase()] || 'cat-core';
    const bmId = resolveCourseBenchmarkId(c, bmSet, existingBmMap[code] ?? null);
    await execRun(db, upsertSql, [
      edition,
      catId,
      bmId,
      c.row ?? null,
      Number(c.year ?? 1),
      Number(c.term ?? 1),
      c.col ?? null,
      code,
      String(c.title ?? ''),
      String(c.description ?? c.desc ?? ''),
      Number(c.units ?? 0),
      Number(c.lec ?? 0),
      Number(c.lab ?? 0),
    ]);

    const codeToId = {};
    for (const r of await queryAll(db, 'SELECT id, code FROM courses WHERE edition_code = ?', [edition])) {
      codeToId[r.code] = Number(r.id);
    }
    const cid = codeToId[code];
    if (cid) {
      const relStmts = buildCourseRelationStatements(db, cid, c, codeToId, soLookup);
      await runBatchChunked(db, relStmts, 50);
    }

    return jsonOk({ code, edition });
  }

  if (method === 'DELETE') {
    const edition = url.searchParams.get('edition') || 'CPE2026';
    const code = url.searchParams.get('code') || '';
    if (!code) return jsonError('code query parameter required', 400);
    await assertEditionUnlocked(db, edition);
    const res = await execRun(db, 'DELETE FROM courses WHERE edition_code = ? AND code = ?', [edition, code]);
    return jsonOk({ deleted: (res.meta && res.meta.changes) || 0 });
  }

  return jsonError('Method not allowed', 405);
}

async function handleSchools(db, request) {
  const method = request.method;
  if (method === 'GET') {
    const progsBySchool = {};
    const progRows = await queryAll(
      db,
      `SELECT p.*, u.first_name AS pd_first, u.last_name AS pd_last
       FROM programs p
       LEFT JOIN users u ON u.id = p.program_director_user_id
       WHERE p.is_archived = 0
       ORDER BY p.sort_order ASC, p.code ASC`
    );
    for (const p of progRows) {
      const pdName = `${String(p.pd_first || '')} ${String(p.pd_last || '')}`.trim();
      if (!progsBySchool[p.school_id]) progsBySchool[p.school_id] = [];
      progsBySchool[p.school_id].push({
        code: p.code,
        slug: p.slug,
        name: p.name,
        director: pdName,
        programDirectorUserId: p.program_director_user_id,
        color: p.color ?? null,
        secondaryColor: p.secondary_color ?? null,
        tertiaryColor: p.tertiary_color ?? null,
        bannerStyle: p.banner_style ?? null,
        archived: false,
      });
    }

    const schoolRows = await queryAll(
      db,
      `SELECT s.*, u.first_name AS exd_first, u.last_name AS exd_last
       FROM schools s
       LEFT JOIN users u ON u.id = s.executive_director_user_id
       WHERE s.is_archived = 0
       ORDER BY s.sort_order ASC, s.id ASC`
    );
    const rows = schoolRows.map((row) => {
      const exdName = `${String(row.exd_first || '')} ${String(row.exd_last || '')}`.trim();
      return {
        id: row.id,
        shortCode: row.short_code,
        name: row.name,
        fullName: row.full_name,
        bannerTitle: row.banner_title || 'SCHOOL OF',
        bannerStyle: row.banner_style || 'circuit',
        color: row.color || '#002855',
        secondaryColor: row.secondary_color ?? null,
        tertiaryColor: row.tertiary_color ?? null,
        badgeBorder: row.badge_border || '',
        badgeBg: row.badge_bg || '',
        bannerGrad: row.banner_grad || '',
        director: exdName,
        executiveDirectorUserId: row.executive_director_user_id,
        bannerImage: row.banner_image || null,
        logoImage: row.logo_image || null,
        programs: progsBySchool[row.id] || [],
      };
    });
    return jsonOk({ schools: rows });
  }

  if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
    const body = await readJsonBody(request);
    const actor = await resolveActorScope(db, request, body);
    const action = String(body.action || '').trim().toLowerCase();

    if (action === 'update_theme') {
      const targetType = String(body.targetType || '').trim().toLowerCase();
      const style = String(body.style ?? body.bannerStyle ?? '').trim();
      const accent = String(body.accent ?? body.color ?? '').trim();
      const secondary = String(body.secondary ?? body.secondaryColor ?? '').trim();
      const tertiary = String(body.tertiary ?? body.tertiaryColor ?? '').trim();

      if (targetType === 'school') {
        const sid = String(body.id ?? body.schoolId ?? '').trim();
        if (!sid) return jsonError('school id is required', 400);
        const deny = assertCanManageSchool(actor, sid);
        if (deny) return deny;
        await execRun(
          db,
          `UPDATE schools
           SET banner_style = COALESCE(NULLIF(?, ''), banner_style),
               color = COALESCE(NULLIF(?, ''), color),
               secondary_color = COALESCE(NULLIF(?, ''), secondary_color),
               tertiary_color = COALESCE(NULLIF(?, ''), tertiary_color),
               updated_at = datetime('now')
           WHERE id = ?`,
          [style, accent, secondary, tertiary, sid]
        );
        return jsonOk({ targetType: 'school', id: sid, updated: 1 });
      }
      if (targetType === 'program') {
        const code = String(body.code ?? body.id ?? '').trim();
        if (!code) return jsonError('program code is required', 400);
        const deny = await assertCanManageProgram(db, actor, code, false);
        if (deny) return deny;
        await execRun(
          db,
          `UPDATE programs
           SET banner_style = COALESCE(NULLIF(?, ''), banner_style),
               color = COALESCE(NULLIF(?, ''), color),
               secondary_color = COALESCE(NULLIF(?, ''), secondary_color),
               tertiary_color = COALESCE(NULLIF(?, ''), tertiary_color)
           WHERE code = ?`,
          [style, accent, secondary, tertiary, code]
        );
        return jsonOk({ targetType: 'program', code, updated: 1 });
      }
      return jsonError('Invalid targetType (expected school or program)', 400);
    }

    if (action === 'reorder_schools') {
      if (actor && !['admin', 'system'].includes(actor.roleId)) {
        return jsonError('Forbidden: Only System Admin can reorder academic schools.', 403);
      }
      const order = body.order;
      if (!Array.isArray(order)) return jsonError('order array required', 400);
      const stmts = order
        .map((sid, idx) => String(sid || '').trim() ? db.prepare("UPDATE schools SET sort_order = ?, updated_at = datetime('now') WHERE id = ?").bind(idx, String(sid).trim()) : null)
        .filter(Boolean);
      await runBatchChunked(db, stmts, 50);
      return jsonOk({ reordered: stmts.length });
    }

    if (action === 'reorder_programs') {
      const order = body.order;
      const schoolId = String(body.schoolId || '').trim();
      if (schoolId) {
        const deny = assertCanManageSchool(actor, schoolId);
        if (deny) return deny;
      } else if (actor && !['admin', 'system'].includes(actor.roleId)) {
        return jsonError('Forbidden: schoolId is required for non-admin program reordering.', 403);
      }
      if (!Array.isArray(order)) return jsonError('order array required', 400);
      const stmts = order
        .map((pCode, idx) => {
          const c = String(pCode || '').trim();
          if (!c) return null;
          return schoolId
            ? db.prepare('UPDATE programs SET sort_order = ? WHERE code = ? AND school_id = ?').bind(idx, c, schoolId)
            : db.prepare('UPDATE programs SET sort_order = ? WHERE code = ?').bind(idx, c);
        })
        .filter(Boolean);
      await runBatchChunked(db, stmts, 50);
      return jsonOk({ reordered: stmts.length });
    }

    let schools = body.schools;
    if (!Array.isArray(schools)) return jsonError('schools array required', 400);
    if (actor && !['admin', 'system'].includes(actor.roleId)) {
      if (actor.roleId === 'exd' && actor.schoolId) {
        schools = schools.filter((s) => s && String(s.id || '').toLowerCase() === actor.schoolId.toLowerCase());
        if (!schools.length) return jsonError(`Forbidden: Executive Director can only manage school '${actor.schoolId}'.`, 403);
      } else {
        return jsonError(`Forbidden: Role '${actor.roleId}' cannot modify academic schools or programs.`, 403);
      }
    }

    const userLookup = {};
    const userIds = new Set();
    for (const u of await queryAll(db, 'SELECT id, email, first_name, last_name FROM users')) {
      userIds.add(u.id);
      const full = `${String(u.first_name || '')} ${String(u.last_name || '')}`.trim().toLowerCase();
      if (full) userLookup[full] = u.id;
      if (u.email) userLookup[String(u.email).toLowerCase()] = u.id;
    }

    const existingSchools = {};
    for (const es of await queryAll(db, 'SELECT id, short_code, full_name, executive_director_user_id, banner_style, secondary_color, tertiary_color FROM schools')) {
      existingSchools[es.id] = es;
    }
    const existingProgs = {};
    for (const ep of await queryAll(db, 'SELECT code, slug, program_director_user_id, color, secondary_color, tertiary_color, banner_style FROM programs')) {
      existingProgs[ep.code] = ep;
    }

    const resolveUserId = (rawId, rawName, fallbackId) => {
      if (rawId !== null && rawId !== undefined && rawId !== '' && userIds.has(String(rawId))) {
        return String(rawId);
      }
      if (rawName !== null && rawName !== undefined && String(rawName).trim() !== '') {
        const k = String(rawName).trim().toLowerCase();
        if (k in userLookup) return userLookup[k];
      }
      return fallbackId && userIds.has(fallbackId) ? fallbackId : null;
    };

    const insSql = `INSERT INTO schools (id, short_code, name, full_name, banner_title, color, secondary_color, tertiary_color, banner_style, badge_border, badge_bg, banner_grad, executive_director_user_id, is_archived, banner_image, logo_image, sort_order, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         short_code = excluded.short_code,
         name = excluded.name,
         full_name = excluded.full_name,
         banner_title = excluded.banner_title,
         color = excluded.color,
         secondary_color = excluded.secondary_color,
         tertiary_color = excluded.tertiary_color,
         banner_style = excluded.banner_style,
         badge_border = excluded.badge_border,
         badge_bg = excluded.badge_bg,
         banner_grad = excluded.banner_grad,
         executive_director_user_id = excluded.executive_director_user_id,
         is_archived = 0,
         banner_image = excluded.banner_image,
         logo_image = excluded.logo_image,
         sort_order = excluded.sort_order,
         updated_at = datetime('now')`;

    const progSql = `INSERT INTO programs (code, school_id, slug, name, program_director_user_id, color, secondary_color, tertiary_color, banner_style, is_archived, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(code) DO UPDATE SET
         school_id = excluded.school_id,
         slug = excluded.slug,
         name = excluded.name,
         program_director_user_id = excluded.program_director_user_id,
         color = excluded.color,
         secondary_color = excluded.secondary_color,
         tertiary_color = excluded.tertiary_color,
         banner_style = excluded.banner_style,
         is_archived = excluded.is_archived,
         sort_order = excluded.sort_order`;

    const pstSql = `INSERT OR IGNORE INTO program_system_types (program_code, system_type_id, is_enabled, status, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))`;

    const schoolStmts = [];
    const progStmts = [];
    const pstStmts = [];
    const incomingIds = new Set();

    schools.forEach((s, order) => {
      if (!s || !s.id) return;
      const sid = String(s.id);
      incomingIds.add(sid);
      const prevS = existingSchools[sid] || {};
      const bannerTitle = String(s.bannerTitle ?? 'SCHOOL OF');
      const name = String(s.name ?? sid.toUpperCase());
      const sub = sid.slice(2);
      const defaultShort = sub ? `So${sub.charAt(0).toUpperCase()}${sub.slice(1)}` : sid.toUpperCase();
      let shortCode = String(s.shortCode ?? prevS.short_code ?? defaultShort);
      if (shortCode === 'So') shortCode = sid.toUpperCase();
      const fullName = String(s.fullName ?? prevS.full_name ?? `${bannerTitle} ${name}`.trim());
      const exdUserId = resolveUserId(
        s.executiveDirectorUserId ?? null,
        s.director ?? null,
        prevS.executive_director_user_id ?? null
      );
      const sBannerStyle = String(s.bannerStyle ?? prevS.banner_style ?? 'circuit');
      const sSecondary = s.secondaryColor ?? prevS.secondary_color ?? null;
      const sTertiary = s.tertiaryColor ?? prevS.tertiary_color ?? null;

      schoolStmts.push(
        db.prepare(insSql).bind(
          sid,
          shortCode,
          name,
          fullName,
          bannerTitle,
          s.color ?? '#002855',
          sSecondary,
          sTertiary,
          sBannerStyle,
          s.badgeBorder ?? '',
          s.badgeBg ?? '',
          s.bannerGrad ?? '',
          exdUserId,
          s.bannerImage ?? null,
          s.logoImage ?? null,
          order
        )
      );

      (s.programs || []).forEach((p, pOrder) => {
        const isObj = typeof p === 'object' && p !== null;
        const pCode = isObj ? String(p.code || p.name || '') : String(p || '');
        const pName = isObj ? String(p.name || pCode) : String(p || '');
        const pArch = isObj && p.archived ? 1 : 0;
        if (!pCode) return;
        const prevP = existingProgs[pCode] || {};
        const pSlug =
          isObj && p.slug
            ? String(p.slug)
            : prevP.slug ||
              pCode
                .replace(/[^a-zA-Z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '')
                .toLowerCase();
        const pdUserId = isObj
          ? resolveUserId(p.programDirectorUserId ?? null, p.director ?? null, prevP.program_director_user_id ?? null)
          : (prevP.program_director_user_id ?? null);
        const pColor = isObj && p.color ? String(p.color) : (prevP.color ?? null);
        const pSecondary = isObj && p.secondaryColor ? String(p.secondaryColor) : (prevP.secondary_color ?? null);
        const pTertiary = isObj && p.tertiaryColor ? String(p.tertiaryColor) : (prevP.tertiary_color ?? null);
        const pBannerStyle = isObj && p.bannerStyle ? String(p.bannerStyle) : (prevP.banner_style ?? null);

        progStmts.push(
          db.prepare(progSql).bind(pCode, sid, pSlug, pName, pdUserId, pColor, pSecondary, pTertiary, pBannerStyle, pArch, pOrder)
        );
        if (!(pCode in existingProgs)) {
          pstStmts.push(db.prepare(pstSql).bind(pCode, 'sys-cms', 1, 'Active'));
          pstStmts.push(db.prepare(pstSql).bind(pCode, 'sys-sms', 0, 'Planned'));
          pstStmts.push(db.prepare(pstSql).bind(pCode, 'sys-course', 0, 'Planned'));
        }
      });
    });

    await runBatchChunked(db, schoolStmts, 50);
    await runBatchChunked(db, progStmts, 50);
    if (pstStmts.length) await runBatchChunked(db, pstStmts, 50);

    if (incomingIds.size) {
      const toArchive = Object.keys(existingSchools).filter((id) => !incomingIds.has(id));
      for (const chunk of chunkArray(toArchive, 50)) {
        const ph = chunk.map(() => '?').join(',');
        await execRun(db, `UPDATE schools SET is_archived = 1 WHERE is_archived = 0 AND id IN (${ph})`, chunk);
      }
    }

    return jsonOk({ count: schools.length });
  }

  return jsonError('Method not allowed', 405);
}

async function handleFaculty(db, request) {
  const method = request.method;
  if (method === 'GET') {
    return jsonOk({
      faculty: await fetchFacultyFull(db),
      delegations: await fetchCurriculumDelegations(db),
    });
  }

  if (method === 'POST' || method === 'PUT') {
    const body = await readJsonBody(request);
    const actor = await resolveActorScope(db, request, body);
    const action = String(body.action || '').trim().toLowerCase();

    if (action === 'assign_programs') {
      const facId = String(body.facultyId || '').trim();
      const progList = body.programCodes || body.programs;
      if (!facId || !Array.isArray(progList)) return jsonError('facultyId and programCodes array are required', 400);
      const facRow = await queryFirst(db, 'SELECT id, user_id FROM faculty_members WHERE id = ? LIMIT 1', [facId]);
      if (!facRow) return jsonError(`Faculty member '${facId}' not found`, 404);
      const pRows = await queryAll(db, 'SELECT code, school_id FROM programs');
      const pMap = new Map(pRows.map((p) => [String(p.code).toLowerCase(), { code: String(p.code), schoolId: String(p.school_id) }]));
      const clean = new Map();
      for (const pc of progList) {
        const entry = pMap.get(String(pc || '').trim().toLowerCase());
        if (entry) {
          const deny = await assertCanManageProgram(db, actor, entry.code, false);
          if (deny) return deny;
          clean.set(entry.code, entry.schoolId);
        }
      }
      if (!clean.size) return jsonError('At least one valid programCode is required', 400);
      const actorId = (actor && actor.id) || 'usr-admin';
      let idx = 0;
      for (const [code, sid] of clean.entries()) {
        await execRun(
          db,
          `INSERT INTO faculty_program_assignments (faculty_id, program_code, school_id, is_primary, assigned_by_user_id, assigned_at)
           VALUES (?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(faculty_id, program_code) DO UPDATE SET school_id = excluded.school_id, assigned_by_user_id = excluded.assigned_by_user_id`,
          [facId, code, sid, idx === 0 ? 1 : 0, actorId]
        );
        idx++;
      }
      return jsonOk({ facultyId: facId, assignedPrograms: Array.from(clean.keys()), faculty: await fetchFacultyFull(db) });
    }

    if (action === 'delegate') {
      const rawEdCode = String(body.editionCode || '').trim();
      const facId = String(body.facultyId || '').trim();
      const grantedBy = String(body.grantedByUserId || 'usr-pd-bscpe').trim();
      const startsAt = String(body.startsAt || new Date().toISOString().slice(0, 10));
      const endsAt = String(body.endsAt || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
      if (!rawEdCode || !facId) return jsonError('editionCode and facultyId are required', 400);
      if (startsAt.slice(0, 10) > endsAt.slice(0, 10)) return jsonError('startsAt must be on or before endsAt', 400);

      let edRow = await queryOne(db, 'SELECT code, program_code FROM curriculum_editions WHERE code = ? LIMIT 1', [rawEdCode]);
      if (!edRow) {
        const altCode = rawEdCode.replace(/^([A-Za-z]+)-(\d{4})$/, '$1$2');
        if (altCode !== rawEdCode) {
          edRow = await queryOne(db, 'SELECT code, program_code FROM curriculum_editions WHERE code = ? LIMIT 1', [altCode]);
        }
      }
      if (!edRow) return jsonError(`Curriculum edition '${rawEdCode}' not found`, 400);
      const edCode = String(edRow.code);
      const progCode = String(body.programCode || edRow.program_code || 'BSCpE').trim();
      const deny = await assertCanManageProgram(db, actor, progCode, false);
      if (deny) return deny;
      const facRow = await queryOne(db, 'SELECT id FROM faculty_members WHERE id = ? LIMIT 1', [facId]);
      if (!facRow) return jsonError(`Faculty member '${facId}' not found`, 400);

      const delId = String(body.id || `DEL-${Date.now().toString(36).toUpperCase()}`);
      await execRun(
        db,
        `INSERT INTO curriculum_delegations (id, edition_code, program_code, faculty_id, granted_by_user_id, starts_at, ends_at, can_submit_approval, status, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'Active', ?, datetime('now'), datetime('now'))
         ON CONFLICT(id) DO UPDATE SET
           starts_at = excluded.starts_at, ends_at = excluded.ends_at, status = 'Active', notes = excluded.notes, updated_at = datetime('now')`,
        [delId, edCode, progCode, facId, grantedBy, startsAt, endsAt, String(body.notes || '')]
      );
      return jsonOk({ id: delId, canSubmitApproval: false, delegations: await fetchCurriculumDelegations(db) });
    }

    if (action === 'revoke_delegation') {
      const delId = String(body.id || '').trim();
      const facId = String(body.facultyId || '').trim();
      const edCode = String(body.editionCode || '').trim();
      if (!delId && !facId) return jsonError('Delegation id or facultyId is required', 400);
      if (delId) {
        await execRun(db, "UPDATE curriculum_delegations SET status = 'Revoked', updated_at = datetime('now') WHERE id = ?", [delId]);
      } else if (edCode) {
        await execRun(db, "UPDATE curriculum_delegations SET status = 'Revoked', updated_at = datetime('now') WHERE faculty_id = ? AND edition_code = ? AND status = 'Active'", [facId, edCode]);
      } else {
        await execRun(db, "UPDATE curriculum_delegations SET status = 'Revoked', updated_at = datetime('now') WHERE faculty_id = ? AND status = 'Active'", [facId]);
      }
      return jsonOk({ id: delId, facultyId: facId, status: 'Revoked', delegations: await fetchCurriculumDelegations(db) });
    }

    const faculty = body.faculty;
    if (!Array.isArray(faculty)) return jsonError('faculty array required', 400);

    const schoolIds = new Set((await queryAll(db, 'SELECT id FROM schools')).map((r) => r.id));
    const progCodes = new Set((await queryAll(db, 'SELECT code FROM programs')).map((r) => r.code));
    const userIds = new Set();
    const userByEmail = {};
    for (const ur of await queryAll(db, 'SELECT id, email FROM users')) {
      userIds.add(ur.id);
      if (ur.email) userByEmail[String(ur.email).toLowerCase()] = ur.id;
    }

    const existingFacUser = {};
    for (const fr of await queryAll(db, 'SELECT id, user_id FROM faculty_members')) {
      existingFacUser[fr.id] = fr.user_id;
    }

    const courseIdMap = {};
    const validCourseIds = new Set();
    for (const cr of await queryAll(
      db,
      "SELECT id, code FROM courses ORDER BY CASE WHEN edition_code = 'CPE2026' THEN 0 ELSE 1 END, id ASC"
    )) {
      const cid = Number(cr.id);
      validCourseIds.add(cid);
      if (!(cr.code in courseIdMap)) courseIdMap[cr.code] = cid;
    }

    const priorAssignMeta = {};
    for (const pa of await queryAll(
      db,
      'SELECT faculty_id, course_id, assigned_by_user_id, delegation_status, access_scope FROM faculty_course_assignments'
    )) {
      priorAssignMeta[`${pa.faculty_id}:${Number(pa.course_id)}`] = pa;
    }

    const userUpsertSql = `INSERT INTO users (id, email, password_hash, first_name, last_name, avatar_initials, role_id, school_id, program_code, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'faculty', ?, ?, 1, datetime('now'), datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         email = excluded.email,
         first_name = excluded.first_name,
         last_name = excluded.last_name,
         school_id = excluded.school_id,
         program_code = excluded.program_code,
         updated_at = datetime('now')`;

    const facUpsertSql = `INSERT INTO faculty_members (id, user_id, rank_title, cluster, status)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         user_id = excluded.user_id,
         rank_title = excluded.rank_title,
         cluster = excluded.cluster,
         status = excluded.status`;

    const assignInsertSql = `INSERT INTO faculty_course_assignments (faculty_id, course_id, assigned_by_user_id, delegation_status, access_scope, sort_order, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`;

    const userStmts = [];
    const facStmts = [];
    const assignStmts = [];
    const incomingFacSet = new Set();

    for (let idx = 0; idx < faculty.length; idx++) {
      const fm = faculty[idx] || {};
      const id = String(fm.id || `fac_${idx}`);
      incomingFacSet.add(id);

      const email = String(fm.email || `${id}@apc.edu.ph`).trim();
      const userId = String(
        fm.userId ||
          existingFacUser[id] ||
          userByEmail[email.toLowerCase()] ||
          `usr-${id.replace(/[^a-z0-9_-]+/gi, '-')}`
      );

      const fullName = String(fm.name || 'Faculty Member').trim() || 'Faculty Member';
      const spIdx = fullName.search(/\s+/);
      const firstPart = spIdx === -1 ? fullName : fullName.slice(0, spIdx);
      const restPart = spIdx === -1 ? '' : fullName.slice(spIdx).trimStart();
      const firstName = String(fm.firstName ?? firstPart);
      const lastName = String(fm.lastName ?? restPart);
      const initials = `${firstName.slice(0, 1)}${(lastName !== '' ? lastName : firstName).slice(0, 1)}`.toUpperCase();
      const sid = fm.school && schoolIds.has(String(fm.school)) ? String(fm.school) : 'soe';
      const prog = fm.programCode && progCodes.has(String(fm.programCode)) ? String(fm.programCode) : 'BSCpE';

      const pwHash = await makePasswordHash(userId, 'apc2026');
      userStmts.push(
        db.prepare(userUpsertSql).bind(userId, email, pwHash, firstName, lastName, initials, sid, prog)
      );
      userIds.add(userId);

      facStmts.push(
        db
          .prepare(facUpsertSql)
          .bind(id, userId, String(fm.rank || ''), String(fm.cluster || ''), String(fm.status || 'Active'))
      );

      assignStmts.push(db.prepare('DELETE FROM faculty_course_assignments WHERE faculty_id = ?').bind(id));

      const seenCourseIds = new Set();
      if (Array.isArray(fm.assignments) && fm.assignments.length) {
        fm.assignments.forEach((as, cIdx) => {
          if (!as || typeof as !== 'object') return;
          const cc = String(as.courseCode || '').trim();
          const cid =
            as.courseId !== undefined && as.courseId !== null && validCourseIds.has(Number(as.courseId))
              ? Number(as.courseId)
              : (courseIdMap[cc] ?? null);
          if (!cid || seenCourseIds.has(cid)) return;
          seenCourseIds.add(cid);
          const prev = priorAssignMeta[`${id}:${cid}`] || {};
          let ab = String(as.assignedByUserId ?? prev.assigned_by_user_id ?? 'usr-pd-bscpe');
          if (!userIds.has(ab)) ab = 'usr-pd-bscpe';
          assignStmts.push(
            db
              .prepare(assignInsertSql)
              .bind(
                id,
                cid,
                ab,
                String(as.delegationStatus ?? prev.delegation_status ?? 'Assigned'),
                String(as.accessScope ?? prev.access_scope ?? 'SO_Mapping'),
                cIdx
              )
          );
        });
      } else {
        const coursesList = fm.assignedCourses || fm.courses || [];
        coursesList.forEach((ccRaw, cIdx) => {
          const cc = String(ccRaw || '').trim();
          const cid = courseIdMap[cc] ?? null;
          if (!cid || seenCourseIds.has(cid)) return;
          seenCourseIds.add(cid);
          const prev = priorAssignMeta[`${id}:${cid}`] || {};
          let ab = String(prev.assigned_by_user_id ?? 'usr-pd-bscpe');
          if (!userIds.has(ab)) ab = 'usr-pd-bscpe';
          assignStmts.push(
            db
              .prepare(assignInsertSql)
              .bind(
                id,
                cid,
                ab,
                String(prev.delegation_status ?? 'Assigned'),
                String(prev.access_scope ?? 'SO_Mapping'),
                cIdx
              )
          );
        });
      }
    }

    await runBatchChunked(db, userStmts, 50);
    await runBatchChunked(db, facStmts, 50);
    await runBatchChunked(db, assignStmts, 50);

    if (!incomingFacSet.size) {
      await execRun(db, 'DELETE FROM faculty_members');
    } else {
      const toDelete = Object.keys(existingFacUser).filter((fid) => !incomingFacSet.has(fid));
      for (const chunk of chunkArray(toDelete, 50)) {
        const ph = chunk.map(() => '?').join(',');
        await execRun(db, `DELETE FROM faculty_members WHERE id IN (${ph})`, chunk);
      }
    }

    return jsonOk({ count: faculty.length, faculty: await fetchFacultyFull(db) });
  }

  return jsonError('Method not allowed', 405);
}

async function handleAudit(db, request) {
  const method = request.method;
  if (method === 'GET') {
    const reqUrl = new URL(request.url);
    const verify = reqUrl.searchParams.get('verify_chain') || reqUrl.searchParams.get('verifyChain');
    const auditLogs = await fetchAuditLogsFull(db);
    if (verify && verify !== '0' && verify !== 'false') {
      const chain = await verifyAuditLogChain(db);
      return jsonOk({ ...chain, auditLogs });
    }
    return jsonOk({ auditLogs });
  }

  if (method === 'POST') {
    const body = await readJsonBody(request);
    const entry = body.entry || body;
    if (!entry.action || !entry.entity) return jsonError('action and entity required', 400);

    let userId = null;
    if (entry.userId) {
      const r = await queryFirst(db, 'SELECT id FROM users WHERE id = ? LIMIT 1', [String(entry.userId)]);
      if (r && r.id) userId = r.id;
    }
    if (!userId && entry.email) {
      const r = await queryFirst(db, 'SELECT id FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1', [
        String(entry.email).trim(),
      ]);
      if (r && r.id) userId = r.id;
    }
    if (!userId && entry.role) {
      const roleStr = String(entry.role).trim().toLowerCase();
      const r = await queryFirst(
        db,
        'SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE LOWER(r.id) = ? OR LOWER(r.name) = ? ORDER BY u.id ASC LIMIT 1',
        [roleStr, roleStr]
      );
      if (r && r.id) {
        userId = r.id;
      } else if (roleStr.includes('admin')) {
        userId = 'usr-admin';
      } else if (roleStr.includes('executive') || roleStr === 'exd') {
        userId = 'usr-exd-soe';
      } else if (roleStr.includes('program director') || roleStr === 'pd') {
        userId = 'usr-pd-bscpe';
      } else if (roleStr.includes('faculty')) {
        userId = 'usr-fac-1';
      } else if (roleStr.includes('student')) {
        userId = 'usr-student-1';
      } else {
        userId = 'usr-system';
      }
    }
    if (!userId) userId = 'usr-system';

    const sysCand = String(entry.systemTypeId ?? entry.systemTypeCode ?? 'CMS');
    const sysRow = await queryFirst(
      db,
      'SELECT id FROM system_types WHERE id = ? OR UPPER(code) = UPPER(?) LIMIT 1',
      [sysCand, sysCand]
    );
    const sysTypeId = (sysRow && sysRow.id) || 'sys-cms';

    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const ts = String(entry.ts || entry.timestamp || nowStr);
    const targetType = String(entry.targetType || 'Curriculum');
    const recordId = entry.recordId !== undefined && entry.recordId !== null ? String(entry.recordId) : null;
    const actionText = String(entry.action);
    const entityText = String(entry.entity);
    const summaryText = String(entry.summary || entry.description || '');
    const prevHash = await fetchAuditChainTip(db);
    const hash = await computeAuditChainHash(prevHash, ts, userId, actionText, entityText, summaryText);

    const rawVerif = String(entry.verificationStatus ?? 'Verified').trim();
    const verifStatus = ['Verified', 'Unverified', 'Flagged'].includes(rawVerif)
      ? rawVerif
      : rawVerif === 'Pending'
        ? 'Unverified'
        : 'Verified';

    const snapRow = await queryFirst(
      db,
      `SELECT r.name AS role_name, COALESCE(u.school_id, p.school_id) AS school_id
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN programs p ON p.code = u.program_code
       WHERE u.id = ? LIMIT 1`,
      [userId]
    );
    const userRoleSnapshot = String((snapRow && snapRow.role_name) || entry.role || 'System');
    const schoolId = (snapRow && snapRow.school_id) || entry.schoolId || null;

    const insertLogStmt = db
      .prepare(
        `INSERT INTO audit_logs (record_hash, prev_record_hash, ts, user_id, user_role_snapshot, school_id, system_type_id, action, entity, target_type, record_id, summary, verification_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        hash,
        prevHash,
        ts,
        userId,
        userRoleSnapshot,
        schoolId,
        sysTypeId,
        actionText,
        entityText,
        targetType,
        recordId,
        summaryText,
        verifStatus
      );

    const diffStmts = [];
    const diffs = entry.diff ?? entry.diffs ?? null;
    if (Array.isArray(diffs)) {
      diffs.forEach((d, idx) => {
        if (!d || typeof d !== 'object') return;
        const field = String(d.field ?? d.fieldName ?? `field_${idx}`);
        const oldVal = d.old ?? d.oldVal ?? d.oldValue ?? null;
        const newVal = d.new ?? d.newVal ?? d.newValue ?? null;
        diffStmts.push(
          db
            .prepare(
              `INSERT INTO audit_log_diffs (audit_log_id, field_name, old_value, new_value, sort_order)
               VALUES ((SELECT id FROM audit_logs WHERE record_hash = ?), ?, ?, ?, ?)`
            )
            .bind(
              hash,
              field,
              oldVal !== null && oldVal !== undefined ? String(oldVal) : null,
              newVal !== null && newVal !== undefined ? String(newVal) : null,
              idx
            )
        );
      });
    }

    let logId = 0;
    if (diffStmts.length <= 49) {
      const batchRes = await db.batch([insertLogStmt, ...diffStmts]);
      logId = Number((batchRes[0] && batchRes[0].meta && batchRes[0].meta.last_row_id) || 0);
    } else {
      const firstChunk = diffStmts.slice(0, 49);
      const batchRes = await db.batch([insertLogStmt, ...firstChunk]);
      logId = Number((batchRes[0] && batchRes[0].meta && batchRes[0].meta.last_row_id) || 0);
      await runBatchChunked(db, diffStmts.slice(49), 50);
    }

    return jsonOk({ id: logId, hash, prevHash, verificationStatus: verifStatus }, 201);
  }

  if (method === 'PATCH' || method === 'PUT') {
    const body = await readJsonBody(request);
    const id = body.id ?? null;
    const hash = body.hash !== undefined && body.hash !== null ? String(body.hash).trim() : null;
    const rawNewStatus = String(body.verificationStatus ?? 'Verified').trim();
    const newStatus = ['Verified', 'Unverified', 'Flagged'].includes(rawNewStatus)
      ? rawNewStatus
      : rawNewStatus === 'Pending'
        ? 'Unverified'
        : 'Verified';

    const isNumericId = id !== null && id !== '' && /^\d+$/.test(String(id).trim());
    let res;
    if (isNumericId) {
      res = await execRun(db, 'UPDATE audit_logs SET verification_status = ? WHERE id = ?', [newStatus, Number(id)]);
    } else if (hash) {
      res = await execRun(db, 'UPDATE audit_logs SET verification_status = ? WHERE record_hash = ?', [newStatus, hash]);
    } else {
      return jsonError('id or hash required', 400);
    }

    if (!res.meta || Number(res.meta.changes || 0) === 0) {
      const chk = isNumericId
        ? await queryFirst(db, 'SELECT id FROM audit_logs WHERE id = ?', [Number(id)])
        : await queryFirst(db, 'SELECT id FROM audit_logs WHERE record_hash = ?', [hash]);
      if (!chk) {
        return jsonError('Audit log entry not found', 404);
      }
    }

    const all = await fetchAuditLogsFull(db);
    const updated =
      all.find(
        (item) => (isNumericId && Number(item.id) === Number(id)) || (hash && item.hash === hash)
      ) || null;

    return jsonOk({ verified: true, entry: updated });
  }

  return jsonError('Method not allowed', 405);
}

function resolveLetterCode(k) {
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const trim = String(k || '').trim().toLowerCase();
  if (/^\d+$/.test(trim)) {
    const idx = Number(trim) - 1;
    if (idx >= 0 && idx < 26) return letters[idx];
  }
  return trim.replace(/[^a-z0-9]+/g, '') || 'a';
}

async function ensureOutcomeDefinition(db, table, versionId, letterCode, idx) {
  if (table === 'obe_graduate_attributes') {
    const defId = `GA-${letterCode}`;
    await execRun(db, 'INSERT OR IGNORE INTO ga_definitions (id, letter_code, code, governing_level, sort_order) VALUES (?, ?, ?, ?, ?)', [defId, letterCode, defId, 'Institutional', idx]);
    return defId;
  }
  const vRow = await queryOne(db, 'SELECT COALESCE(program_code, ?) AS pc FROM obe_versions WHERE id = ? LIMIT 1', ['BSCpE', versionId]);
  const prog = (vRow && vRow.pc) || 'BSCpE';
  if (table === 'obe_peos') {
    const defId = `${prog}:PEO-${letterCode}`;
    await execRun(db, 'INSERT OR IGNORE INTO peo_definitions (id, program_code, letter_code, code, sort_order) VALUES (?, ?, ?, ?, ?)', [defId, prog, letterCode, `PEO-${letterCode}`, idx]);
    return defId;
  }
  const defId = `${prog}:SO-${letterCode}`;
  await execRun(db, 'INSERT OR IGNORE INTO so_definitions (id, program_code, letter_code, code, sort_order) VALUES (?, ?, ?, ?, ?)', [defId, prog, letterCode, `SO-${letterCode}`, idx]);
  return defId;
}

async function syncObeItemsTable(db, table, versionId, items) {
  const incomingKeys = new Set(items.map((it, idx) => String((it && it.id) ?? idx + 1)));
  if (!incomingKeys.size) {
    await execRun(db, `DELETE FROM ${table} WHERE version_id = ?`, [versionId]);
  } else {
    const existing = await queryAll(db, `SELECT item_key FROM ${table} WHERE version_id = ?`, [versionId]);
    const toDelete = existing.map((r) => String(r.item_key)).filter((k) => !incomingKeys.has(k));
    for (const chunk of chunkArray(toDelete, 50)) {
      const ph = chunk.map(() => '?').join(',');
      await execRun(db, `DELETE FROM ${table} WHERE version_id = ? AND item_key IN (${ph})`, [versionId, ...chunk]);
    }
  }

  const vMeta = (await queryOne(db, 'SELECT version_year, is_locked FROM obe_versions WHERE id = ? LIMIT 1', [versionId])) || {};
  const verYear = Number(vMeta.version_year || new Date().getFullYear());
  const isLocked = Number(vMeta.is_locked || 0);
  const defCol = table === 'obe_graduate_attributes' ? 'ga_definition_id' : (table === 'obe_peos' ? 'peo_definition_id' : 'so_definition_id');

  const getVerNum = async (defId, itemId) => {
    const cur = await queryOne(db, `SELECT item_version_number FROM ${table} WHERE id = ? LIMIT 1`, [itemId]);
    if (cur && cur.item_version_number !== null && cur.item_version_number !== undefined) return Number(cur.item_version_number);
    const mx = await queryOne(db, `SELECT COALESCE(MAX(item_version_number), 0) AS m FROM ${table} WHERE ${defCol} = ?`, [defId]);
    return Number((mx && mx.m) || 0) + 1;
  };

  const stmts = [];
  if (table === 'obe_graduate_attributes') {
    const upsertSql = `INSERT INTO obe_graduate_attributes (id, ga_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, domain, title, description, governing_level, core_value_focus, status, is_locked, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         letter_code = excluded.letter_code, code = excluded.code, domain = excluded.domain, title = excluded.title, description = excluded.description,
         governing_level = excluded.governing_level, core_value_focus = excluded.core_value_focus, status = excluded.status, sort_order = excluded.sort_order`;
    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      const k = String((it && it.id) ?? idx + 1);
      const letCode = resolveLetterCode(k);
      const defId = await ensureOutcomeDefinition(db, table, versionId, letCode, idx);
      const itemId = `${versionId}:${k}`;
      const vNum = await getVerNum(defId, itemId);
      const codeStr = String((it && it.code) || `GA-${letCode}`);
      stmts.push(db.prepare(upsertSql).bind(
        itemId, defId, versionId, k, letCode, codeStr, vNum, `${codeStr} v${vNum}`, verYear,
        String((it && (it.domain ?? it.category)) || ''), String((it && it.title) || ''), String((it && (it.desc ?? it.description)) || ''),
        String((it && it.governingLevel) || 'Institutional'), String((it && it.coreValueFocus) || ''), String((it && it.status) || 'Active'), isLocked, idx
      ));
    }
  } else if (table === 'obe_student_outcomes') {
    const upsertSql = `INSERT INTO obe_student_outcomes (id, so_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, domain, title, description, target_horizon, statutory_basis, status, is_locked, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         letter_code = excluded.letter_code, code = excluded.code, domain = excluded.domain, title = excluded.title, description = excluded.description,
         target_horizon = excluded.target_horizon, statutory_basis = excluded.statutory_basis, status = excluded.status, sort_order = excluded.sort_order`;
    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      const k = String((it && it.id) ?? idx + 1);
      const letCode = resolveLetterCode(k);
      const defId = await ensureOutcomeDefinition(db, table, versionId, letCode, idx);
      const itemId = `${versionId}:${k}`;
      const vNum = await getVerNum(defId, itemId);
      const codeStr = String((it && it.code) || `SO-${letCode}`);
      stmts.push(db.prepare(upsertSql).bind(
        itemId, defId, versionId, k, letCode, codeStr, vNum, `${codeStr} v${vNum}`, verYear,
        String((it && it.domain) || ''), String((it && it.title) || ''), String((it && (it.desc ?? it.description)) || ''),
        String((it && it.targetHorizon) || 'By Graduation'), String((it && it.statutoryBasis) || 'CHED CMO No. 92, s. 2017 § 6.2'),
        String((it && it.status) || 'Active'), isLocked, idx
      ));
    }
  } else {
    const upsertSql = `INSERT INTO ${table} (id, peo_definition_id, version_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, domain, title, description, status, is_locked, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         letter_code = excluded.letter_code, code = excluded.code, domain = excluded.domain, title = excluded.title, description = excluded.description, status = excluded.status, sort_order = excluded.sort_order`;
    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      const k = String((it && it.id) ?? idx + 1);
      const letCode = resolveLetterCode(k);
      const defId = await ensureOutcomeDefinition(db, table, versionId, letCode, idx);
      const itemId = `${versionId}:${k}`;
      const vNum = await getVerNum(defId, itemId);
      const codeStr = String((it && it.code) || `PEO-${letCode}`);
      stmts.push(db.prepare(upsertSql).bind(
        itemId, defId, versionId, k, letCode, codeStr, vNum, `${codeStr} v${vNum}`, verYear,
        String((it && it.domain) || ''), String((it && it.title) || ''), String((it && (it.desc ?? it.description)) || ''),
        String((it && it.status) || 'Active'), isLocked, idx
      ));
    }
  }

  await runBatchChunked(db, stmts, 50);
}

async function handleObe(db, request, url) {
  const method = request.method;
  if (method === 'GET') {
    const activeGaId = url.searchParams.get('gaVersionId') || (await resolveObeActiveVersion(db, 'ga', 'GA-2024'));
    const activePeoId = url.searchParams.get('peoVersionId') || (await resolveObeActiveVersion(db, 'peo', 'PEO-2026'));
    const activeSoId = url.searchParams.get('soVersionId') || (await resolveObeActiveVersion(db, 'so', 'SO-2026'));

    const [, itemsByVer, mvvStatements] = await buildObeVersionsPayload(db);
    const { soPeoMappings, peoGaMappings } = await fetchObeMappings(db);

    const iedProgram = url.searchParams.get('program') || '';
    const iedAudit = await fetchObeIedAudit(db, iedProgram);

    return jsonOk({
      gas: (itemsByVer.ga && itemsByVer.ga[activeGaId]) || [],
      peos: (itemsByVer.peo && itemsByVer.peo[activePeoId]) || [],
      sos: (itemsByVer.so && itemsByVer.so[activeSoId]) || [],
      mvvStatements,
      soPeoMappings,
      peoGaMappings,
      iedAudit,
    });
  }

  if (method === 'POST' || method === 'PUT') {
    const body = await readJsonBody(request);
    if (body && body.action === 'create_item_version') {
      const domain = String(body.domain || '').trim().toLowerCase();
      const defId = String(body.definitionId || '').trim();
      const cfgMap = {
        ga:  { def: 'ga_definitions',  tbl: 'obe_graduate_attributes', col: 'ga_definition_id' },
        peo: { def: 'peo_definitions', tbl: 'obe_peos',                col: 'peo_definition_id' },
        so:  { def: 'so_definitions',  tbl: 'obe_student_outcomes',    col: 'so_definition_id' },
        clo: { def: 'clo_definitions', tbl: 'course_learning_outcomes',col: 'clo_definition_id' },
      };
      const cfg = cfgMap[domain];
      if (!cfg || !defId) return jsonError('Valid domain (ga, peo, so, clo) and definitionId are required', 400);
      const defRow = await queryOne(db, `SELECT * FROM ${cfg.def} WHERE id = ? LIMIT 1`, [defId]);
      if (!defRow) return jsonError(`Definition '${defId}' not found`, 404);
      const mxRow = await queryOne(db, `SELECT COALESCE(MAX(item_version_number), 0) AS m FROM ${cfg.tbl} WHERE ${cfg.col} = ?`, [defId]);
      const nextNum = Number((mxRow && mxRow.m) || 0) + 1;
      const code = String(defRow.code);
      const letCode = String(defRow.letter_code);
      const newLabel = `${code} v${nextNum}`;
      const newId = `${defId}:v${nextNum}`;
      const verYear = Number.isFinite(Number(body.versionYear)) ? Number(body.versionYear) : new Date().getFullYear();
      const parentItemId = body.parentItemId ? String(body.parentItemId) : null;

      if (domain === 'clo') {
        await execRun(db,
          `INSERT INTO course_learning_outcomes
           (id, clo_definition_id, clo_version_id, course_id, item_key, letter_code, code,
            item_version_number, item_version_label, version_year, parent_item_id, statement, cognitive_level, status, is_locked, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
          [newId, defId, body.versionId ? String(body.versionId) : null, Number(defRow.course_id), letCode, letCode, code, nextNum, newLabel, verYear, parentItemId, String(body.statement ?? body.title ?? ''), String(body.cognitiveLevel ?? 'Apply'), String(body.status ?? 'Draft Variant'), Number(defRow.sort_order || 0)]
        );
      } else if (domain === 'ga') {
        await execRun(db,
          `INSERT INTO obe_graduate_attributes
           (id, ga_definition_id, version_id, item_key, letter_code, code,
            item_version_number, item_version_label, version_year, parent_item_id, domain, title, description, governing_level, core_value_focus, status, is_locked, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
          [newId, defId, body.versionId ? String(body.versionId) : null, String(Number(defRow.sort_order || 0) + 1), letCode, code, nextNum, newLabel, verYear, parentItemId, String(body.itemDomain ?? ''), String(body.title ?? ''), String(body.description ?? body.desc ?? ''), String(defRow.governing_level || 'Institutional'), String(body.coreValueFocus ?? ''), String(body.status ?? 'Draft Variant'), Number(defRow.sort_order || 0)]
        );
      } else if (domain === 'peo') {
        await execRun(db,
          `INSERT INTO obe_peos
           (id, peo_definition_id, version_id, item_key, letter_code, code,
            item_version_number, item_version_label, version_year, parent_item_id, domain, title, description, status, is_locked, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
          [newId, defId, body.versionId ? String(body.versionId) : null, String(Number(defRow.sort_order || 0) + 1), letCode, code, nextNum, newLabel, verYear, parentItemId, String(body.itemDomain ?? ''), String(body.title ?? ''), String(body.description ?? body.desc ?? ''), String(body.status ?? 'Draft Variant'), Number(defRow.sort_order || 0)]
        );
      } else {
        await execRun(db,
          `INSERT INTO obe_student_outcomes
           (id, so_definition_id, version_id, item_key, letter_code, code,
            item_version_number, item_version_label, version_year, parent_item_id, domain, title, description, target_horizon, statutory_basis, status, is_locked, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
          [newId, defId, body.versionId ? String(body.versionId) : null, letCode, letCode, code, nextNum, newLabel, verYear, parentItemId, String(body.itemDomain ?? ''), String(body.title ?? ''), String(body.description ?? body.desc ?? ''), String(body.targetHorizon ?? 'By Graduation'), String(body.statutoryBasis ?? 'CHED CMO No. 92, s. 2017 § 6.2'), String(body.status ?? 'Draft Variant'), Number(defRow.sort_order || 0)]
        );
      }
      return jsonOk({ created: true, itemId: newId, itemVersionNumber: nextNum, itemVersionLabel: newLabel });
    }
    if (Array.isArray(body.gas)) {
      const verId = String(body.gaVersionId ?? (await resolveObeActiveVersion(db, 'ga', 'GA-2024')));
      await assertObeVersionUnlocked(db, verId);
      await syncObeItemsTable(db, 'obe_graduate_attributes', verId, body.gas);
    }
    if (Array.isArray(body.peos)) {
      const verId = String(body.peoVersionId ?? (await resolveObeActiveVersion(db, 'peo', 'PEO-2026')));
      await assertObeVersionUnlocked(db, verId);
      await syncObeItemsTable(db, 'obe_peos', verId, body.peos);
    }
    if (Array.isArray(body.sos)) {
      const verId = String(body.soVersionId ?? (await resolveObeActiveVersion(db, 'so', 'SO-2026')));
      await assertObeVersionUnlocked(db, verId);
      await syncObeItemsTable(db, 'obe_student_outcomes', verId, body.sos);
    }

    if (Array.isArray(body.mvvStatements)) {
      const mvvVerId = String(body.mvvVersionId ?? (await resolveObeActiveVersion(db, 'mvv', 'MVV-2025')));
      await assertObeVersionUnlocked(db, mvvVerId);
      const mvvSql = `INSERT INTO obe_mvv_statements (id, version_id, item_key, code, statement_type, title, statement_text, status, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           code = excluded.code,
           statement_type = excluded.statement_type,
           title = excluded.title,
           statement_text = excluded.statement_text,
           status = excluded.status,
           sort_order = excluded.sort_order`;
      const stmts = body.mvvStatements.map((ms, idx) => {
        const vId = String((ms && ms.versionId) ?? mvvVerId);
        const iKey = String((ms && (ms.itemKey ?? ms.id)) ?? `stmt_${idx}`);
        const stmtId = String((ms && ms.id) ?? `${vId}:${iKey}`);
        return db.prepare(mvvSql).bind(
          stmtId,
          vId,
          iKey,
          String((ms && ms.code) || iKey.toUpperCase()),
          String((ms && ms.statementType) || 'core_value'),
          String((ms && ms.title) || ''),
          String((ms && (ms.statementText ?? ms.text)) || ''),
          String((ms && ms.status) || 'Active'),
          Number((ms && ms.sortOrder) ?? idx)
        );
      });
      await runBatchChunked(db, stmts, 50);
    }

    if (body.soPeoLinks && typeof body.soPeoLinks === 'object' && !Array.isArray(body.soPeoLinks)) {
      const soVer = String(body.soVersionId ?? (await resolveObeActiveVersion(db, 'so', 'SO-2026')));
      const peoVer = String(body.peoVersionId ?? (await resolveObeActiveVersion(db, 'peo', 'PEO-2026')));
      let mapId = String(body.curriculumMapId || '').trim();
      if (!mapId) {
        const mr = await queryFirst(db, 'SELECT id FROM curriculum_maps WHERE so_version_id = ? AND peo_version_id = ? ORDER BY map_year DESC LIMIT 1', [soVer, peoVer]);
        mapId = (mr && mr.id) || 'CM-BSCpE-2026';
      }
      await assertCurriculumMapUnlocked(db, mapId);

      const soMap = {};
      for (const r of await queryAll(db, 'SELECT id, item_key FROM obe_student_outcomes WHERE version_id = ?', [soVer])) {
        soMap[String(r.item_key).toLowerCase()] = r.id;
      }
      const peoMap = {};
      for (const r of await queryAll(db, 'SELECT id, item_key FROM obe_peos WHERE version_id = ?', [peoVer])) {
        peoMap[String(r.item_key)] = r.id;
      }

      if (Object.keys(soMap).length && Object.keys(peoMap).length) {
        await execRun(db, 'DELETE FROM so_peo_mappings WHERE curriculum_map_id = ?', [mapId]);

        const insSql = `INSERT INTO so_peo_mappings (curriculum_map_id, so_id, peo_id, alignment_notes) VALUES (?, ?, ?, ?)
           ON CONFLICT(curriculum_map_id, so_id, peo_id) DO UPDATE SET alignment_notes = excluded.alignment_notes`;
        const stmts = [];
        for (const [soKey, peoKeys] of Object.entries(body.soPeoLinks)) {
          const soId = soMap[String(soKey).toLowerCase()] ?? soMap[soKey] ?? null;
          if (!soId || !Array.isArray(peoKeys)) continue;
          for (const pk of peoKeys) {
            const peoId = peoMap[String(pk)] ?? null;
            if (peoId) stmts.push(db.prepare(insSql).bind(mapId, soId, peoId, 'UI matrix mapping'));
          }
        }
        await runBatchChunked(db, stmts, 50);
      }
    }

    if (body.peoGaLinks && typeof body.peoGaLinks === 'object' && !Array.isArray(body.peoGaLinks)) {
      const peoVer = String(body.peoVersionId ?? (await resolveObeActiveVersion(db, 'peo', 'PEO-2026')));
      const gaVer = String(body.gaVersionId ?? (await resolveObeActiveVersion(db, 'ga', 'GA-2024')));
      let mapId = String(body.curriculumMapId || '').trim();
      if (!mapId) {
        const mr = await queryFirst(db, 'SELECT id FROM curriculum_maps WHERE peo_version_id = ? AND ga_version_id = ? ORDER BY map_year DESC LIMIT 1', [peoVer, gaVer]);
        mapId = (mr && mr.id) || 'CM-BSCpE-2026';
      }
      await assertCurriculumMapUnlocked(db, mapId);

      const peoMap = {};
      for (const r of await queryAll(db, 'SELECT id, item_key FROM obe_peos WHERE version_id = ?', [peoVer])) {
        peoMap[String(r.item_key)] = r.id;
      }
      const gaMap = {};
      for (const r of await queryAll(db, 'SELECT id, item_key FROM obe_graduate_attributes WHERE version_id = ?', [gaVer])) {
        gaMap[String(r.item_key)] = r.id;
      }

      if (Object.keys(peoMap).length && Object.keys(gaMap).length) {
        await execRun(db, 'DELETE FROM peo_ga_mappings WHERE curriculum_map_id = ?', [mapId]);

        const insSql = `INSERT INTO peo_ga_mappings (curriculum_map_id, peo_id, ga_id, alignment_notes) VALUES (?, ?, ?, ?)
           ON CONFLICT(curriculum_map_id, peo_id, ga_id) DO UPDATE SET alignment_notes = excluded.alignment_notes`;
        const stmts = [];
        for (const [peoKey, gaKeys] of Object.entries(body.peoGaLinks)) {
          const peoId = peoMap[String(peoKey)] ?? null;
          if (!peoId || !Array.isArray(gaKeys)) continue;
          for (const gk of gaKeys) {
            const gaId = gaMap[String(gk)] ?? null;
            if (gaId) stmts.push(db.prepare(insSql).bind(mapId, peoId, gaId, 'UI matrix mapping'));
          }
        }
        await runBatchChunked(db, stmts, 50);
      }
    }

    return jsonOk({ updated: true });
  }

  return jsonError('Method not allowed', 405);
}

async function upsertCurriculumEdition(db, ed) {
  const code = String((ed && ed.code) || '').trim();
  if (!code) throw new HttpError('Edition code is required', 400);

  const progCodes = new Set((await queryAll(db, 'SELECT code FROM programs')).map((r) => r.code));
  const sysTypes = {};
  for (const st of await queryAll(db, 'SELECT id, code FROM system_types')) {
    sysTypes[st.id] = st.id;
    sysTypes[st.code] = st.id;
  }
  const edCodes = new Set((await queryAll(db, 'SELECT code FROM curriculum_editions')).map((r) => r.code));

  let prog = String(ed.programCode ?? ed.program_code ?? 'BSCpE');
  if (!progCodes.has(prog)) prog = 'BSCpE';
  const sysRaw = String(ed.systemTypeId ?? ed.system_type_id ?? ed.systemTypeCode ?? 'sys-cms');
  const sysId = sysTypes[sysRaw] || 'sys-cms';
  const clonedFrom = ed.clonedFromCode && edCodes.has(String(ed.clonedFromCode)) ? String(ed.clonedFromCode) : null;

  const curRow = await queryFirst(db, 'SELECT is_locked, curriculum_map_id FROM curriculum_editions WHERE code = ? LIMIT 1', [code]);
  if (curRow && Number(curRow.is_locked) === 1) {
    throw new HttpError(`Curriculum edition '${code}' is locked and cannot be modified.`, 409);
  }
  let cmapId = ed.curriculumMapId ?? ed.curriculum_map_id ?? (curRow ? curRow.curriculum_map_id : null) ?? null;
  if (cmapId) {
    const chk = await queryFirst(db, 'SELECT id FROM curriculum_maps WHERE id = ? LIMIT 1', [String(cmapId)]);
    if (!chk) cmapId = null;
  } else {
    cmapId = null;
  }
  const yrMatch = code.match(/(\d{4})/);
  const verYear = Number.isFinite(Number(ed.versionYear)) ? Number(ed.versionYear) : yrMatch ? Number(yrMatch[1]) : null;
  const revDesc = String(ed.revisionDescription ?? ed.revision_description ?? '').trim() || null;
  const isLocked = ed.isLocked || ed.is_locked ? 1 : 0;
  const lockedAt = isLocked ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null;

  await execRun(
    db,
    `INSERT INTO curriculum_editions (code, program_code, system_type_id, curriculum_map_id, version_year, title, academic_years, revision_description, status, is_locked, locked_at, cloned_from_code, description, effective_date, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
     ON CONFLICT(code) DO UPDATE SET
       program_code = excluded.program_code,
       system_type_id = excluded.system_type_id,
       curriculum_map_id = excluded.curriculum_map_id,
       version_year = excluded.version_year,
       title = excluded.title,
       academic_years = excluded.academic_years,
       revision_description = excluded.revision_description,
       status = excluded.status,
       is_locked = excluded.is_locked,
       locked_at = excluded.locked_at,
       cloned_from_code = excluded.cloned_from_code,
       description = excluded.description,
       effective_date = excluded.effective_date,
       updated_at = datetime('now')`,
    [
      code,
      prog,
      sysId,
      cmapId,
      verYear,
      String(ed.title ?? `${code} Curriculum`),
      String(ed.academicYears ?? ed.academic_years ?? 'AY 2026–2030'),
      revDesc,
      String(ed.status ?? 'Draft'),
      isLocked,
      lockedAt,
      clonedFrom,
      String(ed.description ?? ''),
      ed.effectiveDate ?? ed.effective_date ?? null,
    ]
  );

  const cloneSource = String(ed.cloneCoursesFrom || '').trim();
  if (cloneSource && edCodes.has(cloneSource) && cloneSource !== code) {
    const cntRow = await queryFirst(db, 'SELECT COUNT(*) AS cnt FROM courses WHERE edition_code = ?', [code]);
    if (Number((cntRow && cntRow.cnt) || 0) === 0) {
      const srcCourses = await queryAll(db, 'SELECT * FROM courses WHERE edition_code = ? ORDER BY id ASC', [cloneSource]);
      const insCourseSql = `INSERT INTO courses (edition_code, category_id, ched_benchmark_id, row_num, year, term, col_num, code, title, description, units, lec, lab)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
      const courseStmts = srcCourses.map((sc) =>
        db
          .prepare(insCourseSql)
          .bind(
            code,
            sc.category_id,
            sc.ched_benchmark_id ?? null,
            sc.row_num ?? null,
            Number(sc.year),
            Number(sc.term),
            sc.col_num ?? null,
            sc.code,
            sc.title,
            sc.description ?? null,
            Number(sc.units),
            Number(sc.lec),
            Number(sc.lab)
          )
      );
      await runBatchChunked(db, courseStmts, 50);

      const newCourses = await queryAll(db, 'SELECT id, code FROM courses WHERE edition_code = ?', [code]);
      const newIdByCode = {};
      for (const nc of newCourses) newIdByCode[nc.code] = Number(nc.id);

      const oldToNewId = {};
      for (const sc of srcCourses) {
        if (sc.code in newIdByCode) oldToNewId[Number(sc.id)] = newIdByCode[sc.code];
      }

      if (Object.keys(oldToNewId).length) {
        const reqRows = await queryAll(
          db,
          'SELECT cr.* FROM course_requisites cr JOIN courses c ON c.id = cr.course_id WHERE c.edition_code = ?',
          [cloneSource]
        );
        const reqStmts = [];
        for (const rq of reqRows) {
          const newC = oldToNewId[Number(rq.course_id)];
          const newT = oldToNewId[Number(rq.target_course_id)];
          if (newC && newT) {
            reqStmts.push(
              db
                .prepare('INSERT INTO course_requisites (course_id, target_course_id, kind, sort_order) VALUES (?, ?, ?, ?)')
                .bind(newC, newT, rq.kind, Number(rq.sort_order || 0))
            );
          }
        }
        await runBatchChunked(db, reqStmts, 50);

        const csoRows = await queryAll(
          db,
          'SELECT csm.* FROM course_so_mappings csm JOIN courses c ON c.id = csm.course_id WHERE c.edition_code = ?',
          [cloneSource]
        );
        const csoStmts = [];
        for (const cm of csoRows) {
          const newC = oldToNewId[Number(cm.course_id)];
          if (newC) {
            csoStmts.push(
              db.prepare('INSERT INTO course_so_mappings (course_id, so_id, level) VALUES (?, ?, ?)').bind(newC, cm.so_id, cm.level)
            );
          }
        }
        await runBatchChunked(db, csoStmts, 50);
      }
    }
  }

  return code;
}

async function handleVersions(db, request) {
  const method = request.method;
  if (method === 'GET') {
    const maps = await fetchCurriculumMaps(db);
    const [versions, , mvvStatements] = await buildObeVersionsPayload(db);
    const curriculumEditions = await queryAll(db, 'SELECT * FROM v_curriculum_edition_summary ORDER BY code DESC');
    const approvalRequests = await fetchApprovalRequests(db);
    return jsonOk({
      curriculumMaps: maps,
      versions,
      mvvStatements,
      curriculumEditions,
      approvalRequests,
    });
  }

  if (method === 'POST' || method === 'PUT') {
    const body = await readJsonBody(request);
    const action = String(body.action || '').trim().toLowerCase();

    if (['submit_approval', 'approve', 'return'].includes(action)) {
      const targetType = String(body.targetType || 'curriculum_edition');
      const rawEditionCode = targetType === 'curriculum_edition' ? String(body.editionCode || '').trim() : null;
      let editionCode = null;
      let edRow = null;
      if (targetType === 'curriculum_edition' && rawEditionCode) {
        edRow = await queryOne(db, 'SELECT code, is_locked, status, curriculum_map_id FROM curriculum_editions WHERE code = ? LIMIT 1', [rawEditionCode]);
        if (!edRow) {
          const altCode = rawEditionCode.replace(/^([A-Za-z]+)-(\d{4})$/, '$1$2');
          if (altCode !== rawEditionCode) {
            edRow = await queryOne(db, 'SELECT code, is_locked, status, curriculum_map_id FROM curriculum_editions WHERE code = ? LIMIT 1', [altCode]);
          }
        }
        if (!edRow) return jsonError(`Curriculum edition '${rawEditionCode}' not found`, 404);
        editionCode = String(edRow.code);
      }

      const cmapId = targetType === 'curriculum_map' ? String(body.curriculumMapId || '').trim() : null;
      let mapRow = null;
      if (targetType === 'curriculum_map' && cmapId) {
        mapRow = await queryOne(db, 'SELECT id, is_locked, status FROM curriculum_maps WHERE id = ? LIMIT 1', [cmapId]);
        if (!mapRow) return jsonError(`Curriculum map '${cmapId}' not found`, 404);
      }

      if (targetType === 'curriculum_edition' && !editionCode) return jsonError('editionCode is required', 400);
      if (targetType === 'curriculum_map' && !cmapId) return jsonError('curriculumMapId is required', 400);

      const actorId = String(body.userId || 'usr-pd-bscpe').trim();
      const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');

      if (action === 'submit_approval') {
        if ((edRow && Number(edRow.is_locked) === 1) || (mapRow && Number(mapRow.is_locked) === 1)) {
          return jsonError('Locked records cannot be submitted for approval.', 409);
        }
        const schoolId = String(body.schoolId || 'soe').trim();
        const notes = String(body.notes || '');
        const existingPending = targetType === 'curriculum_edition'
          ? await queryOne(db, "SELECT id FROM approval_requests WHERE target_type = 'curriculum_edition' AND edition_code = ? AND status = 'Pending' LIMIT 1", [editionCode])
          : await queryOne(db, "SELECT id FROM approval_requests WHERE target_type = 'curriculum_map' AND curriculum_map_id = ? AND status = 'Pending' LIMIT 1", [cmapId]);
        let reqId;
        if (existingPending && existingPending.id) {
          reqId = String(existingPending.id);
          await execRun(db, "UPDATE approval_requests SET submitted_by_user_id = ?, submitted_at = datetime('now'), submission_notes = ? WHERE id = ?", [actorId, notes, reqId]);
        } else {
          reqId = `APR-${Date.now().toString(36).toUpperCase()}`;
          await execRun(
            db,
            `INSERT INTO approval_requests (id, target_type, edition_code, curriculum_map_id, school_id, submitted_by_user_id, submitted_at, status, submission_notes)
             VALUES (?, ?, ?, ?, ?, ?, datetime('now'), 'Pending', ?)`,
            [reqId, targetType, editionCode, cmapId, schoolId, actorId, notes]
          );
        }
        if (targetType === 'curriculum_edition' && editionCode) {
          await execRun(db, "UPDATE curriculum_editions SET status = 'Pending Approval', updated_at = datetime('now') WHERE code = ? AND is_locked = 0", [editionCode]);
        } else if (targetType === 'curriculum_map' && cmapId) {
          await execRun(db, "UPDATE curriculum_maps SET status = 'Pending Approval' WHERE id = ? AND is_locked = 0", [cmapId]);
        }
        return jsonOk({
          id: reqId,
          status: 'Pending',
          approvalRequests: await fetchApprovalRequests(db),
          curriculumEditions: await queryAll(db, 'SELECT * FROM v_curriculum_edition_summary ORDER BY code DESC'),
          curriculumMaps: await fetchCurriculumMaps(db),
        });
      }
      if (action === 'approve') {
        const reqId = String(body.requestId || '').trim();
        const remarks = String(body.remarks || 'Approved and locked by Executive Director.');
        const schoolId = String(body.schoolId || 'soe').trim();
        let updated = false;
        if (reqId) {
          await execRun(db, "UPDATE approval_requests SET status = 'Approved', reviewed_by_user_id = ?, reviewed_at = datetime('now'), review_remarks = ? WHERE id = ?", [actorId, remarks, reqId]);
          updated = true;
        } else {
          const openRow = targetType === 'curriculum_edition'
            ? await queryOne(db, "SELECT id FROM approval_requests WHERE target_type = 'curriculum_edition' AND edition_code = ? AND status = 'Pending' LIMIT 1", [editionCode])
            : await queryOne(db, "SELECT id FROM approval_requests WHERE target_type = 'curriculum_map' AND curriculum_map_id = ? AND status = 'Pending' LIMIT 1", [cmapId]);
          if (openRow && openRow.id) {
            await execRun(db, "UPDATE approval_requests SET status = 'Approved', reviewed_by_user_id = ?, reviewed_at = datetime('now'), review_remarks = ? WHERE id = ?", [actorId, remarks, openRow.id]);
            updated = true;
          }
        }
        if (!updated) {
          const newReqId = `APR-${Date.now().toString(36).toUpperCase()}`;
          await execRun(
            db,
            `INSERT INTO approval_requests (id, target_type, edition_code, curriculum_map_id, school_id, submitted_by_user_id, submitted_at, status, reviewed_by_user_id, reviewed_at, submission_notes, review_remarks)
             VALUES (?, ?, ?, ?, ?, ?, datetime('now'), 'Approved', ?, datetime('now'), 'Direct Executive Director approval.', ?)`,
            [newReqId, targetType, editionCode, cmapId, schoolId, actorId, actorId, remarks]
          );
        }
        if (targetType === 'curriculum_edition' && editionCode) {
          await execRun(db, "UPDATE curriculum_editions SET status = 'Active', is_locked = 1, locked_at = datetime('now'), updated_at = datetime('now') WHERE code = ?", [editionCode]);
          if (body.approveLinkedMap && edRow && edRow.curriculum_map_id) {
            await execRun(db, "UPDATE curriculum_maps SET status = 'ACTIVE', is_locked = 1, locked_at = datetime('now'), approved_by_user_id = ? WHERE id = ?", [actorId, String(edRow.curriculum_map_id)]);
          }
        } else if (targetType === 'curriculum_map' && cmapId) {
          await execRun(db, "UPDATE curriculum_maps SET status = 'ACTIVE', is_locked = 1, locked_at = datetime('now'), approved_by_user_id = ? WHERE id = ?", [actorId, cmapId]);
        }
        return jsonOk({
          status: 'Approved',
          lockedAt: nowIso,
          approvalRequests: await fetchApprovalRequests(db),
          curriculumEditions: await queryAll(db, 'SELECT * FROM v_curriculum_edition_summary ORDER BY code DESC'),
          curriculumMaps: await fetchCurriculumMaps(db),
        });
      }
      const reqId = String(body.requestId || '').trim();
      const remarks = String(body.remarks || 'Returned for revision.');
      if (reqId) {
        await execRun(db, "UPDATE approval_requests SET status = 'Returned', reviewed_by_user_id = ?, reviewed_at = datetime('now'), review_remarks = ? WHERE id = ?", [actorId, remarks, reqId]);
      } else if (targetType === 'curriculum_edition') {
        await execRun(db, "UPDATE approval_requests SET status = 'Returned', reviewed_by_user_id = ?, reviewed_at = datetime('now'), review_remarks = ? WHERE target_type = 'curriculum_edition' AND edition_code = ? AND status = 'Pending'", [actorId, remarks, editionCode]);
      } else {
        await execRun(db, "UPDATE approval_requests SET status = 'Returned', reviewed_by_user_id = ?, reviewed_at = datetime('now'), review_remarks = ? WHERE target_type = 'curriculum_map' AND curriculum_map_id = ? AND status = 'Pending'", [actorId, remarks, cmapId]);
      }
      if (targetType === 'curriculum_edition' && editionCode) {
        await execRun(db, "UPDATE curriculum_editions SET status = 'Draft', updated_at = datetime('now') WHERE code = ? AND is_locked = 0", [editionCode]);
      } else if (targetType === 'curriculum_map' && cmapId) {
        await execRun(db, "UPDATE curriculum_maps SET status = 'Draft' WHERE id = ? AND is_locked = 0", [cmapId]);
      }
      return jsonOk({
        status: 'Returned',
        approvalRequests: await fetchApprovalRequests(db),
        curriculumEditions: await queryAll(db, 'SELECT * FROM v_curriculum_edition_summary ORDER BY code DESC'),
        curriculumMaps: await fetchCurriculumMaps(db),
      });
    }

    if (body.edition && typeof body.edition === 'object' && !Array.isArray(body.edition)) {
      await upsertCurriculumEdition(db, body.edition);
    }
    if (Array.isArray(body.curriculumEditions)) {
      for (const ed of body.curriculumEditions) {
        if (ed && typeof ed === 'object' && !Array.isArray(ed)) {
          await upsertCurriculumEdition(db, ed);
        }
      }
    }

    if (Array.isArray(body.curriculumMaps)) {
      const progCodes = new Set((await queryAll(db, 'SELECT code FROM programs')).map((r) => r.code));
      const verIds = new Set((await queryAll(db, 'SELECT id FROM obe_versions')).map((r) => r.id));
      const lockedMapIds = new Set((await queryAll(db, 'SELECT id FROM curriculum_maps WHERE is_locked = 1')).map((r) => r.id));
      const userLookup = {};
      const userIds = new Set();
      for (const u of await queryAll(db, 'SELECT id, first_name, last_name FROM users')) {
        userIds.add(u.id);
        const full = `${String(u.first_name || '')} ${String(u.last_name || '')}`.trim().toLowerCase();
        if (full) userLookup[full] = u.id;
      }

      const normVer = (rawId, lbl, fallback) => {
        if (rawId && verIds.has(String(rawId))) return String(rawId);
        if (lbl) {
          const cand = String(lbl).trim().replace(/ /g, '-');
          if (verIds.has(cand)) return cand;
        }
        return fallback;
      };

      const mapSql = `INSERT INTO curriculum_maps (id, name, program_code, map_year, so_version_id, peo_version_id, ga_version_id, mvv_version_id, map_revision, status, is_locked, locked_at, created_at, notes, approved_by_user_id, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           program_code = excluded.program_code,
           map_year = excluded.map_year,
           so_version_id = excluded.so_version_id,
           peo_version_id = excluded.peo_version_id,
           ga_version_id = excluded.ga_version_id,
           mvv_version_id = excluded.mvv_version_id,
           map_revision = excluded.map_revision,
           status = excluded.status,
           is_locked = excluded.is_locked,
           locked_at = excluded.locked_at,
           created_at = excluded.created_at,
           notes = excluded.notes,
           approved_by_user_id = excluded.approved_by_user_id,
           sort_order = excluded.sort_order`;

      const mapStmts = [];
      body.curriculumMaps.forEach((cm, idx) => {
        const id = String((cm && cm.id) || `cm_${idx}`);
        if (lockedMapIds.has(id)) return;
        const progCand = String((cm && (cm.programCode ?? cm.program)) || 'BSCpE');
        const progCode = progCodes.has(progCand) ? progCand : 'BSCpE';
        const yrMatch = id.match(/(\d{4})/);
        const mapYear = Number.isFinite(Number(cm && cm.mapYear))
          ? Number(cm.mapYear)
          : yrMatch
            ? Number(yrMatch[1])
            : new Date().getFullYear();

        let appUserId = null;
        if (cm && cm.approvedByUserId && userIds.has(String(cm.approvedByUserId))) {
          appUserId = String(cm.approvedByUserId);
        } else if (cm && cm.approvedBy && !String(cm.approvedBy).toLowerCase().includes('draft')) {
          const k = String(cm.approvedBy).trim().toLowerCase();
          appUserId = userLookup[k] || 'usr-exd-soe';
        }
        const isLocked = cm && (cm.isLocked || cm.is_locked) ? 1 : 0;
        const lockedAt = isLocked ? (cm.lockedAt || new Date().toISOString().slice(0, 19).replace('T', ' ')) : null;

        mapStmts.push(
          db.prepare(mapSql).bind(
            id,
            String((cm && cm.name) || id),
            progCode,
            mapYear,
            normVer(cm && cm.soVersionId, cm && cm.soVersion, 'SO-2026'),
            normVer(cm && cm.peoVersionId, cm && cm.peoVersion, 'PEO-2026'),
            normVer(cm && cm.gaVersionId, cm && cm.gaVersion, 'GA-2024'),
            normVer(cm && cm.mvvVersionId, cm && cm.mvvVersion, 'MVV-2025'),
            (cm && cm.mapRevision) ?? null,
            String((cm && cm.status) ?? 'Draft'),
            isLocked,
            lockedAt,
            (cm && cm.createdAt) ?? null,
            (cm && cm.notes) ?? null,
            appUserId,
            idx
          )
        );
      });
      await runBatchChunked(db, mapStmts, 50);
    }

    if (body.domain && Array.isArray(body.items)) {
      const domain = String(body.domain).toLowerCase();
      if (!['mvv', 'ga', 'peo', 'so'].includes(domain)) {
        return jsonError('Invalid OBE version domain', 400);
      }

      const verIds = new Set((await queryAll(db, 'SELECT id FROM obe_versions')).map((r) => r.id));
      const progCodes = new Set((await queryAll(db, 'SELECT code FROM programs')).map((r) => r.code));
      const incomingVerIds = new Set();
      body.items.forEach((item, idx) => {
        const id = String((item && item.id) || `${domain}_${idx}`);
        incomingVerIds.add(id);
        verIds.add(id);
      });

      if (!incomingVerIds.size) {
        await execRun(db, 'DELETE FROM obe_versions WHERE domain = ? AND is_locked = 0', [domain]);
      } else {
        const existing = await queryAll(db, 'SELECT id FROM obe_versions WHERE domain = ? AND is_locked = 0', [domain]);
        const toDel = existing.map((r) => r.id).filter((id) => !incomingVerIds.has(id));
        for (const chunk of chunkArray(toDel, 50)) {
          const ph = chunk.map(() => '?').join(',');
          await execRun(db, `DELETE FROM obe_versions WHERE domain = ? AND is_locked = 0 AND id IN (${ph})`, [domain, ...chunk]);
        }
      }

      const lockedVerIds = new Set((await queryAll(db, 'SELECT id FROM obe_versions WHERE is_locked = 1')).map((r) => r.id));

      const upsertVerSql = `INSERT INTO obe_versions (id, domain, program_code, version_year, name, standard, status, is_locked, locked_at, effective, notes, parent_version_id, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           program_code = excluded.program_code,
           version_year = excluded.version_year,
           name = excluded.name,
           standard = excluded.standard,
           status = excluded.status,
           is_locked = excluded.is_locked,
           locked_at = excluded.locked_at,
           effective = excluded.effective,
           notes = excluded.notes,
           parent_version_id = excluded.parent_version_id,
           sort_order = excluded.sort_order`;

      const childTable =
        domain === 'ga'
          ? 'obe_graduate_attributes'
          : domain === 'peo'
            ? 'obe_peos'
            : domain === 'so'
              ? 'obe_student_outcomes'
              : null;

      const verStmts = [];
      body.items.forEach((itemRaw, idx) => {
        const item = itemRaw || {};
        const id = String(item.id || `${domain}_${idx}`);
        if (lockedVerIds.has(id)) return;
        let parent = item.parentMvvId ?? item.parentGaId ?? item.parentPeoId ?? item.parentVersionId ?? null;
        if (parent && !verIds.has(parent)) parent = null;
        const prog =
          item.programCode && progCodes.has(String(item.programCode))
            ? String(item.programCode)
            : ['peo', 'so'].includes(domain)
              ? 'BSCpE'
              : null;
        const yrMatch = id.match(/(\d{4})/);
        const verYear = Number.isFinite(Number(item.versionYear))
          ? Number(item.versionYear)
          : yrMatch
            ? Number(yrMatch[1])
            : new Date().getFullYear();
        const isLocked = item.isLocked || item.is_locked ? 1 : 0;
        const lockedAt = isLocked ? (item.lockedAt || new Date().toISOString().slice(0, 19).replace('T', ' ')) : null;

        verStmts.push(
          db.prepare(upsertVerSql).bind(
            id,
            domain,
            prog,
            verYear,
            String(item.name || id),
            item.standard ?? null,
            String(item.status || 'ACTIVE'),
            isLocked,
            lockedAt,
            item.effective ?? null,
            item.notes ?? null,
            parent,
            idx
          )
        );
      });
      await runBatchChunked(db, verStmts, 50);

      for (let idx = 0; idx < body.items.length; idx++) {
        const item = body.items[idx] || {};
        const id = String(item.id || `${domain}_${idx}`);

        if (domain === 'mvv') {
          const mvvUpSql = `INSERT INTO obe_mvv_statements (id, version_id, item_key, code, statement_type, title, statement_text, status, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               code = excluded.code,
               statement_type = excluded.statement_type,
               title = excluded.title,
               statement_text = excluded.statement_text,
               status = excluded.status,
               sort_order = excluded.sort_order`;
          const mvvStmts = [];
          if (Array.isArray(item.statements) && item.statements.length) {
            item.statements.forEach((ms, sIdx) => {
              const ik = String((ms && ms.itemKey) || `stmt_${sIdx}`);
              mvvStmts.push(
                db
                  .prepare(mvvUpSql)
                  .bind(
                    `${id}:${ik}`,
                    id,
                    ik,
                    String((ms && ms.code) || ik.toUpperCase()),
                    String((ms && ms.statementType) || 'core_value'),
                    String((ms && ms.title) || ''),
                    String((ms && ms.statementText) || ''),
                    String((ms && ms.status) || 'Active'),
                    sIdx
                  )
              );
            });
          } else {
            const statusLbl = String(item.status || '').toUpperCase() === 'ARCHIVED' ? 'Archived' : 'Active';
            if (item.vision) {
              mvvStmts.push(
                db
                  .prepare(mvvUpSql)
                  .bind(`${id}:vision`, id, 'vision', `VIS-${id.slice(-4)}`, 'vision', 'Institutional Vision', String(item.vision), statusLbl, 0)
              );
            }
            if (item.mission) {
              mvvStmts.push(
                db
                  .prepare(mvvUpSql)
                  .bind(`${id}:mission`, id, 'mission', `MIS-${id.slice(-4)}`, 'mission', 'Institutional Mission', String(item.mission), statusLbl, 1)
              );
            }
            if (item.soeGoal) {
              mvvStmts.push(
                db
                  .prepare(mvvUpSql)
                  .bind(`${id}:soe_goal`, id, 'soe_goal', `SOE-${id.slice(-4)}`, 'soe_goal', 'School of Engineering Goal', String(item.soeGoal), statusLbl, 2)
              );
            }
            if (item.values) {
              const cvTitles = String(item.values)
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
              cvTitles.forEach((cvTitle, cIdx) => {
                const ik = `cv_${cvTitle.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}`;
                mvvStmts.push(
                  db
                    .prepare(mvvUpSql)
                    .bind(`${id}:${ik}`, id, ik, `VAL-${cIdx + 1}`, 'core_value', cvTitle, cvTitle, statusLbl, 3 + cIdx)
                );
              });
            }
          }
          await runBatchChunked(db, mvvStmts, 50);
          continue;
        }

        if (childTable && Array.isArray(item.items)) {
          await syncObeItemsTable(db, childTable, id, item.items);
        }
      }
    }

    return jsonOk({ updated: true });
  }

  return jsonError('Method not allowed', 405);
}

async function handlePillars(db, request) {
  const method = request.method;
  if (method === 'GET') {
    return jsonOk({ pillars: await buildPillarsFromMvv(db) });
  }

  if (method === 'PUT' || method === 'POST') {
    const body = await readJsonBody(request);
    const pillars = body.pillars ?? body;
    if (!pillars || typeof pillars !== 'object' || Array.isArray(pillars)) {
      return jsonError('pillars object required', 400);
    }

    const mvvVerId = String(
      pillars.mvvVersionId ?? body.mvvVersionId ?? (await resolveObeActiveVersion(db, 'mvv', 'MVV-2025'))
    );

    const existingByType = {};
    const existingCoreByTitle = {};
    for (const row of await queryAll(
      db,
      'SELECT * FROM obe_mvv_statements WHERE version_id = ? ORDER BY sort_order ASC',
      [mvvVerId]
    )) {
      if (!existingByType[row.statement_type]) existingByType[row.statement_type] = [];
      existingByType[row.statement_type].push(row);
      if (row.statement_type === 'core_value') {
        existingCoreByTitle[String(row.title || '').trim().toLowerCase()] = row;
      }
    }

    const upsertSql = `INSERT INTO obe_mvv_statements (id, version_id, item_key, code, statement_type, title, statement_text, status, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         code = excluded.code,
         title = excluded.title,
         statement_text = excluded.statement_text,
         status = excluded.status,
         sort_order = excluded.sort_order`;

    const stmts = [];

    if (typeof pillars.vision === 'string') {
      const ex = (existingByType.vision && existingByType.vision[0]) || {};
      const ik = ex.item_key || 'vision';
      stmts.push(
        db
          .prepare(upsertSql)
          .bind(
            ex.id || `${mvvVerId}:${ik}`,
            mvvVerId,
            ik,
            ex.code || 'VIS-2025',
            'vision',
            ex.title || 'Institutional Vision',
            pillars.vision.trim(),
            ex.status || 'Active',
            Number(ex.sort_order ?? 0)
          )
      );
    }

    if (typeof pillars.mission === 'string') {
      const ex = (existingByType.mission && existingByType.mission[0]) || {};
      const ik = ex.item_key || 'mission';
      stmts.push(
        db
          .prepare(upsertSql)
          .bind(
            ex.id || `${mvvVerId}:${ik}`,
            mvvVerId,
            ik,
            ex.code || 'MIS-2025',
            'mission',
            ex.title || 'Institutional Mission',
            pillars.mission.trim(),
            ex.status || 'Active',
            Number(ex.sort_order ?? 1)
          )
      );
    }

    if (typeof pillars.soeGoal === 'string') {
      const ex = (existingByType.soe_goal && existingByType.soe_goal[0]) || {};
      const ik = ex.item_key || 'soe_goal';
      stmts.push(
        db
          .prepare(upsertSql)
          .bind(
            ex.id || `${mvvVerId}:${ik}`,
            mvvVerId,
            ik,
            ex.code || 'SOE-2025',
            'soe_goal',
            ex.title || 'School of Engineering Goal',
            pillars.soeGoal.trim(),
            ex.status || 'Active',
            Number(ex.sort_order ?? 6)
          )
      );
    }

    if (typeof pillars.values === 'string') {
      const lines = pillars.values
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      lines.forEach((line, idx) => {
        const clean = line.replace(/^[•\-*\s\t]+/, '');
        const colonIdx = clean.indexOf(':');
        const title = (colonIdx === -1 ? clean : clean.slice(0, colonIdx)).trim();
        const text = colonIdx === -1 ? title : clean.slice(colonIdx + 1).trim();
        if (!title) return;
        const ex =
          existingCoreByTitle[title.toLowerCase()] ||
          (existingByType.core_value && existingByType.core_value[idx]) ||
          {};
        const ik = ex.item_key || `cv_${title.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}`;
        stmts.push(
          db
            .prepare(upsertSql)
            .bind(
              ex.id || `${mvvVerId}:${ik}`,
              mvvVerId,
              ik,
              ex.code || `VAL-${idx + 1}`,
              'core_value',
              title,
              text,
              ex.status || 'Active',
              Number(ex.sort_order ?? 2 + idx)
            )
        );
      });
    }

    if (Array.isArray(pillars.gas)) {
      const gaVerId = await resolveObeActiveVersion(db, 'ga', 'GA-2024');
      const gaUpSql = `INSERT INTO obe_graduate_attributes (id, version_id, item_key, code, domain, title, description, governing_level, core_value_focus, status, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           code = excluded.code,
           domain = excluded.domain,
           title = excluded.title,
           description = excluded.description,
           governing_level = excluded.governing_level,
           core_value_focus = excluded.core_value_focus,
           status = excluded.status,
           sort_order = excluded.sort_order`;
      pillars.gas.forEach((ga, idx) => {
        const k = String((ga && ga.id) ?? idx + 1);
        stmts.push(
          db
            .prepare(gaUpSql)
            .bind(
              `${gaVerId}:${k}`,
              gaVerId,
              k,
              String((ga && ga.code) || `GA ${idx + 1}`),
              String((ga && (ga.domain ?? ga.category)) || ''),
              String((ga && ga.title) || ''),
              String((ga && (ga.desc ?? ga.description)) || ''),
              String((ga && ga.governingLevel) || 'Institutional'),
              String((ga && ga.coreValueFocus) || ''),
              String((ga && ga.status) || 'Active'),
              idx
            )
        );
      });
    }

    await runBatchChunked(db, stmts, 50);
    return jsonOk({ updated: true, pillars: await buildPillarsFromMvv(db) });
  }

  return jsonError('Method not allowed', 405);
}

async function handleKv(db, request, url) {
  const method = request.method;
  if (method === 'GET') {
    const key = url.searchParams.get('key');
    if (key) {
      const row = await queryFirst(db, 'SELECT setting_value FROM app_settings WHERE setting_key = ?', [key]);
      if (!row) return jsonOk({ key, value: null });
      return jsonOk({ key, value: tryJsonParse(row.setting_value) });
    }
    const all = {};
    for (const r of await queryAll(db, 'SELECT setting_key, setting_value FROM app_settings')) {
      all[r.setting_key] = tryJsonParse(r.setting_value);
    }
    return jsonOk({ settings: all });
  }

  if (method === 'PUT' || method === 'POST') {
    const body = await readJsonBody(request);
    const key = String(body.key || '');
    if (!key) return jsonError('key required', 400);
    const val = body.value ?? null;
    const encoded = typeof val === 'string' ? val : JSON.stringify(val);
    await execRun(
      db,
      `INSERT INTO app_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(setting_key) DO UPDATE SET
         setting_value = excluded.setting_value,
         updated_at = datetime('now')`,
      [key, encoded]
    );
    return jsonOk({ key, saved: true });
  }

  if (method === 'DELETE') {
    const key = url.searchParams.get('key') || '';
    if (!key) return jsonError('key required', 400);
    const res = await execRun(db, 'DELETE FROM app_settings WHERE setting_key = ?', [key]);
    return jsonOk({ deleted: (res.meta && res.meta.changes) || 0 });
  }

  return jsonError('Method not allowed', 405);
}

async function handleRegistrar(db, request, url) {
  const method = request.method;
  if (method === 'GET') {
    const edition = (url.searchParams.get('edition') || 'CPE2026').trim();
    const sheetParam = url.searchParams.get('sheet');
    if (sheetParam !== null) {
      const sheet = Number(sheetParam);
      if (sheet >= 1 && sheet <= 7) {
        const row = await queryFirst(
          db,
          `SELECT rd.*, ce.title AS edition_title, ce.academic_years
           FROM registrar_documents rd
           JOIN curriculum_editions ce ON ce.code = rd.edition_code
           WHERE rd.edition_code = ? AND rd.sheet_index = ?`,
          [edition, sheet]
        );
        if (!row) return jsonError('Sheet not found', 404);
        return jsonOk({
          sheet: Number(row.sheet_index),
          editionCode: row.edition_code,
          docType: row.doc_type,
          editionTitle: row.edition_title,
          academicYears: row.academic_years,
          title: row.title,
          docHtml: row.doc_html,
          excelSheet: tryJsonParse(row.excel_sheet_json),
          chedValidationStatus: row.ched_validation_status || 'Pending',
          isCustomEdited: Number(row.is_custom_edited || 0) === 1,
          updatedAt: row.updated_at,
        });
      }
    }
    const docs = {};
    const excelSheets = {};
    const meta = [];
    const rows = await queryAll(
      db,
      `SELECT rd.*, ce.title AS edition_title, ce.academic_years
       FROM registrar_documents rd
       JOIN curriculum_editions ce ON ce.code = rd.edition_code
       WHERE rd.edition_code = ?
       ORDER BY rd.sheet_index ASC`,
      [edition]
    );
    for (const r of rows) {
      const idx = String(r.sheet_index);
      docs[idx] = r.doc_html;
      excelSheets[idx] = tryJsonParse(r.excel_sheet_json);
      meta.push({
        sheetIndex: Number(r.sheet_index),
        editionCode: r.edition_code,
        docType: r.doc_type,
        editionTitle: r.edition_title,
        academicYears: r.academic_years,
        title: r.title,
        chedValidationStatus: r.ched_validation_status || 'Pending',
        isCustomEdited: Number(r.is_custom_edited || 0) === 1,
        updatedAt: r.updated_at,
      });
    }
    return jsonOk({ edition, registrarDocs: docs, officialExcelSheets: excelSheets, registrarDocsMeta: meta });
  }

  if (method === 'PUT' || method === 'POST') {
    const body = await readJsonBody(request);
    const edition = String(body.editionCode || body.edition || 'CPE2026').trim();
    const sheet = Number(body.sheet || 0);
    if (sheet < 1 || sheet > 7) return jsonError('Valid sheet index (1..7) required', 400);
    const docTypes = { 1: 'flowchart', 2: 'prospectus', 3: 'prerequisites', 4: 'syllabi', 5: 'obe_matrix', 6: 'ched_comparison', 7: 'unit_summary' };
    const docType = String(body.docType || docTypes[sheet] || `sheet_${sheet}`);
    const title = String(body.title || `Sheet ${sheet}`);
    const chedVal = String(body.chedValidationStatus || 'Pending');
    const isCustom = body.isCustomEdited ? 1 : 0;
    await execRun(
      db,
      `INSERT INTO registrar_documents (edition_code, sheet_index, doc_type, title, doc_html, excel_sheet_json, ched_validation_status, is_custom_edited, generated_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
       ON CONFLICT(edition_code, sheet_index) DO UPDATE SET
         doc_html = COALESCE(excluded.doc_html, doc_html),
         excel_sheet_json = COALESCE(excluded.excel_sheet_json, excel_sheet_json),
         ched_validation_status = excluded.ched_validation_status,
         is_custom_edited = excluded.is_custom_edited,
         updated_at = datetime('now')`,
      [
        edition,
        sheet,
        docType,
        title,
        body.docHtml !== undefined ? String(body.docHtml) : '',
        body.excelSheet !== undefined ? JSON.stringify(body.excelSheet) : '{}',
        chedVal,
        isCustom,
      ]
    );
    return jsonOk({ editionCode: edition, sheet, updated: true });
  }

  return jsonError('Method not allowed', 405);
}

async function handleRegistrarPdf(request, env, url) {
  const method = request.method;
  if (method === 'GET' || method === 'HEAD') {
    if (url.searchParams.has('status')) {
      const sheets = {};
      await Promise.all(
        [1, 2, 3, 4, 5, 6, 7].map(async (i) => {
          const assetUrl = new URL(`/database/pdf_cache/sheet_${i}.pdf`, url.origin);
          const assetRes = await env.ASSETS.fetch(new Request(assetUrl, { method: 'GET' }));
          const size = assetRes.ok ? Number(assetRes.headers.get('content-length') || 0) : 0;
          const isPdf = (assetRes.headers.get('content-type') || '').includes('pdf');
          if (assetRes.body) {
            try {
              await assetRes.body.cancel();
            } catch {}
          }
          const cached = assetRes.ok && (isPdf || size > 100);
          sheets[String(i)] = {
            cached,
            size,
            mtime: cached ? 1 : 0,
            url: cached ? `/ams_api/v1/registrar-pdf?sheet=${i}&v=1` : null,
          };
        })
      );
      return jsonOk({ sheets });
    }

    const sheet = Number(url.searchParams.get('sheet') || 0);
    if (sheet < 1 || sheet > 7) return jsonError('Valid sheet index (1..7) required', 400);

    const assetUrl = new URL(`/database/pdf_cache/sheet_${sheet}.pdf`, url.origin);
    const assetRes = await env.ASSETS.fetch(new Request(assetUrl, { method }));
    if (!assetRes.ok) return jsonError('Cached PDF not found', 404);

    const download = url.searchParams.get('download') === '1';
    const headers = new Headers(assetRes.headers);
    headers.set('Content-Type', 'application/pdf');
    headers.set(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="APC_Curriculum_Sheet_${sheet}.pdf"`
    );
    headers.set('Cache-Control', 'public, max-age=3600');
    headers.set('X-Content-Type-Options', 'nosniff');

    return new Response(method === 'HEAD' ? null : assetRes.body, {
      status: 200,
      headers,
    });
  }

  if (method === 'POST' || method === 'DELETE') {
    const sheet = Number(url.searchParams.get('sheet') || 0);
    if (sheet < 1 || sheet > 7) return jsonError('Valid sheet index (1..7) required', 400);
    return jsonOk({ sheet, readonly: true });
  }

  return jsonError('Method not allowed', 405);
}

function v1WithCors(resp, request) {
  const headers = new Headers(resp.headers);
  headers.set('Access-Control-Allow-Origin', request.headers.get('Origin') || '*');
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type, X-API-Key, Authorization, X-APC-Handoff-Token, X-APC-Subsystem');
  headers.set('Access-Control-Max-Age', '3600');
  return new Response(resp.body, { status: resp.status, headers });
}

function v1B64UrlEncodeBytes(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function v1B64UrlDecodeStr(str) {
  let s = str.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function v1SignHandoff(payload, secret) {
  const b64 = v1B64UrlEncodeBytes(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(b64));
  return `${b64}.${v1B64UrlEncodeBytes(new Uint8Array(sigBuf))}`;
}

async function v1VerifyHandoff(token, secret) {
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(b64));
  const expected = v1B64UrlEncodeBytes(new Uint8Array(sigBuf));
  if (!timingSafeEqual(expected, sig)) return null;
  try {
    const claims = JSON.parse(v1B64UrlDecodeStr(b64));
    if (claims.exp && Math.floor(Date.now() / 1000) > Number(claims.exp)) return null;
    return claims;
  } catch (_) {
    return null;
  }
}

async function handleV1Gateway(db, request, env, url) {
  const method = request.method.toUpperCase();
  const secret = (env && env.APC_HANDOFF_SECRET) || 'apc-ams-same-server-handoff-secret-2026';
  const subPath = url.pathname.replace(/^\/(?:ams_api|api)\/v1\/?/, '').replace(/\/+$/, '');
  const segments = subPath ? subPath.split('/') : [];
  const resource = (segments[0] || 'health').toLowerCase();
  const action = (segments[1] || '').toLowerCase();

  const rawKey = (request.headers.get('X-API-Key') || url.searchParams.get('api_key') || '').trim();
  let apiKey = null;
  if (rawKey) {
    const hash = await sha256Hex(rawKey);
    const row = await queryFirst(
      db,
      `SELECT k.*, st.code AS system_code, st.name AS system_name, st.table_prefix
       FROM subsystem_api_keys k
       JOIN system_types st ON st.id = k.system_type_id
       WHERE k.key_hash = ? AND k.is_active = 1 LIMIT 1`,
      [hash]
    );
    if (row && (!row.expires_at || Date.parse(row.expires_at) >= Date.now())) {
      await execRun(db, "UPDATE subsystem_api_keys SET last_used_at = datetime('now') WHERE id = ?", [row.id]);
      row.scope_list = String(row.scopes || '').split(',').map((s) => s.trim()).filter(Boolean);
      apiKey = row;
    }
  }

  const requireWriteAuth = async (scope) => {
    if (apiKey && (apiKey.scope_list.includes('*') || apiKey.scope_list.includes(scope))) {
      return { mode: 'api_key', key: apiKey, systemTypeId: apiKey.system_type_id };
    }
    const hTok = request.headers.get('X-APC-Handoff-Token') || '';
    if (hTok) {
      const claims = await v1VerifyHandoff(hTok, secret);
      if (claims && ['admin', 'exd', 'pd', 'faculty'].includes(String(claims.role || '').toLowerCase())) {
        return { mode: 'handoff', claims, systemTypeId: claims.targetSubsystemId || 'sys-cms' };
      }
    }
    if (apiKey) throw new HttpError(403, `API key lacks required scope '${scope}'`);
    throw new HttpError(401, `Authentication required: provide X-API-Key ('${scope}') or X-APC-Handoff-Token`);
  };

  // CMS Core Gateway Resources (unified /api/v1/* parity with PHP)
  if (resource === 'bootstrap' && method === 'GET') {
    return v1WithCors(await handleBootstrap(db), request);
  }
  if (resource === 'auth') {
    return v1WithCors(await handleAuth(db, request), request);
  }
  if (resource === 'versions') {
    return v1WithCors(await handleVersions(db, request), request);
  }
  if (resource === 'benchmarks') {
    return v1WithCors(await handleBenchmarks(db, request, url, env), request);
  }
  if (resource === 'pillars') {
    return v1WithCors(await handlePillars(db, request), request);
  }
  if (resource === 'kv') {
    return v1WithCors(await handleKv(db, request, url), request);
  }
  if (resource === 'registrar') {
    return v1WithCors(await handleRegistrar(db, request, url), request);
  }
  if (resource === 'registrar-pdf' || resource === 'registrar_pdf') {
    return v1WithCors(await handleRegistrarPdf(request, env, url), request);
  }

  if (resource === 'health' && method === 'GET') {
    const tRow = await queryFirst(db, "SELECT COUNT(*) AS c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'");
    const vRow = await queryFirst(db, "SELECT COUNT(*) AS c FROM sqlite_master WHERE type='view'");
    return v1WithCors(jsonOk({
      status: 'ok',
      service: 'APC Academic Management System Integration Gateway',
      apiVersion: 'v1',
      tables: Number((tRow && tRow.c) || 0),
      views: Number((vRow && vRow.c) || 0),
      authenticated: Boolean(apiKey),
      callerSystem: apiKey ? apiKey.system_code : null,
      timestamp: new Date().toISOString(),
    }), request);
  }

  if (resource === 'subsystems') {
    if (method === 'GET') {
      const rows = (await queryAll(db, 'SELECT * FROM v_subsystem_registry')).map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        description: r.description || '',
        routeView: r.route_view,
        tablePrefix: r.table_prefix ?? null,
        baseUrl: r.base_url ?? null,
        launchMode: r.launch_mode || 'internal',
        healthUrl: r.health_url ?? null,
        apiVersion: r.api_version || 'v1',
        sortOrder: Number(r.sort_order || 0),
        enabledProgramCount: Number(r.enabled_program_count || 0),
        activeApiKeyCount: Number(r.active_api_key_count || 0),
        appliedMigrationCount: Number(r.applied_migration_count || 0),
      }));
      return v1WithCors(jsonOk({ subsystems: rows }), request);
    }
    if (['POST', 'PUT', 'PATCH'].includes(method)) {
      await requireWriteAuth('admin:subsystems');
      const body = await readJsonBody(request);
      const code = String(body.code || '').trim().toUpperCase();
      const name = String(body.name || '').trim();
      if (!code || !name) return v1WithCors(jsonError('code and name are required', 400), request);
      const id = String(body.id || `sys-${code.toLowerCase().replace(/[^a-z0-9]+/g, '')}`).trim();
      const desc = String(body.description || '');
      const routeView = String(body.routeView || code.toLowerCase()).trim();
      const tablePrefix = body.tablePrefix ? `${String(body.tablePrefix).trim().replace(/_+$/, '').toLowerCase()}_` : null;
      const baseUrl = body.baseUrl ? String(body.baseUrl).trim() : null;
      const launchMode = String(body.launchMode || (baseUrl ? 'iframe' : 'internal')).trim().toLowerCase();
      if (!['internal', 'iframe', 'redirect'].includes(launchMode)) {
        return v1WithCors(jsonError('launchMode must be internal, iframe, or redirect', 400), request);
      }
      const healthUrl = body.healthUrl ? String(body.healthUrl).trim() : null;
      const sortOrder = Number(body.sortOrder ?? 10);
      await execRun(
        db,
        `INSERT INTO system_types (id, code, name, description, route_view, sort_order, table_prefix, base_url, launch_mode, health_url, api_version, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'v1', datetime('now'))
         ON CONFLICT(code) DO UPDATE SET
           name = excluded.name, description = excluded.description, route_view = excluded.route_view,
           table_prefix = COALESCE(excluded.table_prefix, system_types.table_prefix),
           base_url = excluded.base_url, launch_mode = excluded.launch_mode, health_url = excluded.health_url,
           updated_at = datetime('now')`,
        [id, code, name, desc, routeView, sortOrder, tablePrefix, baseUrl, launchMode, healthUrl]
      );
      const actual = await queryFirst(db, 'SELECT id FROM system_types WHERE code = ? LIMIT 1', [code]);
      const actualId = String((actual && actual.id) || id);
      const progs = await queryAll(db, 'SELECT code FROM programs WHERE is_archived = 0');
      const pstStmts = progs.map((p) =>
        db.prepare("INSERT OR IGNORE INTO program_system_types (program_code, system_type_id, is_enabled, status, updated_at) VALUES (?, ?, 1, 'Active', datetime('now'))").bind(p.code, actualId)
      );
      if (pstStmts.length) await runBatchChunked(db, pstStmts, 50);
      return v1WithCors(jsonOk({ id: actualId, code, launchMode, baseUrl, tablePrefix }, 201), request);
    }
    return v1WithCors(jsonError('Method not allowed', 405), request);
  }

  if (resource === 'schools') {
    if (method !== 'GET') {
      return v1WithCors(await handleSchools(db, request), request);
    }
    const rows = (await queryAll(
      db,
      `SELECT s.*, u.first_name AS exd_first, u.last_name AS exd_last
       FROM schools s LEFT JOIN users u ON u.id = s.executive_director_user_id
       WHERE s.is_archived = 0 ORDER BY s.sort_order ASC, s.id ASC`
    )).map((r) => ({
      id: r.id, shortCode: r.short_code, name: r.name, fullName: r.full_name,
      color: r.color, secondaryColor: r.secondary_color ?? null, tertiaryColor: r.tertiary_color ?? null,
      bannerStyle: r.banner_style || 'circuit', executiveDirectorUserId: r.executive_director_user_id,
      director: `${String(r.exd_first || '')} ${String(r.exd_last || '')}`.trim(), sortOrder: Number(r.sort_order || 0),
    }));
    return v1WithCors(jsonOk({ schools: rows }), request);
  }

  if (resource === 'programs' && method === 'GET') {
    const schoolId = (url.searchParams.get('schoolId') || '').trim();
    const progs = schoolId
      ? await queryAll(db, `SELECT p.*, s.short_code AS school_short_code, u.first_name AS pd_first, u.last_name AS pd_last FROM programs p JOIN schools s ON s.id = p.school_id LEFT JOIN users u ON u.id = p.program_director_user_id WHERE p.is_archived = 0 AND p.school_id = ? ORDER BY p.sort_order ASC, p.code ASC`, [schoolId])
      : await queryAll(db, `SELECT p.*, s.short_code AS school_short_code, u.first_name AS pd_first, u.last_name AS pd_last FROM programs p JOIN schools s ON s.id = p.school_id LEFT JOIN users u ON u.id = p.program_director_user_id WHERE p.is_archived = 0 ORDER BY p.school_id ASC, p.sort_order ASC, p.code ASC`);
    return v1WithCors(jsonOk({
      programs: progs.map((p) => ({
        code: p.code, schoolId: p.school_id, schoolShortCode: p.school_short_code, slug: p.slug, name: p.name,
        programDirectorUserId: p.program_director_user_id, director: `${String(p.pd_first || '')} ${String(p.pd_last || '')}`.trim(),
        color: p.color ?? null, secondaryColor: p.secondary_color ?? null, tertiaryColor: p.tertiary_color ?? null,
        bannerStyle: p.banner_style ?? null, sortOrder: Number(p.sort_order || 0),
      })),
    }), request);
  }

  if (resource === 'editions' && method === 'GET') {
    const prog = (url.searchParams.get('program') || url.searchParams.get('programCode') || '').trim();
    const rows = prog
      ? await queryAll(db, 'SELECT * FROM v_curriculum_edition_summary WHERE program_code = ? ORDER BY version_year DESC, code DESC', [prog])
      : await queryAll(db, 'SELECT * FROM v_curriculum_edition_summary ORDER BY version_year DESC, code DESC');
    return v1WithCors(jsonOk({ editions: rows }), request);
  }

  if (resource === 'courses') {
    if (method !== 'GET') {
      return v1WithCors(await handleCourses(db, request, url), request);
    }
    let edition = (url.searchParams.get('edition') || url.searchParams.get('editionCode') || '').trim();
    const prog = (url.searchParams.get('program') || url.searchParams.get('programCode') || '').trim();
    if (!edition && prog) {
      const r = await queryFirst(db, "SELECT code FROM curriculum_editions WHERE program_code = ? ORDER BY CASE WHEN status='Active' THEN 0 ELSE 1 END, version_year DESC LIMIT 1", [prog]);
      edition = (r && r.code) || 'CPE2026';
    }
    if (!edition) edition = 'CPE2026';
    const byEd = await fetchCoursesByEditions(db, [edition]);
    return v1WithCors(jsonOk({ edition, courses: byEd[edition] || [] }), request);
  }

  if (resource === 'obe') {
    if (method !== 'GET') {
      return v1WithCors(await handleObe(db, request, url), request);
    }
    const [versions, , mvvStatements] = await buildObeVersionsPayload(db);
    let maps = await fetchCurriculumMaps(db);
    const prog = (url.searchParams.get('program') || url.searchParams.get('programCode') || '').trim().toUpperCase();
    if (prog) maps = maps.filter((m) => String(m.programCode || '').toUpperCase() === prog);
    const soPeo = await queryAll(db, 'SELECT curriculum_map_id, so_id, peo_id, alignment_notes FROM so_peo_mappings');
    const peoGa = await queryAll(db, 'SELECT curriculum_map_id, peo_id, ga_id, alignment_notes FROM peo_ga_mappings');
    const iedAudit = await fetchObeIedAudit(db, prog);
    return v1WithCors(jsonOk({ mvvStatements, versions, curriculumMaps: maps, soPeoMappings: soPeo, peoGaMappings: peoGa, iedAudit }), request);
  }

  if (resource === 'faculty') {
    if (method !== 'GET') {
      return v1WithCors(await handleFaculty(db, request), request);
    }
    let faculty = await fetchFacultyFull(db);
    let delegations = await fetchCurriculumDelegations(db);
    const prog = (url.searchParams.get('program') || url.searchParams.get('programCode') || '').trim().toUpperCase();
    if (prog) {
      faculty = faculty.filter((f) => String(f.programCode || '').toUpperCase() === prog);
      delegations = delegations.filter((d) => String(d.programCode || '').toUpperCase() === prog);
    }
    return v1WithCors(jsonOk({ faculty, delegations }), request);
  }

  if (resource === 'clos') {
    if (method === 'GET') {
      let courseId = Number(url.searchParams.get('courseId') || 0);
      const courseCode = (url.searchParams.get('courseCode') || '').trim();
      const editionCode = (url.searchParams.get('edition') || url.searchParams.get('editionCode') || 'CPE2026').trim();
      if (!courseId && courseCode) {
        const cr = await queryFirst(db, 'SELECT id FROM courses WHERE edition_code = ? AND code = ? LIMIT 1', [editionCode, courseCode]);
        courseId = Number((cr && cr.id) || 0);
      }
      if (courseId > 0) {
        const cloVersions = await queryAll(db, 'SELECT * FROM clo_versions WHERE course_id = ? ORDER BY version_year DESC', [courseId]);
        const clos = await queryAll(db, 'SELECT * FROM course_learning_outcomes WHERE course_id = ? ORDER BY sort_order ASC, id ASC', [courseId]);
        const ids = clos.map((c) => c.id);
        const mappings = ids.length ? await queryAll(db, `SELECT * FROM clo_so_mappings WHERE clo_id IN (${ids.map(() => '?').join(',')})`, ids) : [];
        return v1WithCors(jsonOk({ courseId, cloVersions, clos, cloSoMappings: mappings }), request);
      }
      const [, , cloVersions, clos, cloSoMappings] = await fetchOutcomeItemVersionsPayload(db);
      return v1WithCors(jsonOk({ cloVersions, clos, cloSoMappings }), request);
    }
    if (method === 'PUT' || method === 'POST') {
      await requireWriteAuth('write:clos');
      const body = await readJsonBody(request);
      let courseId = Number(body.courseId || 0);
      const courseCode = String(body.courseCode || '').trim();
      const editionCode = String(body.editionCode || body.edition || 'CPE2026').trim();
      if (!courseId && courseCode) {
        const cr = await queryFirst(db, 'SELECT id FROM courses WHERE edition_code = ? AND code = ? LIMIT 1', [editionCode, courseCode]);
        courseId = Number((cr && cr.id) || 0);
      }
      if (!courseId) return v1WithCors(jsonError('Valid courseId (or courseCode + editionCode) is required', 400), request);
      const versionYear = Number(body.versionYear || new Date().getFullYear());
      const items = body.clos;
      if (!Array.isArray(items)) return v1WithCors(jsonError('clos array is required', 400), request);

      let verId = `CLO-${courseId}-${versionYear}`;
      const vRow = await queryFirst(db, 'SELECT id, is_locked FROM clo_versions WHERE course_id = ? AND version_year = ? LIMIT 1', [courseId, versionYear]);
      if (vRow) {
        if (Number(vRow.is_locked) === 1) return v1WithCors(jsonError(`CLO version ${vRow.id} is locked and immutable`, 409), request);
        verId = String(vRow.id);
      } else {
        await execRun(db, 'INSERT INTO clo_versions (id, course_id, version_year, status, is_locked, notes) VALUES (?, ?, ?, ?, 0, ?)', [verId, courseId, versionYear, String(body.status || 'Draft'), String(body.notes || 'Synced via /ams_api/v1/clos')]);
      }

      const savedIds = [];
      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx] || {};
        const letter = String(item.letterCode || String.fromCharCode(97 + idx)).trim().toLowerCase();
        const code = String(item.code || `CLO-${letter}`).trim();
        const stmtText = String(item.statement || '').trim();
        if (!stmtText) continue;
        const defId = `CLOD-${courseId}-${letter}`;
        const cloId = String(item.id || `CLO-${courseId}-${letter}-v1`).trim();
        await execRun(db, 'INSERT INTO clo_definitions (id, course_id, letter_code, code, sort_order) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET sort_order = excluded.sort_order', [defId, courseId, letter, code, idx]);
        await execRun(
          db,
          `INSERT INTO course_learning_outcomes (id, clo_definition_id, clo_version_id, course_id, item_key, letter_code, code, item_version_number, item_version_label, version_year, statement, cognitive_level, status, is_locked, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 'Active', 0, ?)
           ON CONFLICT(id) DO UPDATE SET statement = excluded.statement, cognitive_level = excluded.cognitive_level, sort_order = excluded.sort_order`,
          [cloId, defId, verId, courseId, letter, letter, code, `${code} v1`, versionYear, stmtText, item.cognitiveLevel ?? null, idx]
        );
        savedIds.push(cloId);
        if (Array.isArray(item.soMappings)) {
          await execRun(db, 'DELETE FROM clo_so_mappings WHERE clo_id = ?', [cloId]);
          for (const mp of item.soMappings) {
            const soId = String((mp && mp.soId) || '').trim();
            const lvl = String((mp && mp.level) || 'I').trim().toUpperCase();
            if (!soId || !['I', 'E', 'D'].includes(lvl)) continue;
            await execRun(db, 'INSERT INTO clo_so_mappings (clo_id, so_id, level, alignment_notes) VALUES (?, ?, ?, ?) ON CONFLICT(clo_id, so_id) DO UPDATE SET level = excluded.level, alignment_notes = excluded.alignment_notes', [cloId, soId, lvl, String((mp && mp.notes) || '')]);
          }
        }
      }
      return v1WithCors(jsonOk({ courseId, cloVersionId: verId, savedCloIds: savedIds }), request);
    }
    return v1WithCors(jsonError('Method not allowed', 405), request);
  }

  if (resource === 'audit') {
    if (method === 'GET' || method === 'PATCH') {
      return v1WithCors(await handleAudit(db, request), request);
    }
    if (method === 'POST') {
      if (!apiKey) {
        let peek = null;
        try { peek = await request.clone().json(); } catch {}
        if (peek && typeof peek === 'object' && peek.entry && typeof peek.entry === 'object') {
          return v1WithCors(await handleAudit(db, request), request);
        }
      }
      const auth = await requireWriteAuth('write:audit');
      const body = await readJsonBody(request);
      const actionName = String(body.action || 'SUBSYSTEM_EVENT').trim();
      const entity = String(body.entity || 'Subsystem Record').trim();
      const targetType = String(body.targetType || 'subsystem').trim();
      const recordId = body.recordId !== undefined && body.recordId !== null ? String(body.recordId) : null;
      const summary = String(body.summary || '').trim();
      let userId = String(body.userId || (auth.claims && auth.claims.userId) || 'usr-system').trim();
      let schoolId = body.schoolId ? String(body.schoolId).trim() : null;
      const sysTypeId = String(auth.systemTypeId || 'sys-cms');
      const uRow = await queryFirst(db, 'SELECT u.id, u.school_id, r.name AS role_name FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? LIMIT 1', [userId]);
      const roleSnap = uRow ? String(uRow.role_name) : 'System';
      if (!uRow) userId = 'usr-system';
      else if (!schoolId) schoolId = uRow.school_id ?? null;
      const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const prevHash = await fetchAuditChainTip(db);
      const hash = await computeAuditChainHash(prevHash, ts, userId, actionName, entity, summary);
      const res = await execRun(
        db,
        `INSERT INTO audit_logs (record_hash, prev_record_hash, ts, user_id, user_role_snapshot, school_id, system_type_id, action, entity, target_type, record_id, summary, verification_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Verified')`,
        [hash, prevHash, ts, userId, roleSnap, schoolId, sysTypeId, actionName, entity, targetType, recordId, summary]
      );
      const logId = Number((res && res.meta && res.meta.last_row_id) || 0);
      if (logId && Array.isArray(body.diffs)) {
        for (let i = 0; i < body.diffs.length; i++) {
          const d = body.diffs[i];
          if (!d || !d.field) continue;
          await execRun(db, 'INSERT INTO audit_log_diffs (audit_log_id, field_name, old_value, new_value, sort_order) VALUES (?, ?, ?, ?, ?)', [logId, String(d.field), String(d.old ?? ''), String(d.new ?? ''), i]);
        }
      }
      return v1WithCors(jsonOk({ id: logId, recordHash: hash, systemTypeId: sysTypeId, ts }, 201), request);
    }
    return v1WithCors(jsonError('Method not allowed', 405), request);
  }

  if (resource === 'handoff') {
    if (method === 'POST' && (!action || action === 'create')) {
      const body = await readJsonBody(request);
      const userId = String(body.userId || 'usr-pd-bscpe').trim();
      const u = await queryFirst(db, 'SELECT u.id, u.email, u.first_name, u.last_name, u.role_id, r.name AS role_name, r.clearance_level, u.school_id, u.program_code FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? LIMIT 1', [userId]);
      const nowSec = Math.floor(Date.now() / 1000);
      const claims = {
        iss: 'apc-ams',
        userId: u ? u.id : userId,
        email: u ? u.email : String(body.email || ''),
        name: u ? `${u.first_name} ${u.last_name}`.trim() : String(body.name || 'AMS User'),
        role: String(body.role || (u ? u.role_id : 'pd')).toLowerCase(),
        roleName: u ? u.role_name : 'Program Director',
        clearanceLevel: u ? Number(u.clearance_level) : 50,
        schoolId: String(body.schoolId || (u && u.school_id) || 'soe'),
        programCode: String(body.programCode || (u && u.program_code) || 'BSCpE'),
        editionCode: String(body.editionCode || 'CPE2026'),
        targetSubsystem: String(body.targetSubsystem || 'SMS').toUpperCase(),
        iat: nowSec,
        exp: nowSec + 900,
      };
      const token = await v1SignHandoff(claims, secret);
      return v1WithCors(jsonOk({ token, expiresIn: 900, claims }), request);
    }
    if (method === 'GET' && (action === 'verify' || url.searchParams.get('token'))) {
      const token = (url.searchParams.get('token') || request.headers.get('X-APC-Handoff-Token') || '').trim();
      if (!token) return v1WithCors(jsonError('token is required', 400), request);
      const claims = await v1VerifyHandoff(token, secret);
      if (!claims) return v1WithCors(jsonError('Invalid or expired handoff token', 401), request);
      return v1WithCors(jsonOk({ valid: true, claims }), request);
    }
    return v1WithCors(jsonError('Method not allowed', 405), request);
  }

  return v1WithCors(jsonError(`Unknown /ams_api/v1 resource '${resource}'`, 404), request);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path.startsWith('/ams_api/') || path.startsWith('/api/')) {
      if (request.method === 'OPTIONS') {
        return v1WithCors(new Response(null, { status: 204 }), request);
      }
      try {
        if (!env.DB) {
          return jsonError('Cloudflare D1 binding "DB" is not configured', 500);
        }
        if (
          path === '/ams_api/v1' || path.startsWith('/ams_api/v1/') ||
          path === '/api/v1' || path.startsWith('/api/v1/')
        ) {
          return await handleV1Gateway(env.DB, request, env, url);
        }
        const normalizedPath = path.replace(/^\/ams_api\//, '/api/');
        switch (normalizedPath) {
          case '/api/bootstrap.php':
            return await handleBootstrap(env.DB);
          case '/api/auth.php':
            return await handleAuth(env.DB, request);
          case '/api/benchmarks.php':
            return await handleBenchmarks(env.DB, request, url, env);
          case '/api/courses.php':
            return await handleCourses(env.DB, request, url);
          case '/api/schools.php':
            return await handleSchools(env.DB, request);
          case '/api/faculty.php':
            return await handleFaculty(env.DB, request);
          case '/api/audit.php':
            return await handleAudit(env.DB, request);
          case '/api/obe.php':
            return await handleObe(env.DB, request, url);
          case '/api/versions.php':
            return await handleVersions(env.DB, request);
          case '/api/pillars.php':
            return await handlePillars(env.DB, request);
          case '/api/kv.php':
            return await handleKv(env.DB, request, url);
          case '/api/registrar.php':
            return await handleRegistrar(env.DB, request, url);
          case '/api/registrar_pdf.php':
            return await handleRegistrarPdf(request, env, url);
          default:
            return jsonError('API endpoint not found', 404);
        }
      } catch (err) {
        const status = err instanceof HttpError ? err.status : 500;
        return jsonError(err && err.message ? err.message : String(err), status);
      }
    }

    return env.ASSETS.fetch(request);
  },
};
