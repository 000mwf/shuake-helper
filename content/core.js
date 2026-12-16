/**
 * core.js —— 顶层状态机 + 全帧答题器
 *
 * 设计目标（必须真能用）：
 *  1) 自动切章节/切课题：读目录 → 定位当前高亮项 → 点下一项 → 校验真的跳转了（URL/iframe/标题三者任一变化），
 *     跳不动就重试、再退化成"下一节"按钮，连续失败才停，避免死循环。
 *  2) 每节内容类型自动判定：视频 = 等播完；文档/PPT/音频 = 浏览若干秒放行；作业/测验 = 自动作答+提交后再走。
 *  3) 答题器在任意 frame 运行（超星的章节测验常嵌在 iframe 里），提交后校验成功提示。
 */
(() => {
  const U = window.DSJ.util;
  if (!U) return;
  const PF0 = window.DSJ.platforms;
  if (!PF0) return;
  try {
    if (window.__DSJ_CORE_UNLOAD__) window.__DSJ_CORE_UNLOAD__();
  } catch (_) {}
  const coreCleanups = [];
  function onCoreUnload(fn) {
    coreCleanups.push(fn);
  }

  const PF = window.DSJ.platforms;
  const QZ = window.DSJ.quiz;
  if (!PF) return;
  const platform = U.detectPlatform();
  const cfg = PF.cfg(platform);

  /* =====================================================================
   * 一、答题器：每个 frame 都跑（不依赖顶层）
   * ===================================================================== */
  /**
   * 答题器状态：
   *   lastTry  上次尝试时间（不用“试过就不再试”的死标记）
   *   misses   连续没答上的次数（用来退避，但页面一变就清零）
   *   sig      页面指纹（URL + 题目数量 + 内容 iframe 地址），变了就允许再试
   */
  const workState = { lastTry: 0, misses: 0, submitted: false, sig: '', busy: false };

  function workSig() {
    let qs = [];
    try {
      qs = window.DSJ.quiz ? window.DSJ.quiz.extract(platform, document) : [];
    } catch (_) {}
    let frame = '';
    try {
      frame = (PF.contentFrame && PF.contentFrame() && PF.contentFrame().getAttribute('src')) || '';
    } catch (_) {}
    // 题数可能相同但内容换了（超星切到下一套测验），把题干也算进指纹
    const head = qs.slice(0, 2).map((q) => U.fnv1a(U.normalize(q.qtext || '').slice(0, 60))).join(',');
    return `${location.href}|${qs.length}|${head}|${frame}`;
  }

  function isWorkHere() {
    try {
      return PF.isWorkPage(platform, document);
    } catch (_) {
      return false;
    }
  }

  function hasQuestionsHere() {
    try {
      return !!(window.DSJ.quiz && window.DSJ.quiz.extract(platform, document).length);
    } catch (_) {
      return false;
    }
  }

  const CHAT_HOSTS = /(^|\.)(deepseek|doubao|kimi|moonshot|yiyan\.baidu|chatgpt|openai|claude)\./;
  function whyNo() {
    const s = U.settingsNow();
    if (!s.enabled) return '未启动（enabled=false）';
    if (CHAT_HOSTS.test(location.hostname)) return '聊天页';
    if (s.autoMode === false) return '手动模式';
    if (!s.solveWork) return '未开启作业自动作答';
    if (!s.autoAnswer) return '未开启自动答题';
    if (s.answerMode === 'off') return '作答模式=关闭';
    return '';
  }

  async function solveWorkHere() {
    const s = U.settingsNow();
    if (!s.enabled) return;
    if (CHAT_HOSTS.test(location.hostname)) return;
    if (s.autoMode === false) return;
    if (!s.solveWork || !s.autoAnswer || s.answerMode === 'off') return;
    try {
      if (window.DSJ.core && window.DSJ.core.status && !window.DSJ.core.status().running) return;
    } catch (_) {}
    try {
      if (PF.isStudentCoursePage && PF.isStudentCoursePage()) return;
      if (PF.isCourseListPage && PF.isCourseListPage()) return;
      if (PF.isSpaceHomePage && PF.isSpaceHomePage()) return;
      if (PF.isCourseHomePage && PF.isCourseHomePage()) return;
      if (PF.isCourseMiddlePage && PF.isCourseMiddlePage()) return;
      if (document.querySelector('.chapter_item[onclick*="toOld"]')) return;
    } catch (_) {}
    if (workState.busy) return;
    const sig = workSig();
    if (sig !== workState.sig) {
      // 页面内容变了（换题/换节/手动点到测验）→ 重新允许尝试
      workState.sig = sig;
      workState.misses = 0;
      workState.lastTry = 0;
    }
    if (workState.misses >= 3 && Date.now() - workState.lastTry < 800) return; // 连续失败短暂冷却
    if (Date.now() - workState.lastTry < 250) return;
    if (!isWorkHere() && !hasQuestionsHere()) return;
    if (workState.misses >= 3) U.log('debug', '答题器冷却中（连续没答上 ' + workState.misses + ' 次）');
    workState.lastTry = Date.now();
    workState.busy = true;

    U.log('info', `检测到答题页（${U.IS_TOP ? '顶层' : 'iframe'}），开始自动作答`);
    let r = { hit: 0, total: 0 };
    try {
      r = await QZ.autoAnswerWork({});
    } catch (e) {
      U.log('warn', '答题异常：' + (e.message || e));
    }
    if (r.submitted) {
      const ok = r.verified === true ? true : await QZ.verifySubmitted(600);
      workState.submitted = ok || r.submitted;
      U.log(ok ? 'success' : 'warn', ok ? '已确认提交成功' : '已点提交，继续往下走');
    } else {
      workState.submitted = false; // 没提交就不去等回执
    }
    workState.busy = false;
    const total = (r.results || []).length || r.total || 0;
    // 题目还没渲染出来：不算失败、也不上报“作答完成”，否则会把测验页当成已做完跳走
    if (r.empty || r.skipped || (total === 0 && !r.submitted && !r.error)) {
      if (r.empty || total === 0) workState.lastTry = Date.now() - 200;
      return;
    }
    const applied = (r.results || []).filter((x) => x && x.applied && x.applied.ok).length;
    const answered = Math.max(r.hit || 0, applied);
    if (answered > 0) workState.misses = 0;
    else workState.misses++;
    // 还有题没点上：先别报「作答完成」，下一轮继续选
    if (total > 0 && answered < total && !workState.submitted) {
      workState.lastTry = Date.now() - 200;
      U.log('warn', `还有 ${total - answered} 题没选上，继续作答`);
      return;
    }
    const payload = { hit: answered, total, submitted: workState.submitted };
    if (U.IS_TOP) U.emit('work-done', payload);
    else U.toTop('work-done', payload);
    // 由脚本打开的答题标签页：答完通知后台关闭并让原页继续
    if (workState.submitted && window.opener) {
      try {
        chrome.runtime.sendMessage({ type: 'bg:quizDone' });
      } catch (_) {}
    }
  }

  (function armWorkSolver() {
    setTimeout(solveWorkHere, 400);
    // 每 0.8 秒看一次：页面指纹变了（换题/手动切到测验）就重新判一次
    const workTimer = setInterval(() => {
      if (U.alive && !U.alive()) {
        clearInterval(workTimer);
        return;
      }
      // 内部原因停住（刷完/空白/风控）后，只要不是用户按的暂停、且页面上还有题，就自己接上
      try {
        if (
          U.IS_TOP &&
          window.DSJ.core &&
          !window.DSJ.core.status().running &&
          !(window.DSJ.core.status().userStopped) &&
          U.settingsNow().enabled &&
          U.settingsNow().autoMode !== false &&
          (isWorkHere() || hasQuestionsHere())
        ) {
          U.log('info', '检测到答题页而刷课已停止（非用户暂停），自动重新启动');
          window.DSJ.core.start();
        }
      } catch (_) {}
      const sig = workSig();
      if (sig !== workState.sig) {
        workState.sig = sig;
        workState.misses = 0;
        workState.lastTry = 0;
        setTimeout(solveWorkHere, 250);
        return;
      }
      solveWorkHere();
    }, 800);
    onCoreUnload(() => clearInterval(workTimer));
  })();

  // 供顶层 start() 调用：重新武装答题器
  function rearmWorkSolver() {
    workState.sig = '';
    workState.misses = 0;
    workState.lastTry = 0;
    workState.busy = false;
    setTimeout(solveWorkHere, 200);
  }
  window.__DSJ_REARM__ = rearmWorkSolver;
  // 顶层点「开始」时会给所有 frame 发这条，让每个 frame 的答题器都重新判一次
  const onRearm = (ev) => {
    const d = ev.data;
    if (!d || !d.__dsj_cmd) return;
    if (d.cmd === 'rearm-solver') rearmWorkSolver();
  };
  window.addEventListener('message', onRearm);
  onCoreUnload(() => window.removeEventListener('message', onRearm));

  window.__DSJ_CORE_UNLOAD__ = () => {
    coreCleanups.forEach((fn) => {
      try {
        fn();
      } catch (_) {}
    });
    try {
      if (window.DSJ) window.DSJ.core = null;
    } catch (_) {}
    window.__DSJ_CORE_UNLOAD__ = null;
  };

  if (!U.IS_TOP) return;

  /* =====================================================================
   * 二、顶层状态机
   * ===================================================================== */
  const st = {
    running: false,
    timer: null,
    stepBusy: false,
    sinceLoad: Date.now(),
    lastEvent: '待机',
    doneCount: 0,
    watchSeconds: 0,
    videoLive: null,
    videoJobs: [],
    videoActive: 0,
    detected: '',
    videoEnded: false,
    videosExhausted: false,
    triedWorkTab: false,
    pageFp: '',
    endedAt: 0,
    pausedAt: 0,
    workDoneAt: 0,
    answeredAt: 0,
    workPayload: null,
    workHit: null,
    quizPending: false,
    advanceCount: 0,
    lastTarget: '',
    failStreak: 0,
    doneKeys: new Set(),
    revisitRound: 0,
    captcha: false,
    captchaEpoch: 0,
    captchaManual: false,
    riskQuietUntil: 0,
    userStopped: false,
    reloads: 0,
    blankStreak: 0,
    dialogChoice: new Map(),
    log: [],
    ccetWaitChap: null
  };

  function status() {
    let pv = null;
    try {
      pv = window.DSJ.player ? window.DSJ.player.status() : null;
    } catch (_) {}
    if (st.videoLive) pv = st.videoLive;
    return {
      running: st.running,
      platform,
      platformName: cfg.name,
      url: location.href,
      lastEvent: st.lastEvent,
      doneCount: st.doneCount,
      watchSeconds: Math.round(st.watchSeconds),
      video: pv,
      quizPending: st.quizPending,
      detected: st.detected || '',
      captcha: st.captcha,
      userStopped: st.userStopped,
      whyNoAnswer: (() => { try { return whyNo(); } catch (_) { return ''; } })(),
      solver: { misses: workState.misses, lastTry: workState.lastTry },
      dbg: { workDoneAt: st.workDoneAt, stepBusy: st.stepBusy, sinceLoad: Date.now() - st.sinceLoad, timer: !!st.timer },
      advanceCount: st.advanceCount,
      bankSize: (window.DSJ.bank.current() || { list: [] }).list.length,
      queue: outlineInfo(),
      pending: (() => {
        try {
          return pendingList().length;
        } catch (_) {
          return 0;
        }
      })(),
      videoQueue: (st.videoJobs || []).map((j) => ({
        i: j.index,
        d: Math.round(j.duration || 0),
        t: Math.round(j.current || 0),
        ended: !!j.ended,
        paused: !!j.paused
      })),
      videoActive: st.videoActive
    };
  }

  const BLANK_KEY = 'dsj_blank_streak';
  function blankStreakNow() {
    try {
      return Number(sessionStorage.getItem(BLANK_KEY) || 0) || 0;
    } catch (_) {
      return st.blankStreak || 0;
    }
  }
  function setBlankStreak(v) {
    st.blankStreak = v;
    try {
      sessionStorage.setItem(BLANK_KEY, String(v));
    } catch (_) {}
  }
  function clearBlankStreak() {
    st.blankStreak = 0;
    try {
      sessionStorage.removeItem(BLANK_KEY);
    } catch (_) {}
  }

  /** 内容区是不是空白（被平台风控/加载失败时 iframe 里什么都读取不到） */
  function contentBlank() {
    try {
      if (videoVisibleNow()) return false;
      if (st.videoLive && Number(st.videoLive.duration) > 1) return false;
    } catch (_) {}
    let rich = false;
    const walk = (doc, depth) => {
      if (!doc || depth > 6 || rich) return;
      try {
        if (doc.querySelector('video, audio')) {
          rich = true;
          return;
        }
        if (doc.querySelector('input[type=radio],input[type=checkbox],textarea')) {
          rich = true;
          return;
        }
        const txt = ((doc.body && doc.body.innerText) || '').trim();
        if (txt.length > 40 || /任务点已完成|任务点未完成/.test(txt)) {
          rich = true;
          return;
        }
      } catch (_) {}
      try {
        for (const f of doc.querySelectorAll('iframe')) {
          try {
            if (f.contentDocument) walk(f.contentDocument, depth + 1);
          } catch (__) {}
        }
      } catch (_) {}
    };
    try {
      walk(document, 0);
    } catch (_) {}
    if (rich) return false;
    const f = PF.contentFrame && PF.contentFrame();
    if (!f) {
      return !(document.body && document.body.innerText.trim().length > 30);
    }
    try {
      const d = f.contentDocument;
      if (!d || !d.body) return false;
      if (d.readyState && d.readyState !== 'complete') return false;
      const txt = (d.body.innerText || '').trim();
      return txt.length < 20;
    } catch (_) {
      return false;
    }
  }

  /**
   * 处理超星「还有任务点未完成，是否去完成？」确认框
   * 同一章节第一次选「去学习」（把没完成的补上），第二次选「下一节」（避免卡死）
   */
  function handleTaskDialog() {
    const tip = document.querySelector('.maskDiv.jobFinishTip');
    if (tip) {
      const r = tip.getBoundingClientRect();
      const cs = getComputedStyle(tip);
      if (r.width > 80 && cs.display !== 'none' && Number(cs.opacity) > 0.05) {
        setEvent('关掉「任务点未完成」遮罩，留在当前节播放', 'info');
        U.patchCmd('dismiss-cx-tip');
        st.sinceLoad = Date.now();
        return true;
      }
    }
    if (!PF.findTaskDialog) return false;
    const d = PF.findTaskDialog();
    if (!d) return false;
    const key = currentKey() || location.href;
    const prev = st.dialogChoice.get(key);
    // 本章就有视频时不要点「下一节」，否则遮罩关了人却被切走，视频永远播不了
    if (prev === 'go' && d.next && !hasVideoInfo()) {
      U.realClick(d.next);
      setEvent('该章节仍有未完成任务点，先跳过，稍后补刷', 'warn');
    } else if (d.go) {
      U.realClick(d.go);
      st.dialogChoice.set(key, 'go');
      setEvent('提示：本章还有任务点未完成，先去完成（已自动选择）', 'warn');
    } else if (d.next && !hasVideoInfo()) {
      U.realClick(d.next);
      st.dialogChoice.set(key, 'next');
      setEvent('已选择「下一节」跳过未完成任务点', 'warn');
    } else {
      return false;
    }
    st.sinceLoad = Date.now();
    return true;
  }

  /** 取风控帧里的验证码图片 */
  async function captchaImageData() {
    for (const w of captchaTargets()) {
      try {
        const d = await w.DSJ.captcha.imageDataUrl();
        if (d) return d;
      } catch (_) {}
    }
    return '';
  }

  function captchaNeedLen() {
    try {
      const i = captchaInfoAny();
      const n = i && i.maxLen != null ? Number(i.maxLen) : Number(i && i.input && i.input.maxLength);
      if (n > 0 && n < 12) return n;
    } catch (_) {}
    return 4;
  }

  async function captchaRefresh() {
    for (const w of captchaTargets()) {
      try {
        if (w.DSJ && w.DSJ.captcha && w.DSJ.captcha.refresh) {
          await w.DSJ.captcha.refresh();
          return true;
        }
      } catch (_) {}
    }
    return false;
  }

  async function captchaSettle() {
    for (const w of captchaTargets()) {
      try {
        if (w.DSJ && w.DSJ.captcha && w.DSJ.captcha.settle) {
          await w.DSJ.captcha.settle();
          return;
        }
      } catch (_) {}
    }
    await U.sleep(1200);
  }

  const HOLD_KEY = 'dsj_hold_after_risk';
  function isChaoxing() {
    return /(^|\.)chaoxing\.com$/i.test(location.hostname);
  }
  function isVerifyPage() {
    return /processVerify/i.test(location.href) || captchaAny();
  }
  function markRiskHold() {
    try {
      sessionStorage.setItem(HOLD_KEY, '1');
    } catch (_) {}
    U.saveSettings({ enabled: false }).catch(() => {});
  }
  function isRiskHold() {
    try {
      if (sessionStorage.getItem(HOLD_KEY) === '1') return true;
    } catch (_) {}
    return false;
  }
  function clearRiskHold() {
    try {
      sessionStorage.removeItem(HOLD_KEY);
    } catch (_) {}
  }

  function abortCaptchaAuto(reason) {
    st.captchaEpoch += 1;
    st.captchaManual = true;
    if (reason) U.log('info', reason);
  }

  /** 自动 OCR：只填 4 位到输入框，绝不自动发包。乱交会把用户手输冲掉，再弹 9010。 */
  async function autoSolveCaptcha() {
    const epoch = st.captchaEpoch;
    const s = U.settingsNow();
    const cfg = s.ocr || {};
    if (!cfg.enabled || !cfg.url || cfg.auto === false) {
      setEvent('需要验证码：请在面板或页面输入框手输 4 位后点提交', 'warn');
      return false;
    }
    await captchaSettle();
    if (epoch !== st.captchaEpoch || st.captchaManual) return false;
    if (!captchaAny()) return true;
    const dataUrl = await captchaImageData();
    if (!dataUrl) {
      setEvent('取不到验证码图片，请手输', 'warn');
      return false;
    }
    try {
      const info = captchaInfoAny() || {};
      U.emit('captcha', { hint: info.hint || '', imgSrc: dataUrl, at: Date.now() });
    } catch (_) {}
    const need = captchaNeedLen() || 4;
    let cands = [];
    try {
      const r = await chrome.runtime.sendMessage({ type: 'bg:ocr', payload: { dataUrl, cfg } });
      if (r && r.ok === false) throw new Error(r.error || 'OCR 服务报错');
      const raw = []
        .concat(r && r.candidates ? r.candidates : [])
        .concat([String((r && r.compact) || ''), String((r && r.text) || '')]);
      const cleaned = Array.from(
        new Set(raw.map((x) => String(x).replace(/[^A-Za-z0-9]/g, '')).filter(Boolean))
      );
      cands = cleaned.filter((x) => x.length === need);
    } catch (e) {
      U.log('warn', 'OCR 服务不可用：' + (e.message || e) + '（本地服务用 ocr\\start-ocr.cmd 启动）');
      return false;
    }
    if (epoch !== st.captchaEpoch || st.captchaManual) return false;
    if (!cands.length) {
      setEvent('OCR 没读出 4 位，请手输当前图片（不会自动发包、不会换图）', 'warn');
      try {
        const info = captchaInfoAny() || {};
        U.emit('captcha', { hint: info.hint || '', imgSrc: dataUrl, needManual: true, at: Date.now() });
      } catch (_) {}
      return false;
    }
    const code = cands[0];
    try {
      const info = captchaInfoAny() || {};
      if (info.input && U.setInputValue) U.setInputValue(info.input, code);
      U.emit('captcha', { hint: info.hint || '', imgSrc: dataUrl, code, candidates: cands.slice(0, 3), at: Date.now() });
    } catch (_) {}
    setEvent('OCR 候选：' + cands.slice(0, 3).join(' / ') + '，已填入，请核对后点提交（不会自动发包）', 'info');
    // 超星 9010 禁止自动发包：OCR 经常读错，错包会再弹一张。本地夹具仍自动提交方便回归。
    if (/(^|\.)chaoxing\.com$/i.test(location.hostname)) return false;
    if (epoch !== st.captchaEpoch || st.captchaManual) return false;
    const ok = await captchaSubmit(code);
    U.log(ok ? 'success' : 'warn', `验证码包 ucode=${code} → ${ok ? '通过' : '未通过'}`);
    if (ok) {
      setEvent('验证码已通过（OCR 自动识别），继续刷课', 'success');
      return true;
    }
    setEvent('验证码包未通过，请手输（不点换图）', 'warn');
    return false;
  }

  /** 触发风控后自动降速，减少再次弹验证码 */
  async function slowDownForRisk() {
    const s = U.settingsNow();
    const rg = s.riskGuard || {};
    if (rg.enabled === false) return;
    const cap = Math.min(4, Math.max(1, Number(rg.speedCap) || 1.5));
    if ((Number(s.speed) || 1) > cap) {
      setEvent(`风控提示：当前 ${s.speed}x，可自行调低倍速`, 'warn');
    }
  }

  function setEvent(msg, level = 'info') {
    st.lastEvent = msg;
    st.log.push({ t: Date.now(), msg, level });
    if (st.log.length > 200) st.log.shift();
    U.log(level, msg);
    U.emit('status', status());
  }

  /* ----------------------------- 目录与导航 ----------------------------- */

  function outlineInfo() {
    const items = PF.catalogItems(platform);
    const idx = PF.activeIndex(platform, items);
    return { total: items.length, index: idx, title: items[idx] ? U.text(items[idx]).slice(0, 40) : '' };
  }

  /* -------------------- 完成度：记录 + 平台标记 -------------------- */

  function keyOf(el, i) {
    return i + '|' + U.normalize(U.text(el)).slice(0, 32);
  }

  function currentKey() {
    const items = PF.catalogItems(platform);
    const idx = PF.activeIndex(platform, items);
    if (idx >= 0 && items[idx]) return keyOf(items[idx], idx);
    return '';
  }

  function classifyItems() {
    const items = PF.catalogItems(platform);
    return items.map((el, i) => {
      const key = keyOf(el, i);
      const head = !!(PF.itemIsChapterHead && PF.itemIsChapterHead(el));
      // 平台绿勾 或 我们自己确认过完成（任一成立即算完成，避免重复回刷）
      const marked = PF.itemDone(el);
      const done = !head && (st.doneKeys.has(key) || marked);
      return { el, i, key, done, head };
    });
  }

  function pendingList() {
    return classifyItems().filter((x) => !x.done && !x.head);
  }

  function currentClassified() {
    const items = classifyItems();
    const idx = PF.activeIndex(platform, PF.catalogItems(platform));
    if (idx < 0 || !items[idx]) return null;
    return items[idx];
  }

  function videoJobsAllDoneNow() {
    try {
      if (PF.allVideoJobsFinished && PF.allVideoJobsFinished()) return true;
    } catch (_) {}
    try {
      const wraps = Array.from(document.querySelectorAll('.ans-attach-ct'));
      const videos = wraps.filter((el) => {
        const cls = String(el.className || '');
        return /\bvideoContainer\b/i.test(cls) || el.querySelector('iframe, video');
      });
      if (!videos.length) return false;
      return videos.every((el) => {
        const cls = String(el.className || '');
        if (/\bans-job-finished\b|\bjob-finished\b/i.test(cls)) return true;
        const t = String(el.textContent || '');
        return /任务点已完成/.test(t) && !/任务点未完成/.test(t);
      });
    } catch (_) {
      return false;
    }
  }

  function skipFinishedSection() {
    const cur = currentClassified();
    if (!cur) return false;
    if (cur.head) {
      setEvent('章标题，跳过', 'info');
      advance('章标题，跳过');
      return true;
    }
    const catalogDone = PF.itemDone(cur.el);
    const jobsDone = videoJobsAllDoneNow() || !!(PF.contentJobFinished && PF.contentJobFinished());
    const hasWork = !!(PF.workTabPresent && PF.workTabPresent());
    if (!catalogDone && !jobsDone) return false;
    if (!catalogDone && hasWork) {
      if (!st.triedWorkTab && PF.clickWorkTab && PF.clickWorkTab()) {
        st.triedWorkTab = true;
        setEvent('本节视频已完成，去题目检验', 'info');
        st.sinceLoad = Date.now();
        return true;
      }
      return false;
    }
    try {
      broadcastFrame('player-stop');
    } catch (_) {}
    markDone();
    setEvent(catalogDone ? '目录已打勾，本节结束，切换下一节' : '本节任务点已完成，切换下一节', 'info');
    advance(catalogDone ? '目录已打勾' : '本节任务点已完成');
    return true;
  }

  function unwatchCatalogGreen() {
    if (st.catObs) {
      try {
        st.catObs.disconnect();
      } catch (_) {}
      st.catObs = null;
    }
  }

  function watchCatalogGreen() {
    unwatchCatalogGreen();
    let el = null;
    try {
      const cur = currentClassified();
      el = cur && cur.el;
    } catch (_) {}
    if (!el || typeof MutationObserver === 'undefined') return;
    try {
      st.catObs = new MutationObserver(() => {
        if (!st.running || st.stepBusy) return;
        try {
          skipFinishedSection();
        } catch (_) {}
      });
      st.catObs.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    } catch (_) {}
  }

  function markDone() {
    const items = PF.catalogItems(platform);
    const idx = PF.activeIndex(platform, items);
    if (idx >= 0 && items[idx]) {
      st.doneKeys.add(keyOf(items[idx], idx));
      st.revisitRound = 0;
    }
  }

  const COURSE_NAV_KEY = 'dsj_course_nav';
  let courseNav = { lastId: '', allDone: false };
  let courseNavReady = false;

  function loadCourseNav() {
    try {
      chrome.storage.local.get([COURSE_NAV_KEY], (raw) => {
        courseNav = Object.assign({ lastId: '', allDone: false }, (raw && raw[COURSE_NAV_KEY]) || {});
        courseNavReady = true;
      });
    } catch (_) {
      courseNavReady = true;
    }
  }

  function saveCourseNav(patch, then) {
    courseNav = Object.assign({ lastId: '', allDone: false }, courseNav, patch || {});
    try {
      chrome.storage.local.set({ [COURSE_NAV_KEY]: courseNav }, () => {
        if (typeof then === 'function') then();
      });
    } catch (_) {
      if (typeof then === 'function') then();
    }
  }

  loadCourseNav();

  function goCourseList() {
    try {
      location.href = 'https://mooc2-ans.chaoxing.com/visit/interaction';
      return true;
    } catch (_) {
      return false;
    }
  }

  /** 本门大课目录走完：回课程列表，点下一门未完成的课 */
  function leaveForNextCourse() {
    if (platform === 'ccet' || (PF.isCcet && PF.isCcet())) {
      if (!(PF.isCcetPlayer && PF.isCcetPlayer())) return false;
      if (PF.ccetCanLeavePlayer && !PF.ccetCanLeavePlayer()) return false;
      if (PF.ccetClickPlayerBack && PF.ccetClickPlayerBack()) {
        setEvent('本课全部节次已刷完，返回已购买课程', 'success');
        st.sinceLoad = Date.now();
        st.videoEnded = false;
        st.endedAt = 0;
        st.videosExhausted = false;
        resetVideoJobs();
        return true;
      }
      return false;
    }
    if (!isChaoxing() || !/studentstudy/i.test(location.href)) return false;
    const items = PF.catalogItems(platform);
    if (!items.length) return false;
    const lastId = (PF.currentCourseId && PF.currentCourseId()) || courseNav.lastId || '';
    setEvent('本门课程已刷完，返回课程列表继续下一门', 'success');
    st.sinceLoad = Date.now();
    saveCourseNav({ lastId, allDone: true }, () => {
      if (PF.backToCourseHome && PF.backToCourseHome()) return;
      goCourseList();
    });
    return true;
  }

  /** 目录走完后：回头补刷没完成的节点；本门都完了就换下一门课 */
  function revisitPending() {
    if (platform === 'ccet' || (PF.isCcet && PF.isCcet())) {
      if (PF.isCcetPlayer && PF.isCcetPlayer()) {
        if (leaveForNextCourse()) return true;
        const r = PF.ccetClickNextChapter && PF.ccetClickNextChapter();
        if (r && r.ok) {
          setEvent('打开下一节：' + (r.name || ''), 'success');
          st.sinceLoad = Date.now();
          st.videoEnded = false;
          st.endedAt = 0;
          st.videosExhausted = false;
          resetVideoJobs();
          return true;
        }
        setEvent('右侧还有未完成节次，继续停留本课', 'info');
        return true;
      }
      if (leaveForNextCourse()) return true;
      stop('没有未完成的课程');
      return false;
    }
    const pend = pendingList();
    if (!pend.length) {
      if (leaveForNextCourse()) return true;
      stop('全部任务点已完成');
      return false;
    }
    if (st.revisitRound >= 2) {
      stop(`仍有 ${pend.length} 个任务点未完成，已重试 2 轮`);
      return false;
    }
    st.revisitRound++;
    const t = pend[0];
    const clickable = PF._firstVisible((cfg.catalogClickable || []).map((s) => PF._q(s, t.el)).filter(Boolean)) || t.el;
    U.realClick(clickable);
    setEvent(`回头补刷未完成：${U.text(t.el).slice(0, 24)}（第 ${st.revisitRound} 轮）`, 'warn');
    st.sinceLoad = Date.now();
    resetVideoJobs();
    return true;
  }

  function snapshot() {
    const iframe = PF._firstVisible(cfg.frameSel.map((s) => PF._q(s)).filter(Boolean));
    const active = PF.catalogItems(platform)[PF.activeIndex(platform, PF.catalogItems(platform))];
    return {
      url: location.href,
      iframe: iframe ? iframe.getAttribute('src') || '' : '',
      title: active ? U.text(active) : '',
      quizId: (document.body ? document.body.innerText.length : 0).toString()
    };
  }

  async function waitNavigate(before, timeout = 12000) {
    const hit = await U.waitFor(() => {
      const now = snapshot();
      if (now.url !== before.url) return 'url';
      if (now.iframe !== before.iframe) return 'iframe';
      if (now.title !== before.title) return 'title';
      return null;
    }, timeout, 200);
    return hit || '';
  }

  /** 切到下一节；返回 true=确实跳转了 */
  async function advance(reason) {
    if (st.stepBusy) return false;
    st.stepBusy = true;
    try {
      setEvent(`准备下一节（原因：${reason}）`);
      PF.dismissOverlays(platform);
      await U.sleep(80);

      const before = snapshot();

      // 跳过章标题和已完成节点：直接点后面第一个未完成节
      let jumped = 0;
      try {
        const items = classifyItems();
        const curIdx = PF.activeIndex(platform, PF.catalogItems(platform));
        let target = -1;
        for (let i = curIdx + 1; i < items.length; i++) {
          if (items[i].head) continue;
          if (!items[i].done) {
            target = i;
            break;
          }
        }
        if (target >= 0 && target !== curIdx && PF.clickCatalogItem(platform, target)) {
          jumped = Math.max(1, target - curIdx);
        }
      } catch (_) {}

      let r = { ok: true, reason: jumped ? 'skip-done' : 'next' };
      if (!jumped) {
        r = await PF.nextChapter(platform);
        if (!r.ok) {
          st.stepBusy = false;
          return revisitPending();
        }
      } else {
        setEvent(`已打开下一节（跳过 ${Math.max(0, jumped - 1)} 个章标题/已完成节点）`, 'info');
      }

      // 超星可能弹「还有任务点未完成」确认框挡住导航
      let moved = '';
      for (let i = 0; i < 2; i++) {
        moved = await waitNavigate(before, 1200);
        if (moved) break;
        if (PF.confirmSubmit && PF.confirmSubmit()) {
          await U.sleep(200);
          continue;
        }
        if (handleTaskDialog()) {
          await U.sleep(180);
          continue;
        }
        break;
      }
      const after = snapshot();
      const targetKey = after.url + '|' + after.iframe + '|' + after.title;

      if (!moved) {
        st.failStreak++;
        setEvent(`点击下一节后页面未跳转（第 ${st.failStreak} 次）`, 'warn');
        // 重试一次：再点一次（有些平台第一次点击只是展开）
        if (st.failStreak <= 2) {
          await U.sleep(250);
          await PF.nextChapter(platform);
          const moved2 = await waitNavigate(before, 2500);
          if (!moved2) {
            st.stepBusy = false;
            if (st.failStreak >= 2) {
              stop('连续两次点击未跳转（目录可能需要展开）');
            }
            return false;
          }
        } else {
          st.stepBusy = false;
          return false;
        }
      }

      if (targetKey === st.lastTarget) {
        st.failStreak++;
        setEvent('下一节与上一节相同，可能已到末尾', 'warn');
        if (st.failStreak >= 2) stop('已到末尾（下一节与当前相同）');
        st.stepBusy = false;
        return false;
      }

      st.lastTarget = targetKey;
      st.failStreak = 0;
      st.advanceCount++;
      st.sinceLoad = Date.now();
      resetVideoJobs();
      st.workDoneAt = 0;
      st.workHit = null;
      st.pausedAt = 0;
      setEvent(`已进入下一节（${moved}），等待内容加载`, 'success');
      watchCatalogGreen();
      return true;
    } finally {
      st.stepBusy = false;
    }
  }

  /* ----------------------------- 内容类型判定 ---------------------------- */

  function localVideo() {
    try {
      return window.DSJ.player ? window.DSJ.player.status() : null;
    } catch (_) {
      return null;
    }
  }

  function videoVisibleNow() {
    const check = (doc, depth, frameEl) => {
      if (!doc || depth > 6) return false;
      if (frameEl) {
        try {
          if (!U.visible(frameEl)) return false;
        } catch (_) {}
      }
      try {
        for (const v of doc.querySelectorAll('video')) {
          if (U.visible(v)) return true;
        }
        for (const f of PF._qa('iframe', doc)) {
          try {
            if (f.contentDocument && check(f.contentDocument, depth + 1, f)) return true;
          } catch (_) {}
        }
      } catch (_) {}
      return false;
    };
    return check(document, 0, null);
  }

  function hasVideoInfo() {
    if ((st.videoJobs || []).length && allVideoJobsDone()) return false;
    if (videoVisibleNow()) return true;
    if ((st.videoJobs || []).some((j) => !j.ended && Number(j.duration) > 1)) return true;
    if (st.videoLive) st.videoLive = null;
    return false;
  }

  function resetVideoJobs() {
    st.videoJobs = [];
    st.videoActive = 0;
    st.videoLive = null;
    st.videoEnded = false;
    st.videosExhausted = false;
    st.triedWorkTab = false;
    st.docNeedScroll = false;
    st.docScrollTicks = 0;
  }

  function jobKeyOf(p) {
    if (p && p.key) return String(p.key);
    if (p && Number.isFinite(Number(p.seq))) return 'v' + Number(p.seq);
    return 'd' + Math.round(Number(p && p.duration) || 0);
  }

  function upsertVideoJob(p, extra) {
    const payload = p || {};
    if (Number.isFinite(Number(payload.seq)) && Number(payload.seq) < 0) return null;
    const hasSeq = Number.isFinite(Number(payload.seq));
    const index = hasSeq ? Number(payload.seq) : 0;
    const total = Math.max(1, Number(payload.total) || 1);
    const duration = Number(payload.duration) || 0;
    const key = jobKeyOf(payload);
    let job = (st.videoJobs || []).find((j) => duration > 1 && Math.abs((j.duration || 0) - duration) < 1.5);
    if (!job) {
      job = (st.videoJobs || []).find((j) => j.key === key);
    }
    if (!job && hasSeq) {
      job = (st.videoJobs || []).find((j) => j.index === index && !(j.duration > 1));
    }
    if (!job) {
      job = { key, index, total, duration, current: 0, paused: true, ended: false, t: Date.now() };
      st.videoJobs = st.videoJobs || [];
      st.videoJobs.push(job);
    }
    if (hasSeq) {
      job.index = index;
      job.key = 'v' + index;
    }
    job.total = Math.max(job.total || 1, total);
    st.videoJobs.sort((a, b) => a.index - b.index);
    if (duration > 1) job.duration = duration;
    if (Number.isFinite(Number(payload.current))) job.current = Number(payload.current);
    if (typeof payload.paused === 'boolean') job.paused = payload.paused;
    job.t = Date.now();
    if (extra && extra.ended) job.ended = true;
    if (payload.jobDone) job.ended = true;
    return job;
  }

  function firstUnfinishedIndex() {
    const jobs = st.videoJobs || [];
    if (!jobs.length) return 0;
    const sorted = jobs.slice().sort((a, b) => a.index - b.index);
    const total = Math.max(...sorted.map((j) => j.total || 1), jobs.length);
    for (let i = 0; i < total; i++) {
      const job = sorted.find((j) => j.index === i);
      if (!job || !job.ended) return i;
    }
    return -1;
  }

  function allVideoJobsDone() {
    const jobs = st.videoJobs || [];
    if (!jobs.length) return false;
    const total = Math.max(...jobs.map((j) => j.total || 1), jobs.length);
    if (jobs.length < total) return false;
    return jobs.every((j) => j.ended);
  }

  function syncVideoTurn() {
    const idx = firstUnfinishedIndex();
    const prev = st.videoActive;
    st.videoActive = idx;
    if (idx < 0) return -1;
    const job = (st.videoJobs || []).find((j) => j.index === idx);
    const total = (job && job.total) || Math.max((st.videoJobs || []).length, idx + 1);
    if (total > 1 && prev !== idx) {
      const dur = job && job.duration ? `（${Math.round(job.duration)} 秒）` : '';
      setEvent(`本节第 ${idx + 1}/${total} 个视频${dur}`);
    }
    broadcastFrame('player-turn', { index: idx, total });
    return idx;
  }

  function pageFingerprint() {
    const f = PF.contentFrame && PF.contentFrame();
    const src = f ? f.getAttribute('src') || '' : '';
    let inner = '';
    try {
      const d = f && f.contentDocument;
      const innerF = d && d.querySelector('iframe');
      inner = innerF ? innerF.getAttribute('src') || '' : '';
    } catch (_) {}
    const job = PF.activeJobKind ? PF.activeJobKind() : '';
    let idx = -1;
    try {
      idx = PF.activeIndex(platform, PF.catalogItems(platform));
    } catch (_) {}
    return `${location.href}|${src}|${inner}|${job}|${idx}`;
  }

  function workHere(doc = document) {
    try {
      return PF.isWorkPage(platform, doc);
    } catch (_) {
      return false;
    }
  }

  function workAnywhere() {
    if (PF.eachFrameDoc) {
      return PF.eachFrameDoc((d) => {
        try {
          return workHere(d);
        } catch (_) {
          return false;
        }
      });
    }
    if (workHere(document)) return true;
    for (const f of PF._qa('iframe')) {
      try {
        const d = f.contentDocument;
        if (d && workHere(d)) return true;
      } catch (_) {}
    }
    return false;
  }

  function iframeLoading() {
    for (const f of PF._qa('iframe')) {
      try {
        const d = f.contentDocument;
        if (!d || !d.body || d.body.innerText.trim().length < 10) {
          if (f.getAttribute('src')) return true;
        }
      } catch (_) {
        return true; // 跨域帧：无法判断，按“有内容”处理
      }
    }
    return false;
  }

  /** 独立答题页答完后回到课程页/上一页，继续刷课 */
  function returnToCourse() {
    const back = PF._byText(['返回', '返回课程', '返回上一页', '继续学习', '返回作业列表', '关闭'], document, 'a,button,div,span');
    if (back && !/关闭/.test(U.text(back))) {
      U.realClick(back);
      setEvent('答题完成，已返回课程页继续', 'success');
      st.sinceLoad = Date.now();
      return true;
    }
    if (history.length > 1) {
      history.back();
      setEvent('答题完成，已返回上一页继续', 'success');
      st.sinceLoad = Date.now();
      return true;
    }
    stop('本页已完成（没有可返回的课程页）');
    return false;
  }

  /* -------------------- 风控页：顶层或同源 iframe 都要能认 -------------------- */

  function captchaTargets() {
    const out = [];
    if (window.DSJ.captcha && window.DSJ.captcha.detect()) out.push(window);
    for (const f of PF._qa('iframe')) {
      try {
        const w = f.contentWindow;
        if (w && w.DSJ && w.DSJ.captcha && w.DSJ.captcha.detect()) out.push(w);
      } catch (_) {}
    }
    return out;
  }

  function captchaAny() {
    return captchaTargets().length > 0;
  }

  function captchaInfoAny() {
    const list = captchaTargets();
    for (const w of list) {
      try {
        const i = w.DSJ.captcha.info();
        if (i) return i;
      } catch (_) {}
    }
    return null;
  }

  async function captchaSubmit(code) {
    abortCaptchaAuto('按你输入的验证码发这一包，取消自动识别');
    const list = captchaTargets();
    for (const w of list) {
      try {
        const ok = await w.DSJ.captcha.submit(code);
        if (ok) return true;
      } catch (_) {}
    }
    return false;
  }

  function detectKind() {
    const job = PF.activeJobKind ? PF.activeJobKind() : '';
    const visVideo = videoVisibleNow();
    // 点了「题目检验」等答题页签：即使 DOM 里还藏着上一个视频，也按答题处理
    if (job === 'work') return 'work';
    if (job === 'doc') return 'doc';
    if (visVideo) return 'video';
    if (job === 'video') return 'video';
    if (workAnywhere()) return 'work';
    if (hasQuestionsHere()) return 'work';
    if (PF._qa('audio').length) return 'audio';
    if (iframeLoading()) return 'loading';
    return 'doc';
  }

  function ccetKickPlay() {
    try {
      if (PF.ccetTryPlay) PF.ccetTryPlay();
    } catch (_) {}
    try {
      broadcastFrame('player-start');
    } catch (_) {}
  }

  function onCcetPatchMsg(ev) {
    const d = ev && ev.data;
    if (!d || d.__dsj !== 'ccet-next-result') return;
    if (!st.running) return;
    if (d.reason === 'last') {
      st.videoEnded = true;
      st.videosExhausted = true;
      setEvent('已经是最后一个视频', 'success');
      return;
    }
    if (d.ok) {
      setEvent(
        '已切换到：' + (d.name || '下一节') + (d.total ? `（${(Number(d.index) || 0) + 1}/${d.total}）` : ''),
        'success'
      );
      st.videoEnded = false;
      st.endedAt = 0;
      st.videosExhausted = false;
      st.ccetIgnoreEndUntil = Date.now() + 1000;
      st.sinceLoad = Date.now();
      resetVideoJobs();
      return;
    }
    if (d.reason === 'no-vue') st.ccetNeedDomNext = true;
  }
  window.addEventListener('message', onCcetPatchMsg);
  onCoreUnload(() => {
    try {
      window.removeEventListener('message', onCcetPatchMsg);
    } catch (_) {}
  });

  function tickCcet(loadedFor) {
    try {
      PF.ccetNoteBlockers && PF.ccetNoteBlockers();
      PF.dismissOverlays(platform);
    } catch (_) {}

    const replayNow = !!(PF.ccetSeesReplay && PF.ccetSeesReplay());
    const atEnd = replayNow || !!(PF.ccetVideoAtEnd && PF.ccetVideoAtEnd());
    const lastToast = !!(PF.ccetLastVideoToast && PF.ccetLastVideoToast());
    const ignoreEnd = loadedFor < 900 || (Date.now() < (st.ccetIgnoreEndUntil || 0) && !replayNow);
    const endedNow = !ignoreEnd && !!(st.videoEnded || st.videosExhausted || lastToast || atEnd);
    if (loadedFor < 200 && !endedNow) return true;

    if (PF.ccetConfirmPlayNext && PF.ccetConfirmPlayNext()) {
      setEvent('播放下一节', 'success');
      st.sinceLoad = Date.now();
      st.videoEnded = false;
      st.endedAt = 0;
      st.videosExhausted = false;
      st.ccetWaitChap = null;
      resetVideoJobs();
      ccetKickPlay();
      return true;
    }

    if (PF.isCcetPlayer && PF.isCcetPlayer()) {
      const chapKey = (PF.ccetActiveKey && PF.ccetActiveKey()) || '';
      if (st.ccetWaitChap) {
        if (chapKey && chapKey !== st.ccetWaitChap.key) {
          setEvent('已切到下一节，等待播放器就绪', 'success');
          st.ccetWaitChap = null;
          st.videoEnded = false;
          st.endedAt = 0;
          st.videosExhausted = false;
          st.ccetIgnoreEndUntil = Date.now() + 1000;
          st.sinceLoad = Date.now();
          resetVideoJobs();
          return true;
        }
        const waited = Date.now() - st.ccetWaitChap.at;
        if (waited < 2500) {
          setEvent('正在切换下一节…', 'info');
          return true;
        }
        if (waited < 5000 && st.ccetNeedDomNext) {
          st.ccetNeedDomNext = false;
          const r = PF.ccetClickNextChapter && PF.ccetClickNextChapter();
          if (r && r.ok) {
            setEvent('目录点击下一节：' + (r.name || ''), 'info');
            st.ccetWaitChap.at = Date.now();
            return true;
          }
        }
        if (waited < 6000) {
          setEvent('正在切换下一节…', 'info');
          return true;
        }
        st.videoEnded = true;
        st.ccetWaitChap = null;
        setEvent('上一节还没切走，再切一次', 'warn');
      }

      const canLeave = lastToast || !!(PF.ccetCanLeavePlayer && PF.ccetCanLeavePlayer());
      if (endedNow) {
        if (canLeave) {
          if (PF.ccetClickPlayerBack && PF.ccetClickPlayerBack()) {
            setEvent('本课全部节次已刷完，返回上一页核对进度', 'success');
            st.sinceLoad = Date.now();
            st.videoEnded = false;
            st.endedAt = 0;
            st.videosExhausted = false;
            st.ccetWaitChap = null;
            resetVideoJobs();
            return true;
          }
        }
        try {
          U.patchCmd && U.patchCmd('ccet-next');
        } catch (_) {}
        st.ccetWaitChap = { key: chapKey, at: Date.now() };
        st.ccetNeedDomNext = false;
        setEvent(replayNow ? '本节已完（重播），不重播，切下一节' : '本节已完，切换下一节', 'success');
        st.sinceLoad = Date.now();
        return true;
      }
      if (!replayNow && !atEnd) {
        const paused = !!(st.videoLive && st.videoLive.paused);
        if (paused && loadedFor > 1500) ccetKickPlay();
        if (!hasVideoInfo() && !videoVisibleNow() && loadedFor > 2000) ccetKickPlay();
      }
      if (!hasVideoInfo() && !videoVisibleNow() && !replayNow && !atEnd) {
        setEvent('播放页等待视频，播完立刻切下一节', 'info');
      }
      return true;
    }

    if (PF.ccetEnsureCourseTab && PF.ccetEnsureCourseTab()) {
      setEvent('切换到已购买课程', 'info');
      st.sinceLoad = Date.now();
      return true;
    }

    if (PF.isCcetCourseList && PF.isCcetCourseList()) {
      const rows = (PF.ccetCourseRows && PF.ccetCourseRows()) || [];
      const unfinished = rows.filter((r) => !r.done);
      if (unfinished.length) {
        const r = PF.ccetClickUnfinishedCourse && PF.ccetClickUnfinishedCourse();
        if (r && r.ok) {
          const pct = unfinished.find((x) => x.name === r.name);
          setEvent(
            '打开未完成课程：' + r.name + (pct && pct.progress != null ? `（${pct.progress}%）` : ''),
            'success'
          );
          st.sinceLoad = Date.now();
          resetVideoJobs();
          return true;
        }
      }
      if (rows.length && rows.every((r) => r.done)) {
        if (PF.ccetMarkCurrentProjectDone) PF.ccetMarkCurrentProjectDone();
        if (PF.ccetClickListBack && PF.ccetClickListBack()) {
          setEvent('本项目课程均已 100%，返回项目列表', 'success');
          st.sinceLoad = Date.now();
          return true;
        }
      }
      if (!rows.length && loadedFor < 6000) {
        setEvent('等待已购买课程列表', 'info');
        return true;
      }
      if (unfinished.length) {
        setEvent('还有未到 100% 的课程，继续学习', 'info');
        return true;
      }
      stop('没有未完成的已购买课程');
      return true;
    }

    if (PF.isCcetProjectList && PF.isCcetProjectList()) {
      const r = PF.ccetClickUnfinishedProject && PF.ccetClickUnfinishedProject();
      if (r && r.ok) {
        setEvent('打开未完成项目：' + r.name, 'success');
        st.sinceLoad = Date.now();
        return true;
      }
      stop('没有未完成的已购项目');
      return true;
    }

    return false;
  }

  /* -------------------------------- 主循环 ------------------------------- */

  function tick() {
    if (U.alive && !U.alive()) {
      if (st.timer) {
        clearInterval(st.timer);
        st.timer = 0;
      }
      return;
    }
    const s = U.settingsNow();
    const rate = Math.min(16, Math.max(0.5, Number(s.speed) || 1));
    try {
      if (U.persistWantRate) U.persistWantRate(rate);
    } catch (_) {}
    broadcastFrame('player-rate', { rate });
    broadcastFrame('report-status');
    // 视频就在顶层页时（视频+题目同页），本地取状态
    if (!st.videoLive) {
      const lv = localVideo();
      if (lv && lv.hasVideo && Number(lv.duration) > 1) {
        st.videoLive = {
          hasVideo: true,
          current: lv.current || 0,
          duration: lv.duration || 0,
          rate: lv.rate || 1,
          paused: !!lv.paused
        };
      }
    }
    if (!st.running) return;

    // ① 超星 9010：完全放手。不 OCR、不发包、不自动继续。过关后必须用户再点开始。
    if (captchaAny()) {
      if (!st.captcha) {
        st.captcha = true;
        const info = captchaInfoAny() || {};
        U.emit('captcha', { hint: info.hint || '', imgSrc: info.imgSrc || '', manualOnly: true, at: Date.now() });
        if (isChaoxing()) {
          markRiskHold();
          slowDownForRisk();
          stop('超星 9010，请在页面手输验证码。过了之后再点「开始刷课」', true);
        } else {
          autoSolveCaptcha().catch(() => {});
        }
      }
      return;
    }
    if (st.captcha) {
      st.captcha = false;
      st.captchaManual = false;
      st.sinceLoad = Date.now();
      U.emit('captcha-cleared', {});
      if (isChaoxing()) {
        markRiskHold();
        stop('验证码已过，已暂停。确认页面正常后再点「开始刷课」', true);
        return;
      }
    }

    if (st.stepBusy) return;

    // 目录 / 页签 / 内容 iframe 变了（播放中途点「题目检验」、手动点目录）：丢掉残留的视频态，重新跟页
    const fp = pageFingerprint();
    if (st.pageFp && fp !== st.pageFp) {
    resetVideoJobs();
    st.docNeedScroll = false;
    st.pausedAt = 0;
    st.workDoneAt = 0;
    st.answeredAt = 0;
    st.quizPending = false;
    st.sinceLoad = Date.now();
      try {
        rearmWorkSolver();
      } catch (_) {}
      broadcastFrame('rearm-solver');
      const job = PF.activeJobKind ? PF.activeJobKind() : '';
      st.detected = detectKind();
      setEvent(job === 'work' ? '检测到切换到答题页，开始跟进作答' : '页面内容已切换，重新识别');
    }
    st.pageFp = fp;

    // 「确认提交?」弹框：直接点提交（不能停在这）
    if (PF.confirmSubmit && PF.confirmSubmit()) {
      st.sinceLoad = Date.now();
      return;
    }

    // 确认框挂着不动时也处理掉，别让它挡路
    if (PF.findTaskDialog && PF.findTaskDialog()) {
      if (handleTaskDialog()) {
        return;
      }
    }

    // 手动模式：只保持播放器（倍速/静音/续播），不自动切节、不自动答题
    if (U.settingsNow().autoMode === false) {
      st.detected = detectKind();
      return;
    }

    const loadedFor = Date.now() - st.sinceLoad;
    st.detected = detectKind();

    if (!courseNavReady) return;

    if (platform === 'ccet' || (PF.isCcet && PF.isCcet())) {
      if (tickCcet(loadedFor)) return;
    }

    if (PF.isSpaceHomePage && PF.isSpaceHomePage()) {
      if (loadedFor < 300) return;
      const ifr = document.querySelector('iframe[src*="visit/interaction"]');
      const src = ifr && (ifr.src || ifr.getAttribute('src'));
      if (src) {
        setEvent('打开课程列表', 'info');
        location.href = src;
        st.sinceLoad = Date.now();
      }
      return;
    }

    if (PF.isCourseListPage && PF.isCourseListPage()) {
      if (loadedFor < 400) return;
      const r = PF.clickNextUnfinishedCourse(courseNav.lastId);
      if (r && r.ok) {
        saveCourseNav({ allDone: false, lastId: courseNav.lastId });
        setEvent('打开未完成课程：' + r.name, 'success');
        st.sinceLoad = Date.now();
        return;
      }
      stop('没有未完成的其他课程');
      return;
    }

    if (PF.isCourseMiddlePage && PF.isCourseMiddlePage()) {
      if (loadedFor < 300) return;
      if (PF.enterCourseStudy && PF.enterCourseStudy()) {
        setEvent('进入课程学习页', 'info');
        st.sinceLoad = Date.now();
      }
      return;
    }

    if (PF.isStudentCoursePage && PF.isStudentCoursePage()) {
      if (loadedFor < 600) return;
      const r = PF.clickUnfinishedChapter && PF.clickUnfinishedChapter();
      if (r && r.ok) {
        setEvent('打开未完成章节：' + r.name, 'success');
        st.sinceLoad = Date.now();
      } else {
        setEvent('课程目录没有未完成章节', 'warn');
        st.sinceLoad = Date.now();
      }
      return;
    }

    if (PF.isCourseHomePage && PF.isCourseHomePage()) {
      if (loadedFor < 300) return;
      if (courseNav.allDone) {
        setEvent('本门已刷完，打开课程列表', 'info');
        goCourseList();
        st.sinceLoad = Date.now();
        return;
      }
      if (PF.enterCourseStudy && PF.enterCourseStudy()) {
        setEvent('从课程主页进入章节', 'info');
        st.sinceLoad = Date.now();
      }
      return;
    }

    if (
      isChaoxing() &&
      loadedFor > 800 &&
      !/studentstudy|knowledge\/cards|mycourse\/stu|visit\/interaction|stucoursemiddle|studentcourse|doHomeWork|exam\/test|processVerify/i.test(location.href)
    ) {
      setEvent('不在学习页，打开课程列表继续刷未完成课', 'info');
      goCourseList();
      st.sinceLoad = Date.now();
      return;
    }

    // 右边目录出现绿勾 = 这一节结束，立刻切下一节（不必等视频播完）
    if (loadedFor >= 400) {
      try {
        if (skipFinishedSection()) return;
      } catch (_) {}
    }

    // 本节视频都处理完了，目录还没打勾：去题目检验，绝不因视频页卡住就切下一节
    if (st.videosExhausted && loadedFor >= 500) {
      try {
        const cur = currentClassified();
        if (cur && PF.itemDone(cur.el)) {
          markDone();
          advance('目录已完成，切换下一节');
          return;
        }
        if (cur && PF.itemUnfinished(cur.el) && detectKind() !== 'work' && !st.triedWorkTab) {
          st.triedWorkTab = true;
          if (PF.clickWorkTab && PF.clickWorkTab()) {
            setEvent('本节未完成视频已刷完，去题目检验', 'info');
            st.sinceLoad = Date.now();
            return;
          }
        }
        if (videoJobsAllDoneNow() && !(PF.workTabPresent && PF.workTabPresent())) {
          markDone();
          advance('本节任务点已完成');
          return;
        }
      } catch (_) {}
    }

    // 1) 视频播完 → 立刻切下一节（不要等 2 秒加载窗，也不要等平台自动切）
    if (st.videoEnded) {
      const base = Number(s.nextDelay);
      const delay = Number.isFinite(base) && base > 0 ? Math.min(base, 300) : 200;
      if (Date.now() - st.endedAt >= delay) {
        st.doneCount++;
        advance('视频播放完成');
      }
      return;
    }

    if (loadedFor < 500) return; // 刚切页，给内容加载时间

    // 2) 视频在播 → 计时。答题/文档页签优先，避免隐藏视频把文章页锁死
    if (hasVideoInfo() && detectKind() !== 'work' && detectKind() !== 'doc') {
      st.detected = 'video';
      syncVideoTurn();
      const v = st.videoLive;
      if (!v) return;
      if (!v.paused) {
        st.watchSeconds += 2;
        st.pausedAt = 0;
        return;
      }
      if (!st.pausedAt) st.pausedAt = Date.now();
      if (Date.now() - st.pausedAt > 20000) {
        if (!videoVisibleNow()) {
          st.videoLive = null;
          st.pausedAt = 0;
          return;
        }
        setEvent('视频暂停中，正在当前节续播（不跳节）', 'warn');
        broadcastFrame('player-start');
        st.pausedAt = Date.now();
      }
      return;
    }

    // 3) 作业/测验页
    const kind = detectKind();
    st.detected = kind;
    if (kind === 'work') {
      st.quizPending = true;
      if (st.workDoneAt && Date.now() - st.workDoneAt > 350) {
        st.quizPending = false;
        // 有题没答上、又没提交 → 停下来等人工，别把整卷丢掉
        const wp = st.workPayload || {};
        if (wp.total > 0 && wp.hit < wp.total && !wp.submitted) {
          stop(`本页有 ${wp.total - wp.hit} 道题没答上，已停下（补题库或配 AI 后再继续）`);
          return;
        }
        markDone();
        // ① 测验/作业结果页自带的「下一节」（超星章节详情页底部就有）
        st.answeredAt = Date.now();
        if (PF.nextChapterButton()) {
          setEvent('测验完成，点击「下一节」继续', 'success');
          st.sinceLoad = Date.now();
          st.workDoneAt = 0;
          return;
        }
        // ② 目录推进 ③ 独立答题页则返回课程页
        const items = PF.catalogItems(platform);
        if (items.length && PF.activeIndex(platform, items) >= 0) advance('本节测验/作业已作答');
        else returnToCourse();
      } else if (st.answeredAt && Date.now() - st.answeredAt > 1200) {
        // 已经答完但页面停着（例如被“任务点未完成”弹框打断）→ 再推进一次
        st.answeredAt = 0;
        if (PF.nextChapterButton()) {
          setEvent('答完但页面未跳转，再次点击「下一节」', 'warn');
          st.sinceLoad = Date.now();
        } else {
          advance('答题页停留过久');
        }
      } else if (loadedFor > 600000) {
        setEvent('答题超过 10 分钟仍未完成，已停下不跳节（避免漏选）', 'warn');
        stop('答题超时未完成（有题没选上）');
      }
      return;
    }

    // 内容区空白（多半是被风控掐了）。有视频/任务点就不是空白，绝不能重载把正在播的片子掐掉
    if (kind !== 'work' && kind !== 'video' && loadedFor > 6000 && contentBlank()) {
      const n = blankStreakNow() + 1;
      setBlankStreak(n);
      if (n >= 3) {
        stop('内容区连续空白（已重载/刷新各一次），疑似被平台风控拦截；请手动打开该节，或休息 10 分钟再继续');
        return;
      }
      if (n === 1) {
        const f = PF.contentFrame && PF.contentFrame();
        if (f) {
          try {
            f.src = f.src;
          } catch (_) {}
        }
        setEvent('内容区空白，重载内容 iframe（疑似风控）', 'warn');
      } else {
        setEvent('内容区仍空白，刷新整个页面', 'warn');
        setTimeout(() => location.reload(), 500);
      }
      st.sinceLoad = Date.now();
      return;
    }
    if (!contentBlank()) clearBlankStreak();

    // 整页白屏（连 iframe 都没有）才刷新，最多两次
    if (
      kind === 'doc' &&
      (document.body ? document.body.innerText.trim().length : 0) < 30 &&
      PF._qa('iframe').length === 0 &&
      st.reloads < 2 &&
      loadedFor > 12000
    ) {
      st.reloads++;
      setEvent(`页面空白，刷新重试（第 ${st.reloads} 次）`, 'warn');
      setTimeout(() => location.reload(), 300);
      return;
    }

    // 4) 文档/PPT：长文先滑到底；再点剩余视频/测验页签，没有才点「下一节」
    if (kind === 'loading' && loadedFor < 20000) return;
    if (kind === 'doc') {
      const longDoc = PF.docNeedsScroll && PF.docNeedsScroll();
      if (longDoc) st.docNeedScroll = true;
      if (st.docNeedScroll) {
        st.docScrollTicks = (st.docScrollTicks || 0) + 1;
        const moving = PF.scrollStudyToBottom && PF.scrollStudyToBottom();
        const atEnd = PF.atContentBottom && PF.atContentBottom();
        if (st.docScrollTicks < 4 && (moving || !atEnd)) {
          setEvent('文档页向下滑动…', 'info');
          return;
        }
      }
      if (!st.triedWorkTab && PF.workTabPresent && PF.workTabPresent() && PF.clickWorkTab && PF.clickWorkTab()) {
        st.triedWorkTab = true;
        setEvent('本节有测验，去题目检验', 'info');
        st.sinceLoad = Date.now();
        return;
      }
      if (PF.videoTabPresent && PF.videoTabPresent() && PF.clickJobTabMatch && PF.clickJobTabMatch(/视频|播放/)) {
        setEvent('本节有教学视频，先去视频任务点', 'info');
        st.sinceLoad = Date.now();
        return;
      }
      if (st.docNeedScroll) {
        if (loadedFor < 400) return;
        if (contentBlank()) {
          setEvent('内容区仍为空，先不记完成', 'warn');
          return;
        }
        markDone();
        st.docNeedScroll = false;
        if (PF.nextChapterButton && PF.nextChapterButton()) {
          setEvent('文档已滑到底，点击下一节', 'success');
          st.sinceLoad = Date.now();
          return;
        }
        advance('文档已滑到底');
        return;
      }
    }
    const docWait = kind === 'audio' ? 20000 : Number(s.docWait) || 2500;
    if (loadedFor > docWait) {
      if (kind === 'video') return;
      if (contentBlank()) {
        setEvent('内容区仍为空，先不记完成', 'warn');
        return;
      }
      markDone();
      advance(kind === 'audio' ? '音频任务点已播放' : '文档/无播放器任务点已浏览');
    }
  }

  /* -------------------------------- 总线 -------------------------------- */

  function isActiveJobPayload(p) {
    const idx = firstUnfinishedIndex();
    if (!Number.isFinite(Number(p && p.seq))) return idx <= 0;
    return Number(p.seq) === Number(idx);
  }

  function liveFromPayload(p, dur) {
    return {
      hasVideo: true,
      current: p.current || 0,
      duration: dur,
      rate: p.rate || U.settingsNow().speed || 1,
      paused: !!p.paused,
      visible: p.visible !== false,
      area: Number(p.area) || 0,
      seq: Number.isFinite(Number(p.seq)) ? Number(p.seq) : 0,
      total: Math.max(1, Number(p.total) || 1)
    };
  }

  function handleEvent(d) {
    const p = d.payload || d.data || {};
    if (d.type === 'video-ready') {
      const dur = Number(p.duration) || 0;
      if (dur < 1) return;
      if (Number.isFinite(Number(p.seq)) && Number(p.seq) < 0) return;
      upsertVideoJob(p, p.jobDone ? { ended: true } : null);
      const nextIdx = firstUnfinishedIndex();
      if (nextIdx >= 0 && (st.videoJobs || []).some((j) => !j.ended)) st.videoEnded = false;
      if (isActiveJobPayload(p)) {
        st.videoLive = liveFromPayload(p, dur);
        const n = Math.max(1, Number(p.total) || (st.videoJobs || []).length || 1);
        const i = Number.isFinite(Number(p.seq)) ? Number(p.seq) : 0;
        setEvent(n > 1 ? `本节第 ${i + 1}/${n} 个视频（${Math.round(dur)} 秒）` : `发现播放器（${Math.round(dur)} 秒）`);
      }
      syncVideoTurn();
    }
    if (d.type === 'video-gone') {
      if (st.videoJobs && st.videoJobs.length > 1) return;
      st.videoLive = null;
      st.pausedAt = 0;
    }
    if (d.type === 'video-progress') {
      const dur = Number(p.duration) || 0;
      if (dur < 1) return;
      upsertVideoJob(p);
      if (!isActiveJobPayload(p)) return;
      const next = liveFromPayload(p, dur);
      if (next.visible === false) {
        return;
      }
      st.videoLive = next;
      U.emit('progress', { current: p.current, duration: p.duration, rate: p.rate });
    }
    if (d.type === 'video-ended') {
      const job = upsertVideoJob(p, { ended: true });
      if (!job) return;
      const remain = firstUnfinishedIndex();
      if (remain >= 0 && !allVideoJobsDone()) {
        st.videoLive = null;
        st.videoEnded = false;
        st.pausedAt = 0;
        st.endedAt = 0;
        const n = job.total || (st.videoJobs || []).length || 1;
        setEvent(`第 ${job.index + 1}/${n} 个视频播完，接着播第 ${remain + 1} 个`, 'success');
        syncVideoTurn();
        broadcastFrame('player-start');
        return;
      }
      if (st.videoEnded) return;
      st.videosExhausted = true;
      st.videoLive = null;
      let curEl = null;
      try {
        const cur = currentClassified();
        curEl = cur && cur.el;
      } catch (_) {}
      if (curEl && PF.itemDone(curEl)) {
        markDone();
        st.videoEnded = true;
        st.endedAt = Date.now();
        setEvent('目录已打勾，本节结束', 'success');
        return;
      }
      if (curEl && PF.itemUnfinished(curEl)) {
        if (!st.triedWorkTab && PF.clickWorkTab && PF.clickWorkTab()) {
          st.triedWorkTab = true;
          setEvent('本节视频已刷完，去题目检验', 'info');
          return;
        }
        if (PF.workTabPresent && PF.workTabPresent()) {
          setEvent('本节视频已处理完，目录还有未完成任务点，先不切节', 'info');
          return;
        }
        markDone();
        st.videoEnded = true;
        st.endedAt = Date.now();
        setEvent('本节任务点已完成，准备切换下一节', 'success');
        return;
      }
      if (!curEl || platform === 'ccet' || (PF.isCcet && PF.isCcet())) {
        markDone();
        st.videoEnded = true;
        st.endedAt = Date.now();
        setEvent((st.videoJobs || []).length > 1 ? '本节全部视频播放完成' : '本节视频播放完成', 'success');
        return;
      }
      setEvent('本节视频已处理完，等待目录打勾后再切下一节', 'info');
    }
    if (d.type === 'video-error') setEvent('视频加载出错（code ' + (p.code || '?') + '）', 'warn');
    if (d.type === 'work-progress') {
      st.sinceLoad = Date.now();
      st.quizPending = true;
      st.workDoneAt = 0;
      if (p && p.total) setEvent(`正在作答 ${p.hit || p.done || 0}/${p.total}`, 'info');
      else setEvent('正在作答…', 'info');
    }
    if (d.type === 'work-done') {
      st.workDoneAt = Date.now();
      st.workHit = p;
      st.workPayload = p;
      setEvent(`本节作答完成：命中 ${p.hit}/${p.total}${p.submitted ? '，已提交' : ''}`, 'success');
    }
  }

  // ① 来自子 frame 的 postMessage ② 顶层自身播放器/答题器的本地事件
  onCoreUnload(U.onBus((d) => handleEvent({ type: d.type, payload: d.payload || {} })));
  ['video-ready', 'video-progress', 'video-gone', 'video-ended', 'video-error', 'work-done', 'work-progress'].forEach((t) =>
    onCoreUnload(U.onEvent(t, (p) => handleEvent({ type: t, payload: p || {} })))
  );

  /* ------------------------------ 起停与指令 ----------------------------- */

  function broadcastFrame(cmd, extra) {
    const msg = Object.assign({ __dsj_cmd: 1, cmd }, extra || {});
    const walk = (win) => {
      for (let i = 0; i < win.frames.length; i++) {
        try {
          win.frames[i].postMessage(msg, '*');
        } catch (_) {}
        try {
          walk(win.frames[i]);
        } catch (_) {}
      }
    };
    try {
      walk(window);
    } catch (_) {}
  }

  function prepareAiLogin() {
    try {
      const s = U.settingsNow();
      if (!s.ai || s.ai.enabled === false) return;
      if (CHAT_HOSTS.test(location.hostname)) return;
      const url = (s.ai.webUrl && String(s.ai.webUrl).trim()) || (s.ai.provider === 'web-deepseek' ? 'https://chat.deepseek.com/' : 'https://www.doubao.com/chat/');
      chrome.runtime
        .sendMessage({ type: 'bg:prepareAiChat', payload: { url } })
        .then((r) => {
          U.emit('ai-login-hint', r || { loginNeeded: true, url });
        })
        .catch(() => {
          U.emit('ai-login-hint', { loginNeeded: true, url });
        });
    } catch (_) {}
  }

  function start() {
    if (CHAT_HOSTS.test(location.hostname)) return status();
    if (isChaoxing() && isVerifyPage()) {
      setEvent('还在验证码页，请先在超星页面提交。过了再点开始刷课', 'warn');
      return status();
    }
    clearRiskHold();
    const wasRunning = st.running;
    st.running = true;
    st.userStopped = false;
    loadCourseNav();
    U.saveSettings({ enabled: true }).catch(() => {});
    st.sinceLoad = Date.now();
    st.blankStreak = 0;
    st.workDoneAt = 0;
    st.answeredAt = 0;
    st.videoEnded = false;
    if (!st.videoJobs) st.videoJobs = [];
    st.pageFp = '';
    st.captcha = false;
    st.stepBusy = false;
    st.failStreak = 0;
    st.dialogChoice = new Map();
    if (!wasRunning || !st.timer) {
      if (st.timer) clearInterval(st.timer);
      st.timer = setInterval(tick, 600);
      watchCatalogGreen();
    }
    try {
      if (U.persistWantRate) U.persistWantRate(U.settingsNow().speed);
    } catch (_) {}
    broadcastFrame('player-start');
    broadcastFrame('player-rate', { rate: Number(U.settingsNow().speed) || 1 });
    syncVideoTurn();
    broadcastFrame('rearm-solver');
    // 重新武装答题器（解决“手动点到测验页后不处理、再点开始也没用”）
    try {
      if (window.__DSJ_REARM__) window.__DSJ_REARM__();
    } catch (_) {}
    try {
      if (window.DSJ.bank && window.DSJ.bank.load) window.DSJ.bank.load(true);
    } catch (_) {}
    st.detected = detectKind();
    setEvent(wasRunning ? `已重新启动（${cfg.name}）` : `已启动（${cfg.name}）：视频/图文/测验都会刷，刷完换下一门未完成课`, 'success');
    return status();
  }

  /**
   * 停止。persist=true 才把全局“运行态”关掉。
   * 只有用户主动暂停才这么做；内部原因（刷完/空白/风控/有题没答上）只停当前页，
   * 否则会把别的标签页/刷新后的页面也带走。
   */
  function stop(reason, persist) {
    st.running = false;
    st.userStopped = !!persist; // 只有用户主动暂停才算“别再自动跑”
    if (persist) U.saveSettings({ enabled: false }).catch(() => {});
    if (st.timer) clearInterval(st.timer);
    st.timer = null;
    unwatchCatalogGreen();
    setEvent(reason ? '已停止：' + reason : '已暂停', reason ? 'warn' : 'info');
    return status();
  }

  const onExtMsg = (msg, sender, sendResponse) => {
    if (!msg || msg.type !== 'dsj:cmd') return;
    (async () => {
      try {
        const cmd = msg.cmd;
        if (cmd === 'toggle-panel') window.DSJ.ui && window.DSJ.ui.toggle();
        if (cmd === 'toggle-brush') {
          const s = await U.getSettings();
          const next = !s.enabled;
          await U.saveSettings({ enabled: next });
          if (next) {
            start();
            prepareAiLogin();
          } else stop();
          window.DSJ.ui && window.DSJ.ui.sync();
        }
        if (cmd === 'start') {
          await U.saveSettings({ enabled: true });
          start();
          prepareAiLogin();
        }
        if (cmd === 'stop') stop(null, true);
        if (cmd === 'next') advance('手动点击下一节');
        if (cmd === 'answer-now') QZ.autoAnswerWork({});
        if (cmd === 'quiz-done') {
          st.workDoneAt = Date.now();
          setEvent('答题页已处理，继续', 'success');
        }
        if (cmd === 'search-text' && window.DSJ.ui) window.DSJ.ui.openSearch(msg.text);
        if (cmd === 'status') sendResponse({ ok: true, status: status() });
        if (cmd === 'diag') sendResponse({ ok: true, diag: collectDiagnostics() });
      } catch (e) {
        U.log('error', '指令失败：' + (e.message || e));
      }
    })();
    return true;
  };
  chrome.runtime.onMessage.addListener(onExtMsg);
  onCoreUnload(() => {
    try {
      chrome.runtime.onMessage.removeListener(onExtMsg);
    } catch (_) {}
  });

  /* ------------------------------ 诊断快照 ------------------------------ */

  function frameDocs() {
    const out = [{ label: 'TOP', doc: document }];
    const walk = (doc, prefix) => {
      PF._qa('iframe', doc).forEach((f, i) => {
        try {
          const d = f.contentDocument;
          if (d && d.body) {
            out.push({ label: prefix + 'iframe#' + i + ' ' + (f.getAttribute('src') || '').slice(0, 120), doc: d });
            walk(d, prefix + '  ');
          }
        } catch (_) {}
      });
    };
    try {
      walk(document, '');
    } catch (_) {}
    return out;
  }

  function collectDiagnostics() {
    const info = {
      at: new Date().toISOString(),
      url: location.href,
      platform,
      platformName: cfg.name,
      settings: (() => {
        const s = U.settingsNow();
        return { enabled: s.enabled, speed: s.speed, autoNext: s.autoNext, autoAnswer: s.autoAnswer, answerMode: s.answerMode };
      })(),
      outline: (() => {
        const items = PF.catalogItems(platform);
        const idx = PF.activeIndex(platform, items);
        return items.slice(0, 80).map((el, i) => ({
          i,
          active: i === idx,
          text: U.text(el).slice(0, 60),
          cls: el.className,
          hasChapterId: /\d{5,}/.test(el.outerHTML.replace(/\s/g, ''))
        }));
      })(),
      frames: frameDocs().map((f) => {
        const d = f.doc;
        return {
          label: f.label,
          videos: Array.from(d.querySelectorAll('video')).map((v) => ({ dur: v.duration, src: (v.currentSrc || '').slice(0, 100), paused: v.paused, rate: v.playbackRate })),
          quizRoots: (() => {
            try {
              return PF.collectQuizRoots(platform, d).slice(0, 5).map((r) => ({
                text: U.text(r).slice(0, 120),
                options: PF._qa(cfg.optionRow[0], r).slice(0, 8).map((o) => U.text(o).slice(0, 60)),
                inputs: Array.from(r.querySelectorAll('input')).map((x) => ({ type: x.type, checked: x.checked })).slice(0, 10)
              }));
            } catch (_) {
              return [];
            }
          })(),
          buttons: Array.from(d.querySelectorAll('a,button,div[class*="btn"],span[class*="btn"]'))
            .filter((b) => /提交|交卷|保存|下一节|继续|确定|完成/.test(U.text(b)))
            .slice(0, 12)
            .map((b) => ({ text: U.text(b).slice(0, 30), cls: b.className }))
        };
      }),
      buttons: PF.probeButtons ? PF.probeButtons() : null,
      catalog: (() => {
        try {
          const items = PF.catalogItems(platform);
          const idx = PF.activeIndex(platform, items);
          return {
            total: items.length,
            active: idx,
            done: items.filter((el) => PF.itemDone(el)).length,
            first: items.slice(0, 12).map((el, i) => ({ i, text: U.text(el).slice(0, 40), cls: String(el.className || '').slice(0, 60), done: PF.itemDone(el) }))
          };
        } catch (_) {
          return null;
        }
      })(),
      captcha: !!(window.DSJ.captcha && window.DSJ.captcha.detect()),
      player: (() => {
        try {
          return window.DSJ.player ? window.DSJ.player.status() : null;
        } catch (_) {
          return null;
        }
      })(),
      state: status()
    };
    return info;
  }

  const onUcodeInput = (e) => {
    const t = e.target;
    if (!t || (t.id !== 'ucode' && t.name !== 'ucode')) return;
    abortCaptchaAuto();
  };
  const onVerifySubmit = (e) => {
    const f = e.target;
    if (!f || !/processVerify/i.test(String(f.action || ''))) return;
    abortCaptchaAuto('页面表单提交验证码包');
  };
  document.addEventListener('input', onUcodeInput, true);
  document.addEventListener('submit', onVerifySubmit, true);
  onCoreUnload(() => {
    document.removeEventListener('input', onUcodeInput, true);
    document.removeEventListener('submit', onVerifySubmit, true);
  });

  /* -------------------------------- 启动 -------------------------------- */

  (async () => {
    const s = await U.getSettings();
    await window.DSJ.bank.load();
    const statusTimer = setInterval(() => broadcastFrame('report-status'), 3000);
    onCoreUnload(() => clearInterval(statusTimer));
    U.log('info', `平台识别：${cfg.name}（${location.host}）`);
    if (CHAT_HOSTS.test(location.hostname)) {
      U.log('info', '这是 AI 聊天页，不启动刷课逻辑');
      return;
    }
    const oi = outlineInfo();
    U.log('info', `目录识别：${oi.total} 项，当前第 ${oi.index + 1} 项 ${oi.title}`);
    if (isChaoxing() && isVerifyPage()) {
      markRiskHold();
      U.log('warn', '9010 验证码页：不自动刷课，请在超星页面手输');
      return;
    }
    if (isChaoxing() && /studentstudy|mycourse/i.test(location.href)) {
      clearRiskHold();
    }
    if (isRiskHold()) {
      U.log('warn', '上次触发 9010，已暂停自动刷课。过验证码后请手动点「开始刷课」');
      if (s.enabled) U.saveSettings({ enabled: false }).catch(() => {});
      return;
    }
    if (s.enabled) start();
  })();

  window.DSJ.core = {
    start,
    stop,
    prepareAiLogin,
    status,
    step: advance,
    platform,
    cfg,
    diag: collectDiagnostics,
    outline: outlineInfo,
    pending: () => pendingList().map((x) => ({ i: x.i, text: U.text(x.el).slice(0, 30) })),
    revisit: revisitPending,
    captchaDetect: captchaAny,
    captchaInfo: captchaInfoAny,
    captchaSubmit,
    abortCaptchaAuto
  };
  onCoreUnload(() => {
    try {
      if (st.timer) clearInterval(st.timer);
      st.timer = null;
      st.running = false;
      unwatchCatalogGreen();
    } catch (_) {}
  });
})();
































