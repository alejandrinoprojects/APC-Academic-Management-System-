/**
 * APC Academic Architecture Suite - Official Excel Sheets (SQLite-backed)
 * Hydrates window.OFFICIAL_EXCEL_SHEETS from /api/registrar.php on demand.
 */
(function (window) {
  'use strict';
  if (!window.OFFICIAL_EXCEL_SHEETS || Object.keys(window.OFFICIAL_EXCEL_SHEETS).length === 0) {
    if (window.APC_DB && typeof window.APC_DB.loadRegistrarDocs === 'function') {
      window.APC_DB.loadRegistrarDocs(true);
    } else {
      window.OFFICIAL_EXCEL_SHEETS = {};
    }
  }
})(window);
