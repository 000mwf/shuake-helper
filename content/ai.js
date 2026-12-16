/**
 * ai.js —— AI 兜底答题（多通道 + 自动降级）
 *
 * 通道：
 *   kind=web  —— 网页版大模型（chat.deepseek.com / doubao.com / kimi…），复用浏览器已登录会话，免 key
 *   kind=api  —— OpenAI 兼容接口（DeepSeek / 火山方舟豆包 / 智谱 GLM-4-Flash / 硅基流动 / Ollama / Pollinations）
 *
 * 关键行为：
 *   1) 首选通道失败（网页版未登录、超时、页面改版）→ 自动降级到 fallback 通道，不会让答题卡死
 *   2) 已判定“网页版不可用”的通道，本次会话内直接跳过，避免每题都等十几秒
 *   3) 答出的结果写回本地题库（source=ai:xxx），第二次零延迟
 */
(() => {
  const U = window.DSJ.util;
  if (!U) return;

  const PRESETS = {
    'web-deepseek': { kind: 'web', name: '网页版 DeepSeek（免 key）', webUrl: 'https://chat.deepseek.com/' },
    'web-doubao': { kind: 'web', name: '网页版 豆包（免 key）', webUrl: 'https://www.doubao.com/chat/' },
    'web-kimi': { kind: 'web', name: '网页版 Kimi（免 key）', webUrl: 'https://kimi.moonshot.cn/' },
    'web-yiyan': { kind: 'web', name: '网页版 文心一言（免 key）', webUrl: 'https://yiyan.baidu.com/' },
    'web-custom': { kind: 'web', name: '自定义网页版', webUrl: '' },
    pollinations: {
      kind: 'api',
      name: 'Pollinations 免费通道（免 key、免登录）',
      baseUrl: 'https://text.pollinations.ai/openai',
      model: 'openai'
    },
    'deepseek-api': {
      kind: 'api',
      name: 'DeepSeek API（需 key）',
      baseUrl: 'https://api.deepseek.com/v1/chat/completions',
      model: 'deepseek-chat'
    },
    ark: {
      kind: 'api',
      name: '豆包 · 火山方舟 API（需 key）',
      baseUrl: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
      model: ''
    },
    zhipu: {
      kind: 'api',
      name: '智谱 GLM-4-Flash（免费额度）',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
      model: 'glm-4-flash'
    },
    siliconflow: {
      kind: 'api',
      name: '硅基流动 SiliconFlow（送额度）',
      baseUrl: 'https://api.siliconflow.cn/v1/chat/completions',
      model: 'Qwen/Qwen2.5-7B-Instruct'
    },
    ollama: {
      kind: 'api',
      name: '本地 Ollama（全免费）',
      baseUrl: 'http://127.0.0.1:11434/v1/chat/completions',
      model: 'qwen2.5:7b'
    },
    'api-custom': { kind: 'api', name: '自定义 OpenAI 兼容接口', baseUrl: '', model: '' }
  };

  const TYPE_HINT = {
    single: '单选题（只有一个正确选项）',
    multi: '多选题（可能有多个正确选项）',
    judge: '判断题（正确或错误）',
    blank: '填空题（直接给答案文本，多空用 | 分隔）',
    essay: '简答题（给简洁的标准答案文本）',
    unknown: '选择题'
  };

  function preset(id) {
    return PRESETS[id] || PRESETS['web-doubao'];
  }

  function buildPrompt({ qtext, options, type, extra }) {
    const opts = (options || []).filter(Boolean);
    const lines = [];
    lines.push('你是一个高校网课答题助手。请直接给出最可能的正确答案，不要解释解题过程。');
    lines.push('');
    lines.push('题型：' + (TYPE_HINT[type] || TYPE_HINT.unknown));
    lines.push('题干：' + String(qtext || '').slice(0, 1200));
    if (opts.length) {
      lines.push('选项：');
      opts.forEach((t, i) => lines.push(String.fromCharCode(65 + i) + '. ' + String(t).slice(0, 300)));
    }
    if (extra) lines.push('补充：' + extra);
    lines.push('');
    lines.push('只输出一行 JSON，不要代码块、不要多余文字：');
    if (type === 'judge') lines.push('{"answer":"√ 或 ×","confidence":0.0-1.0}');
    else if (type === 'blank' || type === 'essay') lines.push('{"answer":"答案文本","confidence":0.0-1.0}');
    else lines.push('{"answer":"正确选项字母，如 B 或 ABD","confidence":0.0-1.0}');
    return lines.join('\n');
  }

  function buildMessages(q) {
    return [
      { role: 'system', content: '你是答题机器，只输出 JSON，不输出解释。' },
      { role: 'user', content: buildPrompt(q) }
    ];
  }

  /* -------------------------------- 解析 --------------------------------- */

  const JUDGE_TRUE = ['√', '对', '正确', '是', 'T', 'TRUE', 'Y'];
  const JUDGE_FALSE = ['×', '错', '错误', '否', 'F', 'FALSE', 'N', 'X'];

  function parseAnswer(text, optionCount) {
    if (!text) return null;
    const s = String(text).trim();
    let answer = '';
    let confidence = 0;

    const jsonMatch = s.match(/\{[\s\S]*?\}/);
    if (jsonMatch) {
      try {
        const j = JSON.parse(jsonMatch[0]);
        if (j && j.answer != null) {
          answer = String(j.answer).trim();
          confidence = Number(j.confidence) || 0;
        }
      } catch (_) {}
    }

    if (!answer) {
      const m =
        s.match(/(?:正确答案|答案是|答案|answer)\s*[:：]?\s*([A-H]{1,8})\b/i) ||
        s.match(/(?:正确答案|答案是|答案)\s*[:：]?\s*([√×对错]{1,2})/) ||
        s.match(/(?:正确答案|答案是|答案)\s*[:：]?\s*([^\n]{1,120})/);
      if (m) answer = m[1].trim();
    }

    if (!answer && /^[A-H]{1,8}$/i.test(s)) answer = s.toUpperCase();
    if (!answer) return null;
    // 明显是提示词模板/占位符 → 不算答案
    if (/正确选项字母|答案文本|confidence|0\.0-1\.0|如 B 或 ABD|\{|\}/.test(answer)) return null;
    if (answer.length > 300) return null;

    const up = answer.toUpperCase();
    let letters = [];
    let judge = null;

    if (/^[A-H]{1,8}$/.test(up) && optionCount >= 2 && up.length <= optionCount) {
      letters = up.split('');
    } else if (JUDGE_TRUE.includes(up)) {
      // 判断题交给 quiz 按选项文字映射，避免“错误/正确”顺序颠倒时点错
      judge = true;
      letters = [];
    } else if (JUDGE_FALSE.includes(up)) {
      judge = false;
      letters = [];
    }

    const raw = judge === true ? '√' : judge === false ? '×' : letters.length ? letters.join('') : answer;
    if (!letters.length && !raw) return null;
    return { letters, judge, raw, confidence: confidence || (letters.length ? 0.85 : 0.7), text: s.slice(0, 500) };
  }

  /* ------------------------------- 通道管理 ------------------------------- */

  const blocked = new Set(); // 本次会话内判定不可用的通道
  const BLOCK_KEY = 'dsj_ai_blocked';
  const BLOCK_TTL = 10 * 60 * 1000;

  async function loadBlocked() {
    try {
      const raw = (await U.store.get([BLOCK_KEY]))[BLOCK_KEY] || {};
      const now = Date.now();
      Object.keys(raw).forEach((k) => {
        if (now - raw[k] < BLOCK_TTL) blocked.add(k);
        else delete raw[k];
      });
    } catch (_) {}
    return blocked;
  }

  async function markBlocked(id) {
    blocked.add(id);
    try {
      const raw = (await U.store.get([BLOCK_KEY]))[BLOCK_KEY] || {};
      raw[id] = Date.now();
      await U.store.set({ [BLOCK_KEY]: raw });
    } catch (_) {}
  }

  function baseConfig(override) {
    const s = U.settingsNow();
    return Object.assign({}, U.DEFAULT_SETTINGS.ai, s.ai || {}, override || {});
  }

  function cfgFor(base, providerId) {
    const p = preset(providerId);
    const cfg = Object.assign({}, base, { provider: providerId });
    cfg.kind = p.kind;
    cfg.presetName = p.name;
    cfg.webUrl = base.provider === providerId && base.webUrl ? base.webUrl : p.webUrl || base.webUrl || '';
    if (base.provider === providerId) {
      cfg.baseUrl = base.baseUrl || p.baseUrl || '';
      cfg.model = base.model || p.model || '';
    } else {
      // 兜底通道一律用预设默认值，避免把主通道的 key/地址错用过去
      cfg.baseUrl = p.baseUrl || '';
      cfg.model = p.model || '';
      cfg.apiKey = p.kind === 'web' ? '' : base.apiKey || '';
    }
    return cfg;
  }

  function chain(cfg) {
    const list = [cfgFor(cfg, cfg.provider || 'web-doubao')];
    const fb = Array.isArray(cfg.fallback) ? cfg.fallback : [];
    for (const id of fb) {
      if (!id || id === cfg.provider) continue;
      list.push(cfgFor(cfg, id));
    }
    return list;
  }

  /* -------------------------------- 调用 --------------------------------- */

  let webChain = Promise.resolve(); // 网页版共用同一个标签页，必须串行
  const stats = { calls: 0, ok: 0, fail: 0, fallback: 0, lastMs: 0, lastError: '', lastProvider: '', lastUsed: '' };

  async function callOnce(c, q) {
    if (c.kind === 'web') {
      if (!c.webUrl) throw new Error('未配置网页版地址');
      // 网页版串行排队（同一个标签页不能并发操作）
      const prev = webChain;
      let release;
      webChain = new Promise((r) => (release = r));
      await prev;
      const r = await chrome.runtime.sendMessage({
        type: 'bg:webChat',
        payload: { url: c.webUrl, prompt: buildPrompt(q), timeoutMs: Math.max(Number(c.timeoutMs) || 45000, 40000) }
      });
      try {
        if (!r || !r.ok) throw new Error((r && r.error) || '网页版无响应');
        return r.text || '';
      } finally {
        release();
      }
    }
    if (!c.baseUrl) throw new Error('未配置接口地址');
    const r = await chrome.runtime.sendMessage({
      type: 'bg:aiChat',
      payload: {
        baseUrl: c.baseUrl,
        apiKey: c.apiKey || '',
        model: c.model || '',
        messages: buildMessages(q),
        timeoutMs: c.timeoutMs || 45000,
        temperature: c.temperature == null ? 0.2 : c.temperature
      }
    });
    if (!r || !r.ok) throw new Error((r && r.error) || '接口无响应');
    return r.text || '';
  }

  async function ask(q, opts = {}) {
    const base = baseConfig(opts.cfg);
    if (!base.enabled && !opts.force) return { ok: false, error: 'AI 兜底未启用' };

    const run = (async () => {
      const t0 = Date.now();
      stats.calls++;
      await loadBlocked();
      const list = chain(base);
      let lastErr = '';
      let usedFallback = false;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (blocked.has(c.provider) && !opts.force) {
          lastErr = `通道 ${c.provider} 本次会话已判定不可用`;
          continue;
        }
        if (i > 0) usedFallback = true;
        stats.lastProvider = c.provider;
        try {
          let text;
          try {
            text = await callOnce(c, q);
          } catch (e0) {
            // 免费通道限速：按提示等待后重试一次
            const m = String((e0 && e0.message) || '').match(/Retry after (\d+)\s*s/i);
            if (m && Number(m[1]) <= 3) {
              const wait = Number(m[1]) * 1000 + 200;
              U.log('warn', `免费通道限速，等待 ${Math.round(wait / 1000)}s 后重试`);
              await U.sleep(wait);
              text = await callOnce(c, q);
            } else {
              throw e0;
            }
          }
          const parsed = parseAnswer(text, (q.options || []).length);
          if (!parsed) throw new Error('AI 回复无法解析：' + String(text).slice(0, 80));

          if (usedFallback) {
            stats.fallback++;
            U.log('warn', `首选通道不可用，已自动降级到「${c.presetName}」`);
          }
          if (parsed.confidence < (base.minConfidence || 0.5)) {
            U.log('warn', `AI 置信度偏低（${parsed.confidence}），只做提示`);
          }
          stats.lastMs = Date.now() - t0;
          stats.lastUsed = c.provider;
          stats.ok++;

          if (base.cacheToBank !== false) {
            try {
              await window.DSJ.bank.add({ q: q.qtext, a: parsed.raw, type: q.type || '', source: 'ai:' + c.provider });
              U.log('info', `AI 答案已入库（${parsed.raw}，${c.presetName}），下次直接命中`);
            } catch (_) {}
          }
          return Object.assign(
            { ok: true, provider: c.provider, presetName: c.presetName, ms: stats.lastMs, source: 'ai:' + c.provider, fallback: usedFallback },
            parsed
          );
        } catch (e) {
          lastErr = String((e && e.message) || e);
          if (c.kind === 'web' && /登录|未找到输入框|超时|无响应|注入失败/.test(lastErr)) {
            await markBlocked(c.provider); // 10 分钟内不再重复等待
          }
          U.log('warn', `通道「${c.presetName}」失败：${lastErr}`);
        }
      }
      stats.fail++;
      stats.lastError = lastErr;
      return { ok: false, error: lastErr || '所有通道均不可用' };
    })();
    return run;
  }

  /** 连通性测试：强制重试所有通道，去掉"已判定不可用"的缓存 */
  async function test(override) {
    blocked.clear();
    try {
      await U.store.set({ [BLOCK_KEY]: {} });
    } catch (_) {}
    const r = await ask(
      {
        qtext: '下列哪个是 HTTP 状态码 200 的含义？',
        options: ['服务器内部错误', '请求成功', '未授权', '资源未找到'],
        type: 'single'
      },
      { cfg: override, force: true }
    );
    return r;
  }

  function providers() {
    return Object.entries(PRESETS).map(([id, p]) => ({
      id,
      kind: p.kind,
      name: p.name,
      baseUrl: p.baseUrl || '',
      webUrl: p.webUrl || '',
      model: p.model || ''
    }));
  }

  function chainStatus() {
    const base = baseConfig();
    return chain(base)
      .map((c) => ({ provider: c.provider, name: c.presetName, kind: c.kind, blocked: blocked.has(c.provider) }))
      .map((x) => (x.blocked ? x.name + '（不可用）' : x.name));
  }

  window.DSJ.ai = {
    ask,
    test,
    providers,
    preset,
    parseAnswer,
    buildPrompt,
    chainStatus,
    resetBlocked: () => {
      blocked.clear();
      U.store.set({ [BLOCK_KEY]: {} }).catch(() => {});
    },
    stats: () => Object.assign({}, stats)
  };
})();





