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
  };
}

async function fetchSanitizedUsers(db) {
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
  return rows.map(formatSanitizedUserRow);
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
    return {
      id: r.id,
      userId: r.user_id,
      name: r.full_name,
      email: r.email || '',
      avatarInitials: r.avatar_initials || '',
      school: r.school_id || 'soe',
      schoolShortCode: r.school_short_code || 'SoE',
      programCode: r.program_code || 'BSCpE',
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
  return (await queryAll(db, 'SELECT * FROM ched_cmo_registry ORDER BY effective_year DESC, id ASC')).map((r) => ({
    id: r.id,
    cmoReference: r.cmo_reference,
    programCode: r.program_code,
    title: r.title,
    effectiveYear: Number(r.effective_year),
    sourceUrl: r.source_url || '',
    importSource: r.import_source,
    status: r.status,
    importedByUserId: r.imported_by_user_id,
    importedAt: r.imported_at,
  }));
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
      color: row.color || '#002855',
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

  const cohorts = (await queryAll(db, 'SELECT * FROM cohorts ORDER BY sort_order ASC, cohort_num ASC')).map((r) => ({
    id: r.id,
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
  const chedBenchmarks = [];
  const chedCategoryMinimums = {};
  for (const r of await queryAll(db, 'SELECT * FROM ched_benchmarks ORDER BY sort_order ASC, id ASC')) {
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
    const userId = String(body.userId ?? '').trim();
    const email = String(body.email ?? '').trim();
    const password = String(body.password ?? '');

    if (!userId && !email) {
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

    if (action !== 'switch') {
      if (!password || !(await verifyUserPassword(password, row.password_hash))) {
        return jsonError('Invalid email or password', 401);
      }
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
    user.isActive = true;
    return jsonOk({
      authenticated: true,
      mode: action === 'switch' ? 'switch' : 'password',
      user,
    });
  }

  return jsonError('Method not allowed', 405);
}

async function handleBenchmarks(db, request, url) {
  if (request.method === 'POST' || request.method === 'PUT') {
    const body = await readJsonBody(request);
    const action = String(body.action || 'import_cmo').trim().toLowerCase();

    if (action === 'parse_cmo_text') {
      const rawText = String(body.rawText || '');
      const programCode = String(body.programCode || 'BSCpE').trim();
      const parsed = [];
      rawText.split(/\r?\n/).forEach((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) return;
        const parts = line.split(/\t|\s*\|\s*|,\s*/);
        if (parts.length < 3) return;
        const title = parts[0].trim();
        const classification = parts.length >= 5 ? parts[1].trim() : 'Professional Core';
        const lec = Number(parts[parts.length - 3]) || 0;
        const lab = Number(parts[parts.length - 2]) || 0;
        const units = Number(parts[parts.length - 1]) || 0;
        if (!title || units <= 0) return;
        const lowerCls = classification.toLowerCase();
        const catId = lowerCls.includes('general')
          ? 'cat-gened'
          : lowerCls.includes('basic') || lowerCls.includes('math')
            ? 'cat-eng'
            : lowerCls.includes('allied')
              ? 'cat-allied'
              : lowerCls.includes('elective')
                ? 'cat-elec'
                : 'cat-core';
        parsed.push({
          courseTitle: title,
          courseClassification: classification,
          categoryId: catId,
          sectionGroup: catId === 'cat-gened' ? 'Non-Technical' : 'Technical',
          minLecHours: lec,
          minLabHours: lab,
          minCreditUnits: units,
          programCode,
          sortOrder: idx,
        });
      });
      return jsonOk({ items: parsed, count: parsed.length });
    }

    const cmoRef = String(body.cmoReference || '').trim();
    const programCode = String(body.programCode || '').trim();
    const title = String(body.title || cmoRef).trim();
    const effectiveYear = Number(body.effectiveYear || new Date().getFullYear());
    const items = Array.isArray(body.items) ? body.items : null;
    if (!cmoRef || !programCode || !items) {
      return jsonError('cmoReference, programCode, and items array are required', 400);
    }

    const regId = String(body.id || `cmo-${`${cmoRef}-${programCode}`.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
    const importSource = ['manual', 'ched_catalog', 'pdf_extract', 'api_sync'].includes(String(body.importSource || 'manual'))
      ? String(body.importSource)
      : 'manual';
    const actorId = String(body.userId || 'usr-pd-bscpe').trim();

    await execRun(
      db,
      `INSERT INTO ched_cmo_registry (id, cmo_reference, program_code, title, effective_year, source_url, import_source, status, imported_by_user_id, imported_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?, datetime('now'))
       ON CONFLICT(cmo_reference) DO UPDATE SET
         title = excluded.title, effective_year = excluded.effective_year, source_url = excluded.source_url,
         import_source = excluded.import_source, status = 'Active', imported_by_user_id = excluded.imported_by_user_id, imported_at = datetime('now')`,
      [regId, cmoRef, programCode, title, effectiveYear, String(body.sourceUrl || ''), importSource, actorId]
    );

    const bmSql = `INSERT INTO ched_benchmarks (id, cmo_registry_id, cmo_reference, program_code, category_id, section_group, course_classification, course_title, min_lec_hours, min_lab_hours, min_credit_units, notes, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(cmo_reference, program_code, course_classification, course_title) DO UPDATE SET
         cmo_registry_id = excluded.cmo_registry_id, category_id = excluded.category_id, section_group = excluded.section_group,
         min_lec_hours = excluded.min_lec_hours, min_lab_hours = excluded.min_lab_hours, min_credit_units = excluded.min_credit_units,
         notes = excluded.notes, sort_order = excluded.sort_order`;
    const stmts = items.map((it, idx) =>
      db.prepare(bmSql).bind(
        String(it.id || `${regId}-${idx + 1}`),
        regId,
        cmoRef,
        programCode,
        String(it.categoryId || 'cat-core'),
        ['Technical', 'Non-Technical'].includes(String(it.sectionGroup || 'Technical')) ? String(it.sectionGroup || 'Technical') : 'Technical',
        String(it.courseClassification || 'Professional Core'),
        String(it.courseTitle || `Item ${idx}`),
        Number(it.minLecHours || 0),
        Number(it.minLabHours || 0),
        Number(it.minCreditUnits || 0),
        String(it.notes || ''),
        Number(it.sortOrder ?? idx)
      )
    );
    await runBatchChunked(db, stmts, 50);
    return jsonOk({ cmoRegistryId: regId, cmoReference: cmoRef, importedCount: items.length });
  }

  if (request.method !== 'GET') {
    return jsonError('Method not allowed', 405);
  }

  const edition = (url.searchParams.get('edition') || 'CPE2026').trim();
  const cmoRegistry = await fetchChedCmoRegistry(db);
  const benchmarks = (await queryAll(db, 'SELECT * FROM ched_benchmarks ORDER BY sort_order ASC, id ASC')).map(
    formatBenchmarkRow
  );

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
      editionCode: r.edition_code,
      programCode: r.program_code,
      sectionGroup: r.section_group,
      courseClassification: r.course_classification,
      categoryId: r.category_id,
      categoryName: r.category_name,
      benchmarkCount: Number(r.benchmark_count || 0),
      benchmarkMinLec: Number(r.benchmark_min_lec || 0),
      benchmarkMinLab: Number(r.benchmark_min_lab || 0),
      benchmarkMinUnits: minU,
      actualCourseCount: Number(r.actual_course_count || 0),
      actualLecHours: Number(r.actual_lec_hours || 0),
      actualLabHours: Number(r.actual_lab_hours || 0),
      actualCreditUnits: actU,
      unitVariance: Number(r.unit_variance || 0),
    };
  });

  const enhRows = await queryAll(
    db,
    `SELECT c.id, c.code, c.title, c.units, c.lec, c.lab, c.year, c.term, c.category_id, cat.name AS category_name
     FROM courses c
     JOIN curriculum_categories cat ON cat.id = c.category_id
     WHERE c.edition_code = ? AND c.ched_benchmark_id IS NULL
     ORDER BY c.year ASC, c.term ASC, c.id ASC`,
    [edition]
  );
  let enhUnits = 0;
  const enhancementCourses = enhRows.map((r) => {
    const u = Number(r.units || 0);
    enhUnits += u;
    return {
      id: Number(r.id),
      code: r.code,
      title: r.title,
      units: u,
      lec: Number(r.lec || 0),
      lab: Number(r.lab || 0),
      year: Number(r.year || 1),
      term: Number(r.term || 1),
      categoryId: r.category_id,
      categoryName: r.category_name,
    };
  });

  const totRow = await queryFirst(
    db,
    'SELECT COALESCE(SUM(units), 0) AS total_units FROM courses WHERE edition_code = ?',
    [edition]
  );
  const totalEditionUnits = Number((totRow && totRow.total_units) || 0);

  return jsonOk({
    edition,
    cmoRegistry,
    benchmarks,
    complianceSummary,
    totalBenchmarkUnits: totalMinUnits,
    totalActualMappedUnits,
    enhancementCourses,
    enhancementUnits: enhUnits,
    totalEditionUnits,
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
    const action = body.action || 'upsert';
    const edition = String(body.edition || 'CPE2026');
    await assertEditionUnlocked(db, edition);

    const catLookup = {};
    for (const r of await queryAll(db, 'SELECT id, name FROM curriculum_categories')) {
      catLookup[r.id] = r.id;
      catLookup[r.name] = r.id;
      catLookup[r.name.toLowerCase()] = r.id;
    }

    const bmSet = new Set((await queryAll(db, 'SELECT id FROM ched_benchmarks')).map((r) => r.id));

    const prefVer =
      edition === 'CPE2027'
        ? 'SO-2027'
        : edition === 'CPE2025'
          ? 'SO-2025'
          : edition === 'CPE2021' || edition.startsWith('BSCpE-')
            ? 'SO-2021'
            : 'SO-2026';
    const soLookup = {};
    for (const r of await queryAll(
      db,
      "SELECT id, version_id, item_key FROM obe_student_outcomes WHERE version_id IN ('SO-2026', ?)",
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
        color: row.color || '#002855',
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

  if (method === 'POST' || method === 'PUT') {
    const body = await readJsonBody(request);
    const schools = body.schools;
    if (!Array.isArray(schools)) return jsonError('schools array required', 400);

    const userLookup = {};
    const userIds = new Set();
    for (const u of await queryAll(db, 'SELECT id, email, first_name, last_name FROM users')) {
      userIds.add(u.id);
      const full = `${String(u.first_name || '')} ${String(u.last_name || '')}`.trim().toLowerCase();
      if (full) userLookup[full] = u.id;
      if (u.email) userLookup[String(u.email).toLowerCase()] = u.id;
    }

    const existingSchools = {};
    for (const es of await queryAll(db, 'SELECT id, short_code, full_name, executive_director_user_id FROM schools')) {
      existingSchools[es.id] = es;
    }
    const existingProgs = {};
    for (const ep of await queryAll(db, 'SELECT code, slug, program_director_user_id FROM programs')) {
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

    const insSql = `INSERT INTO schools (id, short_code, name, full_name, banner_title, color, badge_border, badge_bg, banner_grad, executive_director_user_id, is_archived, banner_image, logo_image, sort_order, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         short_code = excluded.short_code,
         name = excluded.name,
         full_name = excluded.full_name,
         banner_title = excluded.banner_title,
         color = excluded.color,
         badge_border = excluded.badge_border,
         badge_bg = excluded.badge_bg,
         banner_grad = excluded.banner_grad,
         executive_director_user_id = excluded.executive_director_user_id,
         is_archived = 0,
         banner_image = excluded.banner_image,
         logo_image = excluded.logo_image,
         sort_order = excluded.sort_order,
         updated_at = datetime('now')`;

    const progSql = `INSERT INTO programs (code, school_id, slug, name, program_director_user_id, is_archived, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(code) DO UPDATE SET
         school_id = excluded.school_id,
         slug = excluded.slug,
         name = excluded.name,
         program_director_user_id = excluded.program_director_user_id,
         is_archived = excluded.is_archived,
         sort_order = excluded.sort_order`;

    const schoolStmts = [];
    const progStmts = [];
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

      schoolStmts.push(
        db.prepare(insSql).bind(
          sid,
          shortCode,
          name,
          fullName,
          bannerTitle,
          s.color ?? '#002855',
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

        progStmts.push(db.prepare(progSql).bind(pCode, sid, pSlug, pName, pdUserId, pArch, pOrder));
      });
    });

    await runBatchChunked(db, schoolStmts, 50);
    await runBatchChunked(db, progStmts, 50);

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
    const action = String(body.action || '').trim().toLowerCase();

    if (action === 'delegate') {
      const edCode = String(body.editionCode || '').trim();
      const progCode = String(body.programCode || 'BSCpE').trim();
      const facId = String(body.facultyId || '').trim();
      const grantedBy = String(body.grantedByUserId || 'usr-pd-bscpe').trim();
      const startsAt = String(body.startsAt || new Date().toISOString().slice(0, 19).replace('T', ' '));
      const endsAt = String(body.endsAt || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 19).replace('T', ' '));
      if (!edCode || !facId) return jsonError('editionCode and facultyId are required', 400);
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
      if (!delId) return jsonError('Delegation id is required', 400);
      await execRun(db, "UPDATE curriculum_delegations SET status = 'Revoked', updated_at = datetime('now') WHERE id = ?", [delId]);
      return jsonOk({ id: delId, status: 'Revoked', delegations: await fetchCurriculumDelegations(db) });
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
    return jsonOk({ auditLogs: await fetchAuditLogsFull(db) });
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

    const randHex = Array.from(crypto.getRandomValues(new Uint8Array(3)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const hash = String(entry.hash || `REC-${randHex}`);
    const ts = String(entry.ts || entry.timestamp || nowStr);
    const targetType = String(entry.targetType || 'Curriculum');
    const recordId = entry.recordId !== undefined && entry.recordId !== null ? String(entry.recordId) : null;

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
        `INSERT INTO audit_logs (record_hash, ts, user_id, user_role_snapshot, school_id, system_type_id, action, entity, target_type, record_id, summary, verification_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        hash,
        ts,
        userId,
        userRoleSnapshot,
        schoolId,
        sysTypeId,
        String(entry.action),
        String(entry.entity),
        targetType,
        recordId,
        String(entry.summary || entry.description || ''),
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

    return jsonOk({ id: logId, hash, verificationStatus: verifStatus }, 201);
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

    return jsonOk({
      gas: (itemsByVer.ga && itemsByVer.ga[activeGaId]) || [],
      peos: (itemsByVer.peo && itemsByVer.peo[activePeoId]) || [],
      sos: (itemsByVer.so && itemsByVer.so[activeSoId]) || [],
      mvvStatements,
      soPeoMappings,
      peoGaMappings,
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
    return jsonOk({
      curriculumMaps: maps,
      versions,
      mvvStatements,
      curriculumEditions,
    });
  }

  if (method === 'POST' || method === 'PUT') {
    const body = await readJsonBody(request);
    const action = String(body.action || '').trim().toLowerCase();

    if (['submit_approval', 'approve', 'return'].includes(action)) {
      const targetType = String(body.targetType || 'curriculum_edition');
      const editionCode = targetType === 'curriculum_edition' ? String(body.editionCode || '').trim() : null;
      const cmapId = targetType === 'curriculum_map' ? String(body.curriculumMapId || '').trim() : null;
      const actorId = String(body.userId || 'usr-pd-bscpe').trim();
      const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');

      if (action === 'submit_approval') {
        const schoolId = String(body.schoolId || 'soe').trim();
        const reqId = `APR-${Date.now().toString(36).toUpperCase()}`;
        await execRun(
          db,
          `INSERT INTO approval_requests (id, target_type, edition_code, curriculum_map_id, school_id, submitted_by_user_id, submitted_at, status, submission_notes)
           VALUES (?, ?, ?, ?, ?, ?, datetime('now'), 'Pending', ?)`,
          [reqId, targetType, editionCode, cmapId, schoolId, actorId, String(body.notes || '')]
        );
        if (targetType === 'curriculum_edition' && editionCode) {
          await execRun(db, "UPDATE curriculum_editions SET status = 'Pending Approval', updated_at = datetime('now') WHERE code = ? AND is_locked = 0", [editionCode]);
        } else if (targetType === 'curriculum_map' && cmapId) {
          await execRun(db, "UPDATE curriculum_maps SET status = 'Pending Approval' WHERE id = ? AND is_locked = 0", [cmapId]);
        }
        return jsonOk({ id: reqId, status: 'Pending' });
      }
      if (action === 'approve') {
        const reqId = String(body.requestId || '').trim();
        const remarks = String(body.remarks || 'Approved and locked by Executive Director.');
        if (reqId) {
          await execRun(db, "UPDATE approval_requests SET status = 'Approved', reviewed_by_user_id = ?, reviewed_at = datetime('now'), review_remarks = ? WHERE id = ?", [actorId, remarks, reqId]);
        }
        if (targetType === 'curriculum_edition' && editionCode) {
          await execRun(db, "UPDATE curriculum_editions SET status = 'Active', is_locked = 1, locked_at = datetime('now'), updated_at = datetime('now') WHERE code = ?", [editionCode]);
        } else if (targetType === 'curriculum_map' && cmapId) {
          await execRun(db, "UPDATE curriculum_maps SET status = 'ACTIVE', is_locked = 1, locked_at = datetime('now'), approved_by_user_id = ? WHERE id = ?", [actorId, cmapId]);
        }
        return jsonOk({ status: 'Approved', lockedAt: nowIso });
      }
      const reqId = String(body.requestId || '').trim();
      const remarks = String(body.remarks || 'Returned for revision.');
      if (reqId) {
        await execRun(db, "UPDATE approval_requests SET status = 'Returned', reviewed_by_user_id = ?, reviewed_at = datetime('now'), review_remarks = ? WHERE id = ?", [actorId, remarks, reqId]);
      }
      if (targetType === 'curriculum_edition' && editionCode) {
        await execRun(db, "UPDATE curriculum_editions SET status = 'Draft', updated_at = datetime('now') WHERE code = ? AND is_locked = 0", [editionCode]);
      } else if (targetType === 'curriculum_map' && cmapId) {
        await execRun(db, "UPDATE curriculum_maps SET status = 'Draft' WHERE id = ? AND is_locked = 0", [cmapId]);
      }
      return jsonOk({ status: 'Returned' });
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
            url: cached ? `/api/registrar_pdf.php?sheet=${i}&v=1` : null,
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path.startsWith('/api/')) {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204 });
      }
      try {
        if (!env.DB) {
          return jsonError('Cloudflare D1 binding "DB" is not configured', 500);
        }
        switch (path) {
          case '/api/bootstrap.php':
            return await handleBootstrap(env.DB);
          case '/api/auth.php':
            return await handleAuth(env.DB, request);
          case '/api/benchmarks.php':
            return await handleBenchmarks(env.DB, request, url);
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
