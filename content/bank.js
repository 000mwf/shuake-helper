/**
 * bank.js —— 题库引擎
 * 本地题库（chrome.storage.local）+ 在线题库源（由 background 代理请求，避免 CORS）
 * 匹配策略：精确哈希 → 归一化全等 → Dice 相似度 Top-N
 */
(() => {
  const U = window.DSJ.util;
  const BANK_KEY = 'dsj_bank';

  let cache = null; // { list:[], byHash:Map, byNorm:Map, byShort:Map }

  function stripPrefix(s) {
    return String(s || '')
      .replace(/^\s*[（(【\[]?\s*\d{1,3}\s*[.、,．)）】\]]\s*/, '')
      .replace(/^\s*[（(【\[]?\s*(单选题|多选题|判断题|填空题|简答题|论述题|名词解释|计算题|问答题)\s*[)）】\]]?\s*[:：]?\s*/g, '')
      .replace(/\s*[（(]\s*\d+(\.\d+)?\s*分\s*[)）]\s*$/g, '')
      .replace(/\s*【\s*(单选题|多选题|判断题|填空题|简答题)\s*】\s*/g, '')
      .trim();
  }

  function build(list) {
    const byHash = new Map();
    const byNorm = new Map();
    const byShort = new Map();
    for (const e of list) {
      if (!e || !e.q) continue;
      const n = U.normalize(stripPrefix(e.q));
      e._n = n;
      e._h = U.fnv1a(n);
      if (!byHash.has(e._h)) byHash.set(e._h, e);
      if (!byNorm.has(n)) byNorm.set(n, e);
      const short = n.slice(0, 24);
      if (!byShort.has(short)) byShort.set(short, []);
      byShort.get(short).push(e);
    }
    return { list, byHash, byNorm, byShort };
  }

  async function load(force) {
    if (cache && !force) return cache;
    const raw = await U.store.get([BANK_KEY]);
    const list = Array.isArray(raw[BANK_KEY]) ? raw[BANK_KEY] : [];
    if (!list.length) {
      // 首次使用：内置演示题库，让用户知道格式
      const seed = (window.DSJ_SEED_BANK || []).slice();
      cache = build(seed);
      if (seed.length) await U.store.set({ [BANK_KEY]: seed });
      return cache;
    }
    cache = build(list);
    return cache;
  }

  async function save(list) {
    await U.store.set({ [BANK_KEY]: list });
    cache = build(list);
    U.emit('bank', { size: list.length });
    return cache;
  }

  async function add(entry) {
    const b = await load();
    const n = U.normalize(stripPrefix(entry.q));
    let exists = b.list.findIndex((e) => U.normalize(stripPrefix(e.q)) === n);
    // 近似重复（AI 偶尔会多打一个题型前缀/空格）也算同一题，避免题库被灌水
    if (exists < 0) {
      exists = b.list.findIndex((e) => U.similarity(n, U.normalize(stripPrefix(e.q))) >= 0.95);
    }
    const item = Object.assign({ id: Date.now().toString(36), source: 'manual', updatedAt: Date.now() }, entry);
    item._n = n;
    item._h = U.fnv1a(n);
    if (exists >= 0) {
      // 同题覆盖，但记录命中次数
      item.hits = (b.list[exists].hits || 0) + 1;
      b.list[exists] = Object.assign({}, b.list[exists], item);
    } else {
      b.list.push(item);
    }
    await save(b.list);
    return item;
  }

  async function remove(id) {
    const b = await load();
    await save(b.list.filter((e) => e.id !== id));
  }

  async function clear() {
    await save([]);
  }

  async function merge(list, sourceName = 'import') {
    const b = await load();
    const map = new Map();
    for (const e of b.list) map.set(U.normalize(stripPrefix(e.q)), e);
    let added = 0;
    for (const e of list || []) {
      if (!e || !e.q || e.a == null) continue;
      const k = U.normalize(stripPrefix(e.q));
      if (map.has(k)) continue;
      map.set(
        k,
        Object.assign({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), source: sourceName, updatedAt: Date.now() }, e)
      );
      added++;
    }
    await save(Array.from(map.values()));
    return { added, total: map.size };
  }

  /* -------------------------------- 本地检索 ------------------------------- */

  function localSearch(question, opts = {}) {
    const b = cache;
    if (!b || !b.list.length) return [];
    const n = U.normalize(stripPrefix(question));
    if (n.length < 3) return [];

    const out = [];
    const exact = b.byNorm.get(n) || b.byHash.get(U.fnv1a(n));
    if (exact) out.push({ entry: exact, score: 1 });

    // 前缀桶里做相似度
    const short = n.slice(0, 24);
    const pool = (b.byShort.get(short) || []).slice();
    if (pool.length < 6) {
      // 桶太窄，退化到抽样全库
      const step = Math.max(1, Math.floor(b.list.length / 800));
      for (let i = 0; i < b.list.length; i += step) pool.push(b.list[i]);
    }
    const min = opts.minScore != null ? opts.minScore : U.settingsNow().minScore || 0.8;
    for (const e of pool) {
      if (exact && e === exact) continue;
      const s = U.similarity(n, e._n || U.normalize(stripPrefix(e.q)));
      if (s >= min) out.push({ entry: e, score: s });
    }
    out.sort((x, y) => y.score - x.score);
    return out.slice(0, 5);
  }

  /* -------------------------------- 在线源 -------------------------------- */

  function fillTemplate(tpl, q) {
    return String(tpl || '')
      .replace(/\{q\}/g, encodeURIComponent(q))
      .replace(/\{question\}/g, encodeURIComponent(q));
  }

  function pick(obj, path) {
    if (!path) return obj;
    return String(path)
      .split('.')
      .reduce((o, k) => {
        if (o == null) return o;
        const m = k.match(/^(\w+)\[(\d+)\]$/);
        if (m) return (o[m[1]] || [])[Number(m[2])];
        return o[k];
      }, obj);
  }

  async function remoteSearch(question) {
    const s = U.settingsNow();
    const providers = (s.bankProviders || []).filter((p) => p && p.enabled && p.url);
    const results = [];
    for (const p of providers) {
      try {
        const url = fillTemplate(p.url, stripPrefix(question));
        const resp = await chrome.runtime.sendMessage({
          type: 'bg:fetch',
          payload: {
            url,
            method: p.method || 'GET',
            headers: Object.assign({ Accept: 'application/json' }, p.headers || {}),
            body: p.body ? fillTemplate(JSON.stringify(p.body), question) : null,
            type: 'json',
            timeout: p.timeout || 12000
          }
        });
        if (!resp || !resp.ok || !resp.data) {
          U.log('warn', `在线源「${p.name || p.url}」无响应`);
          continue;
        }
        const arr = pick(resp.data, p.listPath || 'data');
        const list = Array.isArray(arr) ? arr : arr ? [arr] : [];
        for (const item of list) {
          const qText = pick(item, p.questionPath || 'question');
          const aText = pick(item, p.answerPath || 'answer');
          const type = pick(item, p.typePath || 'type');
          const options = pick(item, p.optionsPath || 'options');
          if (!qText || aText == null) continue;
          results.push({
            entry: {
              q: String(qText),
              a: String(aText),
              type: type || '',
              options: Array.isArray(options) ? options : undefined,
              source: p.name || p.url
            },
            score: U.similarity(question, String(qText)) || 0.75
          });
        }
        if (results.length) {
          U.log('info', `在线源命中 ${results.length} 条（${p.name || p.url}）`);
          break;
        }
      } catch (e) {
        U.log('warn', `在线源异常：${e.message || e}`);
      }
    }
    results.sort((a, b) => b.score - a.score);
    return results;
  }

  /** 综合检索：本地优先，必要时联网 */
  async function search(question, opts = {}) {
    await load();
    const local = localSearch(question, opts);
    if (local.length && local[0].score >= (opts.minScore != null ? opts.minScore : U.settingsNow().minScore || 0.8)) {
      return local;
    }
    if (opts.online === false) return local;
    const s = U.settingsNow();
    if (s.bankEnabled && (s.bankProviders || []).some((p) => p && p.enabled)) {
      const remote = await remoteSearch(question);
      const merged = local.concat(remote);
      merged.sort((a, b) => b.score - a.score);
      return merged.slice(0, 5);
    }
    return local;
  }

  /* ------------------------------ 答案 → 选项 ----------------------------- */

  /**
   * 把题库答案转成「选项字母数组」
   * 支持：AB / A、B / 1,2 / √ × / 对 错 / 与选项文本匹配
   */
  function toLetters(answer, options) {
    const raw = String(answer == null ? '' : answer).trim();
    const opts = (options || []).map((o) => (typeof o === 'string' ? o : o.text || ''));
    const n = opts.length;

    // 判断题：按“选项文字”定位，不能假设 A 就是“正确”（有的卷子是 错误/正确）
    const trueSet = ['√', '对', '正确', '是', 'T', 'TRUE', 'Y', 'YES'];
    const falseSet = ['×', '错', '错误', '否', 'F', 'FALSE', 'N', 'NO'];
    const normJudge = (s) => U.normalize(s).toUpperCase();
    const trueTexts = ['正确', '对', '是', '√', 'T', 'TRUE', 'YES', 'Y'];
    const falseTexts = ['错误', '错', '否', '×', 'F', 'FALSE', 'NO', 'N'];
    const up = raw.toUpperCase();
    const isJudgeTrue = trueSet.includes(up);
    const isJudgeFalse = falseSet.includes(up);
    if (isJudgeTrue || isJudgeFalse) {
      if (n >= 2) {
        const want = isJudgeTrue ? trueTexts : falseTexts;
        const other = isJudgeTrue ? falseTexts : trueTexts;
        const idx = opts.findIndex((t) => {
          const nj = normJudge(t);
          // "A正确"、"√ 正确" 这类都要能认；先排除反义，再匹配
          if (other.some((w) => nj.includes(normJudge(w)))) return false;
          return want.some((w) => nj.includes(normJudge(w)));
        });
        if (idx >= 0) return { judge: isJudgeTrue, letters: [String.fromCharCode(65 + idx)] };
      }
      return { judge: isJudgeTrue, letters: [] };
    }

    // 纯字母
    const letters = (up.match(/[A-H]/g) || []).filter((v, i, a) => a.indexOf(v) === i);
    const onlyLetters = /^[A-H\s,、，;；]+$/i.test(raw);
    if (onlyLetters && letters.length) {
      return { letters: letters.sort(), by: 'letter' };
    }

    // 数字序号
    const onlyNums = /^[\d\s,、，;；.]+$/.test(raw);
    if (onlyNums) {
      const nums = (raw.match(/\d+/g) || []).map((x) => Number(x)).filter((x) => x >= 1 && x <= n);
      if (nums.length) return { letters: nums.map((i) => String.fromCharCode(64 + i)).sort(), by: 'number' };
    }

    // 文本匹配（答案里含选项内容）
    const hits = [];
    opts.forEach((t, i) => {
      const nt = U.normalize(t);
      if (!nt) return;
      if (U.normalize(raw).includes(nt) || nt.includes(U.normalize(raw).slice(0, Math.min(8, nt.length)))) {
        hits.push(String.fromCharCode(65 + i));
      }
    });
    if (hits.length) return { letters: hits.sort(), by: 'text' };

    return { letters: [], raw };
  }

  window.DSJ.bank = {
    load,
    save,
    add,
    remove,
    clear,
    merge,
    search,
    localSearch,
    remoteSearch,
    toLetters,
    stripPrefix,
    current: () => cache
  };
})();



