/**
 * APC Academic Management System — Drop-In Subsystem Client SDK
 * Include via: <script src="/js/apc_subsystem_sdk.js"></script>
 *
 * Bridges an independently designed subsystem UI hosted on the same server
 * with the Main AMS Shell (Left Sidebar, Top Breadcrumb, Theme, RBAC) and /ams_api/v1/.
 */
(function (window) {
  'use strict';

  let config = { apiKey: '', apiBase: '/ams_api/v1' };
  let currentContext = null;
  const contextListeners = [];
  const sidebarActionListeners = [];

  function postToShell(msg) {
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage(msg, window.location.origin);
      } catch (_) {}
    }
  }

  function init(opts) {
    if (opts && typeof opts === 'object') {
      if (opts.apiKey) config.apiKey = String(opts.apiKey);
      if (opts.apiBase) config.apiBase = String(opts.apiBase).replace(/\/+$/, '');
    }
    postToShell({ type: 'apc:ready' });
  }

  function onContext(fn) {
    if (typeof fn !== 'function') return;
    contextListeners.push(fn);
    if (currentContext) fn(currentContext);
  }

  function onSidebarAction(fn) {
    if (typeof fn !== 'function') return;
    sidebarActionListeners.push(fn);
  }

  function setSidebarItems(items) {
    postToShell({ type: 'apc:setSidebarItems', items: Array.isArray(items) ? items : [] });
  }

  function setPath(path) {
    postToShell({ type: 'apc:setPath', path: String(path || '') });
  }

  function toast(message) {
    postToShell({ type: 'apc:toast', message: String(message || '') });
  }

  function navigate(view, programCode) {
    postToShell({ type: 'apc:navigate', view: String(view || 'curriculum-home'), programCode: programCode || (currentContext && currentContext.programCode) });
  }

  async function api(path, options) {
    const opts = options ? { ...options } : {};
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    if (config.apiKey) headers['X-API-Key'] = config.apiKey;
    if (currentContext && currentContext.handoffToken) {
      headers['X-APC-Handoff-Token'] = currentContext.handoffToken;
    }
    const base = (currentContext && currentContext.apiBase) || config.apiBase || '/ams_api/v1';
    const cleanPath = String(path || '').startsWith('/') ? path : '/' + path;
    const res = await fetch(base + cleanPath, {
      ...opts,
      headers,
      body: opts.body && typeof opts.body !== 'string' ? JSON.stringify(opts.body) : opts.body,
    });
    const json = await res.json();
    if (!res.ok || !json.ok) {
      throw new Error((json && json.error) || `API error ${res.status}`);
    }
    return json.data;
  }

  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'apc:context') {
      currentContext = msg;
      contextListeners.forEach((fn) => {
        try { fn(currentContext); } catch (e) { console.error('[APCSubsystem]', e); }
      });
    } else if (msg.type === 'apc:sidebarAction') {
      sidebarActionListeners.forEach((fn) => {
        try { fn({ id: msg.id }); } catch (e) { console.error('[APCSubsystem]', e); }
      });
    }
  });

  window.APCSubsystem = {
    init,
    getContext: () => currentContext,
    onContext,
    onSidebarAction,
    setSidebarItems,
    setPath,
    toast,
    navigate,
    api,
  };
})(window);
