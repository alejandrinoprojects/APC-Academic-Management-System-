/**
 * Cloudflare Worker backend for APC Academic Management System.
 * Mirrors api/*.php endpoints using Cloudflare D1 (SQLite) and Static Assets.
 */

import { handleDbAdmin } from './db_admin.js';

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

class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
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

async function fetchCoursesByEditions(db, editions) {
  const result = {};
  for (const ed of editions) result[ed] = [];
  if (!editions.length) return result;

  const placeholders = editions.map(() => '?').join(',');
  const rows = await queryAll(
    db,
    `SELECT c.*, cat.name AS category_name
     FROM courses c
     JOIN curriculum_categories cat ON cat.id = c.category_id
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

  const tables = [
    ['ga', 'obe_graduate_attributes'],
    ['peo', 'obe_peos'],
    ['so', 'obe_student_outcomes'],
  ];
  for (const [dom, tbl] of tables) {
    const rows = await queryAll(db, `SELECT * FROM ${tbl} ORDER BY sort_order ASC`);
    for (const it of rows) {
      const k = String(it.item_key);
      if (!itemsByVer[dom][it.version_id]) itemsByVer[dom][it.version_id] = [];
      itemsByVer[dom][it.version_id].push({
        id: /^\d+$/.test(k) ? Number(k) : k,
        code: it.code,
        domain: it.domain || '',
        title: it.title,
        desc: it.description || '',
      });
    }
  }

  const versions = { so: [], peo: [], ga: [], mvv: [] };
  for (const v of verRows) {
    const dom = v.domain;
    const entry = {
      id: v.id,
      name: v.name,
      status: v.status,
      statusClass: v.status_class || '',
      effective: v.effective || '',
      notes: v.notes || '',
    };
    if (dom === 'mvv') {
      entry.vision = v.vision || '';
      entry.mission = v.mission || '';
      entry.values = v.core_values || '';
      entry.soeGoal = v.soe_goal || '';
    } else {
      const items = (itemsByVer[dom] && itemsByVer[dom][v.id]) || [];
      entry.count = items.length || Number(v.item_count || 0);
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

  return [versions, itemsByVer];
}

async function fetchCurriculumMaps(db) {
  const rows = await queryAll(db, 'SELECT * FROM curriculum_maps ORDER BY sort_order ASC');
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    curriculumVersion: r.curriculum_version_label,
    curriculumLabel: r.curriculum_label || '',
    soVersion: r.so_version_label || (r.so_version_id ? r.so_version_id.replace(/-/g, ' ') : ''),
    soCount: Number(r.so_count || 0),
    peoVersion: r.peo_version_label || (r.peo_version_id ? r.peo_version_id.replace(/-/g, ' ') : ''),
    peoCount: Number(r.peo_count || 0),
    gaVersion: r.ga_version_label || (r.ga_version_id ? r.ga_version_id.replace(/-/g, ' ') : ''),
    gaCount: Number(r.ga_count || 0),
    mvvVersion: r.mvv_version_label || (r.mvv_version_id ? r.mvv_version_id.replace(/-/g, ' ') : ''),
    mapRevision: r.map_revision || '',
    status: r.status,
    statusClass: r.status_class || '',
    createdAt: r.created_at || '',
    program: r.program_code,
    notes: r.notes || '',
    approvedBy: r.approved_by || '',
  }));
}

async function handleBootstrap(db) {
  const progs = await queryAll(db, 'SELECT * FROM programs ORDER BY sort_order ASC, code ASC');
  const activeProgsBySchool = {};
  const allProgsBySchool = {};
  for (const p of progs) {
    const item = { code: p.code, name: p.name, archived: Number(p.is_archived) === 1 };
    if (!allProgsBySchool[p.school_id]) allProgsBySchool[p.school_id] = [];
    allProgsBySchool[p.school_id].push(item);
    if (Number(p.is_archived) === 0) {
      if (!activeProgsBySchool[p.school_id]) activeProgsBySchool[p.school_id] = [];
      activeProgsBySchool[p.school_id].push(item);
    }
  }

  const schoolRows = await queryAll(db, 'SELECT * FROM schools ORDER BY is_archived ASC, sort_order ASC, id ASC');
  const activeSchools = [];
  const archivedSchools = [];
  for (const row of schoolRows) {
    const isArch = Number(row.is_archived) === 1;
    const item = {
      id: row.id,
      name: row.name,
      bannerTitle: row.banner_title || 'SCHOOL OF',
      color: row.color || '#002855',
      badgeBorder: row.badge_border || '',
      badgeBg: row.badge_bg || '',
      bannerGrad: row.banner_grad || '',
      director: row.director || '',
      programs: isArch ? (allProgsBySchool[row.id] || []) : (activeProgsBySchool[row.id] || []),
    };
    if (row.banner_image) item.bannerImage = row.banner_image;
    if (row.logo_image) item.logoImage = row.logo_image;
    if (isArch) archivedSchools.push(item);
    else activeSchools.push(item);
  }

  const pillars = {};
  for (const r of await queryAll(db, 'SELECT pillar_key, content_json FROM institutional_pillars')) {
    pillars[r.pillar_key] = tryJsonParse(r.content_json);
  }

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
    cohort: Number(r.cohort_num),
    label: r.label,
    curriculum: r.edition_code,
    baseAY: Number(r.base_ay),
  }));

  const activeEdKeys = ['CPE2027', 'CPE2026', 'CPE2025', 'CPE2024', 'CPE2023'];
  const pastEdKeys = ['BSCpE-2021', 'BSCpE-2018', 'BSCpE-2015', 'BSCpE-2010'];
  const allCourses = await fetchCoursesByEditions(db, [...activeEdKeys, 'CPE2021', ...pastEdKeys]);

  const coursesByEdition = {};
  for (const k of activeEdKeys) coursesByEdition[k] = allCourses[k] || [];
  const courses2026 = coursesByEdition.CPE2026 || [];
  const courses2021 = allCourses.CPE2021 || [];
  const pastEditionsData = {};
  for (const k of pastEdKeys) pastEditionsData[k] = allCourses[k] || [];

  const curriculumEditions = await queryAll(db, 'SELECT * FROM curriculum_editions ORDER BY code DESC');

  const yearsByPast = {};
  for (const yr of await queryAll(db, 'SELECT * FROM past_edition_years ORDER BY edition_key ASC, year_num ASC')) {
    if (!yearsByPast[yr.edition_key]) yearsByPast[yr.edition_key] = [];
    yearsByPast[yr.edition_key].push({
      year: Number(yr.year_num),
      ay: yr.ay,
      title: yr.title,
      units: yr.units || '',
      bg: yr.bg_class || '',
      text: yr.text_class || '',
    });
  }
  const pastEditionsMeta = {};
  for (const pe of await queryAll(db, 'SELECT * FROM past_editions')) {
    pastEditionsMeta[pe.edition_key] = {
      id: pe.edition_key,
      editionTitle: pe.edition_title,
      generation: pe.generation || '',
      academicYears: pe.academic_years || '',
      badge: pe.badge || '',
      badgeColor: pe.badge_color || '',
      bannerBorder: pe.banner_border || '',
      totalYears: Number(pe.total_years),
      totalTerms: Number(pe.total_terms),
      totalUnits: pe.total_units || '',
      totalCourses: pe.total_courses || '',
      yearHeaders: yearsByPast[pe.edition_key] || [],
    };
  }

  const [versions, itemsByVer] = await buildObeVersionsPayload(db);
  const activeGaId = await resolveObeActiveVersion(db, 'ga', 'GA-2024');
  const activePeoId = await resolveObeActiveVersion(db, 'peo', 'PEO-2026');
  const activeSoId = await resolveObeActiveVersion(db, 'so', 'SO-2026');

  const flowGas = (itemsByVer.ga && itemsByVer.ga[activeGaId]) || [];
  const flowPeos = (itemsByVer.peo && itemsByVer.peo[activePeoId]) || [];
  const flowSos = (itemsByVer.so && itemsByVer.so[activeSoId]) || [];

  const curriculumMaps = await fetchCurriculumMaps(db);

  const facCourses = {};
  for (const fc of await queryAll(db, 'SELECT faculty_id, course_code FROM faculty_course_assignments ORDER BY sort_order ASC, id ASC')) {
    if (!facCourses[fc.faculty_id]) facCourses[fc.faculty_id] = [];
    facCourses[fc.faculty_id].push(fc.course_code);
  }
  const faculty = (await queryAll(db, 'SELECT * FROM faculty_members ORDER BY id ASC')).map((r) => {
    const assigned = facCourses[r.id] || [];
    return {
      id: r.id,
      name: r.name,
      email: r.email || '',
      school: r.school_id || '',
      rank: r.rank_title || '',
      cluster: r.cluster || '',
      status: r.status || 'Active',
      courses: assigned,
      assignedCourses: assigned,
    };
  });

  const auditLogs = (await queryAll(db, 'SELECT * FROM audit_logs ORDER BY id ASC')).map((r) => ({
    id: Number(r.id),
    ts: r.ts,
    role: r.role,
    action: r.action,
    entity: r.entity,
    summary: r.summary || '',
    diff: r.diff_json ? tryJsonParse(r.diff_json) : null,
    hash: r.record_hash || '',
  }));

  const settings = {};
  for (const r of await queryAll(db, 'SELECT setting_key, setting_value FROM app_settings')) {
    settings[r.setting_key] = tryJsonParse(r.setting_value);
  }

  return jsonOk({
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
    flowGas,
    flowPeos,
    flowSos,
    versions,
    curriculumMaps,
    faculty,
    auditLogs,
    settings,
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

async function refreshEditionTotals(db, edition) {
  const row = await queryFirst(
    db,
    'SELECT COUNT(*) AS cnt, COALESCE(SUM(units), 0) AS total_units FROM courses WHERE edition_code = ?',
    [edition]
  );
  await execRun(db, 'UPDATE curriculum_editions SET course_count = ?, total_units = ? WHERE code = ?', [
    Number((row && row.cnt) || 0),
    Number((row && row.total_units) || 0),
    edition,
  ]);
}

async function relinkFacultyCourses(db) {
  const codeMap = {};
  const rows = await queryAll(
    db,
    "SELECT id, code FROM courses ORDER BY CASE WHEN edition_code = 'CPE2026' THEN 0 ELSE 1 END, id ASC"
  );
  for (const r of rows) {
    if (!(r.code in codeMap)) codeMap[r.code] = Number(r.id);
  }
  const distinct = await queryAll(db, 'SELECT DISTINCT course_code FROM faculty_course_assignments');
  const stmts = distinct.map((d) =>
    db.prepare('UPDATE faculty_course_assignments SET course_id = ? WHERE course_code = ?').bind(
      codeMap[d.course_code] ?? null,
      d.course_code
    )
  );
  if (stmts.length) await db.batch(stmts);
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

    const catLookup = {};
    for (const r of await queryAll(db, 'SELECT id, name FROM curriculum_categories')) {
      catLookup[r.id] = r.id;
      catLookup[r.name] = r.id;
      catLookup[r.name.toLowerCase()] = r.id;
    }

    const prefVer =
      edition === 'CPE2027'
        ? 'SO-2027'
        : edition === 'CPE2021' || edition.startsWith('BSCpE-')
          ? 'SO-2021'
          : 'SO-2026';
    const soLookup = {};
    for (const r of await queryAll(
      db,
      'SELECT id, version_id, item_key FROM obe_student_outcomes WHERE version_id IN (?, ?)',
      ['SO-2026', prefVer]
    )) {
      const k = String(r.item_key).toLowerCase();
      if (r.version_id === prefVer || !(k in soLookup)) soLookup[k] = r.id;
    }

    const upsertSql = `INSERT INTO courses (edition_code, category_id, row_num, year, term, col_num, code, title, description, units, lec, lab)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(edition_code, code) DO UPDATE SET
         category_id = excluded.category_id,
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

      const incomingSet = new Set(courses.map((c) => String(c.code || '')).filter(Boolean));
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
        const catRaw = String(c.category ?? c.group ?? '').trim();
        const catId = catLookup[catRaw] || catLookup[catRaw.toLowerCase()] || 'cat-core';
        upsertStmts.push(
          db.prepare(upsertSql).bind(
            edition,
            catId,
            c.row ?? idx + 1,
            Number(c.year ?? 1),
            Number(c.term ?? 1),
            c.col ?? null,
            String(c.code),
            String(c.title ?? ''),
            String(c.description ?? c.desc ?? ''),
            Number(c.units ?? 0),
            Number(c.lec ?? 0),
            Number(c.lab ?? 0)
          )
        );
      });
      for (const chunk of chunkArray(upsertStmts, 50)) {
        await db.batch(chunk);
      }

      const codeToId = {};
      for (const r of await queryAll(db, 'SELECT id, code FROM courses WHERE edition_code = ?', [edition])) {
        codeToId[r.code] = Number(r.id);
      }

      const relStmts = [];
      for (const c of courses) {
        const code = String((c && c.code) || '');
        if (!code || !(code in codeToId)) continue;
        const cid = codeToId[code];
        relStmts.push(db.prepare('DELETE FROM course_requisites WHERE course_id = ?').bind(cid));
        relStmts.push(db.prepare('DELETE FROM course_so_mappings WHERE course_id = ?').bind(cid));

        for (const [kind, field] of [
          ['prereq', 'prereqs'],
          ['coreq', 'coreqs'],
          ['soft_prereq', 'softPrereqs'],
        ]) {
          const seen = new Set();
          const list = Array.isArray(c[field]) ? c[field] : [];
          list.forEach((targetCode, rIdx) => {
            const tId = codeToId[String(targetCode)];
            if (tId && !seen.has(tId)) {
              seen.add(tId);
              relStmts.push(
                db
                  .prepare('INSERT INTO course_requisites (course_id, target_course_id, kind, sort_order) VALUES (?, ?, ?, ?)')
                  .bind(cid, tId, kind, rIdx)
              );
            }
          });
        }

        const soMap = extractCourseSoMap(c);
        for (const [letterRaw, lvlRaw] of Object.entries(soMap)) {
          const letter = String(letterRaw).toLowerCase();
          const lvl = String(lvlRaw).toUpperCase();
          if (['I', 'E', 'D'].includes(lvl) && soLookup[letter]) {
            relStmts.push(
              db.prepare('INSERT INTO course_so_mappings (course_id, so_id, level) VALUES (?, ?, ?)').bind(
                cid,
                soLookup[letter],
                lvl
              )
            );
          }
        }
      }
      for (const chunk of chunkArray(relStmts, 50)) {
        await db.batch(chunk);
      }

      await refreshEditionTotals(db, edition);
      await relinkFacultyCourses(db);
      return jsonOk({ edition, count: courses.length });
    }

    const c = body.course || body;
    if (!c.code) return jsonError('Course code is required', 400);
    const catRaw = String(c.category ?? c.group ?? '').trim();
    const catId = catLookup[catRaw] || catLookup[catRaw.toLowerCase()] || 'cat-core';
    await execRun(db, upsertSql, [
      edition,
      catId,
      c.row ?? null,
      Number(c.year ?? 1),
      Number(c.term ?? 1),
      c.col ?? null,
      String(c.code),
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
    const cid = codeToId[String(c.code)];
    if (cid) {
      const relStmts = [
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
          if (tId && !seen.has(tId)) {
            seen.add(tId);
            relStmts.push(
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
          relStmts.push(
            db.prepare('INSERT INTO course_so_mappings (course_id, so_id, level) VALUES (?, ?, ?)').bind(
              cid,
              soLookup[letter],
              lvl
            )
          );
        }
      }
      await db.batch(relStmts);
    }

    await refreshEditionTotals(db, edition);
    await relinkFacultyCourses(db);
    return jsonOk({ code: c.code, edition });
  }

  if (method === 'DELETE') {
    const edition = url.searchParams.get('edition') || 'CPE2026';
    const code = url.searchParams.get('code') || '';
    if (!code) return jsonError('code query parameter required', 400);
    const res = await execRun(db, 'DELETE FROM courses WHERE edition_code = ? AND code = ?', [edition, code]);
    await refreshEditionTotals(db, edition);
    return jsonOk({ deleted: (res.meta && res.meta.changes) || 0 });
  }

  return jsonError('Method not allowed', 405);
}

async function handleSchools(db, request) {
  const method = request.method;
  if (method === 'GET') {
    const progsBySchool = {};
    for (const p of await queryAll(db, 'SELECT * FROM programs WHERE is_archived = 0 ORDER BY sort_order ASC, code ASC')) {
      if (!progsBySchool[p.school_id]) progsBySchool[p.school_id] = [];
      progsBySchool[p.school_id].push({ code: p.code, name: p.name, archived: false });
    }
    const rows = (await queryAll(db, 'SELECT * FROM schools WHERE is_archived = 0 ORDER BY sort_order ASC, id ASC')).map(
      (row) => ({
        id: row.id,
        name: row.name,
        bannerTitle: row.banner_title || 'SCHOOL OF',
        color: row.color || '#002855',
        badgeBorder: row.badge_border || '',
        badgeBg: row.badge_bg || '',
        bannerGrad: row.banner_grad || '',
        director: row.director || '',
        bannerImage: row.banner_image || null,
        logoImage: row.logo_image || null,
        programs: progsBySchool[row.id] || [],
      })
    );
    return jsonOk({ schools: rows });
  }

  if (method === 'POST' || method === 'PUT') {
    const body = await readJsonBody(request);
    const schools = body.schools;
    if (!Array.isArray(schools)) return jsonError('schools array required', 400);

    const insSql = `INSERT INTO schools (id, name, banner_title, color, badge_border, badge_bg, banner_grad, director, is_archived, banner_image, logo_image, sort_order, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         banner_title = excluded.banner_title,
         color = excluded.color,
         badge_border = excluded.badge_border,
         badge_bg = excluded.badge_bg,
         banner_grad = excluded.banner_grad,
         director = excluded.director,
         is_archived = 0,
         banner_image = excluded.banner_image,
         logo_image = excluded.logo_image,
         sort_order = excluded.sort_order,
         updated_at = datetime('now')`;

    const progSql = `INSERT INTO programs (code, school_id, name, director, is_archived, sort_order)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(code) DO UPDATE SET
         school_id = excluded.school_id,
         name = excluded.name,
         director = excluded.director,
         is_archived = excluded.is_archived,
         sort_order = excluded.sort_order`;

    const stmts = [];
    const incomingIds = [];
    schools.forEach((s, order) => {
      if (!s || !s.id) return;
      const sid = String(s.id);
      incomingIds.push(sid);
      stmts.push(
        db.prepare(insSql).bind(
          sid,
          s.name ?? '',
          s.bannerTitle ?? 'SCHOOL OF',
          s.color ?? '#002855',
          s.badgeBorder ?? '',
          s.badgeBg ?? '',
          s.bannerGrad ?? '',
          s.director ?? '',
          s.bannerImage ?? null,
          s.logoImage ?? null,
          order
        )
      );
      (s.programs || []).forEach((p, pOrder) => {
        const pCode = typeof p === 'object' && p !== null ? (p.code || p.name || '') : String(p || '');
        const pName = typeof p === 'object' && p !== null ? (p.name || pCode) : String(p || '');
        const pArch = typeof p === 'object' && p !== null && p.archived ? 1 : 0;
        if (!pCode) return;
        stmts.push(db.prepare(progSql).bind(pCode, sid, pName, s.director ?? '', pArch, pOrder));
      });
    });

    if (incomingIds.length) {
      const ph = incomingIds.map(() => '?').join(',');
      stmts.push(
        db.prepare(`UPDATE schools SET is_archived = 1 WHERE is_archived = 0 AND id NOT IN (${ph})`).bind(...incomingIds)
      );
    }
    if (stmts.length) await db.batch(stmts);
    return jsonOk({ count: schools.length });
  }

  return jsonError('Method not allowed', 405);
}

async function handleFaculty(db, request) {
  const method = request.method;
  if (method === 'GET') {
    const facCourses = {};
    for (const fc of await queryAll(db, 'SELECT faculty_id, course_code FROM faculty_course_assignments ORDER BY sort_order ASC, id ASC')) {
      if (!facCourses[fc.faculty_id]) facCourses[fc.faculty_id] = [];
      facCourses[fc.faculty_id].push(fc.course_code);
    }
    const rows = (await queryAll(db, 'SELECT * FROM faculty_members ORDER BY id ASC')).map((r) => {
      const assigned = facCourses[r.id] || [];
      return {
        id: r.id,
        name: r.name,
        email: r.email || '',
        school: r.school_id || '',
        rank: r.rank_title || '',
        cluster: r.cluster || '',
        status: r.status || 'Active',
        courses: assigned,
        assignedCourses: assigned,
      };
    });
    return jsonOk({ faculty: rows });
  }

  if (method === 'POST' || method === 'PUT') {
    const body = await readJsonBody(request);
    const faculty = body.faculty;
    if (!Array.isArray(faculty)) return jsonError('faculty array required', 400);

    const schoolIds = new Set((await queryAll(db, 'SELECT id FROM schools')).map((r) => r.id));
    const courseIdMap = {};
    for (const cr of await queryAll(
      db,
      "SELECT id, code FROM courses ORDER BY CASE WHEN edition_code = 'CPE2026' THEN 0 ELSE 1 END, id ASC"
    )) {
      if (!(cr.code in courseIdMap)) courseIdMap[cr.code] = Number(cr.id);
    }

    const stmts = [db.prepare('DELETE FROM faculty_members')];
    faculty.forEach((fm, idx) => {
      const id = String((fm && fm.id) || `fac_${idx}`);
      const sid = fm && fm.school && schoolIds.has(String(fm.school)) ? String(fm.school) : null;
      stmts.push(
        db
          .prepare(
            'INSERT INTO faculty_members (id, name, email, school_id, rank_title, cluster, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
          )
          .bind(
            id,
            String((fm && fm.name) || ''),
            String((fm && fm.email) || ''),
            sid,
            String((fm && fm.rank) || ''),
            String((fm && fm.cluster) || ''),
            String((fm && fm.status) || 'Active')
          )
      );
      const coursesList = (fm && (fm.assignedCourses || fm.courses)) || [];
      const seen = new Set();
      coursesList.forEach((ccRaw, cIdx) => {
        const cc = String(ccRaw || '').trim();
        if (!cc || seen.has(cc)) return;
        seen.add(cc);
        stmts.push(
          db
            .prepare('INSERT INTO faculty_course_assignments (faculty_id, course_id, course_code, sort_order) VALUES (?, ?, ?, ?)')
            .bind(id, courseIdMap[cc] ?? null, cc, cIdx)
        );
      });
    });
    await db.batch(stmts);
    return jsonOk({ count: faculty.length });
  }

  return jsonError('Method not allowed', 405);
}

async function handleAudit(db, request) {
  const method = request.method;
  if (method === 'GET') {
    const rows = (await queryAll(db, 'SELECT * FROM audit_logs ORDER BY id ASC')).map((r) => ({
      id: Number(r.id),
      ts: r.ts,
      role: r.role,
      action: r.action,
      entity: r.entity,
      summary: r.summary || '',
      diff: r.diff_json ? tryJsonParse(r.diff_json) : null,
      hash: r.record_hash || '',
    }));
    return jsonOk({ auditLogs: rows });
  }

  if (method === 'POST') {
    const body = await readJsonBody(request);
    const entry = body.entry || body;
    if (!entry.action || !entry.entity) return jsonError('action and entity required', 400);
    const randHex = Array.from(crypto.getRandomValues(new Uint8Array(3)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const res = await execRun(
      db,
      'INSERT INTO audit_logs (record_hash, ts, role, action, entity, summary, diff_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        String(entry.hash || `REC-${randHex}`),
        String(entry.ts || nowStr),
        String(entry.role || 'System'),
        String(entry.action),
        String(entry.entity),
        String(entry.summary || ''),
        entry.diff !== undefined && entry.diff !== null ? JSON.stringify(entry.diff) : null,
      ]
    );
    return jsonOk({ id: Number((res.meta && res.meta.last_row_id) || 0) }, 201);
  }

  return jsonError('Method not allowed', 405);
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

  const upsertSql = `INSERT INTO ${table} (id, version_id, item_key, code, domain, title, description, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       code = excluded.code,
       domain = excluded.domain,
       title = excluded.title,
       description = excluded.description,
       sort_order = excluded.sort_order`;
  const stmts = items.map((it, idx) => {
    const k = String((it && it.id) ?? idx + 1);
    return db.prepare(upsertSql).bind(
      `${versionId}:${k}`,
      versionId,
      k,
      String((it && it.code) || ''),
      String((it && it.domain) || ''),
      String((it && it.title) || ''),
      String((it && (it.desc ?? it.description)) || ''),
      idx
    );
  });
  stmts.push(db.prepare('UPDATE obe_versions SET item_count = ? WHERE id = ?').bind(items.length, versionId));
  await db.batch(stmts);
}

async function handleObe(db, request) {
  const method = request.method;
  if (method === 'GET') {
    const activeGaId = await resolveObeActiveVersion(db, 'ga', 'GA-2024');
    const activePeoId = await resolveObeActiveVersion(db, 'peo', 'PEO-2026');
    const activeSoId = await resolveObeActiveVersion(db, 'so', 'SO-2026');

    const readItems = async (table, verId) =>
      (await queryAll(db, `SELECT * FROM ${table} WHERE version_id = ? ORDER BY sort_order ASC`, [verId])).map((it) => {
        const k = String(it.item_key);
        return {
          id: /^\d+$/.test(k) ? Number(k) : k,
          code: it.code,
          domain: it.domain || '',
          title: it.title,
          desc: it.description || '',
        };
      });

    return jsonOk({
      gas: await readItems('obe_graduate_attributes', activeGaId),
      peos: await readItems('obe_peos', activePeoId),
      sos: await readItems('obe_student_outcomes', activeSoId),
    });
  }

  if (method === 'POST' || method === 'PUT') {
    const body = await readJsonBody(request);
    if (Array.isArray(body.gas)) {
      const verId = await resolveObeActiveVersion(db, 'ga', 'GA-2024');
      await syncObeItemsTable(db, 'obe_graduate_attributes', verId, body.gas);
    }
    if (Array.isArray(body.peos)) {
      const verId = await resolveObeActiveVersion(db, 'peo', 'PEO-2026');
      await syncObeItemsTable(db, 'obe_peos', verId, body.peos);
    }
    if (Array.isArray(body.sos)) {
      const verId = await resolveObeActiveVersion(db, 'so', 'SO-2026');
      await syncObeItemsTable(db, 'obe_student_outcomes', verId, body.sos);
    }
    return jsonOk({ updated: true });
  }

  return jsonError('Method not allowed', 405);
}

async function handleVersions(db, request) {
  const method = request.method;
  if (method === 'GET') {
    const maps = await fetchCurriculumMaps(db);
    const [versions] = await buildObeVersionsPayload(db);
    return jsonOk({ curriculumMaps: maps, versions });
  }

  if (method === 'POST' || method === 'PUT') {
    const body = await readJsonBody(request);

    if (Array.isArray(body.curriculumMaps)) {
      const edCodes = new Set((await queryAll(db, 'SELECT code FROM curriculum_editions')).map((r) => r.code));
      const progCodes = new Set((await queryAll(db, 'SELECT code FROM programs')).map((r) => r.code));
      const verIds = new Set((await queryAll(db, 'SELECT id FROM obe_versions')).map((r) => r.id));

      const normVer = (lbl) => {
        if (!lbl) return null;
        const cand = String(lbl).trim().replace(/ /g, '-');
        return verIds.has(cand) ? cand : null;
      };

      const stmts = [db.prepare('DELETE FROM curriculum_maps')];
      body.curriculumMaps.forEach((cm, idx) => {
        const id = String((cm && cm.id) || `cm_${idx}`);
        let prog = String((cm && cm.program) || 'BSCpE');
        if (!progCodes.has(prog)) prog = 'BSCpE';
        const cvLbl = String((cm && cm.curriculumVersion) || '');
        const edCand = cvLbl.replace(/ /g, '');
        const edCode = edCodes.has(edCand) ? edCand : 'CPE2026';

        stmts.push(
          db
            .prepare(
              `INSERT INTO curriculum_maps (id, name, program_code, edition_code, curriculum_version_label, curriculum_label, so_version_id, so_version_label, so_count, peo_version_id, peo_version_label, peo_count, ga_version_id, ga_version_label, ga_count, mvv_version_id, mvv_version_label, map_revision, status, status_class, created_at, notes, approved_by, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              id,
              String((cm && cm.name) || id),
              prog,
              edCode,
              cvLbl,
              cm.curriculumLabel ?? null,
              normVer(cm.soVersion),
              cm.soVersion ?? null,
              Number(cm.soCount ?? 0),
              normVer(cm.peoVersion),
              cm.peoVersion ?? null,
              Number(cm.peoCount ?? 0),
              normVer(cm.gaVersion),
              cm.gaVersion ?? null,
              Number(cm.gaCount ?? 0),
              normVer(cm.mvvVersion),
              cm.mvvVersion ?? null,
              cm.mapRevision ?? null,
              String(cm.status ?? 'ACTIVE'),
              cm.statusClass ?? null,
              cm.createdAt ?? null,
              cm.notes ?? null,
              cm.approvedBy ?? null,
              idx
            )
        );
      });
      await db.batch(stmts);
    }

    if (body.domain && Array.isArray(body.items)) {
      const domain = String(body.domain).toLowerCase();
      if (!['mvv', 'ga', 'peo', 'so'].includes(domain)) {
        return jsonError('Invalid OBE version domain', 400);
      }

      const verIds = new Set((await queryAll(db, 'SELECT id FROM obe_versions')).map((r) => r.id));
      const incomingVerIds = new Set();
      body.items.forEach((item, idx) => {
        const id = String((item && item.id) || `${domain}_${idx}`);
        incomingVerIds.add(id);
        verIds.add(id);
      });

      if (!incomingVerIds.size) {
        await execRun(db, 'DELETE FROM obe_versions WHERE domain = ?', [domain]);
      } else {
        const existing = await queryAll(db, 'SELECT id FROM obe_versions WHERE domain = ?', [domain]);
        const toDel = existing.map((r) => r.id).filter((id) => !incomingVerIds.has(id));
        for (const chunk of chunkArray(toDel, 50)) {
          const ph = chunk.map(() => '?').join(',');
          await execRun(db, `DELETE FROM obe_versions WHERE domain = ? AND id IN (${ph})`, [domain, ...chunk]);
        }
      }

      const upsertVerSql = `INSERT INTO obe_versions (id, domain, name, standard, item_count, status, status_class, effective, notes, parent_version_id, vision, mission, core_values, soe_goal, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           standard = excluded.standard,
           item_count = excluded.item_count,
           status = excluded.status,
           status_class = excluded.status_class,
           effective = excluded.effective,
           notes = excluded.notes,
           parent_version_id = excluded.parent_version_id,
           vision = excluded.vision,
           mission = excluded.mission,
           core_values = excluded.core_values,
           soe_goal = excluded.soe_goal,
           sort_order = excluded.sort_order`;

      const childTable =
        domain === 'ga'
          ? 'obe_graduate_attributes'
          : domain === 'peo'
            ? 'obe_peos'
            : domain === 'so'
              ? 'obe_student_outcomes'
              : null;

      for (let idx = 0; idx < body.items.length; idx++) {
        const item = body.items[idx] || {};
        const id = String(item.id || `${domain}_${idx}`);
        let parent = item.parentMvvId ?? item.parentGaId ?? item.parentPeoId ?? null;
        if (parent && !verIds.has(parent)) parent = null;
        const subItems = Array.isArray(item.items) ? item.items : [];
        const count = subItems.length ? subItems.length : Number(item.count ?? 0);

        await execRun(db, upsertVerSql, [
          id,
          domain,
          String(item.name || id),
          item.standard ?? null,
          count,
          String(item.status || 'ACTIVE'),
          item.statusClass ?? null,
          item.effective ?? null,
          item.notes ?? null,
          parent,
          item.vision ?? null,
          item.mission ?? null,
          item.values ?? null,
          item.soeGoal ?? null,
          idx,
        ]);

        if (childTable && Array.isArray(item.items)) {
          await syncObeItemsTable(db, childTable, id, subItems);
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
    const pillars = {};
    for (const r of await queryAll(db, 'SELECT pillar_key, content_json FROM institutional_pillars')) {
      pillars[r.pillar_key] = tryJsonParse(r.content_json);
    }
    return jsonOk({ pillars });
  }

  if (method === 'PUT' || method === 'POST') {
    const body = await readJsonBody(request);
    const pillars = body.pillars;
    if (!pillars || typeof pillars !== 'object' || Array.isArray(pillars)) {
      return jsonError('pillars object required', 400);
    }
    const sql = `INSERT INTO institutional_pillars (pillar_key, title, content_json, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(pillar_key) DO UPDATE SET
         title = excluded.title,
         content_json = excluded.content_json,
         updated_at = datetime('now')`;
    const stmts = Object.entries(pillars).map(([k, v]) => {
      const title = v && typeof v === 'object' && v.title ? String(v.title) : String(k).toUpperCase();
      return db.prepare(sql).bind(String(k), title, JSON.stringify(v));
    });
    if (stmts.length) await db.batch(stmts);
    return jsonOk({ updated: true });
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
    const sheetParam = url.searchParams.get('sheet');
    if (sheetParam !== null) {
      const sheet = Number(sheetParam);
      if (sheet >= 1 && sheet <= 7) {
        const row = await queryFirst(db, 'SELECT * FROM registrar_documents WHERE sheet_index = ?', [sheet]);
        if (!row) return jsonError('Sheet not found', 404);
        return jsonOk({
          sheet: Number(row.sheet_index),
          title: row.title,
          docHtml: row.doc_html,
          excelSheet: tryJsonParse(row.excel_sheet_json),
        });
      }
    }
    const docs = {};
    const excelSheets = {};
    for (const r of await queryAll(db, 'SELECT * FROM registrar_documents ORDER BY sheet_index ASC')) {
      const idx = String(r.sheet_index);
      docs[idx] = r.doc_html;
      excelSheets[idx] = tryJsonParse(r.excel_sheet_json);
    }
    return jsonOk({ registrarDocs: docs, officialExcelSheets: excelSheets });
  }

  if (method === 'PUT' || method === 'POST') {
    const body = await readJsonBody(request);
    const sheet = Number(body.sheet || 0);
    if (sheet < 1 || sheet > 7) return jsonError('Valid sheet index (1..7) required', 400);
    await execRun(
      db,
      `UPDATE registrar_documents
       SET doc_html = COALESCE(?, doc_html),
           excel_sheet_json = COALESCE(?, excel_sheet_json),
           updated_at = datetime('now')
       WHERE sheet_index = ?`,
      [
        body.docHtml !== undefined ? String(body.docHtml) : null,
        body.excelSheet !== undefined ? JSON.stringify(body.excelSheet) : null,
        sheet,
      ]
    );
    return jsonOk({ sheet, updated: true });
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
            try { await assetRes.body.cancel(); } catch {}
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

    if (path === '/db-admin' || path.startsWith('/db-admin/')) {
      return await handleDbAdmin(request, env, url);
    }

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
          case '/api/courses.php':
            return await handleCourses(env.DB, request, url);
          case '/api/schools.php':
            return await handleSchools(env.DB, request);
          case '/api/faculty.php':
            return await handleFaculty(env.DB, request);
          case '/api/audit.php':
            return await handleAudit(env.DB, request);
          case '/api/obe.php':
            return await handleObe(env.DB, request);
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
