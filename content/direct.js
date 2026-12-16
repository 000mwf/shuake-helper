/**
 * direct.js —— 学时直通
 *
 * 思路：这类继续教育/学习平台的"学时/进度"几乎都是前端定时 POST 上报。
 *   1) 抓包：MAIN world(nethook.js) 把请求丢过来
 *   2) 学习：给请求打分，挑出"进度上报接口"，解析出 进度字段/ID字段/鉴权字段
 *   3) 破签：从同源 JS 里抓候选盐值，逐个回代验证签名算法（md5 + 包裹 + key）
 *   4) 执行：按模板重放，把每个小节的进度推到完整时长
 *   5) 兜底：签名认不出来时改用「快进模式」——驱动 <video> 自己触发上报
 *
 * 适配器按域名存 chrome.storage.local.dsj_direct_adapters，下次自动复用。
 */
(() => {
  const U = window.DSJ.util;
  if (!U) return;
  const IS_TOP = !!U.IS_TOP;

  const STORE_KEY = 'dsj_direct_adapters';
  const CAP_MAX = 80;

  const state = {
    caps: [],
    adapter: null,
    running: false,
    mode: '',
    lastMsg: '',
    lastAt: 0
  };

  function log2(level, msg) {
    state.lastMsg = msg;
    state.lastAt = Date.now();
    try {
      U.log(level, '[学时直通] ' + msg);
    } catch (_) {}
  }

  /* ============================ 一、抓包 ============================ */
  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || d.__dsj_net !== 1 || !d.rec) return;
    if (String(d.rec.url || '').indexOf(location.origin) !== 0) return;
    const rec = Object.assign({}, d.rec, { at: Date.now() });
    const sig = rec.method + ' ' + rec.url + '|' + String(rec.body || '').length;
    if (state.caps.some((c) => c.sig === sig)) return;
    rec.sig = sig;
    state.caps.push(rec);
    if (state.caps.length > CAP_MAX) state.caps.shift();
  });

  /* ============================ 二、打分 ============================ */
  const PROGRESS_WORDS = /(progress|study|learn|view|watch|play|hour|duration|time|进度|学时|时长)/i;
  const PROGRESS_FIELD = /(progress|view_?time|study_?time|watch_?time|play(ed)?_?time|duration|seconds|elapsed|hour|percent|position)/i;
  // 明显不是"进度"的数值字段
  const NOT_PROGRESS = /^(timestamp|ts|nonce|nonceStr|rand|random|page|size|index|count|sign|token|.*_?id|id)$/i;
  // 查询类接口：只读，不能当上报
  const QUERY_VERB = /\/(get|list|query|search|info|detail|check|find|fetch)[A-Za-z_]*/i;
  // 上报类动词
  const REPORT_VERB = /(save|report|submit|upload|update|add|sync|heartbeat|record|track|push|upload)/i;

  function parseBody(text, ct) {
    const s = String(text || '').trim();
    if (!s) return null;
    if (/json/i.test(ct || '') || /^[{[ ]/.test(s)) {
      try {
        const j = JSON.parse(s);
        return j && typeof j === 'object' && !Array.isArray(j) ? { type: 'json', obj: j } : null;
      } catch (_) {}
    }
    if (s.indexOf('=') > 0) {
      const o = {};
      new URLSearchParams(s).forEach((v, k) => (o[k] = v));
      return { type: 'form', obj: o };
    }
    return null;
  }

  function scoreCapture(rec) {
    if (!/post|put/i.test(rec.method || '')) return 0;
    const ct = (rec.headers && (rec.headers['Content-Type'] || rec.headers['content-type'])) || '';
    const parsed = parseBody(rec.body, ct);
    if (!parsed) return 0;
    let sc = 0;
    const keys = Object.keys(parsed.obj);
    const hasProgressField = keys.some((k) => PROGRESS_FIELD.test(k) && /^\d+(\.\d+)?$/.test(String(parsed.obj[k])));
    // 查询接口（getStudyHour / getCourseZj…）不是上报，除非它真的带进度字段
    if (QUERY_VERB.test(rec.url) && !hasProgressField) return 0;
    if (REPORT_VERB.test(rec.url)) sc += 4;
    if (PROGRESS_WORDS.test(rec.url)) sc += 2;
    if (hasProgressField) sc += 5;
    for (const k of keys) {
      if (/^(v_)?(course|chapter|lesson|zj|ware|res|item|video|section|node)/i.test(k) && /id$/i.test(k)) sc += 1;
    }
    const numeric = keys.filter((k) => /^\d+(\.\d+)?$/.test(String(parsed.obj[k])) && !NOT_PROGRESS.test(k));
    if (numeric.length === 1) sc += 2;
    if (/sign|signature|token|nonce/i.test(keys.join(','))) sc += 1;
    if (rec.success === true) sc += 3;
    return sc;
  }

  function candidates() {
    return state.caps
      .map((c) => ({ rec: c, sc: scoreCapture(c) }))
      .filter((x) => x.sc >= 4)
      .sort((a, b) => b.sc - a.sc);
  }

  /* ============================ 三、签名破解 ============================ */
  function kvJoin(obj, sep) {
    const ks = Object.keys(obj).sort();
    let s = '';
    for (const k of ks) s += obj[k] === undefined || obj[k] === null ? `${k}=` : `${k}=${obj[k]}`;
    return s;
  }
  const md5 = (s) => U.md5 ? U.md5(s) : s; // 兜底：util 没带 md5 时置空

  /** 用候选盐/包裹方式去试，能不能复现抓到的 sign */
  function trySigners(obj, signField, signValue, salts) {
    const body = Object.assign({}, obj);
    delete body[signField];
    // 参与签名的 key 常常是路径段/站点名，比如 /scuNoDegEduTrainProj/... 用第一段
    const keysPool = [undefined];
    try {
      const segs = (location.pathname + '/' + ((window.DSJ.direct && '') || '')).split('/').filter(Boolean);
      for (const s of segs.slice(0, 4)) if (s.length >= 4 && s.length <= 40) keysPool.push(s);
      for (const s of location.hostname.split('.')) if (s.length >= 4) keysPool.push(s);
    } catch (_) {}
    for (const salt of salts) {
      for (const pre of ['', 'yr']) {
        for (const post of ['', 'yr']) {
          for (const key of keysPool) {
            const o = Object.assign({}, body);
            if (key) o.key = key;
            const base = kvJoin(o);
            const input = `${salt}${pre}${base}${post}`;
            const hex = md5(input);
            if (hex === String(signValue)) return { kind: 'md5', salt, pre, post, key: key || '' };
            if (hex.toUpperCase() === String(signValue)) return { kind: 'md5', salt, pre, post, key: key || '', upper: true };
          }
        }
      }
    }
    return null;
  }

  /** 从页面脚本里挖候选盐 */
  async function collectSalts(limit = 400) {
    const out = new Set();
    const scripts = Array.from(document.querySelectorAll('script[src]'))
      .map((s) => s.src)
      .filter((u) => u.indexOf(location.origin) === 0)
      .slice(0, 8);
    // 内联脚本也看
    for (const s of Array.from(document.querySelectorAll('script:not([src])')).slice(0, 6)) {
      for (const m of String(s.textContent || '').matchAll(/["']([A-Za-z0-9%$_\-]{8,64})["']/g)) out.add(m[1]);
    }
    for (const src of scripts) {
      try {
        const r = await chrome.runtime.sendMessage({ type: 'bg:directFetch', payload: { url: src, method: 'GET' } });
        const txt = (r && r.text) || '';
        for (const m of txt.matchAll(/["']([A-Za-z0-9%$_\-]{8,64})["']/g)) {
          out.add(m[1]);
          if (out.size >= limit) break;
        }
      } catch (_) {}
      if (out.size >= limit) break;
    }
    return Array.from(out);
  }

  /* ============================ 四、分析 ============================ */
  async function analyze() {
    let cands = candidates();
    if (!cands.length && IS_TOP) {
      const res = await broadcast('analyze', null, 9000);
      const hit = res.find((r) => r && r.url);
      if (hit) {
        state.frameAdapter = hit;
        log2('success', `在子框架里识别到上报接口：${String(hit.url).replace(location.origin, '')}`);
        return hit;
      }
    }
    if (!cands.length) {
      log2('warn', '还没抓到进度上报请求：先播放 5~10 秒，再点分析');
      return null;
    }
    const best = cands[0].rec;
    const ct = (best.headers && (best.headers['Content-Type'] || best.headers['content-type'])) || '';
    const parsed = parseBody(best.body, ct);
    if (!parsed) return null;
    const obj = parsed.obj;
    const keys = Object.keys(obj);

    const progressField =
      keys.find((k) => PROGRESS_FIELD.test(k) && /^\d+(\.\d+)?$/.test(String(obj[k])) && !NOT_PROGRESS.test(k)) ||
      keys.find((k) => /^\d+(\.\d+)?$/.test(String(obj[k])) && !NOT_PROGRESS.test(k)) ||
      '';
    const signField = keys.find((k) => /^sign(ature)?$/i.test(k)) || '';
    const idFields = keys.filter((k) => /id$/i.test(k) && !/nonce/i.test(k));
    const authFields = keys.filter((k) => /token|auth|user|stu|xs|openid|session/i.test(k) && !/id$/i.test(k));

    const adapter = {
      origin: location.origin,
      host: location.host,
      url: best.url,
      method: best.method || 'POST',
      contentType: parsed.type === 'json' ? 'application/json' : 'application/x-www-form-urlencoded; charset=UTF-8',
      template: Object.assign({}, obj),
      progressField,
      signField,
      idFields,
      authFields,
      signer: null,
      at: Date.now(),
      note: ''
    };

    // 试签名
    if (signField) {
      const salts = await collectSalts();
      const hit = trySigners(obj, signField, obj[signField], salts);
      if (hit) {
        adapter.signer = hit;
        log2('success', '签名算法已还原（盐 ' + hit.salt.slice(0, 10) + '… 包裹 ' + (hit.pre || '-') + '/' + (hit.post || '-') + '）');
      } else {
        adapter.note = 'sign-unknown';
        log2('warn', '签名没能自动还原，可用「快进模式」');
      }
    }

    state.adapter = adapter;
    await saveAdapter(adapter);
    log2('info', `识别到进度接口：${adapter.url.replace(location.origin, '')} · 进度字段 ${progressField || '?'}`);
    return adapter;
  }

  /* ============================ 五、执行（重放） ============================ */
  function buildBody(adapter, values) {
    const o = Object.assign({}, adapter.template, values);
    if (adapter.signer && adapter.signField) {
      const s = adapter.signer;
      delete o[adapter.signField]; // 旧签名不能参与计算
      const base = kvJoin(o);
      let hex = U.md5(`${s.salt}${s.pre}${base}${s.post}`);
      o[adapter.signField] = s.upper ? hex.toUpperCase() : hex;
      if (s.key && !o.key) o.key = s.key;
    }
    // 模板里可能残留旧 sessionId / code → 用最新抓包里的值覆盖
    try {
      const cap = latestCaptureWithProgress(adapter);
      if (cap) {
        for (const k of Object.keys(cap)) {
          if (/^(sessionId|session_id|code|token|auth|ticket)$/i.test(k) && cap[k] !== undefined) o[k] = cap[k];
        }
      }
    } catch (_) {}
    return adapter.contentType.indexOf('json') >= 0 ? JSON.stringify(o) : new URLSearchParams(o).toString();
  }

  async function post(adapter, values) {
    const r = await chrome.runtime.sendMessage({
      type: 'bg:directFetch',
      payload: { url: adapter.url, method: adapter.method, body: buildBody(adapter, values), contentType: adapter.contentType }
    });
    let json = null;
    try {
      json = JSON.parse(r.text);
    } catch (_) {}
    return { ok: r.ok, status: r.status, text: String(r.text || '').slice(0, 200), json };
  }

  /** targets: [{ ids:{...}, duration:seconds }] —— 不给就按当前页面/模板跑一次 */
  async function runApi(targets, opts = {}) {
    const ad = state.adapter || (await loadAdapter());
    if (!ad) {
      if (IS_TOP) {
        const res = await broadcast('run', { targets, opts }, 25000);
        const alt = res.find((x) => x && x.ok);
        if (alt) return alt;
      }
      log2('warn', '还没有适配器，先点「分析本页」');
      return { ok: false, reason: 'no-adapter' };
    }
    if (!ad.signer && ad.signField) {
      log2('warn', '这家签名没还原，直接重放会被拒；建议用「快进模式」');
      return { ok: false, reason: 'sign-unknown' };
    }
    const step = Number(opts.step || 120);
    const gap = Number(opts.gap || 450);
    let autoDur = Number(opts.duration || 0);
    if (!autoDur) {
      try {
        const v0 = document.querySelector('video');
        if (v0 && isFinite(v0.duration) && v0.duration > 1) autoDur = Math.round(v0.duration);
      } catch (_) {}
    }
    const list = targets && targets.length ? targets : [{ ids: {}, duration: autoDur }];
    let okN = 0;
    let failN = 0;
    for (const t of list) {
      const dur = Number(t.duration || 0);
      // 关键：只刷新"会话类"参数（sessionId/code/token 每换一节都会变）
      // 注意不能覆盖 chapter_id/course_id 这类业务 ID，否则会把目标推错
      let fresh = {};
      try {
        const cap = latestCaptureWithProgress(ad);
        if (cap) {
          for (const k of Object.keys(cap)) {
            if (/^(sessionId|session_id|code|token|auth|ticket|signature|sign)$/i.test(k)) fresh[k] = cap[k];
          }
        }
      } catch (_) {}
      const values = Object.assign({}, t.ids, fresh);
      const marks = [];
      if (dur > 0) {
        for (let v = step; v < dur; v += step) marks.push(v);
        marks.push(dur);
      } else {
        marks.push(Number(opts.progress || ad.template[ad.progressField] || step));
      }
      let last = null;
      for (const v of marks) {
        values[ad.progressField] = v;
        last = await post(ad, values);
        await U.sleep(gap);
      }
      const msg = String((last && (last.json && (last.json.message || last.json.msg))) || (last && last.text) || '');
      const dupWindow = /新的播放窗口|已在其[他它]|another window|session/i.test(msg);
      if (last && last.ok && (!last.json || last.json.success !== false)) okN++;
      else {
        failN++;
        if (dupWindow) {
          log2('warn', '该节被其他窗口占用（同一视频只能一个窗口播），已跳过：' + msg.slice(0, 40));
        } else if (failN === 1) {
          log2('warn', '首次失败返回：' + msg.slice(0, 80));
        }
      }
    }
    log2(failN ? 'warn' : 'success', `直通完成：成功 ${okN} / 失败 ${failN}`);
    return { ok: failN === 0, okN, failN };
  }

  /* ============================ 六、快进模式（通用兜底） ============================ */
  async function fastForward(opts = {}) {
    const rate = Number(opts.rate || 16);
    const videos = [];
    for (const d of allDocs()) {
      for (const v of Array.from(d.querySelectorAll('video'))) {
        if ((v.duration || 0) > 1) videos.push(v);
      }
    }
    if (!videos.length) {
      if (IS_TOP) {
        const res = await broadcast('ff', opts, 6000);
        const hit = res.find((r) => r && r.ok);
        if (hit) {
          log2('success', '已在子框架里执行快进');
          return hit;
        }
      }
      log2('warn', '本页没找到 <video>，快进模式用不了');
      return { ok: false, reason: 'no-video' };
    }
    for (const v of videos) {
      try {
        v.muted = true;
        v.playbackRate = rate;
        v.currentTime = Math.max(0, (v.duration || 0) - 1.5);
        const p = v.play();
        if (p && p.catch) p.catch(() => {});
      } catch (_) {}
    }
    log2('success', `快进模式：${videos.length} 个播放器已跳到结尾（${rate}x），等平台自己上报`);
    return { ok: true, count: videos.length };
  }

  /* ============================ 六点五、整门课直通 ============================ */
  /** 页面上的目录项（左侧章节列表） */
  function allDocs() {
    const docs = [document];
    for (const f of Array.from(document.querySelectorAll('iframe'))) {
      try {
        if (f.contentDocument) docs.push(f.contentDocument);
      } catch (_) {}
    }
    return docs;
  }

  function catalogElems() {
    const re = /(第[一二三四五六七八九十百零\d]+[章节]|\d{1,2}\.\d{1,2}\s*[\u4e00-\u9fa5])/;
    const seen = new Set();
    const out = [];
    let nodes = [];
    for (const doc of allDocs()) nodes = nodes.concat(Array.from(doc.querySelectorAll('div,li,a,span,p,td')));
    for (const el of nodes) {
      const t = String(el.innerText || '').replace(/\s+/g, ' ').trim();
      if (!t || t.length < 4 || t.length > 90) continue;
      if (!re.test(t)) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      // 取"最内层"：如果子元素的文本跟它一样，说明子元素才是真正的行
      const child = el.firstElementChild;
      if (child && String(child.innerText || '').replace(/\s+/g, ' ').trim() === t) continue;
      if (seen.has(t)) continue;
      seen.add(t);
      out.push(el);
      if (out.length >= 300) break;
    }
    return out;
  }
  function latestCaptureWithProgress(ad) {
    for (let i = state.caps.length - 1; i >= 0; i--) {
      const c = state.caps[i];
      const ct = (c.headers && (c.headers['Content-Type'] || c.headers['content-type'])) || '';
      const p = parseBody(c.body, ct);
      if (p && p.obj && p.obj[ad.progressField] !== undefined) return p.obj;
    }
    return null;
  }

  function pickIds(obj, ad) {
    const out = {};
    for (const k of ad.idFields || []) if (obj[k] !== undefined) out[k] = obj[k];
    // 兜底：任何 *id 字段都带上
    for (const k of Object.keys(obj || {})) if (/id$/i.test(k) && !/nonce/i.test(k) && out[k] === undefined) out[k] = obj[k];
    return out;
  }

  /** 整门课：逐个点目录项 → 取当次上报里的 ID → 把该节推到完整时长 */
  /** 在任意 frame 里执行：点目录 → 等视频 → 用本 frame 的适配器推满 */
  async function runCourseLocal(opts = {}) {
    const ad = state.adapter || (await loadAdapter());
    const items = catalogElems();
    if (!items.length) return { ok: false, reason: "no-catalog" };
    const canApi = !!ad;
    const wait = Number(opts.wait || 3000);
    const limit = Number(opts.limit || items.length);
    let okN = 0;
    let failN = 0;
    state.running = true;
    try {
      for (let i = 0; i < Math.min(items.length, limit); i++) {
        try {
          const els = catalogElems();
          (els[i] || items[i]).click();
        } catch (_) {}
        await U.sleep(wait);
        const v = document.querySelector("video");
        let dur = v && isFinite(v.duration) && v.duration > 1 ? Math.round(v.duration) : 0;
        let r = null;
        if (canApi) {
          r = await runApi(null, Object.assign({}, opts, { duration: dur }));
        }
        // 播放器（以及它自己的上报接口）在 iframe 里 → 让子框架推，拿到时长即返回
        if ((!r || !r.ok) && IS_TOP) {
          for (let k = 0; k < 8; k++) {
            const durs = await broadcast("dur", null, 1500, true);
            const fd = Number(durs.find(function (x) { return x > 1; }) || 0);
            if (fd) { dur = fd; break; }
            await U.sleep(600);
          }
          const res = await broadcast("run", { targets: null, opts: Object.assign({}, opts, { duration: dur }) }, 25000, true);
          const alt = res.find(function (x) { return x && x.ok; });
          if (alt) r = alt;
        }
        // 都推不动才快进兜底
        if (!r || !r.ok) r = await fastForward({ rate: Number(opts.rate || 16) });
        if (r && r.ok) okN++; else failN++;
        log2(failN ? "warn" : "info", "第 " + (i + 1) + "/" + items.length + " 节 " + (dur ? dur + "s" : "") + " " + (r && r.ok ? "OK" : "FAIL"));
      }
    } finally {
      state.running = false;
    }
    log2(failN ? "warn" : "success", "整门课完成：成功 " + okN + " / 失败 " + failN);
    return { ok: failN === 0, okN: okN, failN: failN };
  }

  /** 顶层入口：顶层有目录就本地跑；目录/视频在 iframe 里就交给 iframe */
  async function runCourse(opts = {}) {
    let items = catalogElems();
    if (items.length) return runCourseLocal(opts);
    if (IS_TOP) {
      const cats = await broadcast("catalog", null, 6000);
      const hit = cats.find(function (x) { return Array.isArray(x) && x.length; });
      if (hit) {
        log2("info", "目录在播放器框架里：共 " + hit.length + " 节");
        const rc = await broadcast("course", Object.assign({}, opts), 900000);
        const alt = rc.find(function (x) { return x && typeof x.ok === "boolean"; });
        if (alt) return alt;
        return { ok: false, reason: "frame-course-failed" };
      }
    }
    log2("warn", "没找到左侧目录：请先进入课程章节列表，或用「本节直通」");
    return { ok: false, reason: "no-catalog" };
  }
  /* ============================ 七、适配器存取 ============================ */
  async function loadAll() {
    const raw = await U.store.get([STORE_KEY]);
    return raw[STORE_KEY] || {};
  }
  async function saveAdapter(ad) {
    const all = await loadAll();
    all[ad.host] = ad;
    await U.store.set({ [STORE_KEY]: all });
  }
  async function loadAdapter() {
    const all = await loadAll();
    state.adapter = all[location.host] || null;
    return state.adapter;
  }
  async function clearAdapter() {
    const all = await loadAll();
    delete all[location.host];
    await U.store.set({ [STORE_KEY]: all });
    state.adapter = null;
    log2('info', '已清除本域适配器');
  }

  /* ============================ 七点五、跨帧通道 ============================ */
  // 顶层会把命令广播给所有 frame（播放器常在跨域 iframe 里）
  const pending = new Map();

  window.addEventListener('message', async (ev) => {
    const d = ev.data;
    if (!d || d.__dsj_direct_cmd !== 1) return;
    const { id: cmdId, cmd, arg } = d;
    const reply = (ok, result) => {
      try {
        ev.source.postMessage({ __dsj_direct_res: 1, id: cmdId, ok, result }, '*');
      } catch (_) {}
    };
    try {
      if (cmd === 'ping') return reply(true, { href: location.href, top: IS_TOP });
      if (cmd === 'status') return reply(true, status());
      if (cmd === 'analyze') {
        const a = await analyze();
        return reply(true, a ? { url: a.url, progressField: a.progressField, signer: !!a.signer, signField: a.signField } : null);
      }
      if (cmd === 'dur') {
        const vd = document.querySelector('video');
        return reply(true, vd && isFinite(vd.duration) ? Math.round(vd.duration) : 0);
      }
      if (cmd === 'catalog') {
        return reply(true, catalogElems().map(function (e) { return String(e.innerText || '').trim().slice(0, 40); }));
      }
      if (cmd === 'course') {
        const rc = await runCourseLocal(arg || {});
        return reply(true, rc);
      }
      if (cmd === 'ff') {
        const r = await fastForward(arg || {});
        return reply(true, r);
      }
      if (cmd === 'run') {
        const r = await runApi(arg && arg.targets, (arg && arg.opts) || {});
        return reply(true, r);
      }
      reply(false, 'unknown-cmd');
    } catch (e) {
      reply(false, String((e && e.message) || e));
    }
  });

  /** first=true：收到第一个有效回包就返回（避免每节白等几十秒） */
  function broadcast(cmd, arg, timeout = 8000, first = false) {
    return new Promise((resolve) => {
      const cmdId = 'c' + Date.now() + Math.random().toString(16).slice(2, 6);
      const out = [];
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.removeEventListener('message', onMsg);
        resolve(out);
      };
      function onMsg(ev) {
        const d = ev.data;
        if (!d || d.__dsj_direct_res !== 1 || d.id !== cmdId) return;
        out.push(d.result);
        if (first && d.ok) setTimeout(finish, 120);
      }
      window.addEventListener('message', onMsg);
      const frames = Array.from(document.querySelectorAll('iframe'));
      if (!frames.length) return setTimeout(finish, 50);
      for (const f of frames) {
        try {
          f.contentWindow.postMessage({ __dsj_direct_cmd: 1, id: cmdId, cmd, arg }, '*');
        } catch (_) {}
      }
      setTimeout(finish, timeout);
    });
  }
  /* ============================ 八、对外 ============================ */
  function status() {
    return {
      host: location.host,
      captures: state.caps.length,
      candidates: candidates().length,
      adapter: state.adapter
        ? {
            url: state.adapter.url,
            progressField: state.adapter.progressField,
            signer: state.adapter.signer ? 'md5' : state.adapter.signField ? 'unknown' : 'none',
            note: state.adapter.note
          }
        : null,
      running: state.running,
      frameAdapter: state.frameAdapter || null,
      catalog: (() => { try { return catalogElems().length; } catch (_) { return 0; } })(),
      lastMsg: state.lastMsg,
      lastAt: state.lastAt
    };
  }

  window.DSJ.direct = { analyze, runApi, runCourse, runCourseLocal, catalogElems, fastForward, status, clearAdapter, loadAdapter, captures: () => state.caps };
  loadAdapter().catch(() => {});
})();










