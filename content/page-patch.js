/**
 * page-patch.js —— 运行在 MAIN world（页面上下文）
 * 作用：
 *  1) 让页面以为“一直可见、一直有焦点”，绕过 切屏/失焦 暂停检测（超星、智慧树都会查）
 *  2) 让 HTMLMediaElement.play() 永不被自动播放策略拒绝
 *  3) 点亮 navigator.userActivation，避免部分平台据此停止计时
 *  4) 超星 videojs-ext 会在“官方倍速”以外的速度上 pause；对外谎报允许值，真实按用户设置播
 * 与 content script 通过 window.postMessage 通信，不使用任何 chrome API。
 */
(() => {
  const PATCH_VER = 28;
  const TAG = '[DSJ-PATCH]';
  const RATE_KEY = 'dsj_want_rate';
  let hb = null;

  function readWant() {
    let n = Number(window.__DSJ_WANT_RATE__);
    if (n > 0) return n;
    try {
      const el = document.querySelector('video');
      n = Number(el && el.getAttribute('data-dsj-rate'));
      if (n > 0) return n;
    } catch (_) {}
    try {
      n = Number(sessionStorage.getItem(RATE_KEY));
      if (n > 0) return n;
    } catch (_) {}
    return 0;
  }

  function writeWant(n) {
    const v = Number(n);
    if (!(v > 0)) return;
    window.__DSJ_WANT_RATE__ = v;
    window.__DSJ_WANT_PLAY__ = true;
    try {
      sessionStorage.setItem(RATE_KEY, String(v));
    } catch (_) {}
  }

  const bootRate = readWant();
  if (bootRate > 0) writeWant(bootRate);

  function playerObj() {
    try {
      const ps = window.videojs && window.videojs.getPlayers && window.videojs.getPlayers();
      return (ps && (ps.video || Object.values(ps)[0])) || null;
    } catch (_) {
      return null;
    }
  }

  function protoRateFn(p) {
    try {
      const proto = p && Object.getPrototypeOf(p);
      return proto && typeof proto.playbackRate === 'function' ? proto.playbackRate : null;
    } catch (_) {
      return null;
    }
  }

  function detectMArgCap() {
    try {
      const atts = (window.mArg && window.mArg.attachments) || [];
      let cap = 0;
      for (const a of atts) {
        const d = a && a.property && a.property.doublespeed;
        if (d === 1 || d === '1' || d === true) cap = Math.max(cap, 2);
        else if (d === 0 || d === '0' || d === false) cap = Math.max(cap, 1);
      }
      return cap;
    } catch (_) {
      return 0;
    }
  }

  function currentCap() {
    const n = Number(window.__DSJ_CX_SPEED_CAP__);
    if (Number.isFinite(n) && n > 0) return n;
    const fromArg = detectMArgCap();
    if (fromArg > 0) {
      window.__DSJ_CX_SPEED_CAP__ = fromArg;
      return fromArg;
    }
    return 0;
  }

  function setCap(cap, reason) {
    const n = Number(cap);
    if (!Number.isFinite(n) || n <= 0) return;
    const prev = Number(window.__DSJ_CX_SPEED_CAP__) || 0;
    if (prev && n > prev && reason === 'reject') return;
    window.__DSJ_CX_SPEED_CAP__ = n;
    try {
      window.postMessage({ __dsj: 'cx-cap', cap: n, reason: reason || '' }, '*');
    } catch (_) {}
  }

  function applyPlayerRate(p, v, rate) {
    const n = Number(rate);
    if (!Number.isFinite(n) || n <= 0) return;
    writeWant(n);
    const el = v || document.querySelector('video');
    try {
      if (el) {
        el.setAttribute('data-dsj-rate', String(n));
        el.playbackRate = n;
      }
    } catch (_) {}
  }

  function installMediaRateLock() {
    if (HTMLMediaElement.prototype.__dsjRateLockVer >= PATCH_VER) return;
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate');
    } catch (_) {}
    if (!desc || !desc.get || !desc.set) return;
    Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', {
      configurable: true,
      get() {
        return desc.get.call(this);
      },
      set(val) {
        const want = readWant();
        if (this && this.tagName === 'VIDEO' && want > 0) {
          return desc.set.call(this, want);
        }
        return desc.set.call(this, val);
      }
    });
    HTMLMediaElement.prototype.__dsjRateLockVer = PATCH_VER;
  }

  function installRateCap() {
    try {
      const p = playerObj();
      if (!p || typeof p.playbackRate !== 'function') return false;
      if (p.__dsjRateCapVer >= PATCH_VER) return true;
      const proto = protoRateFn(p);
      if (!proto) return false;
      p.playbackRate = function (val) {
        if (arguments.length === 0 || val == null) {
          const actual = proto.call(this);
          const lie = currentCap();
          const want = Number(window.__DSJ_WANT_RATE__) || 0;
          // 超星用 getter 判断超速：对外报课程允许值，真实倍速写在 video 元素上
          if (window.__DSJ_WANT_PLAY__ && want > 0 && lie > 0 && want > lie + 0.001) return lie;
          return actual;
        }
        const n = Number(val);
        const want = Number(window.__DSJ_WANT_RATE__) || 0;
        if (window.__DSJ_WANT_PLAY__ && want > 0 && Number.isFinite(n) && n + 0.01 < want) {
          return proto.call(this, want);
        }
        return proto.call(this, n);
      };
      p.__dsjRateCapVer = PATCH_VER;
      p.__dsjRateCap = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  function keepRateCap() {
    if (installRateCap()) return;
    const t = setInterval(() => {
      if (installRateCap()) clearInterval(t);
    }, 400);
    setTimeout(() => clearInterval(t), 20000);
  }

  function watchWantRate() {
    if (window.__DSJ_RATE_WATCH__) return;
    window.__DSJ_RATE_WATCH__ = true;
    const tick = () => {
      try {
        const want = readWant();
        if (!(want > 0)) return;
        writeWant(want);
        installMediaRateLock();
        installRateCap();
        const v = document.querySelector('video');
        if (v && Math.abs((Number(v.playbackRate) || 1) - want) > 0.02) {
          v.playbackRate = want;
        }
      } catch (_) {}
    };
    tick();
    setInterval(tick, 100);
    try {
      new MutationObserver(tick).observe(document.documentElement, { childList: true, subtree: true });
    } catch (_) {}
  }

  function announceCapToFrames() {
    const cap = currentCap();
    if (!(cap > 0)) return;
    const msg = { __dsj: 'patch', cmd: 'cx-cap', cap };
    const walk = (win) => {
      try {
        win.postMessage(msg, '*');
      } catch (_) {}
      try {
        for (let i = 0; i < win.frames.length; i++) walk(win.frames[i]);
      } catch (_) {}
    };
    try {
      walk(window);
    } catch (_) {}
  }

  function clickCxPlayBtn() {
    try {
      const btn =
        document.querySelector('.vjs-play-control.vjs-paused') ||
        document.querySelector('.vjs-big-play-button');
      if (btn && typeof btn.click === 'function') btn.click();
    } catch (_) {}
  }

  function cxPlay(rate) {
    window.__DSJ_WANT_PLAY__ = true;
    const v = document.querySelector('video');
    const p = playerObj();
    installRateCap();
    installMediaRateLock();
    if (Number(rate) > 0) applyPlayerRate(p, v, rate);
    try {
      if (v) v.muted = true;
    } catch (_) {}
    try {
      if (p && p.muted) p.muted(true);
    } catch (_) {}
    clickCxPlayBtn();
    try {
      if (p && p.play) {
        const ret = p.play();
        if (ret && ret.catch) ret.catch(() => {});
      } else if (v) {
        const ret = v.play();
        if (ret && ret.catch) ret.catch(() => {});
      }
    } catch (_) {}
    setTimeout(() => {
      const now = document.querySelector('video');
      const p2 = playerObj();
      if (Number(rate) > 0) applyPlayerRate(p2, now, rate);
      if (now && now.paused && !now.ended) clickCxPlayBtn();
    }, 400);
  }

  function cxPause() {
    window.__DSJ_WANT_PLAY__ = false;
    try {
      const p = playerObj();
      if (p && p.pause) p.pause();
      else {
        const v = document.querySelector('video');
        if (v && !v.paused) v.pause();
      }
    } catch (_) {}
  }

  function startHeartbeat() {
    if (hb) return;
    hb = setInterval(() => {
      try {
        const t = document.createEvent('MouseEvents');
        t.initMouseEvent('mousemove', true, true, window, 0, 1, 1, 1, 1, false, false, false, false, 0, null);
        document.dispatchEvent(t);
      } catch (_) {}
    }, 20000);
  }

  function onPatchMsg(ev) {
    const d = ev.data;
    if (!d || d.__dsj !== 'patch') return;
    if (d.cmd === 'start') startHeartbeat();
    if (d.cmd === 'stop' && hb) {
      clearInterval(hb);
      hb = null;
    }
    if (d.cmd === 'captcha-png') {
      window.postMessage({ __dsj: 'captcha-png', dataUrl: window.__DSJ_VERIFY_PNG__ || '' }, '*');
    }
    if (d.cmd === 'cx-play') cxPlay(d.rate);
    if (d.cmd === 'cx-rate') {
      window.__DSJ_WANT_PLAY__ = true;
      installRateCap();
      installMediaRateLock();
      applyPlayerRate(playerObj(), document.querySelector('video'), d.rate);
    }
    if (d.cmd === 'cx-cap') {
      setCap(d.cap, 'parent');
      installRateCap();
    }
    if (d.cmd === 'cx-cap-query') {
      const cap = currentCap() || detectMArgCap();
      if (cap > 0) setCap(cap, 'query');
    }
    if (d.cmd === 'cx-pause') cxPause();
    if (d.cmd === 'cx-scroll-end') {
      try {
        const root = document.scrollingElement || document.documentElement;
        const y = Math.max(root.scrollHeight || 0, (document.body && document.body.scrollHeight) || 0);
        window.scrollTo(0, y);
        root.scrollTop = y;
        if (document.body) document.body.scrollTop = y;
        const btn = document.querySelector('#prevNextFocusNext, .jb_btn.prev_next.next, .prev_next.next');
        if (btn && btn.scrollIntoView) btn.scrollIntoView({ block: 'end', behavior: 'auto' });
      } catch (_) {}
    }
    if (d.cmd === 'ccet-play') ccetForcePlay();
    if (d.cmd === 'ccet-next') ccetVueNext();
    if (d.cmd === 'cx-next') {
      try {
        const list = Array.from(document.querySelectorAll('.prev_next.next, a.nextChapter, .nextChapter, [onclick*="PCount.next"]'));
        const vis = list.find((el) => {
          try {
            const r = el.getBoundingClientRect();
            const st = getComputedStyle(el);
            return r.width > 4 && r.height > 4 && st.display !== 'none' && st.visibility !== 'hidden';
          } catch (_) {
            return false;
          }
        });
        const el = vis || list[0];
        if (el) {
          el.click();
        } else if (typeof PCount !== 'undefined' && typeof PCount.next === 'function') {
          const u = new URL(location.href);
          const chapterId = u.searchParams.get('chapterId') || u.searchParams.get('knowledgeid');
          const courseId = u.searchParams.get('courseId') || u.searchParams.get('courseid');
          const clazzid = u.searchParams.get('clazzid');
          if (chapterId && courseId && clazzid) PCount.next('1', chapterId, courseId, clazzid, '', true);
        }
      } catch (_) {}
    }
    if (d.cmd === 'dismiss-cx-tip') {
      try {
        const go = document.querySelector('.jobFinishTip a[onclick*="scroll2Job"], .jobFinishTip .popMoveDele');
        if (go) go.click();
      } catch (_) {}
      setTimeout(() => {
        try {
          if (typeof closeDeleteWindow === 'function') closeDeleteWindow();
        } catch (_) {}
        Array.from(document.querySelectorAll('.jobFinishTip')).forEach((el) => {
          try {
            el.style.setProperty('display', 'none', 'important');
            el.style.setProperty('pointer-events', 'none', 'important');
          } catch (_) {}
        });
      }, 250);
    }
  }

  function installMsg() {
    if (window.__DSJ_PATCH_ON_MSG__) {
      try {
        window.removeEventListener('message', window.__DSJ_PATCH_ON_MSG__);
      } catch (_) {}
    }
    window.__DSJ_PATCH_ON_MSG__ = onPatchMsg;
    window.addEventListener('message', onPatchMsg);
  }

  function installPauseShield() {
    if (HTMLMediaElement.prototype.__dsjPauseShield === PATCH_VER) return;
    const inner = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.pause = function () {
      if (window.__DSJ_WANT_PLAY__ && this && this.tagName === 'VIDEO') {
        try {
          if (/videojs-ext/.test(new Error().stack || '')) {
            const p = playerObj();
            if (!currentCap()) {
              let tried = 1;
              try {
                const proto = protoRateFn(p);
                tried = proto ? proto.call(p) : this.playbackRate || 1;
              } catch (_) {}
              setCap(Number(tried) > 2.001 ? 2 : 1, 'reject');
            }
            const want = Number(window.__DSJ_WANT_RATE__) || this.playbackRate || 1;
            applyPlayerRate(p, this, want);
            return;
          }
        } catch (_) {}
      }
      return inner.apply(this, arguments);
    };
    HTMLMediaElement.prototype.__dsjPauseShield = PATCH_VER;
  }

  function installChoiceHook() {
    if (window.__DSJ_CHOICE_HOOK__ === PATCH_VER) return;
    window.__DSJ_CHOICE_HOOK__ = PATCH_VER;
    const pick = (el) => {
      if (!el) return;
      try {
        el.removeAttribute('data-dsj-pick');
      } catch (_) {}
      const qtype = String(el.getAttribute('qtype') || '');
      const multi =
        el.classList.contains('before-after-checkbox') ||
        el.getAttribute('role') === 'checkbox' ||
        qtype === '1' ||
        qtype === '2';
      try {
        if (multi && typeof addCheck === 'function') {
          addCheck(el);
          return;
        }
      } catch (_) {}
      try {
        if (!multi && typeof addChoice === 'function') {
          addChoice(el);
          return;
        }
      } catch (_) {}
      try {
        if (typeof addChoice === 'function') {
          addChoice(el);
          return;
        }
      } catch (_) {}
      try {
        el.click();
      } catch (_) {}
    };
    const drain = () => {
      document.querySelectorAll('[data-dsj-pick]').forEach(pick);
    };
    try {
      const mo = new MutationObserver(drain);
      const root = document.documentElement || document;
      mo.observe(root, { subtree: true, attributes: true, attributeFilter: ['data-dsj-pick'] });
    } catch (_) {}
    window.__DSJ_PICK__ = drain;
  }

  function installToOldHook() {
    if (window.__DSJ_TOOLD_HOOK__ === PATCH_VER) return;
    window.__DSJ_TOOLD_HOOK__ = PATCH_VER;
    const run = (el) => {
      if (!el) return;
      try {
        el.removeAttribute('data-dsj-toold');
      } catch (_) {}
      const raw = el.getAttribute('onclick') || '';
      const m = raw.match(/toOld\s*\(\s*['"]?(\d+)['"]?\s*,\s*['"]?(\d+)['"]?\s*,\s*['"]?(\d+)['"]?/);
      try {
        if (m && typeof toOld === 'function') {
          toOld(m[1], m[2], m[3], 0);
          return;
        }
      } catch (_) {}
      try {
        el.click();
      } catch (_) {}
    };
    const drain = () => {
      document.querySelectorAll('[data-dsj-toold]').forEach(run);
    };
    try {
      const mo = new MutationObserver(drain);
      mo.observe(document.documentElement || document, { subtree: true, attributes: true, attributeFilter: ['data-dsj-toold'] });
    } catch (_) {}
    window.__DSJ_TOOLD__ = drain;
  }

  function eachVue(el, fn) {
    const v = el && el.__vue__;
    if (!v) return false;
    const seen = new Set();
    const walk = (vm) => {
      if (!vm || seen.has(vm)) return false;
      seen.add(vm);
      try {
        if (fn(vm)) return true;
      } catch (_) {}
      const kids = vm.$children || [];
      for (let i = 0; i < kids.length; i++) {
        if (walk(kids[i])) return true;
      }
      return false;
    };
    return walk(v);
  }

  function findCcetStudyVue() {
    let hit = null;
    const want = (vm) => {
      if (!vm) return false;
      if (typeof vm.playNextVideo === 'function' && Array.isArray(vm.vList)) {
        hit = vm;
        return true;
      }
      if (typeof vm.handleLook === 'function' && Array.isArray(vm.zjList)) {
        hit = vm;
        return true;
      }
      return false;
    };
    const roots = document.querySelectorAll('.page-root, .player-full, .newVideoPlay, .buyProject, .layout-container, #app');
    for (let i = 0; i < roots.length; i++) {
      let n = roots[i];
      for (let d = 0; d < 10 && n; d++) {
        if (eachVue(n, want)) return hit;
        n = n.parentElement;
      }
    }
    return hit;
  }

  function ccetPost(extra) {
    try {
      window.postMessage(Object.assign({ __dsj: 'ccet-next-result' }, extra || {}), '*');
    } catch (_) {}
  }

  function ccetVueNext() {
    const vm = findCcetStudyVue();
    if (!vm) {
      ccetPost({ ok: false, reason: 'no-vue' });
      return;
    }
    if (typeof vm.playNextVideo === 'function' && vm.vList && vm.vList.length) {
      const before = vm.currentVideo && (vm.currentVideo.zj_id || vm.currentVideo.zj_name);
      const idx = vm.vList.findIndex((x) => vm.currentVideo && x.zj_id === vm.currentVideo.zj_id);
      try {
        vm.lastSelectKjTime = 0;
      } catch (_) {}
      if (idx >= 0 && idx >= vm.vList.length - 1) {
        ccetPost({
          ok: false,
          reason: 'last',
          name: vm.currentVideo && vm.currentVideo.zj_name,
          index: idx,
          total: vm.vList.length
        });
        return;
      }
      try {
        vm.playNextVideo();
      } catch (e) {
        ccetPost({ ok: false, reason: String(e && e.message) });
        return;
      }
      const after = vm.currentVideo;
      const afterId = after && (after.zj_id || after.zj_name);
      ccetPost({
        ok: !!(afterId && afterId !== before),
        name: after && after.zj_name,
        index: vm.vList.findIndex((x) => after && x.zj_id === after.zj_id),
        total: vm.vList.length,
        sourse: after && after.sourse
      });
      return;
    }
    if (typeof vm.handleLook === 'function' && vm.zjList && vm.zjList.length) {
      const id = vm.look_zj_video_id;
      const idx = vm.zjList.findIndex((x) => x.zj_video_id === id);
      if (idx >= 0 && idx >= vm.zjList.length - 1) {
        ccetPost({ ok: false, reason: 'last', index: idx, total: vm.zjList.length });
        return;
      }
      const next = idx >= 0 ? vm.zjList[idx + 1] : vm.zjList[0];
      try {
        vm.handleLook(next, true);
      } catch (e) {
        ccetPost({ ok: false, reason: String(e && e.message) });
        return;
      }
      ccetPost({
        ok: true,
        name: next && next.zj_name,
        index: idx + 1,
        total: vm.zjList.length
      });
    }
  }

  function ccetForcePlay() {
    try {
      const nodes = document.querySelectorAll('button, a, span, div, p');
      for (let i = 0; i < nodes.length; i++) {
        const t = String((nodes[i].innerText || nodes[i].textContent || '')).replace(/\s+/g, ' ').trim();
        if (t === '重播' || t === '重新播放' || t === 'Replay') return;
      }
    } catch (_) {}
    try {
      document.querySelectorAll('video').forEach((v) => {
        try {
          if (!v || v.ended) return;
          if (v.paused && (v.readyState || 0) >= 2) {
            const p = v.play();
            if (p && p.catch) p.catch(() => {});
          }
        } catch (_) {}
      });
    } catch (_) {}
    try {
      const vm = findCcetStudyVue();
      const play = vm && vm.$refs && vm.$refs.playComponent;
      const np = play && play.Newplayer;
      if (np && typeof np.play === 'function') np.play();
    } catch (_) {}
  }

  function installCcetPickHook() {
    if (window.__DSJ_CCET_PICK__ === PATCH_VER) return;
    window.__DSJ_CCET_PICK__ = PATCH_VER;
    const run = (el) => {
      if (!el) return;
      try {
        el.removeAttribute('data-dsj-ccet-pick');
      } catch (_) {}
      const item = (el.closest && el.closest('.tree-item, .video-item, .video-ul')) || el;
      try {
        item.click();
      } catch (_) {
        try {
          el.click();
        } catch (__) {}
      }
    };
    const drain = () => {
      document.querySelectorAll('[data-dsj-ccet-pick]').forEach(run);
    };
    try {
      const mo = new MutationObserver(drain);
      mo.observe(document.documentElement || document, {
        subtree: true,
        attributes: true,
        attributeFilter: ['data-dsj-ccet-pick']
      });
    } catch (_) {}
    window.__DSJ_CCET_PICK_DRAIN__ = drain;
  }

  function installNavGuard() {
    if (window.__DSJ_NAV_GUARD__ === PATCH_VER) return;
    window.__DSJ_NAV_GUARD__ = PATCH_VER;
    document.addEventListener(
      'click',
      (e) => {
        if (e.isTrusted) return;
        const t = e.target;
        if (!t || !t.closest) return;
        const cat = t.closest('.posCatalog_select, .posCatalog_name, .posCatalog_level, #curChapterList, .chapter_item');
        const txt = String((t.innerText || t.textContent || '')).replace(/\s+/g, '').trim();
        const nextBtn = !cat && txt.length <= 6 && /^(下一节|下一章|下一项)$/.test(txt);
        if (!cat && !nextBtn) return;
        if (document.documentElement.getAttribute('data-dsj-nav') === '1') return;
        e.stopImmediatePropagation();
        e.preventDefault();
      },
      true
    );
  }

  installMsg();
  installPauseShield();
  installMediaRateLock();
  keepRateCap();
  watchWantRate();
  installChoiceHook();
  installToOldHook();
  installCcetPickHook();
  installNavGuard();
  if (detectMArgCap() > 0) announceCapToFrames();

  if (window.__DSJ_PATCHED__ && Number(window.__DSJ_PATCHED_VER__ || 0) >= PATCH_VER) return;
  const upgrading = !!window.__DSJ_PATCHED__;
  window.__DSJ_PATCHED__ = true;
  window.__DSJ_PATCHED_VER__ = PATCH_VER;
  if (upgrading) return;

  // ---------- 1. 可见性 & 焦点伪装 ----------
  try {
    Object.defineProperty(Document.prototype, 'hidden', {
      get: () => false,
      configurable: true
    });
    Object.defineProperty(Document.prototype, 'visibilityState', {
      get: () => 'visible',
      configurable: true
    });
    Object.defineProperty(Document.prototype, 'webkitHidden', {
      get: () => false,
      configurable: true
    });
    Object.defineProperty(Document.prototype, 'webkitVisibilityState', {
      get: () => 'visible',
      configurable: true
    });
    document.hasFocus = () => true;
  } catch (e) {
    console.warn(TAG, 'visibility patch failed', e);
  }

  const blockedEvents = new Set(['visibilitychange', 'webkitvisibilitychange', 'blur', 'pagehide', 'freeze']);
  const realAdd = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (blockedEvents.has(type) && (this instanceof Document || this === window)) {
      return realAdd.call(this, type, fn, opts);
    }
    return realAdd.call(this, type, fn, opts);
  };

  // ---------- 2. 播放策略放宽 ----------
  const realPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    try {
      this.muted = this.muted || false;
    } catch (_) {}
    const p = realPlay.apply(this, arguments);
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        try {
          this.muted = true;
          const p2 = realPlay.apply(this, arguments);
          if (p2 && p2.catch) p2.catch(() => {});
        } catch (_) {}
      });
    }
    return p;
  };

  // ---------- 3. userActivation ----------
  try {
    if (navigator.userActivation) {
      Object.defineProperty(Navigator.prototype.userActivation, 'isActive', {
        get: () => true,
        configurable: true
      });
      Object.defineProperty(Navigator.prototype.userActivation, 'hasBeenActive', {
        get: () => true,
        configurable: true
      });
    }
  } catch (_) {}

  startHeartbeat();

  /* ---------- 5. 超星 9010：禁止脚本点 #ccc 换图 ---------- */
  function cccHasPng(el) {
    if (!el) return false;
    const src = el.currentSrc || el.src || el.getAttribute('src') || '';
    return /processVerifyPng/i.test(src);
  }

  document.addEventListener(
    'click',
    (e) => {
      const t = e.target;
      if (!t || t.id !== 'ccc') return;
      if (e.isTrusted) return;
      if (cccHasPng(t)) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    },
    true
  );

  try {
    const realClick = HTMLElement.prototype.click;
    HTMLElement.prototype.click = function () {
      if (this && this.id === 'ccc' && cccHasPng(this)) return;
      return realClick.apply(this, arguments);
    };
  } catch (_) {}

  document.addEventListener(
    'load',
    (e) => {
      const el = e.target;
      if (!el || el.tagName !== 'IMG' || !/processVerifyPng/i.test(el.src || '')) return;
      try {
        const c = document.createElement('canvas');
        c.width = el.naturalWidth || el.width;
        c.height = el.naturalHeight || el.height;
        if (c.width < 8 || c.height < 8) return;
        c.getContext('2d').drawImage(el, 0, 0);
        window.__DSJ_VERIFY_PNG__ = c.toDataURL('image/png');
      } catch (_) {}
    },
    true
  );
})();
