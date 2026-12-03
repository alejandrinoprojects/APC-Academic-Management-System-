/**
 * APC Academic Architecture Suite - Official Registrar Documents (SQLite-backed)
 * Hydrates window.REGISTRAR_DOCS from /api/registrar.php on demand.
 */
(function (window) {
  'use strict';
  if (!window.REGISTRAR_DOCS || Object.keys(window.REGISTRAR_DOCS).length === 0) {
    if (window.APC_DB && typeof window.APC_DB.loadRegistrarDocs === 'function') {
      window.APC_DB.loadRegistrarDocs(true);
    } else {
      window.REGISTRAR_DOCS = {};
    }
  }
})(window);
