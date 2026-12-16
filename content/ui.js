/**
 * ui.js —— 悬浮球 + 侧边栏面板（Shadow DOM，避免被页面样式污染）
 * 四页签：搜题 / 刷课 / 题库 / 设置
 */
(() => {
  const U = window.DSJ.util;
  if (!U.IS_TOP) return;
  try {
    if (window.__DSJ_UI_UNLOAD__) window.__DSJ_UI_UNLOAD__();
  } catch (_) {}

  const HOST_ID = 'dsj-root-host';
  let host = null;
  let root = null;
  let visible = false;
  let wantVisible = false;
  let activeTab = 'brush';
  let captchaInfo = null;
  let aiLoginHint = null;
  let lastStatus = null;
  const unbinds = [];

  function listen(el, type, fn, opt) {
    el.addEventListener(type, fn, opt);
    unbinds.push(() => {
      try {
        el.removeEventListener(type, fn, opt);
      } catch (_) {}
    });
  }

  /* --------------------------------- 样式 --------------------------------- */
  const CSS = `
  :host{all:initial;display:block;position:fixed;z-index:2147483647;overflow:visible;pointer-events:auto}
  *{box-sizing:border-box;font-family:-apple-system,"Segoe UI","Microsoft YaHei",system-ui,sans-serif}
  .wrap{position:relative;width:100%;height:100%;pointer-events:auto}
  .ball{position:absolute;inset:0;width:52px;height:52px;border-radius:16px;pointer-events:auto;
    background:linear-gradient(160deg,#2b6cff,#12a4ff);box-shadow:0 8px 24px rgba(30,80,220,.45);
    display:flex;align-items:center;justify-content:center;cursor:grab;user-select:none;touch-action:none;
    transition:box-shadow .15s ease}
  .ball:active{cursor:grabbing}
  .ball:hover{box-shadow:0 10px 28px rgba(30,80,220,.5)}
  .ball svg{width:26px;height:26px}
  .ball .dot{position:absolute;right:6px;top:6px;width:8px;height:8px;border-radius:50%;background:#22c55e;box-shadow:0 0 0 3px rgba(34,197,94,.25)}
  .ball .dot.off{background:#94a3b8;box-shadow:none}
  .panel{position:absolute;left:0;top:0;height:100%;width:100%;background:#fff;border-radius:18px;
    box-shadow:0 24px 64px rgba(15,23,42,.28);flex-direction:column;overflow:hidden;
    border:1px solid rgba(15,23,42,.06);display:none;pointer-events:auto}
  .panel.show{display:flex;opacity:1}
  .hd{background:linear-gradient(135deg,#2b6cff,#0f4bd8 60%,#0a34a8);color:#fff;padding:12px 14px 10px;position:relative;cursor:move;user-select:none;touch-action:none}
  .hd .row1{display:flex;align-items:center;gap:8px}
  .hd .logo{width:26px;height:26px;border-radius:8px;background:rgba(255,255,255,.18);display:flex;align-items:center;justify-content:center}
  .hd .title{font-size:14px;font-weight:700;letter-spacing:.3px}
  .hd .ver{font-size:10px;background:rgba(255,255,255,.2);padding:1px 6px;border-radius:999px;margin-left:2px}
  .hd .right{margin-left:auto;display:flex;gap:6px}
  .hd .iconbtn{width:24px;height:24px;border-radius:8px;background:rgba(255,255,255,.15);display:flex;align-items:center;
    justify-content:center;cursor:pointer;color:#fff;font-size:14px;line-height:1}
  .hd .iconbtn:hover{background:rgba(255,255,255,.28)}
  .hd .sub{margin-top:6px;font-size:11px;opacity:.9;display:flex;align-items:center;gap:6px}
  .hd .pill{background:rgba(255,255,255,.18);padding:1px 7px;border-radius:999px}
  .tabs{display:flex;background:#fff;border-bottom:1px solid #eef2f9}
  .tab{flex:1;text-align:center;padding:10px 0;font-size:12.5px;color:#64748b;cursor:pointer;position:relative;font-weight:500}
  .tab.active{color:#2b6cff;font-weight:700}
  .tab.active:after{content:"";position:absolute;left:50%;transform:translateX(-50%);bottom:0;width:26px;height:3px;border-radius:3px;background:#2b6cff}
  .body{flex:1;overflow:auto;padding:12px;background:#f8faff}
  .body::-webkit-scrollbar{width:6px}
  .body::-webkit-scrollbar-thumb{background:#d5deef;border-radius:3px}
  .card{background:#fff;border-radius:12px;padding:10px 12px;margin-bottom:10px;border:1px solid #edf1f9}
  .card h4{margin:0 0 8px;font-size:12.5px;color:#0f172a;display:flex;align-items:center;gap:6px}
  .card h4 .tag{font-size:10px;font-weight:500;color:#2b6cff;background:#eaf1ff;padding:1px 6px;border-radius:6px}
  .row{display:flex;align-items:center;justify-content:space-between;padding:6px 0;font-size:12.5px;color:#334155}
  .row+.row{border-top:1px dashed #f0f3fa}
  .row .k{display:flex;align-items:center;gap:6px}
  .row .hint{color:#94a3b8;font-size:11px}
  .sw{position:relative;width:38px;height:21px;flex:0 0 auto}
  .sw input{opacity:0;width:0;height:0;position:absolute}
  .sw i{position:absolute;inset:0;background:#dbe3f0;border-radius:999px;transition:.18s;cursor:pointer}
  .sw i:before{content:"";position:absolute;width:17px;height:17px;border-radius:50%;background:#fff;top:2px;left:2px;transition:.18s;box-shadow:0 1px 3px rgba(0,0,0,.2)}
  .sw input:checked+i{background:#2b6cff}
  .sw input:checked+i:before{transform:translateX(17px)}
  .seg{display:flex;gap:4px;flex-wrap:wrap}
  .seg button{border:1px solid #e2e8f5;background:#fff;color:#475569;font-size:11.5px;padding:3px 8px;border-radius:8px;cursor:pointer}
  .seg button.on{background:#2b6cff;border-color:#2b6cff;color:#fff;font-weight:600}
  .btn{border:0;border-radius:10px;padding:9px 12px;font-size:12.5px;cursor:pointer;font-weight:600;background:#eef2fb;color:#334155}
  .btn.primary{background:linear-gradient(135deg,#2b6cff,#0f4bd8);color:#fff;box-shadow:0 6px 16px rgba(43,108,255,.3)}
  .btn.ghost{background:#fff;border:1px solid #e2e8f5}
  .btn.danger{background:#fee2e2;color:#b91c1c}
  .btn:disabled{opacity:.55;cursor:not-allowed;box-shadow:none}
  .btns{display:flex;gap:8px}
  .btns .btn{flex:1}
  .dt-actions{display:flex;flex-direction:column;gap:8px;margin-top:10px}
  .dt-actions .btn{flex:none;width:100%}
  .dt-main,.dt-sub{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .dt-main .btn{min-height:38px;letter-spacing:.2px}
  .btn.dt-course{background:linear-gradient(135deg,#1e293b,#0f172a);color:#fff;box-shadow:0 4px 12px rgba(15,23,42,.22)}
  .btn.dt-course:hover{filter:brightness(1.12)}
  .dt-sub{gap:6px}
  .dt-sub .btn{padding:7px 8px;font-size:11.5px;font-weight:500;background:#fff;border:1px dashed #dbe3f0;color:#64748b;box-shadow:none}
  .dt-sub .btn:hover{border-color:#94a3b8;color:#334155;background:#f8faff}
  input[type=text],input[type=number],textarea,select{width:100%;border:1px solid #e2e8f5;border-radius:10px;padding:8px 10px;font-size:12.5px;color:#0f172a;background:#fff;outline:none}
  input:focus,textarea:focus,select:focus{border-color:#2b6cff;box-shadow:0 0 0 3px rgba(43,108,255,.12)}
  textarea{resize:vertical;min-height:64px;line-height:1.5}
  .prog{height:8px;background:#eef2fb;border-radius:999px;overflow:hidden;margin:8px 0 4px}
  .prog i{display:block;height:100%;width:0;background:linear-gradient(90deg,#2b6cff,#22c55e);transition:width .4s}
  .stat{display:flex;gap:10px;text-align:center;margin-top:6px}
  .stat div{flex:1;background:#f6f9ff;border-radius:10px;padding:6px 4px}
  .stat b{display:block;font-size:15px;color:#0f172a}
  .stat span{font-size:10.5px;color:#94a3b8}
  .log{height:120px;overflow:auto;background:#0b1220;border-radius:10px;padding:8px;font:11px/1.5 ui-monospace,Consolas,monospace;color:#9fb3d1}
  .log div{word-break:break-all}
  .log .success{color:#4ade80}.log .warn{color:#fbbf24}.log .error{color:#f87171}.log .info{color:#9fb3d1}.log .debug{color:#64748b}
  .qitem{border:1px solid #edf1f9;border-radius:10px;padding:8px;margin-bottom:8px;background:#fff;font-size:12px;color:#334155}
  .qitem .ans{color:#0f9d58;font-weight:700;margin-top:4px}
  .qitem .meta{color:#94a3b8;font-size:10.5px}
  .empty{color:#94a3b8;font-size:12px;text-align:center;padding:18px 0}
  .preview{max-width:100%;border-radius:8px;border:1px solid #e2e8f5;margin-top:6px}
  .kv{font-size:11.5px;color:#64748b;word-break:break-all}
  .row-actions{display:flex;gap:6px;margin-top:6px}
  .row-actions .btn{flex:1;padding:6px 8px;font-size:11.5px}
  `;

  const SVG = {
    logo: '<svg viewBox="0 0 24 24" fill="none"><path d="M8 5.5v13l10-6.5-10-6.5Z" fill="#fff"/></svg>',
    close: '✕',
    minus: '—'
  };

  /* -------------------------------- DOM 构建 ------------------------------- */

  function hostSize(open) {
    if (open) return { w: 380, h: Math.min(Math.round(window.innerHeight * 0.88), 760) };
    return { w: 52, h: 52 };
  }

  function clampPos(left, top, open) {
    const { w, h } = hostSize(open);
    const maxL = Math.max(0, window.innerWidth - w);
    const maxT = Math.max(0, window.innerHeight - h);
    return {
      left: Math.max(0, Math.min(Number(left) || 0, maxL)),
      top: Math.max(0, Math.min(Number(top) || 0, maxT))
    };
  }

  function defaultPos(open) {
    const { w } = hostSize(open);
    if (open) return { left: Math.max(8, window.innerWidth - w - 12), top: Math.max(8, Math.round(window.innerHeight * 0.06)) };
    return { left: Math.max(8, window.innerWidth - w - 14), top: Math.round(window.innerHeight * 0.38) };
  }

  function currentPos(open) {
    const saved = (U.settingsNow().uiPos) || {};
    if (Number.isFinite(Number(saved.left)) && Number.isFinite(Number(saved.top))) {
      return clampPos(saved.left, saved.top, open);
    }
    return defaultPos(open);
  }

  function layoutHost(open) {
    if (!host) return;
    const show = open == null ? visible : !!open;
    const pos = currentPos(show);
    const { w, h } = hostSize(show);
    host.style.cssText =
      'all:initial;display:block;position:fixed;left:' +
      pos.left +
      'px;top:' +
      pos.top +
      'px;width:' +
      w +
      'px;height:' +
      h +
      'px;margin:0;padding:0;border:0;overflow:visible;z-index:2147483647;pointer-events:auto';
    if (root) {
      const ball = root.getElementById('ball');
      if (ball) {
        const wantBall = U.settingsNow().showBall !== false;
        ball.style.display = show ? 'none' : wantBall ? 'flex' : 'none';
      }
    }
  }

  function h(tag, attrs = {}, html) {
    const el = document.createElement(tag);
    for (const k in attrs) {
      if (k === 'class') el.className = attrs[k];
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), attrs[k]);
      else el.setAttribute(k, attrs[k]);
    }
    if (html != null) el.innerHTML = html;
    return el;
  }

  function mount() {
    const old = document.getElementById(HOST_ID);
    let wasOpen = false;
    if (old) {
      try {
        const p = old.shadowRoot && old.shadowRoot.getElementById('panel');
        wasOpen = !!(p && p.classList && p.classList.contains('show'));
      } catch (_) {}
      try {
        old.remove();
      } catch (_) {}
    }
    host = document.createElement('div');
    host.id = HOST_ID;
    // 页面若设置 body{display:grid} 等，fixed 定位宿主仍安全
    layoutHost(false);
    root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);

    const wrap = h('div', { class: 'wrap' });
    wrap.appendChild(
      h(
        'div',
        { class: 'ball', id: 'ball', title: '刷课助手（Alt+S）' },
        SVG.logo + '<span class="dot" id="dot"></span>'
      )
    );
    wrap.appendChild(h('div', { class: 'panel', id: 'panel' }, panelHtml()));
    root.appendChild(wrap);
    (document.body || document.documentElement).appendChild(host);

    bind();
    // 面板挂载前收到的“显示”请求要兑现；重挂时保留原来是展开还是球
    if (wantVisible || wasOpen) setVisible(true);
  }

  function panelHtml() {
    return `
    <div class="hd">
      <div class="row1">
        <div class="logo">${SVG.logo}</div>
        <div class="title" title="按住标题栏可拖动">刷课助手 <span class="ver">1.15.50</span></div>
        <div class="right">
          <div class="iconbtn" id="btn-min" title="收起">${SVG.minus}</div>
          <div class="iconbtn" id="btn-close" title="关闭">${SVG.close}</div>
        </div>
      </div>
      <div class="sub"><span class="pill" id="hd-platform">检测中…</span><span id="hd-event">待机</span></div>
    </div>
    <div class="tabs" id="tabs">
      <div class="tab" data-tab="search">搜题</div>
      <div class="tab active" data-tab="brush">刷课</div>
      <div class="tab" data-tab="bank">题库</div>
      <div class="tab" data-tab="setting">设置</div>
    </div>
    <div class="body" id="body"></div>`;
  }

  /* --------------------------------- 各页签 -------------------------------- */

  function renderSearch() {
    const el = h('div', {}, `
      <div class="card">
        <h4>文字搜题 <span class="tag">题库 + 在线源</span></h4>
        <textarea id="q-input" placeholder="粘贴或输入题目，支持整段（题干+选项）"></textarea>
        <div class="btns" style="margin-top:8px">
          <button class="btn primary" id="btn-search">搜一下</button>
          <button class="btn ghost" id="btn-shot">截图搜题 (Alt+C)</button>
        </div>
        <div id="shot-box"></div>
      </div>
      <div class="card">
        <h4>结果</h4>
        <div id="q-result"><div class="empty">输入题目后点“搜一下”</div></div>
      </div>`);
    return el;
  }

  function aiLoginCard() {
    if (!aiLoginHint) return '';
    return `
      <div class="card" style="border-color:#f59e0b;background:#fffbeb">
        <h4>请先登录 AI <span class="tag" style="background:#fef3c7;color:#b45309">自动答题</span></h4>
        <div class="kv" style="color:#92400e">已打开新窗口。请在新窗口登录<strong>豆包</strong>（默认）或 <strong>DeepSeek</strong>，登录后才能稳定自动答题。<br>不登录只能用几次免费额度，用完就无法继续答题。</div>
        <div class="btns" style="margin-top:8px;pointer-events:auto">
          <button type="button" class="btn primary" id="ai-login-ok">我已登录</button>
          <button type="button" class="btn ghost" id="ai-open-doubao">打开豆包</button>
          <button type="button" class="btn ghost" id="ai-open-ds">打开 DeepSeek</button>
        </div>
      </div>`;
  }

  function captchaCard() {
    if (!captchaInfo) return '';
    return `
      <div class="card" style="border-color:#f59e0b;background:#fffbeb">
        <h4>需要验证码 <span class="tag" style="background:#fef3c7;color:#b45309">超星风控 9010</span></h4>
        <div class="kv" style="color:#92400e">刷太快被拦了，插件已停止，不会再自动识别、也不会发包。请直接在超星页面输入框里手输，点页面上的「提交」。过了之后再点「开始刷课」，不要立刻自动刷。</div>
        <div class="btns" style="margin-top:8px;pointer-events:auto">
          <button type="button" class="btn ghost" id="cap-done">知道了</button>
        </div>
      </div>`;
  }

  function renderBrush() {
    const s = U.settingsNow();
    const el = h('div', {}, `
      ${captchaCard()}
      ${aiLoginCard()}
      <div class="card">
        <h4>状态 <span class="tag" id="st-tag">待机</span></h4>
        <div class="prog"><i id="st-prog"></i></div>
        <div class="kv" id="st-line">未开始</div>
        <div class="kv" id="st-queue" style="margin-top:2px"></div>
        <div class="kv" id="st-detect" style="margin-top:2px"></div>
        <div class="stat">
          <div><b id="st-done">0</b><span>已完成节数</span></div>
          <div><b id="st-watch">0</b><span>观看分钟</span></div>
          <div><b id="st-rate">${s.speed}x</b><span>当前倍速</span></div>
        </div>
        <div class="btns" style="margin-top:10px">
          <button class="btn primary" id="btn-run">开始刷课 (Alt+A)</button>
          <button class="btn ghost" id="btn-next">下一节</button>
        </div>
        <div class="kv" id="st-mode" style="margin-top:6px"></div>
      </div>
      <div class="card">
        <h4>学时直通 <span class="tag" id="dt-tag">已关闭</span></h4>
        <div class="row"><span class="k">启用学时直通<span class="hint">（开启后会暂停刷课，避免抢播放器）</span></span><label class="sw"><input type="checkbox" id="sw-direct"><i></i></label></div>
        <div class="kv" id="dt-line">打开开关后：先播 5~10 秒 → 分析本页 → 本节/整门课直通</div>
        <div class="kv" id="dt-adapt" style="color:#94a3b8"></div>
        <div class="dt-actions">
          <button class="btn ghost" id="btn-dt-analyze">分析本页</button>
          <div class="dt-main">
            <button class="btn primary" id="btn-dt-run">本节直通</button>
            <button class="btn dt-course" id="btn-dt-course">整门课直通</button>
          </div>
          <div class="dt-sub">
            <button class="btn" id="btn-dt-ff">快进本节</button>
            <button class="btn" id="btn-dt-clear">清除适配</button>
          </div>
        </div>
        <div class="kv" style="margin-top:6px;color:#94a3b8">关掉开关后所有按钮都不生效，刷课功能照常</div>
      </div>
      <div class="card">
        <h4>刷课设置</h4>
        <div class="row"><span class="k">全自动模式<span class="hint">（自动切节 + 自动答题 + 补刷）</span></span><label class="sw"><input type="checkbox" id="sw-auto"><i></i></label></div>
        <div class="kv" style="margin:-2px 0 4px;color:#94a3b8">只切换“怎么刷”，不会启动；开始/暂停请用上方按钮或 Alt+A</div>
        <div class="row"><span class="k">播放倍速</span><div class="seg" id="seg-speed"></div></div>
        <div class="row"><span class="k">静音播放</span><label class="sw"><input type="checkbox" id="sw-mute"><i></i></label></div>
        <div class="row"><span class="k">播完自动下一节</span><label class="sw"><input type="checkbox" id="sw-next"><i></i></label></div>
        <div class="row"><span class="k">防暂停/防挂机</span><label class="sw"><input type="checkbox" id="sw-guard"><i></i></label></div>
        <div class="row"><span class="k">秒过模式<span class="hint">（直接跳片尾，风险自担）</span></span><label class="sw"><input type="checkbox" id="sw-skip"><i></i></label></div>
      </div>
      <div class="card">
        <h4>自动答题</h4>
        <div class="row"><span class="k">章节测验/作业自动作答</span><label class="sw"><input type="checkbox" id="sw-answer"><i></i></label></div>
        <div class="row"><span class="k">答完自动提交<span class="hint">（默认：全部命中才交）</span></span><label class="sw"><input type="checkbox" id="sw-submit"><i></i></label></div>
        <div class="row"><span class="k">部分作答也提交<span class="hint">（有题没答上也交卷，可能丢分）</span></span><label class="sw"><input type="checkbox" id="sw-submit-partial"><i></i></label></div>
        <div class="row"><span class="k">作答模式</span>
          <div class="seg" id="seg-mode">
            <button data-v="auto">直接作答</button><button data-v="suggest">只提示</button><button data-v="off">关闭</button>
          </div>
        </div>
        <div class="row"><span class="k">题库没命中时用 AI 兜底</span><label class="sw"><input type="checkbox" id="sw-ai-quick"><i></i></label></div>
        <div class="kv" id="ai-quick-hint" style="margin-top:2px"></div>
        <div class="btns" style="margin-top:8px"><button class="btn ghost" id="btn-answer-now">立即答题（当前页）</button></div>
      </div>
      <div class="card">
        <h4>运行日志</h4>
        <div class="log" id="log"></div>
      </div>`);
    return el;
  }

  function renderBank() {
    const b = window.DSJ.bank.current() || { list: [] };
    const el = h('div', {}, `
      <div class="card">
        <h4>题库 <span class="tag" id="bank-count">${b.list.length} 题</span></h4>
        <div class="btns">
          <button class="btn primary" id="btn-import">导入 JSON</button>
          <button class="btn ghost" id="btn-export">导出</button>
          <button class="btn danger" id="btn-clear">清空</button>
        </div>
        <input type="file" id="file-input" accept=".json,application/json" style="display:none">
        <div class="kv" style="margin-top:8px">格式：[{"q":"题干","a":"A","type":"single"}] ，a 支持 A/AB/√/× /原文答案。</div>
      </div>
      <div class="card">
        <h4>手动加题</h4>
        <input type="text" id="add-q" placeholder="题干（必填）">
        <input type="text" id="add-a" placeholder="答案：A / AB / √ / 文字" style="margin-top:6px">
        <div class="btns" style="margin-top:8px"><button class="btn ghost" id="btn-add">加入题库</button></div>
      </div>
      <div class="card">
        <h4>检索 / 删除</h4>
        <input type="text" id="bank-filter" placeholder="输入关键词过滤">
        <div id="bank-list" style="margin-top:8px"></div>
      </div>`);
    return el;
  }

  function renderSetting() {
    const s = U.settingsNow();
    const el = h('div', {}, `
      <div class="card">
        <h4>AI 兜底答题 <span class="tag">题库没命中时</span></h4>
        <div class="row"><span class="k">启用</span><label class="sw"><input type="checkbox" id="sw-ai"><i></i></label></div>
        <select id="sel-ai-provider" style="margin-top:6px"></select>
        <input type="text" id="in-ai-key" placeholder="API Key（网页版免填）" style="margin-top:6px">
        <input type="text" id="in-ai-model" placeholder="模型名：deepseek-chat / glm-4-flash / 豆包接入点ID" style="margin-top:6px">
        <input type="text" id="in-ai-base" placeholder="接口地址（选预设后自动填）" style="margin-top:6px">
        <input type="text" id="in-ai-web" placeholder="网页版地址（选预设后自动填）" style="margin-top:6px">
        <div class="btns" style="margin-top:8px">
          <button class="btn primary" id="btn-ai-test">测试 AI</button>
          <button class="btn ghost" id="btn-ai-open">打开网页版登录</button>
        </div>
        <div class="btns" style="margin-top:6px">
          <button class="btn ghost" id="btn-ai-diag">网页版诊断</button>
        </div>
        <div class="kv" id="ai-chain" style="margin-top:6px"></div>
        <div class="btns" style="margin-top:6px">
          <button class="btn ghost" id="btn-ai-reset">重试首选通道</button>
        </div>
        <div class="kv" id="ai-status" style="margin-top:6px">开箱即用：首选网页版（登录一次），失败自动走 Pollinations 免费通道。</div>
      </div>
      <div class="card">
        <h4>匹配与节奏</h4>
        <div class="row"><span class="k">题库匹配阈值</span><input type="number" id="in-score" min="0.5" max="1" step="0.01" value="${s.minScore}" style="width:80px"></div>
        <div class="row"><span class="k">每题间隔(ms)</span><input type="number" id="in-delay" min="80" step="50" value="${s.quizDelay}" style="width:90px"></div>
        <div class="row"><span class="k">下一节延迟(ms)</span><input type="number" id="in-next" min="80" step="50" value="${s.nextDelay}" style="width:90px"></div>
      </div>
      <div class="card">
        <h4>页面增强</h4>
        <div class="row"><span class="k">可见性/焦点补丁</span><label class="sw"><input type="checkbox" id="sw-patch"><i></i></label></div>
        <div class="row"><span class="k">显示悬浮球</span><label class="sw"><input type="checkbox" id="sw-ball"><i></i></label></div>
        <div class="row"><span class="k">风控保护<span class="hint">（限速 ${(s.riskGuard || {}).speedCap || 2}x + 抖动）</span></span><label class="sw"><input type="checkbox" id="sw-risk"><i></i></label></div>
      </div>
      <div class="card">
        <h4>在线题库源 <span class="tag">可选</span></h4>
        <div id="providers"></div>
        <div class="btns" style="margin-top:8px">
          <button class="btn ghost" id="btn-add-provider">＋ 新增源</button>
          <button class="btn ghost" id="btn-open-options">完整设置页</button>
        </div>
      </div>
      <div class="card">
        <h4>截图 OCR（可选）</h4>
        <div class="row"><span class="k">启用 OCR</span><label class="sw"><input type="checkbox" id="sw-ocr"><i></i></label></div>
        <div class="row"><span class="k">验证码自动识别<span class="hint">（超星 9010 已关闭，请在页面手输）</span></span><label class="sw"><input type="checkbox" id="sw-ocr-auto"><i></i></label></div>
        <input type="text" id="in-ocr-url" placeholder="OCR 接口地址 https://..." value="${s.ocr.url || ''}" style="margin-top:6px">
        <input type="text" id="in-ocr-token" placeholder="token（百度 OCR）" value="${s.ocr.token || ''}" style="margin-top:6px">
        <div class="btns" style="margin-top:8px"><button class="btn ghost" id="btn-ocr-test">测试 OCR 服务</button></div>
        <div class="kv" style="margin-top:6px">默认接本机服务 http://127.0.0.1:8919/ocr（启动：ocr\start-ocr.cmd，已加开机自启）。也可改成百度等云端接口。</div>
      </div>

      <div class="card">
        <h4>诊断</h4>
        <div class="kv">导出当前页面的结构快照（目录 / 播放器 / 题目 DOM / 按钮），用于校准选择器。</div>
        <div class="btns" style="margin-top:8px">
          <button class="btn ghost" id="btn-diag">导出诊断 JSON</button>
        </div>
      </div>
      <div class="card">
        <h4>关于</h4>
        <div class="kv">刷课助手 · 纯本地实现：题库在你本机，答案匹配不经过任何服务器。<br>快捷键：Alt+S 面板 / Alt+C 截图搜题 / Alt+A 开始刷课</div>
        <div class="btns" style="margin-top:8px"><button class="btn ghost" id="btn-donate">赞助作者</button></div>
      </div>`);
    return el;
  }

  /* --------------------------------- 渲染 --------------------------------- */

  function render() {
    const body = root.getElementById('body');
    if (!body) return;
    body.innerHTML = '';
    body.appendChild(activeTab === 'search' ? renderSearch() : activeTab === 'brush' ? renderBrush() : activeTab === 'bank' ? renderBank() : renderSetting());
    root.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === activeTab));
    bindTabEvents();
    sync();
    renderLog();
  }

  /* -------------------------------- 交互绑定 ------------------------------- */

  function capEl(id) {
    return root.getElementById(id);
  }

  function fillCapInput(code) {
    const v = String(code || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 8);
    if (!v) return v;
    const inp = capEl('cap-input');
    if (inp) {
      inp.value = v;
      inp.placeholder = '已填入，不对就改完点提交';
    }
    try {
      const page = window.DSJ.captcha && window.DSJ.captcha.info && window.DSJ.captcha.info();
      if (page && page.input && U.setInputValue) U.setInputValue(page.input, v);
      else if (page && page.input) page.input.value = v;
    } catch (_) {}
    return v;
  }

  async function submitCapFromPanel(code) {
    const raw = String(code || (capEl('cap-input') && capEl('cap-input').value) || '').replace(/[^A-Za-z0-9]/g, '');
    if (!raw) {
      U.log('warn', '先填验证码');
      return;
    }
    fillCapInput(raw);
    if (window.DSJ.core && window.DSJ.core.abortCaptchaAuto) window.DSJ.core.abortCaptchaAuto();
    const fn = window.DSJ.core && window.DSJ.core.captchaSubmit ? window.DSJ.core.captchaSubmit : window.DSJ.captcha && window.DSJ.captcha.submit;
    if (!fn) {
      U.log('warn', '验证码模块还没就绪');
      return;
    }
    U.log('info', '提交验证码：' + raw);
    const ok = await fn.call(window.DSJ.core || window.DSJ.captcha, raw);
    U.log(ok ? 'success' : 'warn', ok ? '验证码通过，继续刷课' : '验证码不对，再试一次');
    if (ok) {
      captchaInfo = null;
      render();
    }
  }

  async function ocrCapFromPanel() {
    const s = U.settingsNow();
    if (!s.ocr || !s.ocr.url) {
      U.log('warn', '没配 OCR 接口，直接手输更快');
      return;
    }
    U.log('info', '正在 OCR 当前验证码…');
    const dataUrl = window.DSJ.captcha ? await window.DSJ.captcha.imageDataUrl() : (captchaInfo && captchaInfo.imgSrc) || '';
    if (!dataUrl) return U.log('warn', '取不到验证码图片');
    const r = await chrome.runtime.sendMessage({ type: 'bg:ocr', payload: { dataUrl, cfg: s.ocr } });
    const raw = []
      .concat(r && r.candidates ? r.candidates : [])
      .concat([String((r && r.compact) || ''), String((r && r.text) || '')]);
    const cands = Array.from(new Set(raw.map((x) => String(x).replace(/[^A-Za-z0-9]/g, '')).filter(Boolean)));
    const code = cands.find((x) => x.length === 4) || cands[0] || '';
    if (!code) return U.log('warn', 'OCR 没识别出文字，手输吧');
    if (code.length !== 4) {
      U.log('warn', 'OCR 没读出 4 位（' + code + '），请手输当前图片');
      return;
    }
    fillCapInput(code);
    U.log('info', '已填入 OCR 结果：' + code + (cands.length > 1 ? '（候选 ' + cands.slice(0, 3).join('/') + '）' : '') + '，核对后点提交');
  }

  function bind() {
    let dragging = false;
    let dragged = false;
    let sx = 0;
    let sy = 0;
    let sl = 0;
    let st = 0;
    const onMove = (e) => {
      if (!dragging) return;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 5) dragged = true;
      const next = clampPos(sl + dx, st + dy, visible);
      host.style.left = next.left + 'px';
      host.style.top = next.top + 'px';
    };
    const onUp = (e) => {
      if (!dragging) return;
      dragging = false;
      try {
        if (e && e.currentTarget && e.pointerId != null && e.currentTarget.releasePointerCapture) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch (_) {}
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('pointerup', onUp, true);
      document.removeEventListener('pointercancel', onUp, true);
      const left = parseInt(host.style.left, 10);
      const top = parseInt(host.style.top, 10);
      if (Number.isFinite(left) && Number.isFinite(top)) {
        U.saveSettings({ uiPos: { left, top } }).catch(() => {});
      }
    };
    const startDrag = (e) => {
      if (e.button != null && e.button !== 0) return;
      dragging = true;
      dragged = false;
      sx = e.clientX;
      sy = e.clientY;
      const r = host.getBoundingClientRect();
      sl = r.left;
      st = r.top;
      try {
        if (e.currentTarget && e.pointerId != null && e.currentTarget.setPointerCapture) {
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      } catch (_) {}
      document.addEventListener('pointermove', onMove, true);
      document.addEventListener('pointerup', onUp, true);
      document.addEventListener('pointercancel', onUp, true);
    };
    const ball = root.getElementById('ball');
    listen(ball, 'pointerdown', startDrag);
    listen(ball, 'pointermove', onMove);
    listen(ball, 'pointerup', onUp);
    listen(ball, 'pointercancel', onUp);
    listen(ball, 'click', (e) => {
      if (dragged) {
        e.preventDefault();
        e.stopPropagation();
        dragged = false;
        return;
      }
      toggle();
    });
    const hd = root.querySelector('.hd');
    if (hd) {
      listen(hd, 'pointerdown', (e) => {
        if (e.target && e.target.closest && e.target.closest('.iconbtn')) return;
        startDrag(e);
      });
      listen(hd, 'pointermove', onMove);
      listen(hd, 'pointerup', onUp);
      listen(hd, 'pointercancel', onUp);
    }
    listen(window, 'resize', onWinResize);
    root.getElementById('btn-close').addEventListener('click', () => setVisible(false));
    root.getElementById('btn-min').addEventListener('click', () => setVisible(false));
    root.getElementById('tabs').addEventListener('click', (e) => {
      const t = e.target.closest('.tab');
      if (!t) return;
      activeTab = t.dataset.tab;
      render();
    });
    // 验证码按钮用捕获委托：超星页面常在 document 上 stopPropagation，
    // 只绑 shadowRoot 会点了没反应。render() 重建 DOM 也不能丢处理函数。
    const pathHas = (e) => {
      const path = e.composedPath ? e.composedPath() : [e.target];
      return path.some((n) => n === host || n === root || (n && n.getRootNode && n.getRootNode() === root));
    };
    const capIdFromEvent = (e) => {
      const path = e.composedPath ? e.composedPath() : [e.target];
      for (const n of path) {
        if (!n || !n.id) continue;
        if (n.id === 'cap-submit' || n.id === 'cap-ocr' || n.id === 'cap-done' || n.id === 'cap-input') return n.id;
        if (n.closest) {
          const b = n.closest('button');
          if (b && (b.id === 'cap-submit' || b.id === 'cap-ocr' || b.id === 'cap-done')) return b.id;
        }
      }
      return '';
    };
    listen(
      document,
      'click',
      (e) => {
        if (!pathHas(e)) return;
        const id = capIdFromEvent(e);
        if (id === 'cap-submit') {
          e.preventDefault();
          e.stopPropagation();
          submitCapFromPanel();
        } else if (id === 'cap-ocr') {
          e.preventDefault();
          e.stopPropagation();
          ocrCapFromPanel();
        } else if (id === 'cap-done') {
          e.preventDefault();
          e.stopPropagation();
          const typed = (capEl('cap-input') && capEl('cap-input').value.trim()) || '';
          if (typed) return submitCapFromPanel(typed);
          const still = window.DSJ.core ? window.DSJ.core.captchaDetect() : window.DSJ.captcha && window.DSJ.captcha.detect();
          if (still) return U.log('warn', '页面上验证码还在：把 4 位填进上面再点提交');
          captchaInfo = null;
          U.log('success', '已按手动处理继续');
          render();
        }
      },
      true
    );
    listen(
      document,
      'mousedown',
      (e) => {
        if (!pathHas(e)) return;
        const id = capIdFromEvent(e);
        if (id === 'cap-input') {
          const inp = capEl('cap-input');
          if (inp) inp.focus();
        }
      },
      true
    );
    listen(
      document,
      'keydown',
      (e) => {
        if (!pathHas(e)) return;
        if (capIdFromEvent(e) === 'cap-input' && e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          submitCapFromPanel();
        }
      },
      true
    );
    listen(
      document,
      'input',
      (e) => {
        if (!pathHas(e)) return;
        if (capIdFromEvent(e) !== 'cap-input') return;
        if (window.DSJ.core && window.DSJ.core.abortCaptchaAuto) window.DSJ.core.abortCaptchaAuto();
      },
      true
    );
  }

  function bindTabEvents() {
    const $ = (id) => root.getElementById(id);

    /* ---- 搜题 ---- */
    if (activeTab === 'search') {
      $('btn-search').onclick = async () => {
        const q = $('q-input').value.trim();
        if (!q) return;
        const box = $('q-result');
        box.innerHTML = '<div class="empty">检索中…</div>';
        const res = await window.DSJ.bank.search(q, {});
        if (!res.length) {
          box.innerHTML = '<div class="empty">题库没命中，试试在线源或在「题库」里加题</div>';
          return;
        }
        box.innerHTML = '';
        res.forEach((r) => {
          const conv = window.DSJ.bank.toLetters(r.entry.a, []);
          const div = h('div', { class: 'qitem' }, `
            <div>${escapeHtml(r.entry.q).slice(0, 300)}</div>
            <div class="ans">答案：${escapeHtml(String(r.entry.a))}</div>
            <div class="meta">匹配度 ${(r.score * 100).toFixed(0)}% · 来源 ${escapeHtml(r.entry.source || 'local')}</div>
            <div class="row-actions">
              <button class="btn ghost" data-copy="${escapeAttr(String(r.entry.a))}">复制答案</button>
              <button class="btn ghost" data-save="${escapeAttr(JSON.stringify({ q: q.slice(0, 400), a: String(r.entry.a) }))}">存为本题答案</button>
            </div>`);
          box.appendChild(div);
        });
        box.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => copy(b.dataset.copy)));
        box.querySelectorAll('[data-save]').forEach(
          (b) =>
            (b.onclick = async () => {
              const d = JSON.parse(b.dataset.save);
              await window.DSJ.bank.add(d);
              U.log('success', '已存入题库');
              render();
            })
        );
      };
      $('btn-shot').onclick = doScreenshotSearch;
    }

    /* ---- 刷课 ---- */
    if (activeTab === 'brush') {
      const s = U.settingsNow();
      const seg = $('seg-speed');
      [1, 1.25, 1.5, 2, 3, 4, 8, 16].forEach((v) => {
        const b = h('button', { class: s.speed == v ? 'on' : '', 'data-v': v }, v + 'x');
        b.onclick = async () => {
          await U.saveSettings({ speed: v });
          seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.v == v));
          if (window.DSJ.player) window.DSJ.player.applyNow();
          sendFrames('player-apply');
          U.log('info', `倍速切换到 ${v}x`);
          syncStatus();
        };
        seg.appendChild(b);
      });

      const setSw = (id, key, after) => {
        const cb = $(id);
        if (!cb) return;
        cb.checked = !!s[key];
        cb.onchange = async () => {
          await U.saveSettings({ [key]: cb.checked });
          if (after) after(cb.checked);
          U.log('info', `${key} => ${cb.checked}`);
        };
      };
      if ($('sw-auto')) {
        $('sw-auto').checked = s.autoMode !== false;
        $('sw-auto').onchange = async () => {
          const v = $('sw-auto').checked;
          await U.saveSettings({ autoMode: v });
          U.log('info', v ? '已开启全自动模式（自动切节/自动答题），点「开始刷课」后生效' : '已切换为手动模式（只播放/倍速，不自动切节）');
          sync();
        };
      }
      setSw('sw-mute', 'mute', () => {
        if (window.DSJ.player) window.DSJ.player.applyNow();
        sendFrames('player-apply');
      });
      setSw('sw-next', 'autoNext');
      setSw('sw-guard', 'popupGuard');
      setSw('sw-skip', 'skipVideo');
      setSw('sw-answer', 'autoAnswer');
      setSw('sw-submit', 'autoSubmit');
      setSw('sw-submit-partial', 'submitPartial');

      const modeSeg = $('seg-mode');
      ['auto', 'suggest', 'off'].forEach((v) => {
        const b = modeSeg.querySelector(`[data-v="${v}"]`);
        if (!b) return;
        b.classList.toggle('on', s.answerMode === v);
        b.onclick = async () => {
          await U.saveSettings({ answerMode: v });
          modeSeg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.v === v));
        };
      });

      $('btn-run').onclick = async () => {
        // 按钮看“实际是否在跑”，而不是看设置值（内部停止时设置值仍可能是 true）
        const running = window.DSJ.core ? !!window.DSJ.core.status().running : false;
        if (running) {
          await U.saveSettings({ enabled: false });
          window.DSJ.core.stop(null, true);
        } else {
          await U.saveSettings({ enabled: true });
          window.DSJ.core.start();
          if (window.DSJ.core.prepareAiLogin) window.DSJ.core.prepareAiLogin();
        }
        sync();
      };
      /* ---- 学时直通（受总开关控制，与刷课互斥） ---- */
      const dtLine = (t) => { const e = $('dt-line'); if (e) e.textContent = t; };
      const dtOn = () => {
        try { return !!U.settingsNow().directOn; } catch (_) { return false; }
      };

      if ($('sw-direct')) {
        $('sw-direct').checked = !!U.settingsNow().directOn;
        $('sw-direct').onchange = async (ev) => {
          const on = !!ev.target.checked;
          await U.saveSettings({ directOn: on });
          if (on) {
            // 与刷课互斥：开直通就停掉刷课核心，避免两边抢播放器
            try {
              if (window.DSJ.core && window.DSJ.core.status().running) {
                window.DSJ.core.stop(null, false);
                U.log('info', '学时直通已开启：已暂停自动刷课（避免抢播放器）');
              }
            } catch (_) {}
            U.log('success', '学时直通已开启：播 5~10 秒后点「分析本页」');
          } else {
            U.log('info', '学时直通已关闭，刷课功能不受影响');
          }
          sync();
        };
      }

      if ($('btn-dt-analyze')) {
        $('btn-dt-analyze').onclick = async () => {
          if (!dtOn()) return dtLine('先打开上面的「启用学时直通」开关');
          dtLine('正在分析抓到的请求…');
          try {
            const ad = await window.DSJ.direct.analyze();
            if (ad) {
              dtLine(
                `已识别：${ad.url.replace(location.origin, '')} · 进度字段 ${ad.progressField || '?'} · 签名 ${ad.signer ? '已还原' : ad.signField ? '未知（用快进）' : '无'}`
              );
            } else {
              dtLine('没抓到上报请求：先正常播 5~10 秒，再点分析');
            }
          } catch (e) {
            dtLine('分析失败：' + ((e && e.message) || e));
          }
          sync();
        };
      }

      if ($('btn-dt-run')) {
        $('btn-dt-run').onclick = async () => {
          if (!dtOn()) return dtLine('先打开上面的「启用学时直通」开关');
          if (!window.DSJ.direct) return dtLine('学时直通脚本没注入，请刷新页面');
          const st = window.DSJ.direct.status();
          if (!st.adapter) return dtLine('还没识别到接口，先点「分析本页」');
          if (a3 && a3.signer === 'unknown') {
            sync();
            return dtLine('这门课进度带签名，本节直通发不出去。请关掉直通，用「开始刷课」播完');
          }
          const v = document.querySelector('video');
          const dur = v && isFinite(v.duration) ? Math.round(v.duration) : 0;
          dtLine('本节直通中…（' + (dur ? dur + ' 秒' : '按模板值') + '）');
          const r = await window.DSJ.direct.runApi(null, { duration: dur, step: 120, gap: 450 });
          sync();
          if (r.reason === 'sign-unknown') dtLine('这门课进度带签名，本节直通发不出去。请关掉直通，用「开始刷课」播完');
          else dtLine(r.ok ? '本节已补齐' : '失败：' + (r.reason || '接口拒绝，可能增量超限'));
        };
      }

      if ($('btn-dt-course')) {
        $('btn-dt-course').onclick = async () => {
          if (!dtOn()) return dtLine('先打开上面的「启用学时直通」开关');
          if (!window.DSJ.direct) return dtLine('学时直通脚本没注入，请刷新页面');
          const st = window.DSJ.direct.status();
          if (!st.adapter) return dtLine('还没识别到接口，先点「分析本页」');
          if (a3 && a3.signer === 'unknown') {
            sync();
            return dtLine('这门课进度带签名，整门课直通发不出去。请关掉直通，用「开始刷课」播完');
          }
          const n = window.DSJ.direct.catalogElems().length;
          if (!n) return dtLine('没找到左侧目录，先用「本节直通」');
          dtLine('整门课直通中：共 ' + n + ' 节，会逐节点开…');
          const r = await window.DSJ.direct.runCourse({ step: 120, gap: 450, wait: 3500 });
          sync();
          if (r.reason === 'sign-unknown') dtLine('这门课进度带签名，整门课直通发不出去。请关掉直通，用「开始刷课」播完');
          else if (r.reason === 'no-catalog') dtLine('没找到左侧目录');
          else dtLine(r.ok ? `整门课完成：成功 ${r.okN} 节` : `完成 ${r.okN || 0} 节，失败 ${r.failN || 0} 节`);
        };
      }

      if ($('btn-dt-ff')) {
        $('btn-dt-ff').onclick = async () => {
          if (!dtOn()) return dtLine('先打开上面的「启用学时直通」开关');
          const r = await window.DSJ.direct.fastForward({ rate: 16 });
          dtLine(r.ok ? '已跳片尾，等平台自己上报…' : '本页没找到播放器');
          sync();
        };
      }

      if ($('btn-dt-clear')) {
        $('btn-dt-clear').onclick = async () => {
          await window.DSJ.direct.clearAdapter();
          dtLine('已清除本域适配，重新分析即可');
          sync();
        };
      }      if ($('ai-login-ok')) {
        $('ai-login-ok').onclick = () => {
          aiLoginHint = null;
          if (window.DSJ.ai && window.DSJ.ai.resetBlocked) window.DSJ.ai.resetBlocked();
          U.log('success', '已记录登录。之后题库没命中会用豆包，不行再试 DeepSeek');
          render();
        };
      }
      if ($('ai-open-doubao')) {
        $('ai-open-doubao').onclick = () => {
          chrome.runtime.sendMessage({ type: 'bg:openWebChat', payload: { url: 'https://www.doubao.com/chat/' } });
          U.log('info', '已打开豆包窗口，请在新窗口登录');
        };
      }
      if ($('ai-open-ds')) {
        $('ai-open-ds').onclick = () => {
          chrome.runtime.sendMessage({ type: 'bg:openWebChat', payload: { url: 'https://chat.deepseek.com/' } });
          U.log('info', '已打开 DeepSeek 窗口，请在新窗口登录');
        };
      }
      $('btn-next').onclick = async () => {
        const r = await window.DSJ.platforms.nextChapter(U.detectPlatform());
        U.log(r.ok ? 'success' : 'warn', r.ok ? '已切到下一节' : '没找到下一节');
      };
      if ($('sw-ai-quick')) {
        $('sw-ai-quick').checked = !!(s.ai && s.ai.enabled);
        $('sw-ai-quick').onchange = async () => {
          const ai = Object.assign({}, U.settingsNow().ai, { enabled: $('sw-ai-quick').checked });
          await U.saveSettings({ ai });
          U.log('info', 'AI 兜底 => ' + ai.enabled);
          render();
        };
      }
      $('btn-answer-now').onclick = async () => {
        U.log('info', '手动触发自动答题');
        await window.DSJ.quiz.autoAnswerWork({});
      };
    }

    /* ---- 题库 ---- */
    if (activeTab === 'bank') {
      const $f = $('file-input');
      $('btn-import').onclick = () => $f.click();
      $f.onchange = async () => {
        const file = $f.files[0];
        if (!file) return;
        try {
          const arr = JSON.parse(await file.text());
          const r = await window.DSJ.bank.merge(Array.isArray(arr) ? arr : arr.data || [], 'import');
          U.log('success', `导入完成：新增 ${r.added}，合计 ${r.total}`);
          render();
        } catch (e) {
          U.log('error', '导入失败：' + e.message);
        }
      };
      $('btn-export').onclick = async () => {
        const b = window.DSJ.bank.current() || { list: [] };
        const blob = new Blob([JSON.stringify(b.list, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'dsj-bank-' + Date.now() + '.json';
        a.click();
      };
      $('btn-clear').onclick = async () => {
        if (!confirm('确认清空本地题库？')) return;
        await window.DSJ.bank.clear();
        render();
      };
      $('btn-add').onclick = async () => {
        const q = $('add-q').value.trim();
        const a = $('add-a').value.trim();
        if (!q || !a) return U.log('warn', '题干和答案都要填');
        await window.DSJ.bank.add({ q, a });
        U.log('success', '已加入题库');
        render();
      };
      const list = $('bank-list');
      const draw = (kw = '') => {
        const b = window.DSJ.bank.current() || { list: [] };
        const rows = b.list.filter((e) => !kw || (e.q + e.a).includes(kw)).slice(0, 200);
        list.innerHTML = rows.length ? '' : '<div class="empty">没有匹配题目</div>';
        rows.forEach((e) => {
          const div = h('div', { class: 'qitem' }, `
            <div>${escapeHtml(String(e.q)).slice(0, 160)}</div>
            <div class="ans">→ ${escapeHtml(String(e.a)).slice(0, 120)}</div>
            <div class="meta">${escapeHtml(e.source || 'local')} · ${new Date(e.updatedAt || Date.now()).toLocaleDateString()}</div>
            <div class="row-actions"><button class="btn danger" data-del="${e.id}">删除</button></div>`);
          div.querySelector('[data-del]').onclick = async () => {
            await window.DSJ.bank.remove(e.id);
            draw($('bank-filter').value.trim());
            $('bank-count').textContent = (window.DSJ.bank.current() || { list: [] }).list.length + ' 题';
          };
          list.appendChild(div);
        });
      };
      draw();
      $('bank-filter').oninput = (e) => draw(e.target.value.trim());
    }

    /* ---- 设置 ---- */
    if (activeTab === 'setting') {
      const s = U.settingsNow();
      const bindNum = (id, key) => {
        const el = $(id);
        if (!el) return;
        el.onchange = async () => {
          const v = Number(el.value);
          if (!isNaN(v)) await U.saveSettings({ [key]: v });
        };
      };
      bindNum('in-score', 'minScore');
      bindNum('in-delay', 'quizDelay');
      bindNum('in-next', 'nextDelay');
      const bindSw = (id, key) => {
        const el = $(id);
        if (!el) return;
        el.checked = !!s[key];
        el.onchange = async () => {
          await U.saveSettings({ [key]: el.checked });
          if (key === 'showBall') toggleBall(el.checked);
        };
      };
      bindSw('sw-patch', 'patchPage');
      if ($('sw-risk')) {
        $('sw-risk').checked = !((s.riskGuard || {}).enabled === false);
        $('sw-risk').onchange = async () => {
          const rg = Object.assign({}, U.settingsNow().riskGuard, { enabled: $('sw-risk').checked });
          await U.saveSettings({ riskGuard: rg });
          U.log('info', '风控保护 => ' + rg.enabled);
        };
      }
      bindSw('sw-ball', 'showBall');
      bindSw('sw-ocr', 'ocr')
      ;
      if ($('sw-ocr')) {
        $('sw-ocr').checked = !!(s.ocr && s.ocr.enabled);
        $('sw-ocr').onchange = async () => {
          const ocr = Object.assign({}, s.ocr, { enabled: $('sw-ocr').checked });
          await U.saveSettings({ ocr });
        };
      }
      if ($('sw-ocr-auto')) {
        $('sw-ocr-auto').checked = !(s.ocr && s.ocr.auto === false);
        $('sw-ocr-auto').onchange = async () => {
          await U.saveSettings({ ocr: Object.assign({}, U.settingsNow().ocr, { auto: $('sw-ocr-auto').checked }) });
          U.log('info', '验证码自动识别 => ' + $('sw-ocr-auto').checked);
        };
      }
      if ($('in-ocr-url'))
        $('in-ocr-url').onchange = async () => {
          await U.saveSettings({ ocr: Object.assign({}, U.settingsNow().ocr, { url: $('in-ocr-url').value.trim() }) });
        };
      if ($('btn-ocr-test')) {
        $('btn-ocr-test').onclick = async () => {
          const st = $('ai-status');
          try {
            const c = document.createElement('canvas');
            c.width = 380;
            c.height = 90;
            const x = c.getContext('2d');
            x.fillStyle = '#fff';
            x.fillRect(0, 0, 380, 90);
            x.fillStyle = '#111';
            x.font = '34px Arial';
            x.fillText('HTTP 404', 14, 58);
            const r = await chrome.runtime.sendMessage({
              type: 'bg:ocr',
              payload: { dataUrl: c.toDataURL('image/png'), cfg: U.settingsNow().ocr }
            });
            const ok = !!(r && r.text && /HTTP|404/i.test(r.text));
            U.log(ok ? 'success' : 'warn', 'OCR 服务：' + (ok ? '正常（' + String(r.text).slice(0, 30) + '）' : '返回异常：' + JSON.stringify(r).slice(0, 80)));
            if (st) st.textContent = ok ? '✅ OCR 服务正常' : '❌ OCR 服务异常，检查 ocr\\start-ocr.cmd 是否在运行';
          } catch (e) {
            U.log('error', 'OCR 测试失败：' + (e.message || e) + '（本地服务没启动？）');
            if (st) st.textContent = '❌ 连不上 OCR 服务：先运行 ocr\\start-ocr.cmd';
          }
        };
      }
      if ($('in-ocr-token'))
        $('in-ocr-token').onchange = async () => {
          await U.saveSettings({ ocr: Object.assign({}, U.settingsNow().ocr, { token: $('in-ocr-token').value.trim() }) });
        };

      const provBox = $('providers');
      const drawProviders = () => {
        const list = U.settingsNow().bankProviders || [];
        provBox.innerHTML = list.length ? '' : '<div class="empty">未配置在线源（本地题库已够用）</div>';
        list.forEach((p, i) => {
          const div = h('div', { class: 'qitem' }, `
            <div><b>${escapeHtml(p.name || '未命名')}</b> <span class="meta">${escapeHtml(p.url || '')}</span></div>
            <div class="row-actions">
              <button class="btn ghost" data-edit="${i}">编辑</button>
              <button class="btn danger" data-del="${i}">删除</button>
            </div>`);
          div.querySelector('[data-edit]').onclick = () => editProvider(i);
          div.querySelector('[data-del]').onclick = async () => {
            const arr = (U.settingsNow().bankProviders || []).slice();
            arr.splice(i, 1);
            await U.saveSettings({ bankProviders: arr });
            drawProviders();
          };
          provBox.appendChild(div);
        });
      };
      const editProvider = (i) => {
        const list = (U.settingsNow().bankProviders || []).slice();
        const cur = list[i] || { name: '', url: '', method: 'GET', listPath: 'data', questionPath: 'question', answerPath: 'answer', enabled: true };
        const name = prompt('源名称', cur.name || '');
        if (name == null) return;
        const url = prompt('接口地址（用 {q} 占位，题目会被 URL 编码）', cur.url || '');
        if (url == null) return;
        const listPath = prompt('返回 JSON 中结果数组路径，例如 data / result.list', cur.listPath || 'data') || '';
        const questionPath = prompt('单条题目字段，例如 question', cur.questionPath || 'question') || 'question';
        const answerPath = prompt('单条答案字段，例如 answer', cur.answerPath || 'answer') || 'answer';
        const item = { name, url, method: 'GET', listPath, questionPath, answerPath, enabled: true };
        if (i == null || i >= list.length) list.push(item);
        else list[i] = Object.assign({}, cur, item);
        U.saveSettings({ bankProviders: list }).then(drawProviders);
      };
      drawProviders();
      $('btn-add-provider').onclick = () => editProvider(null);
      $('btn-open-options').onclick = () => chrome.runtime.sendMessage({ type: 'bg:openOptions' });
    $('btn-donate').onclick = () => chrome.runtime.sendMessage({ type: 'bg:openOptions', payload: { hash: 'donate' } });

      /* ---- AI 兜底配置 ---- */
      const A = () => Object.assign({}, U.settingsNow().ai);
      const saveAi = async (patch, msg) => {
        await U.saveSettings({ ai: Object.assign({}, A(), patch) });
        if (msg) U.log('info', msg);
      };
      const provSel = $('sel-ai-provider');
      const fillPreset = (id) => {
        const p = window.DSJ.ai ? window.DSJ.ai.preset(id) : { baseUrl: '', model: '', webUrl: '' };
        if ($('in-ai-base')) $('in-ai-base').value = p.baseUrl || '';
        if ($('in-ai-web')) $('in-ai-web').value = p.webUrl || '';
        if ($('in-ai-model')) $('in-ai-model').value = p.model || '';
        return p;
      };
      if (provSel) {
        provSel.innerHTML = '';
        (window.DSJ.ai ? window.DSJ.ai.providers() : []).forEach((p) => {
          const o = document.createElement('option');
          o.value = p.id;
          o.textContent = (p.kind === 'web' ? '🌐 ' : '🔑 ') + p.name;
          provSel.appendChild(o);
        });
        const cur = A();
        provSel.value = cur.provider || 'web-doubao';
        if ($('in-ai-key')) $('in-ai-key').value = cur.apiKey || '';
        const p0 = window.DSJ.ai ? window.DSJ.ai.preset(provSel.value) : null;
        if ($('in-ai-base')) $('in-ai-base').value = cur.baseUrl || (p0 && p0.baseUrl) || '';
        if ($('in-ai-web')) $('in-ai-web').value = cur.webUrl || (p0 && p0.webUrl) || '';
        if ($('in-ai-model')) $('in-ai-model').value = cur.model || (p0 && p0.model) || '';
        provSel.onchange = async () => {
          fillPreset(provSel.value);
          await saveAi({ provider: provSel.value, baseUrl: '', model: '', webUrl: '' });
          if ($('ai-status')) $('ai-status').textContent = '已切换：' + provSel.options[provSel.selectedIndex].textContent;
        };
      }
      if ($('sw-ai')) {
        $('sw-ai').checked = !!(A().enabled);
        $('sw-ai').onchange = async () => {
          await saveAi({ enabled: $('sw-ai').checked });
          sync();
        };
      }
      [['in-ai-key', 'apiKey'], ['in-ai-model', 'model'], ['in-ai-base', 'baseUrl'], ['in-ai-web', 'webUrl']].forEach(([id, key]) => {
        const el = $(id);
        if (!el) return;
        el.onchange = () => saveAi({ [key]: el.value.trim() });
      });
      if ($('btn-ai-open')) {
        $('btn-ai-open').onclick = async () => {
          const url = (A().webUrl || ($('in-ai-web') && $('in-ai-web').value) || '').trim();
          if (!url) return U.log('warn', '先在上面选一个网页版预设');
          const r = await chrome.runtime.sendMessage({ type: 'bg:openWebChat', payload: { url } });
          U.log(r && r.ok ? 'success' : 'error', r && r.ok ? '已打开网页版，请登录后回来点测试' : '打开失败');
        };
      }
      const paintChain = () => {
        const el = $('ai-chain');
        if (!el) return;
        const names = window.DSJ.ai && window.DSJ.ai.chainStatus ? window.DSJ.ai.chainStatus() : [];
        el.textContent = names.length ? '生效顺序：' + names.join(' → ') : '未配置通道';
      };
      paintChain();
      if ($('btn-ai-reset')) {
        $('btn-ai-reset').onclick = () => {
          if (window.DSJ.ai) window.DSJ.ai.resetBlocked();
          paintChain();
          U.log('info', '已重置通道状态，下次作答会重新尝试首选通道');
        };
      }
      if ($('btn-ai-diag')) {
        $('btn-ai-diag').onclick = async () => {
          const st = $('ai-status');
          const url = ($('in-ai-web') && $('in-ai-web').value.trim()) || A().webUrl || 'https://chat.deepseek.com/';
          if (st) st.textContent = '诊断中…（会切到对话页）';
          const r = await chrome.runtime.sendMessage({ type: 'bg:webchatDiag', payload: { url } });
          if (!r || !r.ok) {
            if (st) st.textContent = '❌ 诊断失败：' + ((r && r.error) || '无响应');
            return;
          }
          const d = r.diag;
          const lines = [
            `输入框：${d.hasInput ? d.inputSel + ' / ' + d.inputTag : '未找到'}`,
            `发送按钮：${d.hasSend ? d.sendSel : '未找到（会退回 Enter）'}`,
            `消息气泡：${d.blockCount} 个`,
            `登录字样：${d.loginWords ? '有（可能未登录）' : '无'}`,
            `textarea=${d.textareas} contenteditable=${d.editables}`
          ];
          if (st) st.textContent = '诊断结果 → ' + lines.join('；');
          U.log(r.diag.hasInput ? 'success' : 'warn', '网页版诊断：' + lines.join(' | '));
        };
      }
      if ($('btn-ai-test')) {
        $('btn-ai-test').onclick = async () => {
          const st = $('ai-status');
          if (st) st.textContent = '测试中…（网页版首次可能要十几秒）';
          let poll = null;
          if ((A().provider || '').startsWith('web')) {
            poll = setInterval(async () => {
              try {
                const s = await chrome.runtime.sendMessage({ type: 'bg:webchatStatus' });
                if (st && s && s.ok && s.status && s.status.stage) st.textContent = '测试中… ' + s.status.stage;
              } catch (_) {}
            }, 900);
          }
          const cfg = Object.assign({}, A(), {
            enabled: true,
            provider: provSel ? provSel.value : A().provider,
            apiKey: ($('in-ai-key') && $('in-ai-key').value.trim()) || A().apiKey,
            model: ($('in-ai-model') && $('in-ai-model').value.trim()) || '',
            baseUrl: ($('in-ai-base') && $('in-ai-base').value.trim()) || '',
            webUrl: ($('in-ai-web') && $('in-ai-web').value.trim()) || ''
          });
          const r = window.DSJ.ai ? await window.DSJ.ai.test(cfg) : { ok: false, error: 'ai 模块未加载' };
          if (poll) clearInterval(poll);
          if (st) {
            st.textContent = r.ok
              ? `✅ ${r.presetName || r.provider}${r.fallback ? '（已降级）' : ''}：答案 ${r.raw}（${r.ms}ms，置信度 ${Math.round((r.confidence || 0) * 100)}%）`
              : `❌ 失败：${r.error}`;
            paintChain();
          }
          U.log(r.ok ? 'success' : 'warn', r.ok ? 'AI 测试通过' : 'AI 测试失败：' + r.error);
        };
      }
      $('btn-diag').onclick = async () => {
        try {
          const d = window.DSJ.core ? window.DSJ.core.diag() : { error: 'core 未注入' };
          const r = await chrome.runtime.sendMessage({
            type: 'bg:download',
            payload: { filename: `dsj-diag-${Date.now()}.json`, content: JSON.stringify(d, null, 2) }
          });
          U.log(r && r.ok ? 'success' : 'error', r && r.ok ? '诊断已导出到下载目录' : '导出失败：' + (r && r.error));
        } catch (e) {
          U.log('error', '诊断失败：' + (e.message || e));
        }
      };
    }
  }

  /* ------------------------------- 截图搜题 ------------------------------- */

  async function doScreenshotSearch() {
    const box = root.getElementById('shot-box');
    if (box) box.innerHTML = '<div class="empty">截图中…</div>';
    try {
      const r = await chrome.runtime.sendMessage({ type: 'bg:capture' });
      if (!r || !r.ok) throw new Error(r && r.error);
      const s = U.settingsNow();
      let text = '';
      if (s.ocr && s.ocr.enabled && s.ocr.url) {
        const o = await chrome.runtime.sendMessage({ type: 'bg:ocr', payload: { dataUrl: r.dataUrl, cfg: s.ocr } });
        if (o && o.ok) text = o.text || '';
      }
      if (root.getElementById('shot-box')) {
        root.getElementById('shot-box').innerHTML =
          `<img class="preview" src="${r.dataUrl}">` +
          `<div class="kv" style="margin-top:6px">${text ? 'OCR 结果：' + escapeHtml(text.slice(0, 200)) : '未配置/未识别到文字，已把题目文本填进输入框供你修改'}</div>`;
      }
      if (text) {
        const q = root.getElementById('q-input');
        if (q) {
          q.value = text.replace(/\n/g, ' ');
          root.getElementById('btn-search').click();
        }
      }
      U.log('info', '截图已完成');
    } catch (e) {
      if (box) box.innerHTML = `<div class="empty">截图失败：${escapeHtml(e.message || String(e))}</div>`;
    }
  }

  /* --------------------------------- 同步 --------------------------------- */

  function sync() {
    try { syncDirect(); } catch (_) {}
    const s = U.settingsNow();
    const $ = (id) => root.getElementById(id);
    if (activeTab === 'brush') {
      if ($('sw-enabled')) $('sw-enabled').checked = !!s.enabled;
      if ($('sw-mute')) $('sw-mute').checked = !!s.mute;
      if ($('sw-next')) $('sw-next').checked = !!s.autoNext;
      if ($('sw-guard')) $('sw-guard').checked = !!s.popupGuard;
      if ($('sw-skip')) $('sw-skip').checked = !!s.skipVideo;
      if ($('sw-answer')) $('sw-answer').checked = !!s.autoAnswer;
      if ($('sw-submit')) $('sw-submit').checked = !!s.autoSubmit;
      if ($('sw-submit-partial')) $('sw-submit-partial').checked = !!s.submitPartial;
      const runningNow = lastStatus ? !!lastStatus.running : !!s.enabled;
      if ($('btn-run')) $('btn-run').textContent = runningNow ? '暂停刷课 (Alt+A)' : '开始刷课 (Alt+A)';
      if ($('sw-auto')) $('sw-auto').checked = s.autoMode !== false;
      if ($('st-mode')) {
        $('st-mode').textContent = s.autoMode !== false
          ? '模式：全自动（会自动切节、自动答题、走完补刷）'
          : '模式：手动（只接管播放器，不自动切节）';
      }
      if ($('ai-quick-hint')) {
        const p = window.DSJ.ai ? window.DSJ.ai.preset(s.ai && s.ai.provider) : null;
        const chainNames = window.DSJ.ai && window.DSJ.ai.chainStatus ? window.DSJ.ai.chainStatus() : [];
        $('ai-quick-hint').textContent = s.ai && s.ai.enabled
          ? `顺序：${chainNames.length ? chainNames.join(' → ') : (p ? p.name : s.ai.provider)}。点开始会打开新窗口，请先登录。`
          : '未启用（题库为空时不会作答）';
      }
    }
    if (activeTab === 'bank') {
      const n = (window.DSJ.bank.current() || { list: [] }).list.length;
      if ($('bank-count')) $('bank-count').textContent = n + ' 题';
    }
    syncStatus();
    toggleBall(s.showBall !== false);
  }

  function syncDirect() {
    try {
      const $ = (id) => root.getElementById(id);
      const d = window.DSJ && window.DSJ.direct;
      const on = !!U.settingsNow().directOn;
      const sw = $('sw-direct');
      if (sw && sw.checked !== on) sw.checked = on;
      if (!d) return;
      const st = d.status();
      const tag = $('dt-tag');
      if (tag) {
        if (!on) {
          tag.textContent = '已关闭';
          tag.style.background = '';
          tag.style.color = '';
        } else {
          const a3 = st.adapter || st.frameAdapter;
          tag.textContent = a3
            ? a3 && a3.signer === 'md5'
              ? '已就绪'
              : a3 && a3.signer === 'unknown'
              ? '签名未知'
              : '无签名'
            : st.candidates
            ? '可分析'
            : '未识别';
          tag.style.background = a3 && a3.signer === 'md5' ? '#dcfce7' : '';
          tag.style.color = a3 && a3.signer === 'md5' ? '#166534' : '';
        }
      }
      // 关掉开关时按钮灰掉
      for (const id of ['btn-dt-analyze', 'btn-dt-run', 'btn-dt-course', 'btn-dt-ff', 'btn-dt-clear']) {
        const b = $(id);
        if (b) b.style.opacity = on ? '' : '0.45';
      }
      const ad = $('dt-adapt');
      if (ad) {
        const a2 = st.adapter || st.frameAdapter;
        ad.textContent =
          (a2
            ? `接口 ${String(a2.url).slice(0, 60)} · 进度字段 ${a2.progressField} · 签名 ${a2.signer || 'md5'}`
            : `已抓 ${st.captures} 条请求，可识别 ${st.candidates} 条候选`) +
          ` · 目录 ${st.catalog || 0} 节` +
          (st.lastMsg ? ` · ${String(st.lastMsg).replace('[学时直通] ', '')}` : '');
      }
      // dt-line 由按钮自己写结果，这里不再覆盖（以前会把“已开始”刷回旧日志）
    } catch (_) {}
  }

  function syncStatus() {
    const $ = (id) => root.getElementById(id);
    let st = null;
    try {
      st = window.DSJ.core ? window.DSJ.core.status() : null;
    } catch (_) {}
    lastStatus = st;
    if ($('hd-platform')) $('hd-platform').textContent = st ? st.platformName : '未注入';
    if ($('hd-event')) $('hd-event').textContent = st ? st.lastEvent : '待机';
    const dot = root.getElementById('dot');
    if (dot) dot.classList.toggle('off', !(st && st.running));
    if (!$('st-tag')) return;
    $('st-tag').textContent = st && st.running ? '运行中' : '待机';
    const v = st && st.video;
    const durOK = !!(v && isFinite(v.duration) && v.duration > 0);
    const pct = durOK ? Math.min(100, Math.round((v.current * 100) / v.duration)) : 0;
    const prog = $('st-prog');
    if (prog) prog.style.width = pct + '%';
    if ($('st-line')) {
      $('st-line').textContent = v && v.hasVideo
        ? `进度 ${pct}% · ${fmtTime(v.current)}/${durOK ? fmtTime(v.duration) : '--:--'} · ${v.rate || 1}x · ${v.paused ? '已暂停' : '播放中'}`
        : st
        ? `${st.platformName} · 未检测到播放器（点开视频后自动接管）`
        : '未注入';
    }
    if ($('st-detect')) {
      const d = st && st.detected;
      const map = { video: '视频任务点 → 正在刷', work: '答题页 → 自动作答中', doc: '文档/资料 → 浏览放行', audio: '音频任务点', loading: '内容加载中' };
      if ($('st-detect')) $('st-detect').textContent = d ? '识别：' + (map[d] || d) : '识别：等待页面内容';
    }
    if ($('st-queue')) {
      const q = st && st.queue;
      $('st-queue').textContent = q && q.total
        ? `目录进度 ${q.index + 1}/${q.total} · ${q.title || ''}${st && st.pending ? ' · 待补 ' + st.pending : ''}`
        : '未识别到目录（点开课程目录后会自动重试）';
    }
    if ($('st-done')) $('st-done').textContent = st ? st.doneCount : 0;
    if ($('st-watch')) $('st-watch').textContent = st ? Math.round((st.watchSeconds || 0) / 60) : 0;
    if ($('st-rate')) {
      const live = v && isFinite(v.rate) ? v.rate : 0;
      $('st-rate').textContent = (live || U.settingsNow().speed || 1) + 'x';
    }
  }

  function fmtTime(s) {
    s = Math.max(0, Math.round(s || 0));
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}`;
  }

  function renderLog() {
    const el = root.getElementById('log');
    if (!el) return;
    el.innerHTML = '';
    U.logs.slice(-80).forEach((r) => {
      const d = document.createElement('div');
      d.className = r.level;
      const t = new Date(r.t).toLocaleTimeString('zh-CN', { hour12: false });
      d.textContent = `[${t}] ${r.msg}`;
      el.appendChild(d);
    });
    el.scrollTop = el.scrollHeight;
  }

  /* --------------------------------- 工具 --------------------------------- */

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function escapeAttr(s) {
    return escapeHtml(s);
  }
  async function copy(t) {
    try {
      await navigator.clipboard.writeText(t);
      U.log('success', '已复制：' + t.slice(0, 40));
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = t;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
  }
  function sendFrames(cmd) {
    try {
      const walk = (win) => {
        for (let i = 0; i < win.frames.length; i++) {
          try {
            win.frames[i].postMessage({ __dsj_cmd: 1, cmd }, '*');
          } catch (_) {}
          walk(win.frames[i]);
        }
      };
      walk(window);
    } catch (_) {}
  }

  function setVisible(v) {
    wantVisible = v;
    if (!root) return;
    visible = v;
    layoutHost(v);
    const p = root.getElementById('panel');
    if (p) p.classList.toggle('show', v);
    if (v) {
      render();
      syncStatus();
    }
  }
  function toggle() {
    setVisible(!visible);
  }

  function onWinResize() {
    layoutHost(visible);
  }
  function toggleBall(show) {
    if (!root) return;
    if (visible) return;
    const b = root.getElementById('ball');
    if (b) b.style.display = show ? 'flex' : 'none';
    layoutHost(false);
  }

  function openSearch(text) {
    activeTab = 'search';
    setVisible(true);
    render();
    const q = root.getElementById('q-input');
    if (q && text) {
      q.value = text;
      root.getElementById('btn-search').click();
    }
  }

  /* --------------------------------- 启动 --------------------------------- */

  (async () => {
    await U.getSettings(); // 先拿到真实设置再渲染，避免开关状态错位
    mount();
    toggleBall(U.settingsNow().showBall !== false);
    U.onLog(() => {
      if (visible && activeTab === 'brush') renderLog();
    });
    U.onEvent('status', () => {
      if (visible) syncStatus();
    });
    U.onEvent('progress', () => {
      if (visible) syncStatus();
    });
    U.onEvent('captcha', (info) => {
      captchaInfo = info || {};
      activeTab = 'brush';
      setVisible(true);
      render();
      U.log('error', '超星 9010：请在页面手输验证码。插件已停止自动刷课');
    });
    U.onEvent('captcha-cleared', () => {
      if (captchaInfo) {
        captchaInfo = null;
        if (visible) render();
      }
    });
    U.onEvent('ai-login-hint', (info) => {
      aiLoginHint = info || { loginNeeded: true };
      activeTab = 'brush';
      setVisible(true);
      render();
      U.log(
        'warn',
        '请在新窗口登录豆包或 DeepSeek。登录后才能稳定自动答题；不登录只能用几次免费额度'
      );
    });
    U.onEvent('settings', () => {
      if (visible) render();
    });
    setInterval(() => {
      if (visible) syncStatus();
    }, 1000);
    U.log('debug', '面板已注入');
  })();

  window.__DSJ_UI_UNLOAD__ = () => {
    while (unbinds.length) {
      const fn = unbinds.pop();
      try {
        fn();
      } catch (_) {}
    }
    try {
      if (host && host.parentNode) host.parentNode.removeChild(host);
    } catch (_) {}
    host = null;
    root = null;
    window.DSJ.ui = null;
    window.__DSJ_UI_UNLOAD__ = null;
  };

  window.DSJ.ui = { toggle, setVisible, openSearch, render, sync, syncStatus };
})();




































































