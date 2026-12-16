/* options.js —— 完整设置页（不依赖 content script） */
const DEFAULTS = {
  enabled: false,
  autoMode: true,
  submitPartial: false,
  speed: 2,
  mute: true,
  autoPlay: true,
  autoNext: true,
  autoQuiz: true,
  autoAnswer: true,
  autoSubmit: true,
  answerMode: 'auto',
  skipVideo: false,
  minScore: 0.8,
  quizDelay: 400,
  nextDelay: 300,
  popupGuard: true,
  patchPage: true,
  showBall: true,
  solveWork: true,
  bankEnabled: true,
  bankProviders: [],
  ocr: { enabled: false, url: '', token: '', template: 'generic', resultPath: 'words_result', auto: true },
  ai: {
    enabled: true, provider: 'web-doubao', fallback: ['web-deepseek', 'pollinations'], apiKey: '', baseUrl: '', model: '', webUrl: '',
    timeoutMs: 45000, temperature: 0.2, minConfidence: 0.5, cacheToBank: true
  }
};

const AI_PRESETS = {
  'web-deepseek': { kind: 'web', name: '🌐 网页版 DeepSeek（免 key）', webUrl: 'https://chat.deepseek.com/' },
  'web-doubao': { kind: 'web', name: '🌐 网页版 豆包（免 key）', webUrl: 'https://www.doubao.com/chat/' },
  'web-kimi': { kind: 'web', name: '🌐 网页版 Kimi（免 key）', webUrl: 'https://kimi.moonshot.cn/' },
  'web-yiyan': { kind: 'web', name: '🌐 网页版 文心一言（免 key）', webUrl: 'https://yiyan.baidu.com/' },
  'web-custom': { kind: 'web', name: '🌐 自定义网页版', webUrl: '' },
  pollinations: { kind: 'api', name: '🆓 Pollinations（免 key 免登录）', baseUrl: 'https://text.pollinations.ai/openai', model: 'openai' },
  'deepseek-api': { kind: 'api', name: '🔑 DeepSeek API', baseUrl: 'https://api.deepseek.com/v1/chat/completions', model: 'deepseek-chat' },
  ark: { kind: 'api', name: '🔑 豆包·火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions', model: '' },
  zhipu: { kind: 'api', name: '🔑 智谱 GLM-4-Flash（免费额度）', baseUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions', model: 'glm-4-flash' },
  siliconflow: { kind: 'api', name: '🔑 硅基流动（送额度）', baseUrl: 'https://api.siliconflow.cn/v1/chat/completions', model: 'Qwen/Qwen2.5-7B-Instruct' },
  ollama: { kind: 'api', name: '🔑 本地 Ollama（全免费）', baseUrl: 'http://127.0.0.1:11434/v1/chat/completions', model: 'qwen2.5:7b' },
  'api-custom': { kind: 'api', name: '🔑 自定义 OpenAI 兼容', baseUrl: '', model: '' }
};

let S = {};

const toastEl = document.getElementById('toast');
let toastTimer = null;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
}

function load() {
  chrome.storage.local.get(['dsj_settings', 'dsj_bank'], (r) => {
    S = Object.assign({}, DEFAULTS, r.dsj_settings || {});
    S.ocr = Object.assign({}, DEFAULTS.ocr, S.ocr || {});
    paint();
    paintAi();
    document.getElementById('bank-info').textContent = `当前题库：${(r.dsj_bank || []).length} 题`;
  });
}

function save(patch, msg) {
  S = Object.assign({}, S, patch);
  chrome.storage.local.set({ dsj_settings: S }, () => msg && toast(msg));
}

function paint() {
  document.querySelectorAll('[data-key]').forEach((el) => {
    const k = el.dataset.key;
    if (el.type === 'checkbox') el.checked = !!S[k];
    else el.value = S[k];
    el.onchange = () => {
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (el.type === 'number') v = Number(v);
      if (k === 'speed') v = Number(v);
      save({ [k]: v }, '已保存');
    };
  });
  document.getElementById('ocr-enabled').checked = !!S.ocr.enabled;
  document.getElementById('ocr-auto').checked = S.ocr.auto !== false;
  document.getElementById('ocr-url').value = S.ocr.url || '';
  document.getElementById('ocr-token').value = S.ocr.token || '';
  document.getElementById('ocr-path').value = S.ocr.resultPath || 'words_result';
  document.getElementById('ocr-enabled').onchange = () => save({ ocr: Object.assign({}, S.ocr, { enabled: document.getElementById('ocr-enabled').checked }) }, '已保存');
  document.getElementById('ocr-url').onchange = () => save({ ocr: Object.assign({}, S.ocr, { url: document.getElementById('ocr-url').value.trim() }) }, '已保存');
  document.getElementById('ocr-token').onchange = () => save({ ocr: Object.assign({}, S.ocr, { token: document.getElementById('ocr-token').value.trim() }) }, '已保存');
  document.getElementById('ocr-path').onchange = () => save({ ocr: Object.assign({}, S.ocr, { resultPath: document.getElementById('ocr-path').value.trim() }) }, '已保存');
  document.getElementById('ocr-auto').onchange = () => save({ ocr: Object.assign({}, S.ocr, { auto: document.getElementById('ocr-auto').checked }) }, '已保存');
  paintProviders();
}

function paintProviders() {
  const tb = document.querySelector('#prov-table tbody');
  tb.innerHTML = '';
  (S.bankProviders || []).forEach((p, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="text" data-f="name" value="${esc(p.name || '')}" style="width:90px"></td>
      <td><input type="text" data-f="url" value="${esc(p.url || '')}" placeholder="https://api.example.com/q?w={q}"></td>
      <td><input type="text" data-f="listPath" value="${esc(p.listPath || 'data')}" style="width:70px"></td>
      <td><input type="text" data-f="questionPath" value="${esc(p.questionPath || 'question')}" style="width:70px"></td>
      <td><input type="text" data-f="answerPath" value="${esc(p.answerPath || 'answer')}" style="width:70px"></td>
      <td><input type="checkbox" data-f="enabled" ${p.enabled ? 'checked' : ''}></td>
      <td><button class="btn danger" data-del="${i}">删</button></td>`;
    tr.querySelectorAll('[data-f]').forEach((inp) => {
      inp.onchange = () => {
        const arr = (S.bankProviders || []).slice();
        arr[i] = Object.assign({}, arr[i], { [inp.dataset.f]: inp.type === 'checkbox' ? inp.checked : inp.value.trim() });
        save({ bankProviders: arr }, '源已保存');
      };
    });
    tr.querySelector('[data-del]').onclick = () => {
      const arr = (S.bankProviders || []).slice();
      arr.splice(i, 1);
      save({ bankProviders: arr }, '已删除');
      paintProviders();
    };
    tb.appendChild(tr);
  });
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

document.getElementById('add-prov').onclick = () => {
  const arr = (S.bankProviders || []).slice();
  arr.push({ name: '我的题库源', url: '', method: 'GET', listPath: 'data', questionPath: 'question', answerPath: 'answer', enabled: false });
  save({ bankProviders: arr }, '已新增，填好地址后勾选启用');
  paintProviders();
};

document.getElementById('file').onchange = (e) => {
  const f = e.target.files[0];
  if (!f) return;
  f.text().then((txt) => {
    try {
      const arr = JSON.parse(txt);
      const list = Array.isArray(arr) ? arr : arr.data || arr.list || [];
      chrome.storage.local.get(['dsj_bank'], (r) => {
        const cur = r.dsj_bank || [];
        const key = (x) => String(x.q || '').replace(/\s/g, '').toLowerCase();
        const set = new Set(cur.map(key));
        let added = 0;
        list.forEach((x) => {
          if (!x || !x.q || x.a == null) return;
          if (set.has(key(x))) return;
          cur.push({ id: Math.random().toString(36).slice(2), source: 'import', updatedAt: Date.now(), ...x });
          added++;
        });
        chrome.storage.local.set({ dsj_bank: cur }, () => {
          toast(`导入完成，新增 ${added} 题`);
          document.getElementById('bank-info').textContent = `当前题库：${cur.length} 题`;
        });
      });
    } catch (err) {
      toast('JSON 解析失败：' + err.message);
    }
  });
};
document.getElementById('import').onclick = () => document.getElementById('file').click();
document.getElementById('export').onclick = () => {
  chrome.storage.local.get(['dsj_bank'], (r) => {
    const blob = new Blob([JSON.stringify(r.dsj_bank || [], null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'dsj-bank.json';
    a.click();
  });
};
document.getElementById('clear').onclick = () => {
  if (!confirm('确认清空题库？')) return;
  chrome.storage.local.set({ dsj_bank: [] }, () => {
    toast('题库已清空');
    document.getElementById('bank-info').textContent = '当前题库：0 题';
  });
};

/* ------------------------------- AI 配置 ------------------------------- */
function paintAi() {
  const sel = document.getElementById('ai-provider');
  if (!sel.options.length) {
    Object.entries(AI_PRESETS).forEach(([id, p]) => {
      const o = document.createElement('option');
      o.value = id;
      o.textContent = p.name;
      sel.appendChild(o);
    });
  }
  const ai = S.ai || DEFAULTS.ai;
  sel.value = ai.provider || 'web-doubao';
  const fb = document.getElementById('ai-fallback');
  if (fb && !fb.options.length) {
    [['none', '🚫 不兜底'], ['pollinations', '🆓 Pollinations（免 key，开箱可用）'], ['web-doubao', '🌐 网页版 豆包'], ['web-deepseek', '🌐 网页版 DeepSeek'], ['zhipu', '🔑 智谱 GLM-4-Flash'], ['ollama', '🔑 本地 Ollama']].forEach(([id, name]) => {
      const o = document.createElement('option');
      o.value = id;
      o.textContent = name;
      fb.appendChild(o);
    });
  }
  if (fb) fb.value = (ai.fallback && ai.fallback[0]) || 'none';
  // 只展示第一顺位，实际链默认 web-doubao → pollinations
  document.getElementById('ai-enabled').checked = !!ai.enabled;
  document.getElementById('ai-key').value = ai.apiKey || '';
  document.getElementById('ai-model').value = ai.model || (AI_PRESETS[sel.value] || {}).model || '';
  document.getElementById('ai-base').value = ai.baseUrl || (AI_PRESETS[sel.value] || {}).baseUrl || '';
  document.getElementById('ai-web').value = ai.webUrl || (AI_PRESETS[sel.value] || {}).webUrl || '';
  document.getElementById('ai-timeout').value = ai.timeoutMs || 45000;
}

function saveAi(patch, msg) {
  const ai = Object.assign({}, DEFAULTS.ai, S.ai || {}, patch);
  save({ ai }, msg);
}

document.getElementById('ai-enabled').onchange = (e) => saveAi({ enabled: e.target.checked }, 'AI 兜底已保存');
document.getElementById('ai-provider').onchange = () => {
  const id = document.getElementById('ai-provider').value;
  const p = AI_PRESETS[id] || {};
  document.getElementById('ai-base').value = p.baseUrl || '';
  document.getElementById('ai-model').value = p.model || '';
  document.getElementById('ai-web').value = p.webUrl || '';
  saveAi({ provider: id, baseUrl: '', model: '', webUrl: '' }, '已切换接入方式');
};
['ai-key', 'ai-model', 'ai-base', 'ai-web'].forEach((id) => {
  document.getElementById(id).onchange = () => {
    const map = { 'ai-key': 'apiKey', 'ai-model': 'model', 'ai-base': 'baseUrl', 'ai-web': 'webUrl' };
    saveAi({ [map[id]]: document.getElementById(id).value.trim() }, '已保存');
  };
});
document.getElementById('ai-timeout').onchange = () => saveAi({ timeoutMs: Number(document.getElementById('ai-timeout').value) || 45000 }, '已保存');
document.getElementById('ai-fallback').onchange = (e) => {
  const v = e.target.value;
  saveAi({ fallback: v === 'none' ? [] : [v] }, '兜底通道已保存');
};

document.getElementById('ai-open').onclick = async () => {
  const url = document.getElementById('ai-web').value.trim() || 'https://www.doubao.com/chat/';
  const r = await chrome.runtime.sendMessage({ type: 'bg:openWebChat', payload: { url } });
  document.getElementById('ai-msg').textContent = r && r.ok ? '已打开网页版，登录后回来点「测试 AI」' : '打开失败：' + (r && r.error);
};

document.getElementById('ai-test').onclick = async () => {
  const msg = document.getElementById('ai-msg');
  msg.textContent = '测试中…（网页版首次可能十几秒）';
  const ai = Object.assign({}, DEFAULTS.ai, S.ai || {});
  const prompt = '你是一个答题机器。只输出一行 JSON。\n题型：单选题\n题干：下列哪个是 HTTP 状态码 200 的含义？\n选项：\nA. 服务器内部错误\nB. 请求成功\nC. 未授权\nD. 资源未找到\n只输出 {"answer":"字母","confidence":0.0-1.0}';
  try {
    let text = '';
    if ((AI_PRESETS[ai.provider] || {}).kind === 'web') {
      const r = await chrome.runtime.sendMessage({ type: 'bg:webChat', payload: { url: ai.webUrl || AI_PRESETS[ai.provider].webUrl, prompt, timeoutMs: ai.timeoutMs || 45000 } });
      if (!r || !r.ok) throw new Error((r && r.error) || '无响应');
      text = r.text;
    } else {
      const r = await chrome.runtime.sendMessage({
        type: 'bg:aiChat',
        payload: {
          baseUrl: ai.baseUrl || (AI_PRESETS[ai.provider] || {}).baseUrl,
          apiKey: ai.apiKey,
          model: ai.model || (AI_PRESETS[ai.provider] || {}).model,
          messages: [
            { role: 'system', content: '只输出 JSON' },
            { role: 'user', content: prompt }
          ],
          timeoutMs: ai.timeoutMs || 45000
        }
      });
      if (!r || !r.ok) throw new Error((r && r.error) || '无响应');
      text = r.text;
    }
    msg.textContent = '✅ 通了，模型回复：' + String(text).slice(0, 200);
  } catch (e) {
    msg.textContent = '❌ 失败：' + (e.message || e);
  }
};

// 收款码图片不存在时，显示“待添加”占位（扩展页不允许内联 onerror）
document.querySelectorAll('#donate img').forEach((img) => {
  const miss = () => img.closest('figure').classList.add('empty');
  img.addEventListener('error', miss);
  if (img.complete && img.naturalWidth === 0) miss();
});

load();







