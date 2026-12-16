/**
 * util.js —— 共享基础库（每个 frame 各一份）
 * 提供：设置、日志、文本归一化/相似度、DOM 工具、跨 frame 消息。
 */
(() => {
  function installVideoSeq(U) {
    if (!U) return;
    function isVideoIframeEl(ifr) {
      if (!ifr) return false;
      const src = String(ifr.getAttribute('src') || '') + ' ' + String(ifr.className || '') + ' ' + String(ifr.id || '');
      return /ananas\/modules\/video|insertvideo|video\/index\.html/i.test(src);
    }
    function iframeLaidOut(ifr) {
      try {
        const view = ifr.ownerDocument && ifr.ownerDocument.defaultView;
        const cs = view && view.getComputedStyle ? view.getComputedStyle(ifr) : null;
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05)) return false;
        const r = ifr.getBoundingClientRect();
        if (r.width < 8 || r.height < 8) return false;
        return true;
      } catch (_) {
        return true;
      }
    }
    function rectsOverlapALot(a, b) {
      try {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        const x = Math.max(0, Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left));
        const y = Math.max(0, Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top));
        const area = x * y;
        const minA = Math.min(ra.width * ra.height, rb.width * rb.height);
        return minA > 0 && area > minA * 0.5;
      } catch (_) {
        return false;
      }
    }
    function paintsAbove(a, b) {
      try {
        const za = parseInt((a.ownerDocument.defaultView.getComputedStyle(a).zIndex || '').toString(), 10);
        const zb = parseInt((b.ownerDocument.defaultView.getComputedStyle(b).zIndex || '').toString(), 10);
        const na = Number.isFinite(za) ? za : 0;
        const nb = Number.isFinite(zb) ? zb : 0;
        if (na !== nb) return na > nb;
        return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING);
      } catch (_) {
        return false;
      }
    }
    function jobMarkText(el) {
      if (!el) return '';
      let lab = '';
      try {
        lab = String((el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title'))) || '');
      } catch (_) {}
      let txt = '';
      try {
        txt = String(el.textContent || '').replace(/\s+/g, '');
      } catch (_) {}
      return lab + txt;
    }
    function jobWrapFinished(wrap) {
      if (!wrap) return false;
      if (/\bans-job-finished\b|\bjob-finished\b|\bans-job-finish\b/i.test(String(wrap.className || ''))) return true;
      try {
        const icons = Array.from(wrap.querySelectorAll('.ans-job-icon, .job-icon, [class*="job-icon"], [aria-label*="任务点"], [title*="任务点"]'));
        const nodes = [wrap].concat(icons);
        for (const el of nodes) {
          const s = jobMarkText(el);
          if (/任务点已完成/.test(s)) return true;
        }
        for (const el of nodes) {
          const s = jobMarkText(el);
          if (/任务点未完成/.test(s)) return false;
        }
      } catch (_) {}
      return false;
    }
    function mArgVideoAttachments() {
      try {
        const atts = (window.mArg && window.mArg.attachments) || [];
        return atts.filter((a) => {
          if (!a) return false;
          const prop = a.property || {};
          const t = String(a.type || a.module || a.attachmentType || '') + ' ' + String(prop.type || prop.module || '');
          if (/video|insertvideo|mp4/i.test(t)) return true;
          if (Object.prototype.hasOwnProperty.call(prop, 'doublespeed')) return true;
          return false;
        });
      } catch (_) {
        return [];
      }
    }
    function attSpeedCap(a) {
      try {
        const d = a && a.property && a.property.doublespeed;
        if (d === 1 || d === '1' || d === true) return 2;
        if (d === 0 || d === '0' || d === false) return 1;
      } catch (_) {}
      return 0;
    }
    function iframeSpeedCap(ifr, index) {
      const videos = mArgVideoAttachments();
      if (!videos.length) return 0;
      let a = null;
      if (Number.isFinite(index) && index >= 0 && videos[index]) a = videos[index];
      else if (videos.length === 1) a = videos[0];
      return attSpeedCap(a);
    }
    function iframeJobFinished(ifr) {
      if (!ifr) return false;
      let wrap = null;
      try {
        wrap = ifr.closest && ifr.closest('.ans-attach-ct, .videoContainer');
      } catch (_) {}
      if (!wrap) wrap = ifr.parentElement;
      if (jobWrapFinished(wrap)) return true;
      let n = ifr;
      for (let i = 0; i < 6 && n; i++) {
        const cls = String(n.className || '');
        if (/\bans-cc\b/i.test(cls)) break;
        if (/\bans-job-finished\b|\bjob-finished\b/i.test(cls)) return true;
        n = n.parentElement;
      }
      return false;
    }
    function collectSiblingVideoIframes(doc) {
      if (!doc) return [];
      let list = Array.from(doc.querySelectorAll('iframe')).filter(isVideoIframeEl);
      if (!list.length) {
        list = Array.from(doc.querySelectorAll('iframe')).filter((f) => {
          try {
            return !!(f.contentDocument && f.contentDocument.querySelector('video'));
          } catch (_) {
            return isVideoIframeEl(f);
          }
        });
      }
      list = list.filter(iframeLaidOut);
      list = list.filter((f) => !list.some((g) => g !== f && rectsOverlapALot(f, g) && paintsAbove(g, f)));
      list.sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        if (Math.abs(ra.top - rb.top) > 8) return ra.top - rb.top;
        if (Math.abs(ra.left - rb.left) > 8) return ra.left - rb.left;
        return 0;
      });
      return list;
    }
    function siblingVideoIndex() {
      try {
        const me = window.frameElement;
        if (!me) return { index: 0, total: 1 };
        const list = collectSiblingVideoIframes(me.ownerDocument);
        if (!list.length) return { index: 0, total: 1 };
        const index = list.indexOf(me);
        return { index, total: list.length };
      } catch (_) {
        return { index: 0, total: 1 };
      }
    }
    function announceChildVideoTurns() {
      try {
        const raw = Array.from(document.querySelectorAll('iframe')).filter((f) => {
          if (isVideoIframeEl(f)) return true;
          try {
            return !!(f.contentDocument && f.contentDocument.querySelector('video'));
          } catch (_) {
            return false;
          }
        });
        if (!raw.length) return 0;
        const list = collectSiblingVideoIframes(document);
        raw.forEach((f) => {
          const i = list.indexOf(f);
          try {
            f.contentWindow.postMessage(
              {
                __dsj_cmd: 1,
                cmd: 'player-seq',
                index: i,
                total: list.length || 1,
                jobDone: i >= 0 && iframeJobFinished(f),
                speedCap: iframeSpeedCap(f, i)
              },
              '*'
            );
          } catch (_) {}
        });
        return list.length;
      } catch (_) {
        return 0;
      }
    }
    U.siblingVideoIndex = siblingVideoIndex;
    U.collectSiblingVideoIframes = collectSiblingVideoIframes;
    U.announceChildVideoTurns = announceChildVideoTurns;
    U.iframeJobFinished = iframeJobFinished;
    U.jobWrapFinished = jobWrapFinished;
    if (!window.__DSJ_SEQ_ANNOUNCE__) {
      window.__DSJ_SEQ_ANNOUNCE__ = true;
      const kick = () => {
        try {
          announceChildVideoTurns();
        } catch (_) {}
      };
      kick();
      setTimeout(kick, 200);
      setInterval(kick, 1500);
      try {
        new MutationObserver(kick).observe(document.documentElement, { childList: true, subtree: true });
      } catch (_) {}
    } else {
      try {
        announceChildVideoTurns();
      } catch (_) {}
    }
  }

  const RATE_KEY = 'dsj_want_rate';
  function persistWantRate(n) {
    const v = Number(n);
    if (!(v > 0)) return;
    try {
      sessionStorage.setItem(RATE_KEY, String(v));
    } catch (_) {}
    try {
      window.postMessage({ __dsj: 'patch', cmd: 'cx-rate', rate: v }, '*');
    } catch (_) {}
    try {
      const walk = (win) => {
        for (let i = 0; i < win.frames.length; i++) {
          try {
            win.frames[i].postMessage({ __dsj: 'patch', cmd: 'cx-rate', rate: v }, '*');
          } catch (_) {}
          try {
            walk(win.frames[i]);
          } catch (_) {}
        }
      };
      walk(window);
    } catch (_) {}
  }
  function patchCmd(cmd, extra) {
    try {
      window.postMessage(Object.assign({ __dsj: 'patch', cmd }, extra || {}), '*');
    } catch (_) {}
  }

  if (globalThis.DSJ && globalThis.DSJ.util) {
    installVideoSeq(globalThis.DSJ.util);
    try {
      globalThis.DSJ.util.patchCmd = patchCmd;
      globalThis.DSJ.util.persistWantRate = persistWantRate;
    } catch (_) {}
    return;
  }
  const DSJ = (globalThis.DSJ = globalThis.DSJ || {});

  const IS_TOP = (() => {
    try {
      return window.top === window;
    } catch (_) {
      return false;
    }
  })();

  /* ------------------------------- 默认设置 ------------------------------- */
  const DEFAULT_SETTINGS = {
    enabled: false, // 运行态：由「开始刷课 / 暂停」按钮控制（不是功能开关）
    autoMode: true, // 全自动模式：只决定“怎么刷”（自动切节+自动答题+补刷），不负责启动
    speed: 2, // 倍速
    mute: true, // 静音
    autoPlay: true, // 自动开播
    autoNext: true, // 播完自动下一节
    autoQuiz: true, // 自动处理章节测验
    autoAnswer: true, // 自动答题
    autoSubmit: true, // 答完自动提交（默认仅全部命中才交）
    submitPartial: false, // 只命中一部分也提交
    answerMode: 'auto', // auto=直接作答 | suggest=只提示不点 | off=关闭
    skipVideo: false, // 秒过模式（直接跳到片尾）
    minScore: 0.8, // 题库匹配阈值 0~1
    quizDelay: 80, // 每题作答间隔 ms
    nextDelay: 300, // 下一节前等待 ms（任务点完成后尽快切）
    docWait: 2500, // 文档/无播放器任务点的浏览时长 ms
    popupGuard: true, // 防挂机/防暂停
    patchPage: true, // 注入页面补丁（可见性/焦点/播放策略）
    showBall: true, // 悬浮球
    panelWidth: 380,
    bankEnabled: true,
    bankProviders: [], // 在线题库源
    // 默认接本机 OCR 服务（ocr\start-ocr.cmd 启动），免 key；也可改成百度等云端接口
    ocr: { enabled: true, url: 'http://127.0.0.1:8919/ocr', token: '', template: 'generic', resultPath: 'words_result', auto: false }, // 超星 9010 不自动识别/发包
    // 风控保护：超星刷太快会弹验证码，这里限速 + 触发后自动降速
    riskGuard: { enabled: true, speedCap: 2, jitter: true },
    // 实时诊断：只向本机 127.0.0.1 上报，用于排障（可在设置里关）
    directOn: false, // 学时直通总开关（和其他功能互斥）
    liveProbe: true,
    probeUrl: 'http://127.0.0.1:18030/probe',
    ai: {
      enabled: true, // 开箱即用：题库没命中就问模型
      provider: 'web-doubao', // 首选网页版豆包（登录后稳定答题）
      fallback: ['web-deepseek', 'pollinations'], // 豆包不行→DeepSeek→最后免费无 key 通道（次数很少）
      apiKey: '',
      baseUrl: '',
      model: '',
      webUrl: '',
      timeoutMs: 45000,
      temperature: 0.2,
      minConfidence: 0.5,
      cacheToBank: true // AI 答过的题写回本地题库
    },
    solveWork: true, // 作业/考试页自动答题
    logLevel: 'info'
  };

  /* --------------------------------- 存储 --------------------------------- */
  const store = {
    async get(keys) {
      return new Promise((r) => chrome.storage.local.get(keys, r));
    },
    async set(obj) {
      return new Promise((r) => chrome.storage.local.set(obj, r));
    },
    async syncGet(keys) {
      return new Promise((r) => chrome.storage.sync.get(keys, r));
    },
    async syncSet(obj) {
      return new Promise((r) => chrome.storage.sync.set(obj, r));
    }
  };

  const SETTINGS_VERSION = 6;
  let settingsCache = null;

  /** 老版本升级：OCR 默认、AI 通道改为豆包优先 */
  function migrateSettings(s, stored) {
    if (!s.ocr) s.ocr = {};
    const hadVersion = stored && stored.settingsVersion != null;
    if (!hadVersion) {
      if (!s.ocr.url) {
        s.ocr.enabled = true;
        s.ocr.url = DEFAULT_SETTINGS.ocr.url;
        s.ocr.template = s.ocr.template || DEFAULT_SETTINGS.ocr.template;
        s.ocr.resultPath = s.ocr.resultPath || DEFAULT_SETTINGS.ocr.resultPath;
      }
      if (s.ocr.auto === undefined) s.ocr.auto = true;
      if (s.autoMode === undefined) s.autoMode = true;
    }
    const ver = Number(s.settingsVersion != null ? s.settingsVersion : hadVersion ? stored.settingsVersion : 0);
    if (ver < 3) {
      const ai = Object.assign({}, s.ai || {});
      const locked = !!(ai.apiKey || (ai.provider && !/^web-/.test(String(ai.provider))));
      if (!locked && (!ai.provider || ai.provider === 'web-deepseek')) {
        ai.provider = 'web-doubao';
        ai.fallback = ['web-deepseek', 'pollinations'];
        if (!ai.webUrl || /chat\.deepseek\.com/i.test(ai.webUrl)) ai.webUrl = '';
      }
      s.ai = ai;
    }
    if (ver < 4) {
      if (!(Number(s.quizDelay) > 0) || Number(s.quizDelay) >= 1200) s.quizDelay = 400;
      if (!(Number(s.nextDelay) > 0) || Number(s.nextDelay) >= 800) s.nextDelay = 300;
      if (!(Number(s.docWait) > 0) || Number(s.docWait) >= 6000) s.docWait = 2500;
      const ai = Object.assign({}, s.ai || {});
      if (!(Number(ai.timeoutMs) > 0) || Number(ai.timeoutMs) >= 60000) ai.timeoutMs = 28000;
      s.ai = ai;
    }
    if (ver < 5) {
      const ai = Object.assign({}, s.ai || {});
      const locked = !!(ai.apiKey || (ai.provider && !/^web-/.test(String(ai.provider))));
      if (!locked && ai.provider !== 'web-doubao') {
        ai.provider = 'web-doubao';
        ai.fallback = ['web-deepseek', 'pollinations'];
      }
      if (!(Number(ai.timeoutMs) > 0) || Number(ai.timeoutMs) >= 60000 || Number(ai.timeoutMs) <= 28000) ai.timeoutMs = 45000;
      ai.enabled = true;
      s.ai = ai;
    }
    if (ver < 6) {
      if (!(Number(s.quizDelay) > 0) || Number(s.quizDelay) >= 400) s.quizDelay = 80;
    }
    s.settingsVersion = SETTINGS_VERSION;
    return s;
  }

  async function getSettings() {
    if (settingsCache) return settingsCache;
    const raw = await store.get(['dsj_settings']);
    const stored = raw.dsj_settings;
    settingsCache = Object.assign({}, DEFAULT_SETTINGS, stored || {});
    settingsCache.ocr = Object.assign({}, DEFAULT_SETTINGS.ocr, settingsCache.ocr || {});
    settingsCache.ai = Object.assign({}, DEFAULT_SETTINGS.ai, settingsCache.ai || {});
    settingsCache.riskGuard = Object.assign({}, DEFAULT_SETTINGS.riskGuard, settingsCache.riskGuard || {});
    const before = JSON.stringify(settingsCache.ocr);
    const verBefore = stored && stored.settingsVersion;
    migrateSettings(settingsCache, stored);
    if (JSON.stringify(settingsCache.ocr) !== before || !stored || stored.settingsVersion !== settingsCache.settingsVersion || verBefore !== settingsCache.settingsVersion) {
      await store.set({ dsj_settings: settingsCache });
    }
    if (Number(settingsCache.speed) > 0) persistWantRate(settingsCache.speed);
    return settingsCache;
  }
  async function reloadSettings() {
    const raw = await store.get(['dsj_settings']);
    settingsCache = Object.assign({}, DEFAULT_SETTINGS, raw.dsj_settings || {});
    settingsCache.ocr = Object.assign({}, DEFAULT_SETTINGS.ocr, settingsCache.ocr || {});
    settingsCache.ai = Object.assign({}, DEFAULT_SETTINGS.ai, settingsCache.ai || {});
    settingsCache.riskGuard = Object.assign({}, DEFAULT_SETTINGS.riskGuard, settingsCache.riskGuard || {});
    if (Number(settingsCache.speed) > 0) persistWantRate(settingsCache.speed);
    return settingsCache;
  }

  async function saveSettings(patch) {
    settingsCache = Object.assign({}, await getSettings(), patch || {});
    await store.set({ dsj_settings: settingsCache });
    if (Number(settingsCache.speed) > 0) persistWantRate(settingsCache.speed);
    DSJ.util.emit('settings', settingsCache);
    return settingsCache;
  }

  /* --------------------------------- 日志 --------------------------------- */
  const logs = [];
  const logListeners = new Set();
  function log(level, ...args) {
    const msg = args
      .map((a) => {
        if (typeof a === 'string') return a;
        try {
          return JSON.stringify(a);
        } catch (_) {
          return String(a);
        }
      })
      .join(' ');
    const rec = { t: Date.now(), level, msg, frame: IS_TOP ? 'top' : 'frame' };
    logs.push(rec);
    if (logs.length > 500) logs.shift();
    logListeners.forEach((fn) => {
      try {
        fn(rec);
      } catch (_) {}
    });
    const tag = `[DSJ${IS_TOP ? '' : ':frame'}]`;
    if (level === 'error') console.warn(tag, msg);
    else console.log(tag, msg);
    return rec;
  }

  /* ------------------------------ 文本归一化 ------------------------------ */
  const PUNC = /[\s\u3000,.。，、；;：:！!？?“”"'‘’（）()\[\]【】{}<>《》~`·\-—_/\\|+=*&^%$#@]/g;

  function normalize(s) {
    if (s == null) return '';
    let t = String(s);
    // 全角 → 半角
    t = t.replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
    t = t.replace(/\u3000/g, ' ');
    t = t.toLowerCase();
    t = t.replace(PUNC, '');
    return t;
  }

  function bigrams(s) {
    const out = new Map();
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2);
      out.set(g, (out.get(g) || 0) + 1);
    }
    return out;
  }

  /** Dice 系数 0~1 */
  function similarity(a, b) {
    const x = normalize(a);
    const y = normalize(b);
    if (!x || !y) return 0;
    if (x === y) return 1;
    if (x.length < 4 || y.length < 4) {
      // 短文本用编辑距离
      const d = levenshtein(x, y);
      return 1 - d / Math.max(x.length, y.length);
    }
    const A = bigrams(x);
    const B = bigrams(y);
    let inter = 0;
    let total = 0;
    A.forEach((v, k) => {
      total += v;
      if (B.has(k)) inter += Math.min(v, B.get(k));
    });
    B.forEach((v) => (total += v));
    return (2 * inter) / total;
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    const m = a.length;
    const n = b.length;
    if (!m) return n;
    if (!n) return m;
    let prev = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }

  function fnv1a(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  /* -------------------------------- DOM 工具 ------------------------------- */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function waitFor(fn, timeoutOrOpts = {}, intervalMaybe) {
    let timeout = 15000;
    let interval = 300;
    if (typeof timeoutOrOpts === 'number') {
      timeout = timeoutOrOpts;
      if (typeof intervalMaybe === 'number') interval = intervalMaybe;
    } else if (timeoutOrOpts && typeof timeoutOrOpts === 'object') {
      if (timeoutOrOpts.timeout != null) timeout = timeoutOrOpts.timeout;
      if (timeoutOrOpts.interval != null) interval = timeoutOrOpts.interval;
    }
    const t0 = Date.now();
    for (;;) {
      let v = null;
      try {
        v = fn();
      } catch (_) {}
      if (v) return v;
      if (Date.now() - t0 > timeout) return null;
      await sleep(interval);
    }
  }

  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const st = getComputedStyle(el);
    return st.visibility !== 'hidden' && st.display !== 'none' && Number(st.opacity) > 0.01;
  }

  /**
   * iframe 元素在「它所在的文档」里是不是最上面那块可见区域。
   * 用 elementsFromPoint 取最上层 iframe，避免叠在一起时每个都自以为可见。
   */
  function iframeIsFrontmost(f, doc) {
    if (!f || !doc) return false;
    const view = doc.defaultView;
    if (!view) return false;
    const r = f.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    const cs = view.getComputedStyle(f);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    let n = f.parentElement;
    for (let i = 0; n && i < 8; i++, n = n.parentElement) {
      const pcs = view.getComputedStyle(n);
      if (pcs.display === 'none' || pcs.visibility === 'hidden' || Number(pcs.opacity) < 0.05) return false;
      const pr = n.getBoundingClientRect();
      if (pr.width < 8 || pr.height < 8) return false;
    }
    const vw = view.innerWidth || 0;
    const vh = view.innerHeight || 0;
    if (r.bottom < 4 || r.right < 4 || r.top > vh - 4 || r.left > vw - 4) return false;
    const px = Math.min(Math.max(r.left + r.width / 2, r.left + 4, 2), r.right - 4, Math.max(2, vw - 2));
    const py = Math.min(Math.max(r.top + r.height / 2, r.top + 4, 2), r.bottom - 4, Math.max(2, vh - 2));
    let stack = [];
    try {
      stack = typeof doc.elementsFromPoint === 'function' ? doc.elementsFromPoint(px, py) || [] : [];
    } catch (_) {}
    if (!stack.length) {
      try {
        const hit = doc.elementFromPoint(px, py);
        if (hit) stack = [hit];
      } catch (_) {}
    }
    const topIframe = stack.find((el) => String(el && el.tagName || '').toLowerCase() === 'iframe');
    if (topIframe) return topIframe === f;
    // 同源 iframe：elementsFromPoint 会穿进子文档，栈里是 video 而不是 iframe 本身
    try {
      const inner = f.contentDocument;
      if (inner && stack.some((el) => el && el.ownerDocument === inner)) return true;
    } catch (_) {}
    return stack.some((el) => el === f || (f.contains && f.contains(el)));
  }

  /** 把元素矩形映射到 top 窗口坐标。跨域读不到 frameElement 时返回 null。 */
  function mapElementToTop(el) {
    if (!el || !el.getBoundingClientRect) return null;
    const r = el.getBoundingClientRect();
    let left = r.left;
    let top = r.top;
    let win = el.ownerDocument && el.ownerDocument.defaultView;
    while (win && win !== win.top) {
      let frame = null;
      try {
        frame = win.frameElement;
      } catch (_) {
        return null;
      }
      if (!frame) return null;
      const fr = frame.getBoundingClientRect();
      left += fr.left;
      top += fr.top;
      win = frame.ownerDocument && frame.ownerDocument.defaultView;
    }
    return { left, top, right: left + r.width, bottom: top + r.height, width: r.width, height: r.height };
  }

  function rectHitsViewport(rect, win) {
    if (!rect || !win) return false;
    let vw = 0;
    let vh = 0;
    try {
      vw = win.innerWidth || 0;
      vh = win.innerHeight || 0;
    } catch (_) {
      return true;
    }
    const visW = Math.min(rect.right, vw) - Math.max(rect.left, 0);
    const visH = Math.min(rect.bottom, vh) - Math.max(rect.top, 0);
    return visW > 48 && visH > 48;
  }

  const visCache = { t: 0, v: window === window.top, n: 0 };

  try {
    window.addEventListener('message', (e) => {
      const d = e && e.data;
      if (!d || typeof d !== 'object') return;
      if (d.__dsj === 'vis' && typeof d.v === 'boolean') {
        visCache.t = Date.now();
        visCache.v = d.v;
        return;
      }
      if (d.__dsj !== 'vis?' || !e.source) return;
      try {
        const list = document.querySelectorAll('iframe');
        let found = null;
        for (const f of list) {
          try {
            if (f.contentWindow === e.source) {
              found = f;
              break;
            }
          } catch (_) {}
        }
        let ok = found ? iframeIsFrontmost(found, document) : false;
        if (ok && found) {
          try {
            const topRect = mapElementToTop(found);
            if (topRect && window.top && !rectHitsViewport(topRect, window.top)) ok = false;
          } catch (_) {}
        }
        e.source.postMessage({ __dsj: 'vis', n: d.n, v: ok }, '*');
      } catch (_) {}
    });
  } catch (_) {}

  /**
   * 当前 frame 是不是用户正在看的那一层。
   * 超星卡片在 c1.chaoxing.com、播放器在 mooc1，跨域读 frameElement 会抛错；
   * 旧逻辑 catch 后一律当可见，三个播放器一起抢，看起来就像暂停/播放对撞。
   */
  function frameOnScreen() {
    if (window === window.top) return true;
    try {
      const f = window.frameElement;
      if (f) {
        if (!iframeIsFrontmost(f, f.ownerDocument)) return false;
        const topRect = mapElementToTop(f);
        if (topRect && window.top && !rectHitsViewport(topRect, window.top)) return false;
        return true;
      }
    } catch (_) {}
    const now = Date.now();
    if (now - visCache.t > 350) {
      visCache.n++;
      try {
        parent.postMessage({ __dsj: 'vis?', n: visCache.n }, '*');
      } catch (_) {}
      visCache.t = now;
    }
    return visCache.v;
  }

  /** 真实的鼠标点击序列（很多平台监听 mousedown 才认） */
  const EPOCH = String(Date.now());
  try {
    document.documentElement.setAttribute('data-dsj-epoch', EPOCH);
  } catch (_) {}
  function alive() {
    try {
      return document.documentElement.getAttribute('data-dsj-epoch') === EPOCH;
    } catch (_) {
      return false;
    }
  }

  function withNav(fn) {
    try {
      document.documentElement.setAttribute('data-dsj-nav', '1');
    } catch (_) {}
    try {
      return fn();
    } finally {
      setTimeout(() => {
        try {
          document.documentElement.removeAttribute('data-dsj-nav');
        } catch (_) {}
      }, 80);
    }
  }

  function realClick(el, { x, y } = {}) {
    if (!el) return false;
    const cat =
      el.closest &&
      el.closest('.posCatalog_select, .posCatalog_name, .posCatalog_level, #curChapterList, .chapter_item');
    const txt = String((el.innerText || el.textContent || '')).replace(/\s+/g, '').trim();
    const nextBtn = !cat && txt.length <= 6 && /^(下一节|下一章|下一项)$/.test(txt);
    if (cat || nextBtn) return withNav(() => realClickRaw(el, { x, y }));
    return realClickRaw(el, { x, y });
  }

  function realClickRaw(el, { x, y } = {}) {
    if (!el) return false;
    try {
      el.scrollIntoView({ block: 'center', inline: 'center' });
    } catch (_) {}
    const r = el.getBoundingClientRect();
    const cx = x != null ? x : r.left + r.width / 2;
    const cy = y != null ? y : r.top + r.height / 2;
    const opts = { bubbles: true, cancelable: true, composed: true, view: window, clientX: cx, clientY: cy, button: 0 };
    try {
      el.dispatchEvent(new PointerEvent('pointerover', opts));
      el.dispatchEvent(new PointerEvent('pointerdown', opts));
      el.dispatchEvent(new MouseEvent('mousedown', opts));
      if (el.focus) el.focus({ preventScroll: true });
      el.dispatchEvent(new PointerEvent('pointerup', opts));
      el.dispatchEvent(new MouseEvent('mouseup', opts));
      el.dispatchEvent(new MouseEvent('click', opts));
      return true;
    } catch (e) {
      try {
        el.click();
        return true;
      } catch (_) {
        return false;
      }
    }
  }

  /** 兼容 React/Vue 受控输入框 */
  function setInputValue(el, value) {
    if (!el) return false;
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    try {
      desc.set.call(el, value);
    } catch (_) {
      el.value = value;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    return true;
  }

  function text(el) {
    return (el && (el.innerText || el.textContent) || '').replace(/\s+/g, ' ').trim();
  }

  function on(target, type, fn, opts) {
    if (!target) return () => {};
    target.addEventListener(type, fn, opts);
    return () => target.removeEventListener(type, fn, opts);
  }

  /* ----------------------------- 跨 frame 消息 ---------------------------- */
  const MSG_KEY = '__dsj_bus__';

  function toTop(type, payload) {
    if (IS_TOP) return;
    try {
      window.top.postMessage({ [MSG_KEY]: 1, type, payload, from: location.href }, '*');
    } catch (_) {}
  }

  function onBus(fn) {
    if (!IS_TOP) return () => {};
    const h = (ev) => {
      const d = ev.data;
      if (!d || !d[MSG_KEY]) return;
      fn(d);
    };
    window.addEventListener('message', h);
    return () => window.removeEventListener('message', h);
  }

  /* ------------------------------ 平台识别 ------------------------------- */
  function host() {
    return location.hostname.toLowerCase();
  }

  function detectPlatform() {
    const h = host();
    const u = location.href;
    if (h.endsWith('chaoxing.com') || h.endsWith('xuexitong.com') || h === 'i.chaoxing.com') return 'chaoxing';
    if (h === 'ccet.scu.edu.cn' || h.endsWith('.ccet.scu.edu.cn')) return 'ccet';
    if (h.endsWith('zhihuishu.com')) return 'zhihuishu';
    if (h.endsWith('icve.com.cn') || h.endsWith('icve.com')) return 'icve';
    if (h.endsWith('sflep.com')) return 'welearn';
    if (h.endsWith('xuetangx.com')) return 'xuetangx';
    if (h.endsWith('icourse163.org')) return 'icourse163';
    if (h.endsWith('yuketang.cn')) return 'yuketang';
    if (h.endsWith('ouchn.cn')) return 'ouchn';
    if (/mooc|course|study|learn|exam|work/i.test(u)) return 'generic';
    return 'generic';
  }

  /* ------------------------------- 事件总线 ------------------------------- */
  const bus = new EventTarget();
  function emit(name, detail) {
    bus.dispatchEvent(new CustomEvent(name, { detail }));
  }
  function onEvent(name, fn) {
    const h = (e) => fn(e.detail);
    bus.addEventListener(name, h);
    return () => bus.removeEventListener(name, h);
  }

  function settingsNow() {
    return settingsCache || Object.assign({}, DEFAULT_SETTINGS);
  }

  /* ---------------- md5（学时直通签名用） ---------------- */
  function md5(str) {
    const bytes = new TextEncoder().encode(String(str));
    const len = bytes.length;
    const bitLen = len * 8;
    const total = ((len + 8) >> 6) * 64 + 64;
    const buf = new Uint8Array(total);
    buf.set(bytes);
    buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, bitLen >>> 0, true);
    dv.setUint32(total - 4, Math.floor(bitLen / 4294967296), true);

    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,
               5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
               4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,
               6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    const K = new Uint32Array(64);
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;

    for (let off = 0; off < total; off += 64) {
      const M = new Uint32Array(16);
      for (let i = 0; i < 16; i++) M[i] = dv.getUint32(off + i * 4, true);
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        F = (F + A + K[i] + M[g]) >>> 0;
        const tmp = D; D = C; C = B;
        B = (B + (((F << S[i]) | (F >>> (32 - S[i]))) >>> 0)) >>> 0;
        A = tmp;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    const hex = (n) => {
      let out = '';
      for (let i = 0; i < 4; i++) out += ((n >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
      return out;
    };
    return hex(a0) + hex(b0) + hex(c0) + hex(d0);
  }

  DSJ.util = {
    IS_TOP,
    md5,
    DEFAULT_SETTINGS,
    store,
    getSettings,
    reloadSettings,
    saveSettings,
    settingsNow,
    log,
    logs,
    onLog: (fn) => {
      logListeners.add(fn);
      return () => logListeners.delete(fn);
    },
    normalize,
    similarity,
    levenshtein,
    fnv1a,
    sleep,
    waitFor,
    visible,
    frameOnScreen,
    realClick,
    alive,
    setInputValue,
    text,
    on,
    toTop,
    onBus,
    patchCmd,
    persistWantRate,
    detectPlatform,
    host,
    emit,
    onEvent
  };

  // 预热：让每个 frame 第一时间拿到真实设置，而不是默认值
  getSettings();
  installVideoSeq(DSJ.util);
})();















