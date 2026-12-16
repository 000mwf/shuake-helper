/**
 * player.js —— 播放器接管（每个 frame 独立工作）
 * 倍速 / 静音 / 自动续播 / 防暂停 / 播完上报 / 视频弹题
 * 同一节多个视频：只播当前轮到的那一个，播完再接下一个。
 */
(() => {
  const U = window.DSJ.util;
  const PF = window.DSJ.platforms;
  const QZ = window.DSJ.quiz;
  if (!U || !PF) return;
  try {
    if (window.__DSJ_PLAYER_UNLOAD__) window.__DSJ_PLAYER_UNLOAD__();
  } catch (_) {}
  const cleanups = [];

  const state = {
    video: null,
    running: false,
    userPausedAt: 0,
    lastRate: 0,
    applied: 0,
    timer: null,
    watchdog: null,
    endedAt: 0,
    skipped: false,
    strikes: 0,
    posAtPause: 0,
    resumeTimes: [],
    resumeCooldownUntil: 0,
    quizAt: 0,
    lastPlayAt: 0,
    pauseHistory: [],
    hiddenTicks: 0,
    holdOff: false,
    reportedHidden: false,
    tipAt: 0,
    rateRejects: 0,
    rateSetAt: 0,
    rateLockedUntil: 0,
    pausedSince: 0,
    didPlay: false,
    turnIndex: null,
    didScrollTurn: false,
    seqFromParent: null,
    obs: null,
    cxSpeedCap: 0,
    lastPostedRate: null,
    loggedCap: null
  };

  const platform = U.detectPlatform();

  function candidateVideos() {
    const c = PF.cfg(platform);
    let list = [];
    for (const sel of c.videoSel) {
      try {
        list = list.concat(Array.from(document.querySelectorAll(sel)));
      } catch (_) {}
    }
    if (!list.length) list = Array.from(document.querySelectorAll('video'));
    const uniq = Array.from(new Set(list)).filter((v) => v && v.tagName === 'VIDEO');
    uniq.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return rb.width * rb.height - ra.width * ra.height;
    });
    return uniq;
  }

  function seqInfo() {
    if (state.seqFromParent && Number.isFinite(Number(state.seqFromParent.index))) {
      return {
        index: Number(state.seqFromParent.index),
        total: Math.max(1, Number(state.seqFromParent.total) || 1),
        jobDone: !!state.seqFromParent.jobDone
      };
    }
    try {
      const seq = U.siblingVideoIndex ? U.siblingVideoIndex() : { index: 0, total: 1 };
      let jobDone = false;
      try {
        const me = window.frameElement;
        if (me && U.iframeJobFinished) jobDone = !!U.iframeJobFinished(me);
      } catch (_) {}
      return Object.assign({ jobDone }, seq);
    } catch (_) {
      return { index: 0, total: 1, jobDone: false };
    }
  }

  function jobPointFinished() {
    if (state.seqFromParent && state.seqFromParent.jobDone) return true;
    try {
      const me = window.frameElement;
      if (me && U.iframeJobFinished && U.iframeJobFinished(me)) return true;
      if (me && U.jobWrapFinished) {
        const wrap = me.closest && me.closest('.ans-attach-ct, .videoContainer');
        if (wrap && U.jobWrapFinished(wrap)) return true;
      }
    } catch (_) {}
    try {
      if (PF.jobPointFinished) {
        const me = window.frameElement;
        if (me && PF.jobPointFinished(me)) return true;
      }
    } catch (_) {}
    return false;
  }

  function isMyTurn() {
    if (jobPointFinished()) return false;
    const seq = seqInfo();
    if (!seq) return true;
    if (seq.jobDone) return false;
    if (seq.index < 0) return seq.total <= 1;
    if (state.turnIndex == null) {
      return seq.index === 0 || seq.total <= 1;
    }
    return Number(state.turnIndex) === Number(seq.index);
  }

  function ensureInView() {
    try {
      const f = window.frameElement;
      if (f && f.scrollIntoView) f.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch (_) {}
  }

  function findVideo() {
    const list = candidateVideos().filter((v) => {
      try {
        return U.visible(v);
      } catch (_) {
        return false;
      }
    });
    return list[0] || candidateVideos()[0] || null;
  }

  function videoArea(v) {
    try {
      const r = v.getBoundingClientRect();
      return Math.max(0, r.width) * Math.max(0, r.height);
    } catch (_) {
      return 0;
    }
  }

  function progressPayload(v, extra) {
    const seq = seqInfo();
    return Object.assign(
      {
        current: (v && v.currentTime) || 0,
        duration: durationOf(v),
        rate: (v && v.playbackRate) || 1,
        paused: !!(v && v.paused),
        visible: true,
        area: videoArea(v),
        seq: seq.index,
        total: seq.total,
        key: 'v' + seq.index,
        jobDone: !!(seq.jobDone || jobPointFinished())
      },
      extra || {}
    );
  }

  function reportHidden(v) {
    if (state.reportedHidden) return;
    state.reportedHidden = true;
    if (v && durationOf(v) > 1) {
      report('video-progress', progressPayload(v, { paused: true, visible: false, area: 0 }));
    }
  }

  function pauseIfHidden(v) {
    if (!v || v.paused || v.ended) return;
    state.holdOff = true;
    try {
      if (/chaoxing\.com$/i.test(location.hostname) || /\/ananas\//i.test(location.pathname || '')) {
        U.patchCmd('cx-pause');
        return;
      }
      v.pause();
    } catch (_) {}
  }

  function dismissPlayerTips() {
    const now = Date.now();
    if (state.tipAt && now - state.tipAt < 2500) return;
    state.tipAt = now;
    try {
      const root =
        (state.video && state.video.closest && (state.video.closest('.video-js') || state.video.closest('#video') || state.video.parentElement)) ||
        document;
      const els = Array.from(root.querySelectorAll('a,button,div,span')).filter((el) => {
        try {
          if (!U.visible(el)) return false;
        } catch (_) {
          return false;
        }
        const t = U.text(el);
        return /^(知道了|我知道了|好的|关闭提示)$/.test(t);
      });
      if (els[0]) U.realClick(els[0]);
    } catch (_) {}
  }

  function durationOf(v) {
    const n = Number(v && v.duration);
    return isFinite(n) ? n : 0;
  }

  function report(type, payload) {
    const data = Object.assign({ platform, href: location.href, t: Date.now() }, payload || {});
    // 顶层页有视频时（视频与题目同页）走本地事件总线，否则上报给顶层
    if (U.IS_TOP) U.emit(type, data);
    else U.toTop(type, data);
  }

  /* ------------------------------- 播放控制 ------------------------------- */

  function coolingNow() {
    return !!(state.resumeCooldownUntil && Date.now() < state.resumeCooldownUntil);
  }

  function quizOverlay() {
    try {
      const c = PF.cfg(platform);
      for (const sel of c.videoQuiz || []) {
        const el = PF._q(sel);
        if (el && U.visible(el)) return true;
      }
    } catch (_) {}
    return false;
  }

  function looksLikeReplay() {
    try {
      const nodes = document.querySelectorAll('button, a, span, div, p, li');
      for (const el of nodes) {
        if (!U.visible(el)) continue;
        const t = U.text(el).trim();
        if (t === '重播' || t === '重新播放' || t === 'Replay') return true;
      }
    } catch (_) {}
    return false;
  }

  function clickPlayButton(v) {
    const root =
      (v && v.closest && (v.closest('.video-js') || v.closest('#video') || v.closest('.player') || v.parentElement)) ||
      document;
    const sels = [
      '.vjs-big-play-button',
      '.vjs-play-control.vjs-paused',
      '.vjs-paused .vjs-play-control',
      '.playBtn',
      '#playButton'
    ];
    for (const sel of sels) {
      let el = null;
      try {
        el = root.querySelector(sel);
      } catch (_) {}
      if (!el || el === v) continue;
      const cls = String(el.className || '');
      const label = (el.getAttribute('title') || '') + U.text(el);
      if (/重播|重新播放|replay/i.test(label)) continue;
      if (/暂停|pause/i.test(label) && !/paused/i.test(cls) && !/vjs-paused/i.test(cls)) continue;
      U.realClick(el);
      return true;
    }
    try {
      if (window.videojs) {
        const id = (v && v.closest && v.closest('.video-js') && v.closest('.video-js').id) || 'video';
        const p = window.videojs.getPlayer ? window.videojs.getPlayer(id) : window.videojs(id);
        if (p && p.play) {
          const ret = p.play();
          if (ret && ret.catch) ret.catch(() => {});
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  /** 唯一续播入口：带去抖，避免每秒 play() 和暂停事件互相打 */
  function tryPlay(v, reason) {
    if (!v || v.ended || looksLikeReplay()) return false;
    if (!v.paused) return false;
    if (jobPointFinished()) return false;
    if (!isMyTurn()) return false;
    const s = U.settingsNow();
    if (!s.enabled || !s.autoPlay) return false;
    if (coolingNow()) return false;
    if (quizOverlay()) return false;
    const now = Date.now();
    if (state.lastPlayAt && now - state.lastPlayAt < 1800) return false;
    state.lastPlayAt = now;
    U.log('debug', '续播尝试：' + reason);
    if (/chaoxing\.com$/i.test(location.hostname) || /\/ananas\//i.test(location.pathname || '')) {
      const want = wantRateOf(s);
      U.patchCmd('cx-play', { rate: want });
      clickPlayButton(v);
      try {
        const p = v.play();
        if (p && p.catch) p.catch(() => {});
      } catch (_) {}
      return true;
    }
    if (clickPlayButton(v)) return true;
    try {
      const p = v.play();
      if (p && p.catch) p.catch(() => {});
    } catch (_) {}
    return true;
  }

  function startCooldown(reason) {
    const now = Date.now();
    if (state.resumeCooldownUntil && now < state.resumeCooldownUntil) return;
    state.resumeCooldownUntil = now + 25000;
    U.log('warn', reason);
  }

  function wantRateOf(s) {
    return Math.min(16, Math.max(0.5, Number(s.speed) || 1));
  }

  function applyWantRate(v, wantRate) {
    if (!v || !(wantRate > 0)) return;
    try {
      if (U.persistWantRate) U.persistWantRate(wantRate);
    } catch (_) {}
    try {
      v.setAttribute('data-dsj-rate', String(wantRate));
    } catch (_) {}
    try {
      v.playbackRate = wantRate;
    } catch (_) {}
    U.patchCmd('cx-rate', { rate: wantRate });
    state.lastPostedRate = wantRate;
    state.lastRate = wantRate;
    state.rateSetAt = Date.now();
  }

  function applySettings(v, s) {
    if (!v) return;
    const wantRate = wantRateOf(s);
    try {
      if (s.mute && !v.muted) v.muted = true;
      if (!s.mute && v.muted) v.muted = false;
    } catch (_) {}
    try {
      applyWantRate(v, wantRate);
    } catch (_) {}
    // 只在需要时改音量：每秒写 volume 会让部分播放器自己暂停
    try {
      if (s.mute && Math.abs((Number(v.volume) || 0) - 0.001) > 0.0005) v.volume = 0.001;
    } catch (_) {}
    // 还没真正播起来：每 2 秒试一次（等设置加载）。播起来之后只靠暂停事件续，8 秒不动才兜底
    if (s.autoPlay && v.paused && !v.ended && !coolingNow() && !quizOverlay()) {
      if (!state.pausedSince) state.pausedSince = Date.now();
      const wait = state.didPlay ? 8000 : 2000;
      if (Date.now() - state.pausedSince >= wait) {
        tryPlay(v, state.didPlay ? 'idle' : 'start');
        state.pausedSince = Date.now();
      }
    } else if (!v.paused) {
      state.pausedSince = 0;
    }
  }

  function skipFinishedJob(v) {
    try {
      if (v && !v.paused && !v.ended) pauseIfHidden(v);
    } catch (_) {}
    if (state.jobSkipReported) return;
    state.jobSkipReported = true;
    const seq = seqInfo();
    U.log('info', seq.total > 1 ? `第 ${seq.index + 1}/${seq.total} 个视频任务点已完成，跳过` : '该视频任务点已完成，跳过');
    const now = Date.now();
    state.endedAt = now;
    state.endReported = true;
    report(
      'video-ended',
      Object.assign(progressPayload(v, { jobDone: true, paused: true }), {
        duration: durationOf(v) || 1,
        current: (v && v.currentTime) || 0
      })
    );
  }

  function fireEnded(v) {
    if (!v) return;
    if (jobPointFinished()) {
      skipFinishedJob(v);
      return;
    }
    const now = Date.now();
    if (state.endedAt && now - state.endedAt < 2500) return;
    state.endedAt = now;
    state.endReported = true;
    const seq = seqInfo();
    U.log('success', seq.total > 1 ? `第 ${seq.index + 1}/${seq.total} 个视频播放完成` : '本节视频播放完成');
    report(
      'video-ended',
      Object.assign(progressPayload(v), {
        duration: (v && v.duration) || 0,
        src: (v && (v.currentSrc || v.src)) || ''
      })
    );
  }

  function attach(v) {
    if (!v || state.video === v) return;
    detach();
    state.video = v;
    state.strikes = 0;
    state.pauseHistory = [];
    state.resumeCooldownUntil = 0;
    state.rateRejects = 0;
    state.rateLockedUntil = 0;
    state.hiddenTicks = 0;
    state.pausedSince = 0;
    state.didPlay = false;
    state.holdOff = false;
    state.reportedHidden = false;
    state.jobSkipReported = false;
    state.endReported = false;
    state.endedAt = 0;
    const dur = durationOf(v);
    U.log('info', `播放器就绪：${v.currentSrc ? v.currentSrc.split('/').pop() : 'video'} (${Math.round(dur)}s)`);
    if (dur > 1) report('video-ready', progressPayload(v));
    else {
      U.on(v, 'loadedmetadata', () => {
        const d2 = durationOf(v);
        if (d2 > 1) report('video-ready', progressPayload(v, { duration: d2 }));
      });
    }

    if (jobPointFinished()) {
      skipFinishedJob(v);
      return;
    }
    const s0 = U.settingsNow();
    applyWantRate(v, wantRateOf(s0));
    if (v.ended || looksLikeReplay()) {
      U.log('success', '检测到重播/已播完，按本节学完切下一节（不点重播）');
      fireEnded(v);
    } else if (s0.enabled && s0.autoPlay && v.paused && !v.ended && isMyTurn()) {
      tryPlay(v, 'attach');
    }

    U.on(v, 'play', () => {
      state.didPlay = true;
      state.pausedSince = 0;
      applyWantRate(v, wantRateOf(U.settingsNow()));
    });

    U.on(v, 'pause', (ev) => {
      if (!U.settingsNow().enabled) return;
      if (state.holdOff) return;
      if (!isMyTurn()) return;
      // 用户刚点过播放器再暂停：尊重。CDP/平台脚本的 pause 即使 isTrusted 也要处理
      if (ev && ev.isTrusted && Date.now() - state.userPausedAt < 2000) return;

      const now0 = Date.now();
      state.pauseHistory = (state.pauseHistory || []).filter((t) => now0 - t < 10000);
      state.pauseHistory.push(now0);

      const pos = v.currentTime || 0;
      const advanced = pos - (state.posAtPause || 0);
      state.posAtPause = pos;

      // 只有“刚播就被掐”（播放位置几乎没动）才计入异常；正常暂停/切节不算
      if (advanced >= 1.5) {
        state.strikes = 0;
      } else {
        state.strikes = (state.strikes || 0) + 1;
      }
      // 进度有走动也会对撞：10 秒内暂停 3 次 = 一直暂停一直播放
      const frequent = state.pauseHistory.length >= 3;
      if (state.strikes >= 3 || frequent) {
        startCooldown(
          frequent
            ? '播放器在反复暂停/播放（疑似平台风控），已停止自动续播 25 秒，避免对撞'
            : '连续 3 次“刚播就被暂停”，疑似平台风控；暂停自动续播 25 秒（点播放可立即恢复）'
        );
        return;
      }
      if (coolingNow()) return;
      if (quizOverlay()) return;

      setTimeout(() => {
        const s = U.settingsNow();
        if (!s.enabled || !s.popupGuard) return;
        if (!v.paused || v.ended) return;
        if (coolingNow()) return;
        if (tryPlay(v, 'pause')) U.log('debug', '检测到非用户暂停，已自动续播');
      }, 1500);
    });

    U.on(v, 'ended', () => fireEnded(v));

    let lastSent = 0;
    U.on(v, 'timeupdate', () => {
      const want = wantRateOf(U.settingsNow());
      if (Math.abs((v.playbackRate || 1) - want) > 0.05) applyWantRate(v, want);
      // 兜底：部分平台/播放器不派发 ended，播放位置到片尾 0.6s 内也算完成
      const dur = v.duration || 0;
      if (dur > 5 && v.currentTime >= dur - 0.6) fireEnded(v);

      if (Date.now() - lastSent < 3000) return;
      lastSent = Date.now();
      if (!isMyTurn()) return;
      report('video-progress', progressPayload(v, { current: v.currentTime || 0, duration: dur }));
    });

    U.on(v, 'error', () => report('video-error', { code: v.error && v.error.code }));
    U.on(v, 'ratechange', () => {
      const s = U.settingsNow();
      if (!s.enabled) return;
      if (Date.now() - (state.rateSetAt || 0) < 400) return;
      const want = wantRateOf(s);
      const nowRate = v.playbackRate || 1;
      if (Math.abs(nowRate - want) <= 0.05) {
        state.rateRejects = 0;
        return;
      }
      const cxAnanas = /\/ananas\//i.test(location.pathname || '') || /chaoxing\.com$/i.test(location.hostname);
      if (cxAnanas) {
        state.rateSetAt = Date.now();
        state.lastPostedRate = want;
        U.patchCmd('cx-rate', { rate: want });
        return;
      }
      if (state.rateLockedUntil && Date.now() < state.rateLockedUntil) return;
      state.rateRejects = (state.rateRejects || 0) + 1;
      if (state.rateRejects >= 3) {
        state.rateLockedUntil = Date.now() + 60000;
        U.log('warn', '平台把倍速弹回，先按 ' + nowRate + 'x 播，避免暂停/播放对撞');
        return;
      }
      setTimeout(() => {
        if (state.rateLockedUntil && Date.now() < state.rateLockedUntil) return;
        try {
          state.rateSetAt = Date.now();
          v.playbackRate = want;
        } catch (_) {}
      }, 800);
    });
  }

  function detach() {
    state.video = null;
  }

  /* ------------------------------- 主循环 -------------------------------- */

  let lastReload = 0;
  function tick() {
    if (Date.now() - lastReload > 8000) {
      lastReload = Date.now();
      U.reloadSettings().catch(() => {});
    }
    const s = U.settingsNow();
    const prev = state.video;
    let v = null;
    if (prev && document.contains(prev)) {
      v = prev;
    } else {
      v = findVideo();
    }
    if (prev && !v) {
      report('video-gone', {});
      detach();
      return;
    }
    if (v && v !== state.video) attach(v);
    if (!v) {
      if (s.enabled && looksLikeReplay()) {
        fireEnded({ duration: 1, currentTime: 1, ended: true, paused: true, currentSrc: '' });
      }
      return;
    }

    if (v.ended || looksLikeReplay()) {
      fireEnded(v);
      return;
    }

    if (jobPointFinished()) {
      skipFinishedJob(v);
      return;
    }

    if (!isMyTurn()) {
      if (!v.paused && !v.ended) pauseIfHidden(v);
      state.pausedSince = 0;
      return;
    }

    state.holdOff = false;
    state.reportedHidden = false;
    if (!state.didScrollTurn) {
      ensureInView();
      state.didScrollTurn = true;
    }
    if (!s.enabled) return;

    dismissPlayerTips();
    if (s.patchPage) U.patchCmd('start');
    applySettings(v, s);

    // 秒过模式：直接跳到片尾（超星有风险，默认关闭；川大继教院会回拖进度，禁止秒过）
    if (s.skipVideo && platform !== 'ccet' && v.duration > 20 && !state.skipped) {
      state.skipped = true;
      try {
        v.currentTime = Math.max(0, v.duration - 2);
      } catch (_) {}
    }

    // 视频弹题
    if (s.autoAnswer && Date.now() - state.quizAt > 3000) {
      state.quizAt = Date.now();
      try {
        QZ.handleVideoQuiz().catch(() => {});
      } catch (_) {}
    }
  }

  function start() {
    state.resumeCooldownUntil = 0;
    const already = state.running;
    state.running = true;
    if (!state.timer) state.timer = setInterval(tick, 1000);
    if (!state.obs) {
      try {
        state.obs = new MutationObserver(() => {
          if (!state.video) {
            const v = findVideo();
            if (v) attach(v);
          }
        });
        state.obs.observe(document.documentElement, { childList: true, subtree: true });
      } catch (_) {}
    }
    tick();
    try {
      U.patchCmd('cx-cap-query');
    } catch (_) {}
    const v = state.video || findVideo();
    if (v && v.paused && !v.ended && isMyTurn() && !jobPointFinished()) tryPlay(v, already ? '再启动' : 'attach');
    if (!already) U.log('debug', '播放器接管已启动');
  }

  function stop(opts) {
    state.running = false;
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    if (opts && opts.keepPlaying) return;
    const v = state.video || findVideo();
    if (v && !v.paused && !v.ended) pauseIfHidden(v);
  }

  /* ------------------------------ 用户操作追踪 ----------------------------- */
  U.on(document, 'pointerdown', (ev) => {
    state.userPausedAt = Date.now();
    const t = ev && ev.target;
    const onPlayer =
      state.video &&
      t &&
      (t === state.video ||
        (state.video.contains && state.video.contains(t)) ||
        (t.closest && t.closest('.video-js, .vjs-control-bar, #video, .player')));
    if (onPlayer && state.resumeCooldownUntil) {
      state.resumeCooldownUntil = 0;
      state.strikes = 0;
      state.pauseHistory = [];
    }
  }, { capture: true, passive: true });

  /* ----------------------------- 对外接口与指令 ---------------------------- */

  window.DSJ.player = {
    start,
    stop,
    getVideo: () => state.video || findVideo(),
    applyNow: () => applySettings(state.video || findVideo(), U.settingsNow()),
    status: () => ({
      hasVideo: !!findVideo(),
      paused: (state.video || findVideo())?.paused,
      rate: (state.video || findVideo())?.playbackRate,
      current: (state.video || findVideo())?.currentTime,
      duration: (state.video || findVideo())?.duration,
      seq: seqInfo(),
      myTurn: isMyTurn(),
      running: !!state.running,
      cooling: coolingNow(),
      holdOff: !!state.holdOff,
      cxSpeedCap: state.cxSpeedCap || 0,
      wantRate: wantRateOf(U.settingsNow())
    })
  };

  U.onBus(() => {}); // 帧内不监听总线

  function onCmd(ev) {
    const d = ev.data;
    if (d && d.__dsj === 'cx-cap' && Number(d.cap) > 0) {
      state.cxSpeedCap = Number(d.cap);
      return;
    }
    if (!d || !d.__dsj_cmd) return;
    if (d.cmd === 'player-seq') {
      const next = {
        index: Number(d.index),
        total: Math.max(1, Number(d.total) || 1),
        jobDone: !!d.jobDone,
        speedCap: Number(d.speedCap) > 0 ? Number(d.speedCap) : 0
      };
      if (next.speedCap > 0) state.cxSpeedCap = next.speedCap;
      const prev = state.seqFromParent;
      state.seqFromParent = next;
      if (!prev || prev.index !== next.index || prev.total !== next.total) {
        state.didScrollTurn = false;
      }
      const v = state.video || findVideo();
      if (jobPointFinished()) {
        skipFinishedJob(v);
        return;
      }
      if (v && !isMyTurn() && !v.paused && !v.ended) pauseIfHidden(v);
      if (v && isMyTurn() && v.paused && !v.ended) tryPlay(v, '轮到本视频');
      return;
    }
    if (d.cmd === 'player-turn') {
      const next = Number(d.index);
      if (state.turnIndex !== next) {
        state.turnIndex = Number.isFinite(next) ? next : 0;
        state.didScrollTurn = false;
      }
      const v = state.video || findVideo();
      if (jobPointFinished()) {
        skipFinishedJob(v);
        return;
      }
      if (!v) return;
      if (isMyTurn()) {
        if (!state.didScrollTurn) {
          ensureInView();
          state.didScrollTurn = true;
        }
        applySettings(v, U.settingsNow());
        if (v.paused && !v.ended) tryPlay(v, '轮到本视频');
      } else if (!v.paused && !v.ended) {
        pauseIfHidden(v);
      }
      return;
    }
    if (d.cmd === 'player-rate') {
      const rate = Number(d.rate);
      const v = state.video || findVideo();
      if (v && rate > 0) applyWantRate(v, rate);
      return;
    }
    if (d.cmd === 'player-start') {
      start();
    }
    if (d.cmd === 'player-stop') stop();
    if (d.cmd === 'player-apply') U.reloadSettings().then(() => window.DSJ.player.applyNow()).catch(() => {});
    if (d.cmd === 'report-status') {
      const v = state.video || findVideo();
      if (!v || durationOf(v) <= 1) return;
      if (!isMyTurn()) {
        if (!v.paused && !v.ended) pauseIfHidden(v);
        report('video-progress', progressPayload(v, { paused: true }));
        return;
      }
      report('video-progress', progressPayload(v));
    }
    if (d.cmd === 'player-seek-end') {
      if (!isMyTurn()) return;
      const v = state.video || findVideo();
      if (v && v.duration) {
        try {
          v.currentTime = Math.max(0, v.duration - 1.5);
        } catch (_) {}
      }
    }
  }
  window.addEventListener('message', onCmd);
  cleanups.push(() => window.removeEventListener('message', onCmd));

  window.__DSJ_PLAYER_UNLOAD__ = () => {
    try {
      stop({ keepPlaying: true });
    } catch (_) {}
    try {
      if (state.obs) state.obs.disconnect();
    } catch (_) {}
    state.obs = null;
    cleanups.forEach((fn) => {
      try {
        fn();
      } catch (_) {}
    });
    try {
      if (window.DSJ) window.DSJ.player = null;
    } catch (_) {}
    window.__DSJ_PLAYER_UNLOAD__ = null;
  };

  // 自动启动：页面有视频就接管
  if (candidateVideos().length) start();
  else {
    const t = setInterval(() => {
      if (candidateVideos().length) {
        clearInterval(t);
        start();
      }
    }, 1500);
    const t2 = setTimeout(() => clearInterval(t), 60000);
    cleanups.push(() => {
      clearInterval(t);
      clearTimeout(t2);
    });
  }

  U.log('debug', `player.js 注入完成 (${location.host})`);
})();











