/**
 * nethook.js —— MAIN world 抓包（供「学时直通」学习进度接口）
 * 只记录 POST/PUT/PATCH，带 body，并把响应里的 success/文本回传（限制长度）
 * 通过 window.postMessage({__dsj_net:1, rec}) 交给隔离世界的 direct.js
 */
(() => {
  if (window.__DSJ_NETHOOK__) return;
  window.__DSJ_NETHOOK__ = true;

  const MAX_BODY = 4000;
  const SKIP = /\.(png|jpe?g|webp|gif|css|woff2?|svg|ico|mp4|m3u8|ts)(\?|$)/i;

  function emit(rec) {
    try {
      window.postMessage({ __dsj_net: 1, rec }, '*');
    } catch (_) {}
    // 兼容旧的本地探针（仅 ccet，排障用）
    try {
      if (/(^|\.)ccet\.scu\.edu\.cn$/.test(location.hostname) && /saveViewTime|saveStuTime|getStudyHour/.test(rec.url)) {
        fetch('http://127.0.0.1:18030/probe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({ kind: 'net', at: new Date().toISOString(), page: location.href }, rec)),
          keepalive: true
        }).catch(() => {});
      }
    } catch (_) {}
  }

  function absolute(url) {
    try {
      return new URL(String(url), location.href).href;
    } catch (_) {
      return String(url || '');
    }
  }

  function interesting(url, method) {
    const abs = absolute(url);
    if (!/^https?:/i.test(abs)) return false;
    if (!/post|put|patch/i.test(String(method || ''))) return false;
    return !SKIP.test(abs);
  }

  function bodyToText(b) {
    if (!b) return '';
    try {
      if (typeof b === 'string') return b.slice(0, MAX_BODY);
      if (b instanceof FormData) {
        const o = {};
        b.forEach((v, k) => (o[k] = typeof v === 'string' ? v : '[file]'));
        return JSON.stringify(o);
      }
      if (b instanceof URLSearchParams) return b.toString().slice(0, MAX_BODY);
      if (typeof b === 'object') return JSON.stringify(b).slice(0, MAX_BODY);
    } catch (_) {}
    return '';
  }

  /* ---------------- fetch ---------------- */
  const realFetch = window.fetch;
  window.fetch = function (input, init) {
    const args = arguments;
    let meta = null;
    try {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const method = (init && init.method) || (input && input.method) || 'GET';
      if (interesting(url, method)) {
        meta = {
          via: 'fetch',
          method: String(method).toUpperCase(),
          url: absolute(url),
          body: bodyToText(init && init.body),
          headers: (init && init.headers) || {}
        };
      }
    } catch (_) {}
    const p = realFetch.apply(this, args);
    if (!meta) return p;
    return p.then((res) => {
      try {
        const ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
        if (/json|text/i.test(ct)) {
          res
            .clone()
            .text()
            .then((t) => {
              let success;
              try {
                const j = JSON.parse(t);
                success = j && (j.success === true || j.code === 0 || j.code === 200);
              } catch (_) {}
              emit(Object.assign({}, meta, { status: res.status, text: t.slice(0, 800), success }));
            })
            .catch(() => emit(Object.assign({}, meta, { status: res.status })));
        } else {
          emit(Object.assign({}, meta, { status: res.status }));
        }
      } catch (_) {}
      return res;
    });
  };

  /* ---------------- XHR ---------------- */
  const realOpen = XMLHttpRequest.prototype.open;
  const realSend = XMLHttpRequest.prototype.send;
  const realSetHeader = XMLHttpRequest.prototype.setRequestHeader;

  XMLHttpRequest.prototype.open = function (m, u) {
    try {
      this.__dsj = { m: String(m || 'GET').toUpperCase(), u: String(u || ''), headers: {} };
    } catch (_) {}
    return realOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
    try {
      if (this.__dsj) this.__dsj.headers[k] = v;
    } catch (_) {}
    return realSetHeader.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (b) {
    try {
      const d = this.__dsj || {};
      if (interesting(d.u, d.m)) {
        const rec = { via: 'xhr', method: d.m, url: absolute(d.u), body: bodyToText(b), headers: d.headers || {} };
        this.addEventListener('load', () => {
          try {
            let success;
            const t = String(this.responseText || '');
            try {
              const j = JSON.parse(t);
              success = j && (j.success === true || j.code === 0 || j.code === 200);
            } catch (_) {}
            emit(Object.assign({}, rec, { status: this.status, text: t.slice(0, 800), success }));
          } catch (_) {}
        });
      }
    } catch (_) {}
    return realSend.apply(this, arguments);
  };
})();

