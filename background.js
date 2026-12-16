/**
 * background.js —— MV3 Service Worker
 * 职责：截图、跨域请求代理、标签页控制、快捷键、右键菜单、消息中继。
 */

const DEFAULTS = {
  dsj_provider: null
};

/* ---------------------------------- 工具 ---------------------------------- */

function uid() {
  return Math.random().toString(16).slice(2) + Date.now().toString(16);
}

async function badge(text, color = '#2b6cff') {
  try {
    await chrome.action.setBadgeBackgroundColor({ color });
    await chrome.action.setBadgeText({ text: text || '' });
  } catch (_) {}
}

async function activeTab() {
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return t || null;
}

/** 给指定/当前标签页的所有 frame 发消息（容忍失败） */
async function sendToTab(tabId, msg) {
  try {
    return await chrome.tabs.sendMessage(tabId, msg);
  } catch (_) {
    return null;
  }
}

async function sendToActive(msg) {
  const t = await activeTab();
  if (!t || !t.id) return null;
  return sendToTab(t.id, msg);
}

/* -------------------------------- 截图搜题 -------------------------------- */

async function captureTab(quality = 92) {
  const t = await activeTab();
  if (!t) throw new Error('没有活动标签页');
  const dataUrl = await chrome.tabs.captureVisibleTab(t.windowId, { format: 'png', quality });
  return { dataUrl, tab: { id: t.id, url: t.url, title: t.title } };
}

/* ------------------------------ 跨域请求代理 ------------------------------ */

/**
 * 页面上下文受 CORS 限制，题库 / OCR 接口统一由 SW 拉取。
 * opts: { url, method, headers, body, timeout, type }
 */
async function proxyFetch(opts = {}) {
  const { url, method = 'GET', headers = {}, body = null, timeout = 15000, type = 'text' } = opts;
  if (!url) throw new Error('缺少 url');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      signal: ctl.signal,
      credentials: 'include',
      redirect: 'follow'
    });
    const text = await res.text();
    let data = text;
    if (type === 'json') {
      try {
        data = JSON.parse(text);
      } catch (_) {
        data = null;
      }
    }
    return { ok: res.ok, status: res.status, data, text };
  } finally {
    clearTimeout(timer);
  }
}

/** 极简 OCR：把图片发给用户配置的 OCR 端点（本地服务 / 百度 / 腾讯均可） */
async function runOCR({ dataUrl, src, cfg }) {
  if (!cfg || !cfg.url) throw new Error('未配置 OCR 端点');
  let base64 = '';
  if (src) {
    // 允许直接给图片地址（题目图片常常是 http）
    const resp = await fetch(src, { credentials: 'include' });
    const buf = await resp.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    base64 = btoa(bin);
  } else {
    base64 = String(dataUrl || '').split(',')[1] || '';
  }
  const headers = Object.assign({ 'Content-Type': 'application/json' }, cfg.headers || {});
  let url = cfg.url;
  let body;
  if (cfg.template === 'baidu') {
    // 百度通用文字识别
    url = `${cfg.url}?access_token=${encodeURIComponent(cfg.token || '')}`;
    body = { image: base64 };
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  } else {
    body = cfg.bodyTemplate ? JSON.parse(JSON.stringify(cfg.bodyTemplate)) : { image: base64 };
  }
  const res = await fetch(url, {
    method: cfg.method || 'POST',
    headers,
    body: headers['Content-Type'] === 'application/x-www-form-urlencoded'
      ? `image=${encodeURIComponent(base64)}`
      : JSON.stringify(body)
  });
  const json = await res.json().catch(() => null);
  if (!json) throw new Error('OCR 返回非 JSON');
  const text = pickByPath(json, cfg.resultPath || 'words_result');
  if (json && json.ok === false) throw new Error(json.error || 'OCR 服务报错');
  const words = Array.isArray(text) ? text.map((x) => x.words || x.text || '').join('\n') : String(text || '');
  return {
    words,
    compact: String((json && json.compact) || ''),
    candidates: Array.isArray(json && json.candidates) ? json.candidates : []
  };
}

function pickByPath(obj, path) {
  if (!obj || !path) return obj;
  return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
}

/* ------------------------------ AI 接口代理 ------------------------------ */

async function aiChat({ baseUrl, apiKey, model, messages, timeoutMs = 45000, temperature = 0.2, maxTokens = 512 }) {
  if (!baseUrl) throw new Error('缺少模型接口地址');
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = 'Bearer ' + apiKey;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: model || undefined,
        messages,
        temperature,
        max_tokens: maxTokens,
        stream: false
      }),
      signal: ctl.signal
    });
    const raw = await res.text();
    let j = null;
    try {
      j = JSON.parse(raw);
    } catch (_) {}
    if (!res.ok) {
      const err = (j && j.error) || {};
      const msg = err.message || (j && j.message) || raw.slice(0, 160);
      const retry = err.retryAfter || err.retry_after || (typeof msg === 'string' && (msg.match(/Retry after (\d+)\s*s/i) || [])[1]);
      const hint = retry ? ` Retry after ${retry}s.` : '';
      throw new Error(`HTTP ${res.status}${msg ? '：' + msg : ''}${hint}`);
    }
    const text =
      (j && j.choices && j.choices[0] && ((j.choices[0].message && j.choices[0].message.content) || j.choices[0].text)) ||
      (j && j.output && j.output.text) ||
      '';
    if (!text) throw new Error('接口返回为空：' + raw.slice(0, 120));
    return text;
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------- 网页版大模型标签页调度 ------------------------- */

const CHAT_TAB_KEY = 'dsj_chat_tab';

function sameOrigin(a, b) {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch (_) {
    return false;
  }
}

function waitTabComplete(tabId, timeout = 30000) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const check = async () => {
      try {
        const t = await chrome.tabs.get(tabId);
        if (t.status === 'complete') return resolve(t);
      } catch (_) {
        return resolve(null);
      }
      if (Date.now() - t0 > timeout) return resolve(null);
      setTimeout(check, 500);
    };
    check();
  });
}

async function ensureChatTab(url, activate) {
  const rec = ((await chrome.storage.local.get([CHAT_TAB_KEY])) || {})[CHAT_TAB_KEY];
  let tab = null;
  if (rec && rec.id) {
    try {
      tab = await chrome.tabs.get(rec.id);
    } catch (_) {}
  }
  if (tab && !sameOrigin(tab.url || '', url)) {
    await chrome.tabs.update(tab.id, { url });
    await waitTabComplete(tab.id);
    await new Promise((r) => setTimeout(r, 400));
    return chrome.tabs.get(tab.id);
  }
  if (!tab) {
    tab = await chrome.tabs.create({ url, active: !!activate });
    await chrome.storage.local.set({ [CHAT_TAB_KEY]: { id: tab.id, url, at: Date.now() } });
    await waitTabComplete(tab.id);
    await new Promise((r) => setTimeout(r, 400));
  } else if (activate) {
    await chrome.tabs.update(tab.id, { active: true });
  }
  return tab;
}

let chatStatus = { stage: 'idle', at: 0, tabId: null };

function setChatStage(stage, extra) {
  chatStatus = Object.assign({ stage, at: Date.now() }, extra || {});
}

async function webChat({ url, prompt, timeoutMs = 45000 }) {
  if (!url) throw new Error('缺少网页版地址');
  setChatStage('打开对话页', { url });
  const tab = await ensureChatTab(url, false);
  if (!tab || !tab.id) throw new Error('无法打开网页版对话页');
  setChatStage('页面已就绪', { tabId: tab.id });

  const payload = { type: 'webchat:run', prompt, timeoutMs };
  const call = async () => {
    try {
      return await chrome.tabs.sendMessage(tab.id, payload);
    } catch (_) {
      // 页面在扩展安装前就开着：补注入后再试
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/util.js', 'content/webchat.js'] });
      return await chrome.tabs.sendMessage(tab.id, payload);
    }
  };

  // 硬超时：内容脚本自己的预算 + 8 秒缓冲，绝不让面板一直转
  const hard = new Promise((resolve) =>
    setTimeout(() => resolve({ ok: false, error: `网页版超时（${Math.round(timeoutMs / 1000)}s）`, trace: [] }), timeoutMs + 8000)
  );
  let r;
  try {
    r = await Promise.race([call(), hard]);
  } catch (e2) {
    setChatStage('失败', { error: String((e2 && e2.message) || e2) });
    throw new Error('网页版脚本注入失败：' + ((e2 && e2.message) || e2));
  }
  if (!r) r = { ok: false, error: '网页版无响应' };
  if (!r.ok) {
    setChatStage('失败', { error: r.error, trace: r.trace || [] });
    const tail = (r.trace || []).slice(-3).map((x) => x.msg).join(' → ');
    const err = new Error((r.error || '网页版作答失败') + (tail ? '（步骤：' + tail + '）' : ''));
    err.trace = r.trace || [];
    throw err;
  }
  setChatStage('完成', { trace: r.trace || [] });
  const out = r.text || '';
  return out;
}

async function webchatDiag(url) {
  const tab = await ensureChatTab(url, true);
  if (!tab || !tab.id) throw new Error('无法打开网页版对话页');
  chatStatus = Object.assign({}, chatStatus, { tabId: tab.id, url });
  const run = async () => {
    try {
      return await chrome.tabs.sendMessage(tab.id, { type: 'webchat:diag' });
    } catch (_) {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/util.js', 'content/webchat.js'] });
      return await chrome.tabs.sendMessage(tab.id, { type: 'webchat:diag' });
    }
  };
  const result = await Promise.race([
    run(),
    new Promise((r) => setTimeout(() => r({ ok: false, error: '诊断超时' }), 20000))
  ]);
  return Object.assign({ tabId: tab.id, url }, result || {});
}
/* --------------------------------- 消息路由 -------------------------------- */

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      switch (msg && msg.type) {
        case 'bg:capture': {
          sendResponse({ ok: true, ...(await captureTab()) });
          break;
        }
        case 'bg:directFetch': {
      // 学时直通：带 cookie 代理请求（重放进度上报用）
      (async () => {
        try {
          const p = msg.payload || {};
          const opt = { method: p.method || 'GET', credentials: 'include', headers: {} };
          if (p.contentType) opt.headers['Content-Type'] = p.contentType;
          if (p.body != null && !/get|head/i.test(opt.method)) opt.body = p.body;
          const r = await fetch(p.url, opt);
          const text = await r.text();
          sendResponse({ ok: r.ok, status: r.status, text });
        } catch (e) {
          sendResponse({ ok: false, status: 0, text: '', error: String((e && e.message) || e) });
        }
      })();
      return true;
    }    case 'bg:fetch': {
          const r = await proxyFetch(msg.payload || {});
          sendResponse({ ok: true, ...r });
          break;
        }
        case 'bg:ocr': {
          const out = await runOCR(msg.payload || {});
          sendResponse({ ok: true, text: out.words, compact: out.compact, candidates: out.candidates });
          break;
        }
        case 'bg:activeTab': {
          const t = await activeTab();
          sendResponse({ ok: true, tab: t ? { id: t.id, url: t.url, title: t.title } : null });
          break;
        }
        case 'bg:badge': {
          await badge(msg.payload && msg.payload.text, msg.payload && msg.payload.color);
          sendResponse({ ok: true });
          break;
        }
        case 'bg:openOptions': {
          if (msg.payload && msg.payload.hash) {
            await chrome.tabs.create({ url: chrome.runtime.getURL('options.html#' + msg.payload.hash) });
          } else {
            chrome.runtime.openOptionsPage();
          }
          sendResponse({ ok: true });
          break;
        }
        case 'bg:newTab': {
          const t = await chrome.tabs.create({ url: msg.payload.url, active: msg.payload.active !== false });
          sendResponse({ ok: true, tabId: t.id });
          break;
        }
        case 'bg:closeTab': {
          const id = msg.payload && msg.payload.tabId;
          if (id) await chrome.tabs.remove(id);
          sendResponse({ ok: true });
          break;
        }
        case 'bg:inject': {
          // 用于手动在已打开页面补注入（页面在插件安装前就打开了的情况）
          const tabId = msg.payload.tabId;
          await chrome.scripting.executeScript({
            target: { tabId, allFrames: true },
            files: [
              'content/util.js',
              'content/cxfont.js',
              'content/platforms.js',
              'content/bank.js',
              'content/ai.js',
              'content/quiz.js',
              'content/player.js',
              'content/captcha.js',
              'content/core.js',
              'content/webchat.js',
              'content/ui.js',
              'content/probe.js'
            ]
          });
          sendResponse({ ok: true });
          break;
        }
        case 'bg:openQuiz': {
          // 后台静默打开章节测验页，并记录 opener，答完后自动关闭
          const opener = sender && sender.tab ? sender.tab.id : null;
          const url = msg.payload && msg.payload.url;
          if (!url) {
            sendResponse({ ok: false, error: 'no url' });
            break;
          }
          const tab = await chrome.tabs.create({ url, active: false });
          await chrome.storage.local.set({ dsj_quiz: { opener, tabId: tab.id, at: Date.now() } });
          sendResponse({ ok: true, tabId: tab.id });
          break;
        }
        case 'bg:quizDone': {
          const rec = (await chrome.storage.local.get(['dsj_quiz'])).dsj_quiz || {};
          const selfId = sender && sender.tab ? sender.tab.id : null;
          if (rec.opener) {
            try {
              await chrome.tabs.sendMessage(rec.opener, { type: 'dsj:cmd', cmd: 'quiz-done' });
            } catch (_) {}
          }
          // 关闭自己（若为后台打开的答题页）
          if (selfId && rec.tabId === selfId) {
            setTimeout(() => chrome.tabs.remove(selfId).catch(() => {}), 1500);
          }
          await chrome.storage.local.remove('dsj_quiz');
          sendResponse({ ok: true });
          break;
        }
        case 'bg:closeSelf': {
          const id = sender && sender.tab ? sender.tab.id : null;
          if (id) setTimeout(() => chrome.tabs.remove(id).catch(() => {}), 500);
          sendResponse({ ok: true });
          break;
        }
        case 'bg:download': {
          const { filename, content } = msg.payload || {};
          if (!filename || content == null) {
            sendResponse({ ok: false, error: 'no payload' });
            break;
          }
          const bytes = new TextEncoder().encode(String(content));
          let bin = '';
          for (const b of bytes) bin += String.fromCharCode(b);
          const url = 'data:application/json;charset=utf-8;base64,' + btoa(bin);
          const id = await chrome.downloads.download({ url, filename, saveAs: false });
          sendResponse({ ok: true, id });
          break;
        }
        case 'bg:aiChat': {
          const text = await aiChat(msg.payload || {});
          sendResponse({ ok: true, text });
          break;
        }
        case 'bg:webChat': {
          const text = await webChat(msg.payload || {});
          sendResponse({ ok: true, text, trace: chatStatus.trace || [] });
          break;
        }
        case 'bg:webchatDiag': {
          const d = await webchatDiag((msg.payload && msg.payload.url) || 'https://www.doubao.com/chat/');
          sendResponse(d);
          break;
        }
        case 'bg:prepareAiChat': {
          const url = (msg.payload && msg.payload.url) || 'https://www.doubao.com/chat/';
          const d = await webchatDiag(url);
          const diag = d && d.diag;
          sendResponse({
            ok: true,
            url,
            tabId: (d && d.tabId) || null,
            loginNeeded: !(diag && diag.hasInput && !diag.loginWords),
            hasInput: !!(diag && diag.hasInput),
            loginWords: !!(diag && diag.loginWords)
          });
          break;
        }
        case 'bg:webchatStatus': {
          sendResponse({ ok: true, status: chatStatus });
          break;
        }
        case 'webchat:trace': {
          // 内容脚本上报的单步进度
          chatStatus = Object.assign({}, chatStatus, { stage: msg.step, at: Date.now() });
          sendResponse({ ok: true });
          break;
        }
        case 'bg:openWebChat': {
          const tab = await ensureChatTab((msg.payload && msg.payload.url) || 'https://www.doubao.com/chat/', true);
          sendResponse({ ok: true, tabId: tab && tab.id });
          break;
        }
        case 'bg:resetChatTab': {
          await chrome.storage.local.remove(CHAT_TAB_KEY);
          sendResponse({ ok: true });
          break;
        }
        case 'bg:reloadExt': {
          chrome.runtime.reload();
          sendResponse({ ok: true });
          break;
        }
        default:
          sendResponse({ ok: false, error: 'unknown message: ' + (msg && msg.type) });
      }
    } catch (e) {
      sendResponse({ ok: false, error: String((e && e.message) || e) });
    }
  })();
  return true; // 异步
});

/* --------------------------------- 快捷键 --------------------------------- */

chrome.commands.onCommand.addListener(async (cmd) => {
  if (cmd === 'toggle-panel') await sendToActive({ type: 'dsj:cmd', cmd: 'toggle-panel' });
  if (cmd === 'screenshot-search') await sendToActive({ type: 'dsj:cmd', cmd: 'screenshot' });
  if (cmd === 'start-brush') await sendToActive({ type: 'dsj:cmd', cmd: 'toggle-brush' });
});

/* -------------------------------- 右键菜单 -------------------------------- */

chrome.runtime.onInstalled.addListener(async () => {
  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'dsj-search-selection',
        title: '刷课助手：搜这道题',
        contexts: ['selection']
      });
      chrome.contextMenus.create({
        id: 'dsj-toggle-panel',
        title: '刷课助手：显示面板',
        contexts: ['page']
      });
    });
  } catch (_) {}
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'dsj-search-selection') {
    const text = String(info.selectionText || '').trim();
    if (!text || !tab || !tab.id) return;
    await sendToTab(tab.id, { type: 'dsj:cmd', cmd: 'search-text', text });
  }
  if (info.menuItemId === 'dsj-toggle-panel') {
    if (tab && tab.id) await sendToTab(tab.id, { type: 'dsj:cmd', cmd: 'toggle-panel' });
  }
});

chrome.runtime.onStartup.addListener(() => badge(''));

/* 面板被点 action 图标时，转发给页面 */
chrome.action.onClicked.addListener(async (tab) => {
  if (tab && tab.id) await sendToTab(tab.id, { type: 'dsj:cmd', cmd: 'toggle-panel' });
});








