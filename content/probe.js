/**
 * probe.js —— 实时诊断上报（只发本机 127.0.0.1，用于排障）
 * 开启后每 5 秒把 当前状态 + 页面结构 + 最近日志 POST 到 probeUrl
 */
(() => {
  const U = window.DSJ.util;
  if (!U || !U.IS_TOP) return;

  let last = 0;
  let fails = 0;

  async function push() {
    const s = U.settingsNow();
    if (!s.liveProbe) return;
    const now = Date.now();
    if (now - last < 4000) return;
    last = now;
    const url = s.probeUrl || 'http://127.0.0.1:18030/probe';
    let payload;
    try {
      payload = {
        at: new Date().toISOString(),
        href: location.href,
        title: document.title,
        status: window.DSJ.core ? window.DSJ.core.status() : null,
        whyNoAnswer: (() => { try { return window.DSJ.core ? window.DSJ.core.status().whyNoAnswer : ''; } catch (_) { return ''; } })(),
        diag: window.DSJ.core && window.DSJ.core.diag ? window.DSJ.core.diag() : null,
        quiz: (() => {
          try {
            const p = U.detectPlatform();
            const qs = window.DSJ.quiz ? window.DSJ.quiz.extract(p) : [];
            return qs.map((q) => ({
              type: q.type,
              text: String(q.qtext || '').slice(0, 160),
              imgs: (q.imgs || []).length,
              opts: q.options.map((o) => o.letter + ':' + String(o.text || '').slice(0, 40))
            }));
          } catch (e) {
            return 'extract-error: ' + (e.message || e);
          }
        })(),
        logs: U.logs.slice(-25).map((l) => l.level + ':' + l.msg)
      };
    } catch (e) {
      return;
    }
    try {
      await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      fails = 0;
    } catch (_) {
      fails++;
      if (fails === 3) U.log('debug', '实时诊断上报失败（本地服务没开？）');
    }
  }

  setInterval(push, 5000);
  setTimeout(push, 1500);
  U.log('debug', '实时诊断已就绪');
})();


