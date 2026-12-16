/**
 * quiz.js —— 通用自动答题引擎
 * 不依赖单一平台 DOM：优先用平台选择器，失败则按“单选/多选/填空”的结构特征识别。
 * 流程：抽题 → 题库检索 → 定位选项 → 点击/填值 → （可选）提交
 */
(() => {
  const U = window.DSJ.util;
  const B = window.DSJ.bank;
  const PF = window.DSJ.platforms;

  const TYPE = { SINGLE: 'single', MULTI: 'multi', JUDGE: 'judge', BLANK: 'blank', ESSAY: 'essay', UNKNOWN: 'unknown' };
  const JUDGE_TRUE = ['正确', '对', '是', 'true', '√', 'T'];
  const JUDGE_FALSE = ['错误', '错', '否', 'false', '×', 'F'];

  function norm(s) {
    return U.normalize(s);
  }

  function isJudgeText(t) {
    const n = norm(t);
    return JUDGE_TRUE.includes(n) || JUDGE_FALSE.includes(n);
  }

  /* ------------------------------ 题干 & 选项 ------------------------------ */

  const LETTER_RE = /^[（(]?\s*([A-Ha-h])(?![A-Za-z])\s*[)）.、．:：]?\s*/;
  const QUESTION_HINT = /【\s*(单选题|多选题|判断题|填空题|简答题|问答题|论述题)\s*】|^\s*\d{1,3}\s*[.、．]|下列|以下|哪一|哪个|简述|说明|计算题|填空|判断对错|请选择|[？?]/;

  /** 文字型选项：A/B/C/D 开头的叶子节点（超星「章节详情」测验就是这种，没有 input） */
  function letterOptionEls(root) {
    const all = Array.from(root.querySelectorAll('*')).filter((el) => {
      const t = U.text(el);
      if (!t || t.length > 300) return false;
      if (!LETTER_RE.test(t)) return false;
      // 只留最内层：自身不含其它候选项
      return !Array.from(el.querySelectorAll('*')).some((c) => LETTER_RE.test(U.text(c)));
    });
    const map = new Map();
    for (const el of all) {
      const L = U.text(el).match(LETTER_RE)[1].toUpperCase();
      // 只拿到字母徽标（如圆圈里的 "A"）时，向上找带选项正文的那一层
      let row = el;
      for (let up = 0; up < 3; up++) {
        const body = U.text(row).replace(LETTER_RE, '').trim();
        if (body.length >= 2) break;
        if (!row.parentElement) break;
        row = row.parentElement;
      }
      if (!map.has(L)) map.set(L, row);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, el]) => el);
  }

  /** 像目录/导航的容器：不是题目，别当题做 */
  function looksLikeNav(root) {
    try {
      if (root.closest('nav, aside, .chapter_item, .catalog_title, [class*="catalog"], [id*="catalog"], [class*="Catalog"], [class*="sidebar"], [class*="menu"], [class*="chapterList"], [class*="posCatalog"]')) {
        return true;
      }
      // 里面塞了很多"章节链接"的，也是目录
      const links = root.querySelectorAll('a[href*="chapterId"], a[href*="knowledgeId"]');
      if (links.length >= 3) return true;
    } catch (_) {}
    return false;
  }

  /** 同组兄弟行：找容器下连续的、短文本的兄弟节点当作选项 */
  function siblingOptionEls(root) {
    const cands = [];
    for (const box of [root, ...Array.from(root.querySelectorAll('div,ul,dl,section'))]) {
      const kids = Array.from(box.children || []);
      if (kids.length < 2 || kids.length > 8) continue;
      const rows = kids.filter((el) => {
        const t = U.text(el);
        return t && t.length <= 40 && U.visible(el);
      });
      if (rows.length >= 2 && rows.length === kids.length) {
        cands.push({ box, rows });
      }
    }
    if (!cands.length) return [];
    // 取"最内层"的那组
    cands.sort((a, b) => U.text(a.box).length - U.text(b.box).length);
    const best = cands[cands.length - 1];
    return best.rows;
  }

  function optionElements(root, platform) {
    const c = PF.cfg(platform);
    for (const sel of c.optionRow) {
      let list = [];
      try {
        list = Array.from(root.querySelectorAll(sel));
      } catch (_) {}
      if (list.length) return list;
    }
    // 结构兜底①：root 内所有带 radio/checkbox 的 label / li
    const inputs = Array.from(root.querySelectorAll('input[type=radio],input[type=checkbox]'));
    if (inputs.length) {
      return inputs.map((i) => i.closest('label') || i.closest('li') || i.parentElement).filter(Boolean);
    }
    // 结构兜底②：文字型 A/B/C/D 选项
    const letters = letterOptionEls(root);
    if (letters.length) return letters;

    // 结构兜底③：同组"兄弟行"（判断题常见：两个短文本 div/span，无 input、无字母）
    const rows = siblingOptionEls(root);
    return rows;
  }

  /** 无 class 情况下的结构识别：按 input 的 name 分组，向上找带题干的容器 */
  function structuralRoots(doc = document) {
    const inputs = Array.from(doc.querySelectorAll('input[type=radio],input[type=checkbox]'));
    const groups = new Map();
    inputs.forEach((inp, i) => {
      const key = inp.name || 'g' + i;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(inp);
    });
    const roots = new Set();
    groups.forEach((group) => {
      let node = group[0].parentElement;
      for (let up = 0; up < 5 && node; up++) {
        const t = U.text(node);
        if (t.length > 12 && group.every((i) => node.contains(i))) {
          roots.add(node);
          break;
        }
        node = node.parentElement;
      }
    });
    // 填空 / 简答：即使页面里还有选择题，也要单独把它们的容器收进来
    Array.from(doc.querySelectorAll('textarea, input[type=text]')).forEach((el) => {
      let node = el.parentElement;
      for (let up = 0; up < 5 && node; up++) {
        const t = U.text(node);
        if (t.length > 12) {
          roots.add(node);
          break;
        }
        node = node.parentElement;
      }
    });
    const list = Array.from(roots).filter((r) => U.visible(r) && U.text(r).length > 8);
    // 去掉互相嵌套的容器，避免同一题答两次
    return list.filter((r) => !list.some((o) => o !== r && r.contains(o)));
  }

  /** 没有 input 的题目块：靠「【单选题】/题号」+ 至少两个字母选项认 */
  function structuralRootsByText(doc = document) {
    const cands = Array.from(doc.querySelectorAll('div,li,section,article')).filter((el) => {
      if (!U.visible(el)) return false;
      const t = U.text(el);
      if (t.length < 12 || t.length > 900) return false;
      const hasType = /【\s*(单选题|多选题|判断题|填空题|简答题)\s*】/.test(t) || /^\s*\d{1,3}\s*[.、．]/.test(t);
      if (!hasType) return false;
      return letterOptionEls(el).length >= 2;
    });
    // 去嵌套，只留最外层题目块
    return cands.filter((b) => !cands.some((o) => o !== b && b.contains(o)));
  }

  function visText(el) {
    const raw = U.text(el);
    try {
      return window.DSJ.cxfont && window.DSJ.cxfont.decode ? window.DSJ.cxfont.decode(raw) : raw;
    } catch (_) {
      return raw;
    }
  }

  function optionText(el) {
    let t = visText(el);
    // 去掉开头字母 "A." "A、" "（A）"
    t = t.replace(/^\s*[（(]?\s*[A-Ha-h](?![A-Za-z])\s*[)）.、．:：]?\s*/, '').trim();
    return t;
  }

  function questionText(root, options) {
    let t = visText(root);
    for (const o of options) {
      const ot = visText(o);
      if (ot && ot.length > 1) t = t.split(ot).join(' ');
    }
    t = t.replace(/^\s*\d{1,3}\s*[.、,．)]\s*/, '');
    t = t.replace(/\s*[（(]\s*\d+(\.\d+)?\s*分\s*[)）]\s*$/, '').trim();
    return t.slice(0, 400);
  }

  function detectType(root, options, qtext) {
    const inputs = Array.from(root.querySelectorAll('input'));

    // 有选项一律按选择题处理（否则题干里出现“计算机”会被误判成计算题）
    if (options.length >= 2) {
      if (options.length === 2 && options.every((o) => isJudgeText(optionText(o)))) return TYPE.JUDGE;
      if (/多选|多项|不定项/.test(qtext)) return TYPE.MULTI;
      if (inputs.some((i) => i.type === 'checkbox')) return TYPE.MULTI;
      if (/判断/.test(qtext)) return TYPE.JUDGE;
      return TYPE.SINGLE;
    }

    if (root.querySelector('textarea')) return TYPE.ESSAY;
    const textInputs = inputs.filter((i) => i.type === 'text' || i.type === 'number' || !i.type);
    if (textInputs.length) return TYPE.BLANK;
    if (/简答|论述|名词解释|计算题|问答题|分析题/.test(qtext)) return TYPE.ESSAY;
    if (/填空/.test(qtext)) return TYPE.BLANK;
    return TYPE.UNKNOWN;
  }

  /** 抽取页面上的题目对象（平台选择器优先，失败则纯结构识别） */
  function extract(platform, doc = document) {
    let roots = PF.collectQuizRoots(platform, doc);
    if (!roots.length) roots = structuralRoots(doc);
    if (!roots.length) roots = structuralRootsByText(doc);
    roots = roots.filter((r) => U.visible(r) && !r.dataset.dsjSkip);
    const out = [];
    const seenQ = new Set();
    roots.forEach((root, i) => {
      if (root.dataset.dsjDone === '1') return;
      const options = optionElements(root, platform);
      const qtext = questionText(root, options);
      const qkey = norm(qtext)
        .replace(/单选题|多选题|判断题|填空题|单选|多选|判断/g, '')
        .replace(/^\d+/, '')
        .slice(0, 36);
      if (qkey.length >= 10) {
        if (seenQ.has(qkey)) return;
        seenQ.add(qkey);
      }
      // 题干/选项可能是图片：先把图收进来，后面用 OCR 补文字
      const imgs = Array.from(root.querySelectorAll('img'))
        .filter((im) => {
          const r = im.getBoundingClientRect();
          return (r.width >= 60 && r.height >= 24) || (im.naturalWidth >= 60 && im.naturalHeight >= 24);
        })
        .slice(0, 3);
      // 题干文字为空但"有图 + 有选项" → 也算一道题（靠 OCR 读）
      if (!qtext || qtext.length < 4) {
        if (!(imgs.length && options.length >= 2)) return;
      }
      // 长得不像题目就别当题目（否则聊天输入框那种 textarea 也会被当成简答题）
      if (qtext && options.length < 2 && !QUESTION_HINT.test(qtext)) return;
      // 明显是我们自己的提示词/聊天输入框 → 不是题目
      if (/你是一个高校网课答题助手|只输出一行 JSON|正确选项字母，如/.test(qtext)) return;
      if (qtext.length > 1200) return;
      // —— 排除目录/导航这类"假题目" ——
      if (looksLikeNav(root)) return;
      if (qtext.length > 600) return;
      const optTexts = options.map((el) => optionText(el));
      if (optTexts.length >= 3) {
        const chapterLike = optTexts.filter((t) => /^\d+(\.\d+)+\s*\S/.test(t)).length;
        if (chapterLike >= 3) return; // "1.1 / 1.2 / 1.3…" 是目录不是选项
      }
      const type = detectType(root, options, visText(root) || qtext);
      if (type === TYPE.UNKNOWN && !options.length) return;
      out.push({
        index: i,
        root,
        qtext,
        type,
        imgs,
        options: options.map((el, idx) => ({ el, idx, letter: String.fromCharCode(65 + idx), text: optionText(el) })),
        inputs: Array.from(root.querySelectorAll('input[type=text],input:not([type]),textarea')).filter((el) => U.visible(el))
      });
    });
    return out;
  }

  /* -------------------------------- 作答动作 ------------------------------- */

  function optionRow(el) {
    if (!el || !el.closest) return el;
    return el.closest('li[onclick],li[qid],li.before-after,li[role="radio"],li[role="checkbox"],li.check_answer') || el;
  }

  /** 这个选项现在算不算“已选中” */
  function isOptionSelected(opt) {
    const el = opt && opt.el;
    if (!el) return false;
    const row = optionRow(el);
    const input = (row || el).querySelector && (row || el).querySelector('input[type=radio],input[type=checkbox]');
    if (input && input.checked) return true;
    const nodes = [el, row].filter(Boolean);
    for (const n of nodes) {
      const cls = String(n.className || '');
      if (/(^|\s)(seled|check_answer|selected)(\s|$)/i.test(cls)) return true;
      if (n.getAttribute && n.getAttribute('aria-checked') === 'true') return true;
    }
    const badge = (row || el).querySelector && (row || el).querySelector('span.num_option, .check_answer');
    if (badge && /(^|\s)(seled|check_answer|selected)(\s|$)/i.test(String(badge.className || ''))) return true;
    return false;
  }

  /**
   * 点选项：一次性尝试多种落点，并验证是否真的选中
   * 自定义控件常见：真正绑事件的是内层 span，点外层容器无效
   */
  async function clickOption(opt, q) {
    if (!opt || !opt.el) return false;
    if (isOptionSelected(opt)) return true;

    const el = opt.el;
    const row = optionRow(el);
    const input = (row || el).querySelector('input[type=radio],input[type=checkbox]');

    const tryOnce = async (fn, label) => {
      try {
        fn();
      } catch (_) {}
      await U.sleep(32);
      if (isOptionSelected(opt) || (row !== el && isOptionSelected({ el: row }))) {
        U.log('debug', `选项点击命中：${label}`);
        return true;
      }
      return false;
    };

    const isCx =
      row &&
      (row.getAttribute('onclick') ||
        row.classList.contains('before-after') ||
        row.classList.contains('before-after-checkbox') ||
        row.querySelector('.num_option'));

    // ① 超星作业：li[onclick=addChoice] 必须在页面 MAIN 里调用，隔离世界点不中
    if (isCx) {
      if (await tryOnce(() => {
        try {
          row.setAttribute('data-dsj-pick', String(opt.letter || '1'));
        } catch (_) {}
        try {
          row.click();
        } catch (_) {}
        const badge = row.querySelector('span.num_option, label.fl.before');
        if (badge) {
          try {
            badge.click();
          } catch (_) {}
        }
        const after = row.querySelector('a.fl.after, a.after');
        if (after) {
          try {
            after.click();
          } catch (_) {}
        }
      }, 'cx-addChoice')) return true;
      if (await tryOnce(() => {
        try {
          row.click();
        } catch (_) {}
        U.realClick(row);
      }, 'cx-click')) return true;
      if (await tryOnce(() => {
        const r = row.getBoundingClientRect();
        const node = document.elementFromPoint(r.left + 18, r.top + r.height / 2) || row;
        U.realClick(node);
      }, 'left-dot')) return true;
      U.log('warn', `选项没点上：${String(opt.letter)} ${String(opt.text || '').slice(0, 16)}（控件可能特殊）`);
      return false;
    }

    // ② 容器本身
    if (await tryOnce(() => U.realClick(row || el), 'container')) return true;
    // ② 内层逐个试：优先“文字最长”的那个（往往是真正的可点标签）
    const inners = Array.from((row || el).querySelectorAll('span,i,em,b,label,div,a'))
      .filter((n) => n !== el && U.text(n).length > 0 && U.visible(n));
    inners.sort((a, b) => U.text(b).length - U.text(a).length);
    for (const n of inners.slice(0, 6)) {
      if (await tryOnce(() => U.realClick(n), 'inner:' + n.tagName + '.' + String(n.className || '').slice(0, 12))) return true;
    }
    // ③ 原生 input
    if (input && (await tryOnce(() => {
      U.realClick(input);
      input.click();
    }, 'input'))) return true;
    // ④ 按坐标点“命中点”（有些控件用事件委托 + 命中测试）
    if (await tryOnce(() => {
      const target = row || el;
      const r = target.getBoundingClientRect();
      const node =
        document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) || target;
      U.realClick(node);
    }, 'elementFromPoint')) return true;
    // ④b 超星选项字母在左侧圆点
    if (await tryOnce(() => {
      const target = row || el;
      const r = target.getBoundingClientRect();
      const node = document.elementFromPoint(r.left + 18, r.top + r.height / 2) || target;
      U.realClick(node);
      try {
        target.click();
      } catch (_) {}
    }, 'left-dot')) return true;
    // ⑤ 兜底：直接改状态 + 派发事件
    if (input) {
      try {
        input.checked = true;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      } catch (_) {}
      await U.sleep(40);
      if (isOptionSelected(opt)) return true;
    }
    U.log('warn', `选项没点上：${String(opt.letter)} ${String(opt.text || '').slice(0, 16)}（控件可能特殊）`);
    return false;
  }

  async function applyAnswer(q, letters, rawText) {
    if (q.type === TYPE.BLANK || q.type === TYPE.ESSAY) {
      const value = rawText || letters.join('');
      if (!value) return { ok: false, reason: 'no-text-answer' };
      const target = q.inputs[0];
      if (!target) return { ok: false, reason: 'no-input' };
      U.setInputValue(target, value);
      // 多空：按换行/分号拆分填多个输入框
      if (q.inputs.length > 1) {
        const parts = String(value).split(/\n|；|;/).map((s) => s.trim()).filter(Boolean);
        q.inputs.forEach((inp, i) => {
          if (parts[i] != null) U.setInputValue(inp, parts[i]);
        });
      }
      return { ok: true };
    }

    if (!letters.length) return { ok: false, reason: 'no-option-match' };
    const picked = [];
    let clicked = 0;
    for (const L of letters) {
      const opt = q.options.find((o) => o.letter === L);
      if (!opt) continue;
      const ok = await clickOption(opt, q);
      if (ok) clicked++;
      picked.push(L);
      if (q.type === TYPE.MULTI) await U.sleep(20);
    }
    // 一个都没点上 → 明确失败（不要标成"已作答"，留给重试/人工）
    if (!clicked) return { ok: false, picked, reason: 'click-failed' };
    return { ok: true, picked };
  }

  /* --------------------------------- 单题作答 ------------------------------ */

  const ocrCache = new Map();

  /** 把 <img> 画成 PNG（SVG/跨域失败则退回原地址） */
  function rasterize(img) {
    try {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) return '';
      const c = document.createElement('canvas');
      c.width = Math.min(1600, w * 2);
      c.height = Math.min(1200, h * 2);
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/png');
    } catch (_) {
      return '';
    }
  }

  /** 单张图片 OCR（带缓存） */
  async function ocrOne(img) {
    if (!img) return '';
    const key = (img.currentSrc || img.src || '') + '|' + (img.naturalWidth || 0);
    if (ocrCache.has(key)) return ocrCache.get(key);
    const s = U.settingsNow();
    if (!s.ocr || !s.ocr.enabled || !s.ocr.url) {
      ocrCache.set(key, '');
      return '';
    }
    const dataUrl = rasterize(img);
    const payload = dataUrl ? { dataUrl, cfg: s.ocr } : { src: img.currentSrc || img.src, cfg: s.ocr };
    let text = '';
    try {
      const r = await chrome.runtime.sendMessage({ type: 'bg:ocr', payload });
      text = String((r && (r.text || r.compact)) || '').replace(/\s+/g, ' ').trim();
      if (text) U.log('info', '题目图片 OCR：' + text.slice(0, 50));
    } catch (e) {
      U.log('warn', '题目图片 OCR 失败：' + (e.message || e));
    }
    ocrCache.set(key, text);
    return text;
  }

  /** 题干/选项是图片时，用 OCR 补出文字（否则这类题永远"做不到"） */
  async function enrichByOCR(q) {
    if (!q || !q.imgs || !q.imgs.length) return;
    const parts = [];
    for (const img of q.imgs) {
      const t = await ocrOne(img);
      if (t) parts.push(t);
    }
    if (parts.length) {
      q.ocrText = parts.join(' ').replace(/\s+/g, ' ').trim();
      q.qtext = (q.qtext + ' ' + q.ocrText).replace(/\s+/g, ' ').trim();
    }
    // 选项本身是图片的，也补上文字
    for (const o of q.options) {
      const plain = String(o.text || '').replace(/^[A-Ha-h][.、．)）]?\s*/, '').trim();
      if (plain.length >= 2) continue;
      const img = o.el.querySelector('img');
      if (!img) continue;
      const t = await ocrOne(img);
      if (t) o.text = t;
    }
  }

  /** 先“拿答案”（可并行），不碰 DOM */
  async function resolveAnswer(q, opts = {}) {
    const s = U.settingsNow();
    if (q.imgs && q.imgs.length && opts.ocr !== false) await enrichByOCR(q);

    let candidates = await B.search(q.qtext, { minScore: s.minScore, online: opts.online !== false });
    if ((!candidates.length || candidates[0].score < (s.minScore || 0.8)) && q.ocrText && q.ocrText.length >= 4) {
      const byOcr = await B.search(q.ocrText, { minScore: s.minScore, online: opts.online !== false });
      if (byOcr.length && (!candidates.length || byOcr[0].score > candidates[0].score)) candidates = byOcr;
    }

    let best = candidates[0];
    const out = { candidates, best: null, conv: null, via: '', ai: null };

    if ((!best || best.score < (s.minScore || 0.8)) && s.ai && s.ai.enabled && opts.ai !== false && window.DSJ.ai) {
      U.log('info', `题库未命中，交给 AI：${q.qtext.slice(0, 30)}…`);
      const ar = await window.DSJ.ai.ask({ qtext: q.qtext, options: q.options.map((o) => o.text), type: q.type });
      if (ar && ar.ok) {
        out.ai = { provider: ar.provider, ms: ar.ms, confidence: ar.confidence, answer: ar.raw };
        best = { entry: { q: q.qtext, a: ar.raw, source: ar.source || 'ai:' + ar.provider }, score: Math.max(ar.confidence || 0, 0.85) };
        out.via = 'ai';
      } else {
        U.log('warn', `AI 也没答出来：${(ar && ar.error) || '未知错误'}`);
      }
    }

    if (!best) return out;
    if (out.via !== 'ai' && best.score < (s.minScore || 0.8)) return out;

    const conv = B.toLetters(best.entry.a, q.options.map((o) => o.text));
    if (q.type === TYPE.JUDGE && !conv.letters.length && conv.judge != null) {
      const target = q.options.find((o) => (conv.judge ? JUDGE_TRUE.includes(norm(o.text)) : JUDGE_FALSE.includes(norm(o.text))));
      if (target) conv.letters = [target.letter];
    }
    out.best = best;
    out.conv = conv;
    return out;
  }

  /** 再把答案落到页面上 */
  async function applyResolved(q, r, opts = {}) {
    const s = U.settingsNow();
    const mode = opts.mode || s.answerMode || 'auto';
    const result = {
      qtext: q.qtext,
      type: q.type,
      options: q.options.map((o) => o.letter + '.' + o.text),
      candidates: (r && r.candidates) || [],
      hit: null,
      applied: null,
      via: (r && r.via) || '',
      ai: (r && r.ai) || undefined
    };
    if (!r || !r.best || !r.conv) {
      U.log('warn', `未命中题库${s.ai && s.ai.enabled ? '（AI 未给出可用答案）' : ''}：${q.qtext.slice(0, 40)}…`);
      highlight(q, null);
      return result;
    }
    result.hit = { answer: r.best.entry.a, score: Number(r.best.score.toFixed(3)), source: r.best.entry.source || 'local', conv: r.conv };
    if (r.ai) result.hit.ai = r.ai;

    if (mode === 'suggest') {
      highlight(q, r.conv.letters);
      U.log('info', `建议答案 ${r.conv.letters.join('') || r.best.entry.a}：${q.qtext.slice(0, 30)}…`);
      return result;
    }

    const applied = await applyAnswer(q, r.conv.letters, r.best.entry.a);
    result.applied = applied;
    if (applied.ok) {
      q.root.dataset.dsjDone = '1';
      highlight(q, r.conv.letters);
      U.log('success', `已作答 ${r.conv.letters.join('') || ''}（${r.best.score.toFixed(2)}）：${q.qtext.slice(0, 30)}…`);
    } else {
      U.log('warn', `作答失败(${applied.reason})：${q.qtext.slice(0, 30)}…`);
    }
    return result;
  }

  async function answerOne(q, opts = {}) {
    const r = await resolveAnswer(q, opts);
    return applyResolved(q, r, opts);
  }

  /** 并发上限控制 */
  async function mapLimit(items, limit, fn) {
    const out = new Array(items.length);
    let idx = 0;
    const n = Math.max(1, Math.min(limit, items.length));
    const workers = new Array(n).fill(0).map(async () => {
      for (;;) {
        const i = idx++;
        if (i >= items.length) return;
        try {
          out[i] = await fn(items[i], i);
        } catch (e) {
          out[i] = null;
        }
      }
    });
    await Promise.all(workers);
    return out;
  }
  function highlight(q, letters) {
    try {
      if (!q.root) return;
      q.root.style.outline = letters && letters.length ? '2px solid #22c55e' : '2px dashed #f59e0b';
      q.root.style.outlineOffset = '2px';
      if (letters && letters.length) {
        for (const L of letters) {
          const opt = q.options.find((o) => o.letter === L);
          if (opt) opt.el.style.background = 'rgba(34,197,94,.18)';
        }
      }
    } catch (_) {}
  }

  /* ------------------------------- 整页自动答题 ----------------------------- */

  let running = false;
  let abortFlag = false;
  let submittedFlag = false;

  function selectedLetters(q) {
    return (q.options || []).filter((o) => isOptionSelected(o)).map((o) => o.letter);
  }

  function alreadyDone(q) {
    if (!q) return false;
    if (q.root && q.root.dataset.dsjDone === '1') return true;
    if (q.type === TYPE.MULTI) return false;
    if (q.type === TYPE.BLANK || q.type === TYPE.ESSAY) {
      return (q.inputs || []).some((el) => String(el.value || '').trim().length > 0);
    }
    return selectedLetters(q).length >= 1;
  }

  function markSkipped(q) {
    try {
      q.root.dataset.dsjDone = '1';
    } catch (_) {}
    highlight(q, selectedLetters(q));
  }

  function nextQuestionButton() {
    const el = PF._byText(['下一题'], document, 'a,button,li,span,div,em');
    if (!el || !U.visible(el)) return null;
    const t = U.text(el).replace(/\s+/g, '');
    if (t !== '下一题' && !/^下一题/.test(t)) return null;
    if (/下一节|下一章/.test(t)) return null;
    return el;
  }

  function isPagedOneByOne() {
    const next = nextQuestionButton();
    if (!next) return false;
    const prev = PF._byText(['上一题'], document, 'a,button,span,div');
    const blocks = Array.from(document.querySelectorAll('.TiMu, .questionLi, .question-item')).filter((el) => U.visible(el));
    return blocks.length <= 1 || !!prev;
  }

  async function autoAnswerWork(opts = {}) {
    if (running) return { skipped: true };
    running = true;
    abortFlag = false;
    const s = U.settingsNow();
    const mode = opts.mode || s.answerMode;
    const platform = U.detectPlatform();
    const results = [];
    submittedFlag = false;
    let verified = false;
    try {
      try {
        if (window.DSJ.cxfont && window.DSJ.cxfont.prepare) await window.DSJ.cxfont.prepare(document);
      } catch (_) {}
      U.log('info', `开始答题：${PF.cfg(platform).name}（${location.href.slice(0, 80)}）`);
      const ping = (hit, total) => {
        const payload = { hit, total, done: hit };
        try {
          if (U.IS_TOP) U.emit('work-progress', payload);
          else U.toTop('work-progress', payload);
        } catch (_) {}
      };
      const doneN = () => results.filter((x) => x && ((x.applied && x.applied.ok) || x.skipped)).length;
      ping(0, 0);
      await U.waitFor(() => extract(platform).length > 0, { timeout: 1800, interval: 80 });
      if (!extract(platform).length) return { results: [], hit: 0, total: 0, submitted: false, empty: true };

      const jumpNext = async () => {
        const btn = nextQuestionButton();
        if (!btn) return false;
        U.realClick(btn);
        U.log('info', '切下一题');
        await U.sleep(90);
        return true;
      };

      for (let round = 0; round < 16; round++) {
        if (abortFlag) throw new Error('user-abort');
        const listed = extract(platform);
        for (const q of listed) {
          if (alreadyDone(q)) {
            markSkipped(q);
            results.push({ qtext: q.qtext, type: q.type, skipped: true, applied: { ok: true }, via: 'already' });
            U.log('info', `已选过，跳过：${String(q.qtext || '').slice(0, 24)}…`);
          }
        }
        const qs = extract(platform);
        if (!qs.length) {
          if (await jumpNext()) continue;
          break;
        }
        ping(doneN(), doneN() + qs.length);

        const t0 = Date.now();
        const banked = await mapLimit(qs, 8, (q) => resolveAnswer(q, { mode, ai: false, online: false, ocr: false }));
        let jumped = false;
        const needAi = [];
        for (let i = 0; i < qs.length; i++) {
          if (abortFlag) throw new Error('user-abort');
          const q = qs[i];
          if (alreadyDone(q)) {
            markSkipped(q);
            results.push({ qtext: q.qtext, type: q.type, skipped: true, applied: { ok: true }, via: 'already' });
            continue;
          }
          const r = banked[i];
          if (r && r.best && r.conv) {
            try {
              q.root.scrollIntoView({ block: 'center', behavior: 'instant' });
            } catch (_) {}
            const out = await applyResolved(q, r, { mode });
            results.push(out);
            U.emit('answer', out);
            ping(doneN(), doneN() + qs.length - i);
            if (out.applied && out.applied.ok && isPagedOneByOne()) {
              jumped = await jumpNext();
              if (jumped) break;
            }
          } else needAi.push(q);
        }
        if (jumped) continue;

        for (const q of needAi) {
          if (abortFlag) throw new Error('user-abort');
          if (U.alive && !U.alive()) throw new Error('user-abort');
          if (alreadyDone(q)) {
            markSkipped(q);
            results.push({ qtext: q.qtext, type: q.type, skipped: true, applied: { ok: true }, via: 'already' });
            continue;
          }
          try {
            q.root.scrollIntoView({ block: 'center', behavior: 'instant' });
          } catch (_) {}
          const r = await resolveAnswer(q, { mode });
          const out = await applyResolved(q, r, { mode });
          results.push(out);
          U.emit('answer', out);
          ping(doneN(), doneN() + 1);
          if (out.applied && out.applied.ok && isPagedOneByOne()) {
            jumped = await jumpNext();
            if (jumped) break;
          }
        }
        U.log('info', `取答案完成：本屏 ${qs.length} 题 / ${Date.now() - t0}ms`);
        if (jumped) continue;

        const remain = extract(platform).filter((q) => !alreadyDone(q));
        if (!remain.length) {
          const nextPage = PF._byText(['下一页', '下一题'], document, 'a,button,li,span,div');
          if (nextPage && /下一页|下一题/.test(U.text(nextPage)) && !/下一节/.test(U.text(nextPage))) {
            U.realClick(nextPage);
            await U.sleep(90);
            continue;
          }
          break;
        }
        break;
      }

      const hitCount = results.filter((r) => r.hit || r.skipped || (r.applied && r.applied.ok)).length;
      U.log('info', `答题完成：${hitCount}/${results.length} 命中题库`);
      U.emit('answer-done', { total: results.length, hit: hitCount });

      const allHit = results.length > 0 && hitCount === results.length;
      if (s.autoSubmit && results.length && hitCount > 0 && (allHit || s.submitPartial)) {
        const ok = await submitWork();
        if (ok) {
          verified = await verifySubmitted(700);
          U.log(verified ? 'success' : 'warn', verified ? '提交成功（已校验）' : '已点提交，未读到成功提示也继续');
          U.emit('submitted', { ok: verified });
        } else {
          U.log('warn', '未找到提交按钮，请手动提交');
        }
      } else if (s.autoSubmit && hitCount > 0 && !allHit) {
        U.log('warn', '部分题目未命中，已保留不提交（设置里可开「部分作答也提交」）');
      }
      return { results, hit: hitCount, total: results.length, submitted: submittedFlag, verified };
    } catch (e) {
      U.log('error', '答题中断：' + (e.message || e));
      return { error: String(e.message || e), results };
    } finally {
      running = false;
    }
  }

  function stop() {
    abortFlag = true;
  }

  /** 点提交 + 处理二次确认；返回是否成功点到提交按钮 */
  async function submitWork() {
    const platform = U.detectPlatform();
    const c = PF.cfg(platform);
    let btn = null;
    for (const sel of c.submitBtn) {
      const list = PF._qa(sel).filter((el) => U.visible(el));
      if (list.length) {
        btn = list[list.length - 1];
        break;
      }
    }
    if (!btn) btn = PF._byText(['提交', '交卷', '保存并提交', '确定提交', '提交作业', '完成'], document, 'a,button,div,span,li');
    if (!btn) return false;

    U.log('info', `点击提交：${U.text(btn).slice(0, 12) || btn.className}`);
    U.realClick(btn);
    await U.sleep(80);

    // 二次确认弹窗（超星/智慧树都有）
    for (let i = 0; i < 3; i++) {
      const confirm = PF._byText(['确定', '确认提交', '确认', '继续提交', '提交', '好的'], document, 'a,button,div,span');
      if (confirm && /^(确定|确认|确认提交|提交|继续提交|好的)$/.test(U.text(confirm))) {
        U.realClick(confirm);
        await U.sleep(80);
      } else break;
    }
    submittedFlag = true;
    return true;
  }

  /** 提交后校验：读到“提交成功/已提交/答案解析/成绩”等字样才算成功 */
  async function verifySubmitted(timeout = 700) {
    const okText = /提交成功|已提交|交卷成功|保存成功|提交完成|答案解析|查看答案|本次成绩|得分[:：]/;
    const hit = await U.waitFor(() => {
      const t = document.body ? document.body.innerText : '';
      return okText.test(t) ? true : null;
    }, timeout, 100);
    return !!hit;
  }

  /* ------------------------------ 弹题（视频中） ---------------------------- */

  /** 视频弹题：在 iframe 内找到浮层题目，作答后点继续 */
  async function handleVideoQuiz() {
    const platform = U.detectPlatform();
    const c = PF.cfg(platform);
    let box = null;
    for (const sel of c.videoQuiz) {
      box = PF._q(sel);
      if (box && U.visible(box)) break;
      box = null;
    }
    if (!box) return false;

    const qs = extract(platform).filter((q) => box.contains(q.root) || box === q.root);
    if (!qs.length) {
      // 弹题里可能只有一个 radios 组，直接用结构兜底
      const inputs = Array.from(box.querySelectorAll('input[type=radio],input[type=checkbox]'));
      if (!inputs.length) return false;
    }
    U.log('info', '检测到视频弹题，自动作答…');
    for (const q of qs) await answerOne(q, {});
    await U.sleep(40);
    // 点提交/继续
    const submit =
      PF._firstVisible(c.videoQuizSubmit.map((s) => PF._q(s, box)).filter(Boolean)) ||
      PF._byText(['提交', '确定', '继续观看', '继续'], box, 'a,button,div,span');
    if (submit) U.realClick(submit);
    await U.sleep(80);
    const cont =
      PF._firstVisible(c.videoQuizNext.map((s) => PF._q(s, box)).filter(Boolean)) ||
      PF._byText(['继续观看', '继续播放', '继续'], document, 'a,button,div,span');
    if (cont) U.realClick(cont);
    return true;
  }

  window.DSJ.quiz = {
    TYPE,
    extract,
    answerOne,
    autoAnswerWork,
    stop,
    submitWork,
    verifySubmitted,
    handleVideoQuiz,
    isRunning: () => running,
    submitted: () => submittedFlag
  };
})();


























