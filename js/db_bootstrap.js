(function (window) {
  'use strict';

  const DB = {
    roles: [],
    permissions: [],
    rolePermissions: {},
    users: [],
    systemTypes: [],
    programSystemTypes: [],
    schools: [],
    archivedSchools: [],
    pillars: {},
    categories: [],
    cohorts: [],
    courses2026: [],
    coursesByEdition: {},
    pastCourses2021: [],
    pastEditionsData: {},
    curriculumEditions: [],
    pastEditionsMeta: {},
    chedCmoRegistry: [],
    chedBenchmarks: [],
    chedCategoryMinimums: {},
    termUnitLoads: [],
    registrarDocsMeta: [],
    flowGas: [],
    flowPeos: [],
    flowSos: [],
    mvvStatements: [],
    soPeoMappings: [],
    peoGaMappings: [],
    versions: { so: [], peo: [], ga: [], mvv: [] },
    curriculumMaps: [],
    faculty: [],
    curriculumDelegations: [],
    approvalRequests: [],
    auditLogs: [],
    settings: {},
  };

  window.__APC_DB_CONNECTED__ = false;

  // Synchronous bootstrap from MariaDB/SQLite via PHP PDO so all synchronous scripts
  // hydrate cleanly from the live relational database on initial page load.
  try {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', 'api/bootstrap.php', false);
    xhr.send(null);
    if (xhr.status >= 200 && xhr.status < 300) {
      const parsed = JSON.parse(xhr.responseText);
      if (parsed && parsed.ok && parsed.data) {
        Object.assign(DB, parsed.data);
        window.__APC_DB_CONNECTED__ = true;
      }
    }
  } catch (err) {
    console.warn('[APC_DB] Bootstrap failed:', err);
  }

  window.__APC_DB__ = DB;

  // Normalized DB tables are the single source of truth: never let stale localStorage
  // snapshots override MariaDB rows fetched from api/bootstrap.php.
  const DB_BACKED_LS_KEYS = [
    'apc_curriculum_custom_courses',
    'academic_schools_data_custom',
    'apc_faculty_directory',
    'apc_curriculum_maps',
    'apc_custom_pillars',
    'apc_so_versions',
    'apc_peo_versions',
    'apc_ga_versions',
    'apc_mvv_versions',
    'apc_obe_peo_so_links',
    'apc_obe_peo_ga_links',
    'apc_curric_editions',
    'apc_curric_versions',
  ];
  const isDbBackedLsKey = (k) =>
    DB_BACKED_LS_KEYS.includes(k) ||
    k.startsWith('apc_obe_gas_') ||
    k.startsWith('apc_obe_peos_') ||
    k.startsWith('apc_obe_sos_');

  const origSetItem = Storage.prototype.setItem;
  const origRemoveItem = Storage.prototype.removeItem;

  try {
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const existingKey = window.localStorage.key(i);
      if (existingKey && isDbBackedLsKey(existingKey)) {
        origRemoveItem.call(window.localStorage, existingKey);
      }
    }

    // Hydrate only non-entity app_settings preferences (theme/config/seals) into localStorage
    const settings = DB.settings || {};
    Object.keys(settings).forEach((k) => {
      if (k.startsWith('ls_')) {
        const lsKey = k.slice(3);
        if (isDbBackedLsKey(lsKey)) return;
        const val = typeof settings[k] === 'string' ? settings[k] : JSON.stringify(settings[k]);
        origSetItem.call(window.localStorage, lsKey, val);
      }
    });
  } catch (e) {}

  function postJson(url, method, payload) {
    return fetch(url, {
      method: method || 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    })
      .then((r) => r.json())
      .catch((err) => {
        console.warn('[APC_DB] Sync error:', url, err);
        return { ok: false, error: String(err) };
      });
  }

  // Mirror domain localStorage writes to MariaDB/SQLite relational tables & app_settings
  const MIRROR_PREFIXES = [
    'apc_',
    'academic_schools_',
    'school_banner_',
    'school_logo_',
    'program_directors_',
    'schools_data_version',
  ];
  function shouldMirrorKey(key) {
    return MIRROR_PREFIXES.some((p) => key === p || key.startsWith(p));
  }

  try {
    Storage.prototype.setItem = function (key, value) {
      origSetItem.call(this, key, value);
      if (this !== window.localStorage || !window.__APC_DB_CONNECTED__) return;
      const k = String(key);
      if (!shouldMirrorKey(k)) return;

      // UI preferences go to app_settings; entity mutations sync directly to normalized tables
      if (!isDbBackedLsKey(k)) {
        postJson('api/kv.php', 'PUT', { key: 'ls_' + k, value: String(value) });
      }

      if (k === 'apc_curriculum_custom_courses') {
        try {
          const parsed = JSON.parse(String(value));
          if (Array.isArray(parsed)) {
            const byEdition = {};
            parsed.forEach((c) => {
              const ed = (c && (c.curriculum || c.editionCode)) || 'CPE2026';
              if (!byEdition[ed]) byEdition[ed] = [];
              byEdition[ed].push(c);
            });
            Object.keys(byEdition).forEach((ed) => {
              postJson('api/courses.php', 'POST', { action: 'bulk_sync', edition: ed, courses: byEdition[ed] });
            });
          }
        } catch (e) {}
      } else if (k === 'academic_schools_data_custom') {
        try {
          const parsed = JSON.parse(String(value));
          if (Array.isArray(parsed)) {
            postJson('api/schools.php', 'PUT', { schools: parsed });
          }
        } catch (e) {}
      } else if (k === 'apc_faculty_directory') {
        try {
          const parsed = JSON.parse(String(value));
          if (Array.isArray(parsed)) {
            postJson('api/faculty.php', 'PUT', { faculty: parsed });
          }
        } catch (e) {}
      } else if (k === 'apc_curriculum_maps') {
        try {
          const parsed = JSON.parse(String(value));
          if (Array.isArray(parsed)) {
            postJson('api/versions.php', 'PUT', { curriculumMaps: parsed });
          }
        } catch (e) {}
      } else if (k === 'apc_custom_pillars') {
        try {
          const parsed = JSON.parse(String(value));
          if (parsed && typeof parsed === 'object') {
            postJson('api/pillars.php', 'PUT', { pillars: parsed });
          }
        } catch (e) {}
      } else if (k.startsWith('apc_obe_gas_')) {
        try {
          const parsed = JSON.parse(String(value));
          if (Array.isArray(parsed)) postJson('api/obe.php', 'PUT', { gas: parsed });
        } catch (e) {}
      } else if (k.startsWith('apc_obe_peos_')) {
        try {
          const parsed = JSON.parse(String(value));
          if (Array.isArray(parsed)) postJson('api/obe.php', 'PUT', { peos: parsed });
        } catch (e) {}
      } else if (k.startsWith('apc_obe_sos_')) {
        try {
          const parsed = JSON.parse(String(value));
          if (Array.isArray(parsed)) postJson('api/obe.php', 'PUT', { sos: parsed });
        } catch (e) {}
      } else if (k === 'apc_so_versions' || k === 'apc_peo_versions' || k === 'apc_ga_versions' || k === 'apc_mvv_versions') {
        try {
          const domain = k.replace('apc_', '').replace('_versions', '');
          const parsed = JSON.parse(String(value));
          if (Array.isArray(parsed)) postJson('api/versions.php', 'PUT', { domain, items: parsed });
        } catch (e) {}
      }
    };

    Storage.prototype.removeItem = function (key) {
      origRemoveItem.call(this, key);
      if (this === window.localStorage && window.__APC_DB_CONNECTED__ && shouldMirrorKey(String(key)) && !isDbBackedLsKey(String(key))) {
        fetch('api/kv.php?key=' + encodeURIComponent('ls_' + key), { method: 'DELETE', keepalive: true }).catch(() => {});
      }
    };
  } catch (e) {}

  window.APC_DB = {
    data: DB,
    saveCourses(courses, edition = 'CPE2026') {
      return postJson('api/courses.php', 'POST', { action: 'bulk_sync', edition, courses });
    },
    upsertCourse(course, edition = 'CPE2026') {
      return postJson('api/courses.php', 'POST', { action: 'upsert', edition, course });
    },
    deleteCourse(code, edition = 'CPE2026') {
      return fetch(`api/courses.php?edition=${encodeURIComponent(edition)}&code=${encodeURIComponent(code)}`, {
        method: 'DELETE',
        keepalive: true,
      }).then((r) => r.json());
    },
    saveSchools(schools) {
      return postJson('api/schools.php', 'PUT', { schools });
    },
    saveFaculty(faculty) {
      return postJson('api/faculty.php', 'PUT', { faculty });
    },
    appendAuditLog(entry) {
      return postJson('api/audit.php', 'POST', { entry });
    },
    verifyAuditLog(idOrHash, verificationStatus = 'Verified') {
      const payload = typeof idOrHash === 'number' || /^\d+$/.test(String(idOrHash || ''))
        ? { id: Number(idOrHash), verificationStatus }
        : { hash: String(idOrHash || ''), verificationStatus };
      return postJson('api/audit.php', 'PATCH', payload);
    },
    saveObe(payload) {
      return postJson('api/obe.php', 'PUT', payload);
    },
    saveObeLinks(payload) {
      return postJson('api/obe.php', 'PUT', payload);
    },
    saveVersions(payload) {
      return postJson('api/versions.php', 'PUT', payload);
    },
    saveEdition(editionPayload) {
      const payload = editionPayload && editionPayload.edition ? editionPayload : { edition: editionPayload };
      return postJson('api/versions.php', 'POST', payload);
    },
    submitApproval(payload) {
      return postJson('api/versions.php', 'POST', { action: 'submit_approval', ...payload });
    },
    reviewApproval(action, payload) {
      return postJson('api/versions.php', 'POST', { action, ...payload });
    },
    saveDelegation(payload) {
      return postJson('api/faculty.php', 'POST', { action: 'delegate', ...payload });
    },
    revokeDelegation(id) {
      return postJson('api/faculty.php', 'POST', { action: 'revoke_delegation', id });
    },
    importChedCmo(payload) {
      return postJson('api/benchmarks.php', 'POST', { action: 'import_cmo', ...payload });
    },
    saveRegistrarDoc(editionCode, sheet, payload) {
      return postJson('api/registrar.php', 'PUT', { editionCode, sheet, ...payload });
    },
    savePillars(pillars) {
      return postJson('api/pillars.php', 'PUT', { pillars });
    },
    loginUser(payload) {
      return postJson('api/auth.php', 'POST', payload);
    },
    getBenchmarks(edition = 'CPE2026') {
      return fetch(`api/benchmarks.php?edition=${encodeURIComponent(edition)}`)
        .then((r) => r.json())
        .catch((err) => {
          console.warn('[APC_DB] Benchmarks fetch failed:', err);
          return { ok: false, error: String(err) };
        });
    },
    saveSetting(key, value) {
      return postJson('api/kv.php', 'PUT', { key, value });
    },
    loadRegistrarDocs(sync = false) {
      if (sync) {
        try {
          const xhr = new XMLHttpRequest();
          xhr.open('GET', 'api/registrar.php', false);
          xhr.send(null);
          if (xhr.status >= 200 && xhr.status < 300) {
            const res = JSON.parse(xhr.responseText);
            if (res && res.ok && res.data) {
              window.REGISTRAR_DOCS = res.data.registrarDocs || {};
              window.OFFICIAL_EXCEL_SHEETS = res.data.officialExcelSheets || {};
              return res.data;
            }
          }
        } catch (e) {
          console.warn('[APC_DB] Sync registrar load failed:', e);
        }
        return null;
      }
      return fetch('api/registrar.php')
        .then((r) => r.json())
        .then((res) => {
          if (res && res.ok && res.data) {
            window.REGISTRAR_DOCS = res.data.registrarDocs || {};
            window.OFFICIAL_EXCEL_SHEETS = res.data.officialExcelSheets || {};
          }
          return res && res.data;
        })
        .catch((err) => {
          console.warn('[APC_DB] Registrar load failed:', err);
          return null;
        });
    },
  };
})(window);
