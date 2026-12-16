/**
 * platforms.js —— 各网课平台的 DOM 特征与“下一节/答题”适配
 * 选择器全部给多套兜底，页面改版也能靠结构识别活下去。
 */
(() => {
  const U = window.DSJ.util;
  const P = {};

  /* ------------------------------ 通用小工具 ------------------------------ */
  function q(sel, root = document) {
    try {
      return root.querySelector(sel);
    } catch (_) {
      return null;
    }
  }
  function qa(sel, root = document) {
    try {
      return Array.from(root.querySelectorAll(sel));
    } catch (_) {
      return [];
    }
  }
  function firstVisible(list) {
    for (const el of list) if (el && U.visible(el)) return el;
    return list[0] || null;
  }
  function byText(patterns, root = document, tags = 'a,button,div,span,li') {
    const els = qa(tags, root);
    for (const el of els) {
      if (!U.visible(el)) continue;
      const t = U.text(el);
      if (!t || t.length > 30) continue;
      if (patterns.some((p) => (p instanceof RegExp ? p.test(t) : t.includes(p)))) return el;
    }
    return null;
  }
  P._q = q;
  P._qa = qa;
  P._firstVisible = firstVisible;
  P._byText = byText;

  /* ------------------------------- 平台配置 ------------------------------- */
  const CFG = {
    chaoxing: {
      name: '超星学习通 / 尔雅',
      hosts: ['chaoxing.com', 'xuexitong.com'],
      // 章节学习页（播放器所在 iframe 由框架自己找 video）
      courseUrl: /\/mycourse\/studentstudy|\/knowledge\/cards|\/mycourse\/stu|\/visit\/interaction|\/visit\/stucoursemiddle|\/work\/doHomeWork|\/mooc2\/work/,
      workUrl: /\/work\/doHomeWork|\/mooc2\/work\/dowork|\/mooc-ans\/work|\/exam\/test|\/mooc2\/exam/i,
      videoSel: ['#video_html5_api', '#video video', '.vjs-tech', 'video'],
      catalogList: ['.posCatalog_select', '#curChapterList .posCatalog_select', '.posCatalog_level .posCatalog_select', '.chapter_item'],
      catalogActive: ['.posCatalog_select.posCatalog_active', '.posCatalog_select.active', '.posCatalog_name.cur', '.chapter_item.active'],
      catalogClickable: ['.posCatalog_name', 'a', 'span'],
      frameSel: ['iframe#iframe', 'iframe[name="iframe"]', '#iframe', 'iframe[id*="frame"]'],
      quizRoot: ['.questionLi', '.TiMu', '.question-item', '.queBox', '[class*="questionLi"]', '[id^="question"]'],
      optionRow: ['ul.Zy_ulTop > li', '.answerList li', '.optionList li', 'li.after', '.answerBg', 'li.option', 'label.option'],
      submitBtn: ['a.btnSubmit', '.subBtn', '#submitBtn', '#answerSheet .btnSubmit', 'a[onclick*="submit"]', 'a[onclick*="Submit"]', '.completeBtn', 'button[class*="submit"]'],
      finishBtn: ['.completeBtn', '#completeBtn', 'a[onclick*="finish"]'],
      videoQuiz: ['.videoquiz', '[class*="videoquiz"]', '.ans-videoquiz', '#videoquiz-container'],
      videoQuizSubmit: ['.videoquiz-submit', '.ans-videoquiz-submit', '.submit-btn'],
      videoQuizNext: ['.videoquiz-continue', '.ans-videoquiz-continue', '.continue-btn'],
      overlays: ['.layui-layer-btn0', '.mask_div .popbtn', '#popup-close', '.ans-job-icon']
    },
    zhihuishu: {
      name: '智慧树 / 知到',
      hosts: ['zhihuishu.com'],
      courseUrl: /onlineweb|onlinestuh|studyonline|studyVideo|videoStudy/,
      workUrl: /exam|quiz|homework|doExam|doTest/i,
      videoSel: ['video', '.videoArea video', '#vjs_container video'],
      catalogList: ['.clearfix.video', '.catalog_list li', '.chapterList li', '.studytime .clearfix'],
      catalogActive: ['.clearfix.video.active', '.catalog_list li.active', '.current_play'],
      catalogClickable: ['a', 'span', '.videoName'],
      frameSel: ['#videoIframe', 'iframe#iframe', 'iframe'],
      quizRoot: ['.topic-item', '.examPaper_subject', '.subject_describe', '.questionBox'],
      optionRow: ['.topic-item .option', '.answer-list li', '.optionItem', 'li.option'],
      submitBtn: ['.btn-submit', '.submitBtn', 'button[class*="submit"]'],
      finishBtn: ['.finish-btn'],
      videoQuiz: ['.topic-item', '.popupQuestion', '#playTopic'],
      videoQuizSubmit: ['.btn-submit', '.submit'],
      videoQuizNext: ['.btn-continue', '.close-btn'],
      overlays: ['.layui-layer-btn0', '.dialog-btn']
    },
    icve: {
      name: '职教云 / 智慧职教',
      hosts: ['icve.com.cn', 'icve.com'],
      courseUrl: /\/course|\/study|\/learn/,
      workUrl: /exam|homework|test|quiz/i,
      videoSel: ['video', '.video-js video'],
      catalogList: ['.el-tree-node', '.catalog-list li', '.chapter-list li'],
      catalogActive: ['.el-tree-node.is-current', '.catalog-list li.active', '.chapter-list li.active'],
      catalogClickable: ['.el-tree-node__content', 'a', 'span'],
      frameSel: ['iframe'],
      quizRoot: ['.question-item', '.exam-question', '.que-item', '.subject'],
      optionRow: ['.option-item', '.answer-item', 'li.option'],
      submitBtn: ['.submit-btn', '.btn-submit', 'button[class*="submit"]'],
      finishBtn: ['.finish-btn'],
      videoQuiz: ['.pop-question'],
      videoQuizSubmit: ['.submit-btn'],
      videoQuizNext: ['.continue-btn'],
      overlays: ['.el-message-box__btns .el-button--primary']
    },
    welearn: {
      name: 'WE Learn 随行课堂',
      hosts: ['sflep.com'],
      courseUrl: /StudyCourse|studyCourse|centercourseware/i,
      workUrl: /Exercise|Test|Homework/i,
      videoSel: ['video', '#videoPlayer video'],
      catalogList: ['.catalog_list li', '.left_catalog li', '#catalogList li'],
      catalogActive: ['.catalog_list li.active', '.left_catalog li.on', '.current'],
      catalogClickable: ['a', 'span'],
      frameSel: ['iframe'],
      quizRoot: ['.question', '.que_item', '.item', '.questionItem'],
      optionRow: ['.option', '.answer li', 'li.option', '.choice li'],
      submitBtn: ['.submit', '#btnSubmit', 'button[class*="submit"]'],
      finishBtn: ['.finish'],
      videoQuiz: ['.popQuestion'],
      videoQuizSubmit: ['.submit'],
      videoQuizNext: ['.continue'],
      overlays: ['.layui-layer-btn0']
    },
    ccet: {
      name: '川大继教院培训',
      hosts: ['ccet.scu.edu.cn'],
      courseUrl: /personCenter\/(studyQuery|buyProject)|videoPlayer|ccet\.scu\.edu\.cn/i,
      workUrl: /exam|quiz|test|homework/i,
      videoSel: ['#J_prismPlayer video', '.prism-player video', '.player-container video', '.video-wrap video', 'video'],
      catalogList: [
        '.tree-item.video-item',
        '.tree-container .tree-item',
        '.catalog-wrap .tree-item',
        '.catalog-wrap .video-item',
        '.video-ul'
      ],
      catalogActive: ['.tree-item.video-item.active3', '.video-ul.checkVideoUi', '.checkVideoUi', '.active3', '.checkVideoWord'],
      catalogClickable: ['.label-text', 'span'],
      frameSel: ['iframe.video-iframe', 'iframe.video_div', 'iframe'],
      quizRoot: ['.question-item', '.exam-question', '.que-item'],
      optionRow: ['.option-item', '.answer-item', 'li.option'],
      submitBtn: ['.el-button--primary', 'button[class*="submit"]'],
      finishBtn: [],
      videoQuiz: [],
      videoQuizSubmit: [],
      videoQuizNext: [],
      overlays: []
    },
    xuetangx: {
      name: '学堂在线',
      hosts: ['xuetangx.com'],
      courseUrl: /courseware|video|learn/i,
      workUrl: /exercise|exam|homework/i,
      videoSel: ['video', '.xt_video_player video'],
      catalogList: ['.chapter-list li', '.section-list li', '.courseware-list li'],
      catalogActive: ['.chapter-list li.active', '.section-list li.active', '.current'],
      catalogClickable: ['a', 'span'],
      frameSel: ['iframe'],
      quizRoot: ['.problem', '.question', '.exercise-item'],
      optionRow: ['.option', '.choice li', 'li.option'],
      submitBtn: ['.submit-btn', 'button[class*="submit"]'],
      finishBtn: ['.next-btn'],
      videoQuiz: ['.video-question'],
      videoQuizSubmit: ['.submit'],
      videoQuizNext: ['.continue'],
      overlays: ['.modal-footer .btn-primary']
    },
    generic: {
      name: '通用页面',
      hosts: [],
      courseUrl: /.*/,
      workUrl: /work|exam|quiz|homework|test|exercise/i,
      videoSel: ['video'],
      catalogList: ['.chapter-list li', '.catalog li', '.menu li', '.coursetree li', '.el-tree-node'],
      catalogActive: ['.active', '.current', '.on', '.is-current'],
      catalogClickable: ['a', 'span'],
      frameSel: ['iframe'],
      quizRoot: ['.question', '.question-item', '.que-item', '.TiMu', '.problem', '.subject'],
      optionRow: ['.option', '.answer li', 'li.option', 'label.option'],
      submitBtn: ['button[class*="submit"]', 'a[class*="submit"]', '.btn-submit'],
      finishBtn: ['button[class*="finish"]'],
      videoQuiz: ['[class*="videoquiz"]', '[class*="pop-question"]'],
      videoQuizSubmit: ['[class*="submit"]'],
      videoQuizNext: ['[class*="continue"]'],
      overlays: []
    }
  };

  P.cfg = (platform) => CFG[platform] || CFG.generic;
  P.current = () => P.cfg(U.detectPlatform());

  /* ---------------------------- 课程目录与下一节 ---------------------------- */

  /** 跨平台兜底的目录选择器（页面改版/未识别平台时用） */
  const FALLBACK_CATALOG = [
    '.posCatalog_select', '.chapter_item', '.clearfix.video', '.catalog_list li',
    '.chapter-list li', '[class*="catalog"] li', '[class*="chapter"] li', '[class*="courseware"] li'
  ];
  const FALLBACK_ACTIVE = ['.posCatalog_active', '.active', '.current', '.on', '.is-current', '.selected'];

  /** 当前页面可视的章节目录项（按 DOM 顺序） */
  P.catalogItems = function (platform) {
    const c = P.cfg(platform);
    for (const sel of c.catalogList || []) {
      const items = qa(sel).filter((el) => U.visible(el));
      if (items.length) return items;
    }
    for (const sel of FALLBACK_CATALOG) {
      const items = qa(sel).filter((el) => U.visible(el));
      if (items.length) return items;
    }
    return [];
  };

  /** 找当前高亮的章节索引 */
  P.activeIndex = function (platform, items) {
    const c = P.cfg(platform);
    if (!items || !items.length) return -1;
    for (let i = 0; i < items.length; i++) {
      const el = items[i];
      let hit = false;
      for (const sel of (c.catalogActive || []).concat(FALLBACK_ACTIVE)) {
        try {
          if (el.matches(sel) || el.querySelector(sel)) {
            hit = true;
            break;
          }
        } catch (_) {}
      }
      if (hit) return i;
    }
    // 兜底：URL 里的 chapterId / knowledgeId 与元素 innerHTML 比对
    const m = location.href.match(/(?:chapterId|knowledgeId|chapterid|knowledgeid)=(\d+)/i);
    if (m) {
      const id = m[1];
      for (let i = 0; i < items.length; i++) {
        if (String(items[i].innerHTML).includes(id) || String(items[i].outerHTML).includes(id)) return i;
      }
    }
    return -1;
  };

  /**
   * 页面自带的“下一节/下一章”按钮（超星章节详情页、测验结果页底部都有，最可靠）
   * 返回 {ok, reason} 或 null
   */
  P.findNextButton = function () {
    const sels = ['#prevNextFocusNext', '.prev_next.next', 'div.prev_next.next', 'a.nextChapter', '.nextChapter', '[onclick*="PCount.next"]'];
    for (const sel of sels) {
      for (const el of qa(sel)) {
        if (el && U.visible(el)) return el;
      }
    }
    const btn = P._byText([/^下一节$/, /^下一章$/, /^下一课$/, /^下一讲$/, /^下一个$/], document, 'a,button,div,span,li');
    if (!btn || !U.visible(btn)) return null;
    const tag = btn.tagName.toLowerCase();
    const cls = String(btn.className || '');
    const role = btn.getAttribute && btn.getAttribute('role');
    const clickable = tag === 'a' || tag === 'button' || role === 'button' || /btn|button|next/i.test(cls);
    if (!clickable) return null;
    if (/disabled/i.test(cls) || (btn.getAttribute && btn.getAttribute('aria-disabled') === 'true')) return null;
    return btn;
  };

  P.nextChapterButton = function () {
    const btn = P.findNextButton();
    if (!btn) return null;
    try {
      btn.scrollIntoView({ block: 'center', behavior: 'instant' });
    } catch (_) {}
    try {
      U.patchCmd('cx-next');
    } catch (_) {}
    U.realClick(btn);
    try {
      btn.click();
    } catch (_) {}
    U.log('info', '点击页面「下一节」按钮');
    return { ok: true, reason: 'button' };
  };

  P.scrollStudyToBottom = function () {
    let moved = false;
    const stepEl = (el, viewH) => {
      if (!el) return;
      try {
        const oy = (el.ownerDocument.defaultView.getComputedStyle(el).overflowY || '') + (el.ownerDocument.defaultView.getComputedStyle(el).overflow || '');
        if (el !== el.ownerDocument.body && el !== el.ownerDocument.documentElement && !/auto|scroll/i.test(oy)) return;
        const max = Math.max(0, (el.scrollHeight || 0) - (el.clientHeight || 0));
        if (max < 8) return;
        const hop = Math.max(280, Math.floor((viewH || el.clientHeight || 600) * 0.85));
        const next = Math.min(max, (el.scrollTop || 0) + hop);
        if (next > (el.scrollTop || 0) + 4) {
          el.scrollTop = next;
          moved = true;
        }
      } catch (_) {}
    };
    const stepWin = (win) => {
      if (!win) return;
      try {
        const el = win.document.scrollingElement || win.document.documentElement;
        const viewH = win.innerHeight || 600;
        const max = Math.max(0, (el.scrollHeight || 0) - viewH);
        if (max < 8) return;
        const hop = Math.max(280, Math.floor(viewH * 0.85));
        const cur = win.scrollY || el.scrollTop || 0;
        const next = Math.min(max, cur + hop);
        if (next > cur + 4) {
          win.scrollTo(0, next);
          moved = true;
        }
      } catch (_) {}
    };
    stepWin(window);
    stepEl(document.body, window.innerHeight);
    qa('.left, .content, .course_main, #main, .mainContent, .studyMain').forEach((el) => stepEl(el, window.innerHeight));
    P.eachFrameDoc((d) => {
      const w = d.defaultView;
      stepWin(w);
      stepEl(d.body, w && w.innerHeight);
      qa('.left, .content, #reader, #pdf, .main', d).forEach((el) => stepEl(el, w && w.innerHeight));
    });
    const nextBtn = q('#prevNextFocusNext') || q('.prev_next.next');
    if (nextBtn) {
      try {
        nextBtn.scrollIntoView({ block: 'end', behavior: 'smooth' });
      } catch (_) {}
    }
    try {
      U.patchCmd('cx-scroll-end');
    } catch (_) {}
    return moved;
  };

  P.atContentBottom = function () {
    try {
      const el = document.scrollingElement || document.documentElement;
      const viewH = window.innerHeight || el.clientHeight || 0;
      const max = Math.max(0, (el.scrollHeight || 0) - viewH);
      if (max <= 48) return true;
      return (window.scrollY || el.scrollTop || 0) >= max - 80;
    } catch (_) {
      return true;
    }
  };

  P.docNeedsScroll = function () {
    try {
      const el = document.scrollingElement || document.documentElement;
      const viewH = window.innerHeight || el.clientHeight || 0;
      if ((el.scrollHeight || 0) > viewH + 120) return true;
      const btn = q('#prevNextFocusNext') || q('.jb_btn.prev_next.next');
      if (btn && U.visible(btn)) {
        const r = btn.getBoundingClientRect();
        if (r.height > 4 && r.top > viewH - 24) return true;
      }
    } catch (_) {}
    return false;
  };

  P.clickJobTabMatch = function (re) {
    const sels = ['li[id^="dct"]', 'a[id^="dct"]', 'span[id^="dct"]', '#prev_tab li', '.prev_list li', '.prev_title a', '.tabtags a', '.chapter_tab a'];
    const want = (el) => {
      if (!el || !U.visible(el)) return false;
      if (/active|cur|current/.test(String(el.className || ''))) return false;
      const t = U.text(el);
      if (!t || t.length > 20) return false;
      if (!re.test(t)) return false;
      U.realClick(el);
      try {
        el.click();
      } catch (_) {}
      U.log('info', '点击页签：' + t);
      return true;
    };
    for (const sel of sels) {
      for (const el of qa(sel)) {
        if (want(el)) return true;
      }
    }
    let hit = false;
    P.eachFrameDoc((d) => {
      if (hit) return true;
      for (const sel of sels) {
        for (const el of qa(sel, d)) {
          if (want(el)) {
            hit = true;
            return true;
          }
        }
      }
      return false;
    });
    return hit;
  };

  P.videoTabPresent = function () {
    const sels = ['li[id^="dct"]', 'a[id^="dct"]', '#prev_tab li', '.prev_list li'];
    const match = (el) => {
      if (!el || !U.visible(el)) return false;
      const t = U.text(el);
      return t && t.length <= 20 && /视频|播放/.test(t);
    };
    for (const sel of sels) {
      for (const el of qa(sel)) {
        if (match(el)) return true;
      }
    }
    return false;
  };

  /** 当前之后第一个可刷节点（跳过章标题和已完成项） */
  P.nextCatalogIndex = function (platform) {
    const items = P.catalogItems(platform);
    const idx = P.activeIndex(platform, items);
    if (!items.length || idx < 0) return { items, idx, target: -1 };
    for (let i = idx + 1; i < items.length; i++) {
      if (P.itemIsChapterHead(items[i])) continue;
      if (P.itemDone(items[i])) continue;
      return { items, idx, target: i };
    }
    return { items, idx, target: -1 };
  };

  /** 按目录顺序推进 */
  P.nextChapterCatalog = async function (platform) {
    const c = P.cfg(platform);
    const { items, idx, target } = P.nextCatalogIndex(platform);

    if (target >= 0 && items[target]) {
      const next = items[target];
      if (!U.visible(next)) {
        const branch = next.closest('[class*="level"], [class*="chapter"], li') || next.parentElement;
        const toggle =
          (branch && (q('[class*="expand"]', branch) || q('[class*="arrow"]', branch) || q('[class*="icon"]', branch))) || branch;
        if (toggle) {
          U.realClick(toggle);
          await U.sleep(400);
        }
      }
      const clickable = P._firstVisible((c.catalogClickable || []).map((s) => q(s, next)).filter(Boolean)) || next;
      U.realClick(clickable);
      U.log('info', `目录定位成功：${idx + 1}/${items.length}，点击第 ${target + 1} 节`);
      return { ok: true, reason: 'catalog', index: target, total: items.length };
    }

    // 超星：目录项里直接带 chapterId，取当前 URL 之外的下一个可点节
    if (platform === 'chaoxing') {
      const all = qa('.posCatalog_select');
      if (all.length) {
        const m = location.href.match(/chapterId=(\d+)/i);
        const cur = m ? m[1] : '';
        const i = all.findIndex((el) => String(el.outerHTML).includes(cur));
        for (let k = (i >= 0 ? i + 1 : 0); k < all.length; k++) {
          if (P.itemIsChapterHead(all[k])) continue;
          if (P.itemDone(all[k])) continue;
          U.realClick(q('.posCatalog_name', all[k]) || all[k]);
          U.log('info', '超星目录兜底：点击 chapterId 相邻未完成项');
          return { ok: true, reason: 'cx-fallback' };
        }
      }
    }
    return { ok: false, reason: 'no-catalog-next' };
  };

  /** 默认推进：先点目录里真正的下一节，再试页面按钮（避免点到章标题） */
  P.nextChapter = async function (platform) {
    if (platform === 'ccet' || (P.isCcet && P.isCcet())) {
      const r = P.ccetClickNextChapter && P.ccetClickNextChapter();
      if (r && r.ok) return r;
      return { ok: false, reason: 'ccet-no-next' };
    }
    const byCat = await P.nextChapterCatalog(platform);
    if (byCat && byCat.ok) return byCat;
    const byBtn = P.nextChapterButton();
    if (byBtn) return byBtn;
    return { ok: false, reason: 'no-catalog-next' };
  };

  /** 内容区标题旁的「任务点已完成」（不是目录、也不是播放器角标） */
  P.contentJobFinished = function () {
    const ignore = (el) => el && el.closest && el.closest('.posCatalog_select, .posCatalog, .ans-attach-ct, .ans-job-icon, .videoContainer, #dsj-root-host');
    const hit = (el) => {
      if (!el || ignore(el) || !U.visible(el)) return false;
      const t = U.text(el).trim();
      if (!t || t.length > 40) return false;
      return /任务点已完成/.test(t) && !/任务点未完成/.test(t);
    };
    try {
      const f = (P.contentFrame && P.contentFrame()) || q('#iframe') || q('iframe[name="iframe"]');
      const box = f && f.parentElement;
      if (box) {
        for (const el of Array.from(box.children || [])) {
          if (String(el.tagName || '').toLowerCase() === 'iframe') continue;
          if (hit(el)) return true;
        }
      }
    } catch (_) {}
    for (const sel of ['.jobFinish', '.job-finish', '.mark_title', '#mainid', '.articlename', '.prev_title']) {
      for (const el of qa(sel)) {
        if (hit(el)) return true;
      }
    }
    return false;
  };

  /**
   * 超星切章时的确认框：「当前章节还有任务点未完成，是否去完成？」[去学习][下一节]
   * 返回 { box, go, next } 或 null（只找最内层的小容器，避免误判整页文字）
   */
  P.findTaskDialog = function () {
    const cands = Array.from(document.querySelectorAll('div,section,article,li')).filter((el) => {
      const t = U.text(el);
      if (t.length < 8 || t.length > 140) return false;
      if (!/任务点未完成|是否去完成|还有未完成/.test(t)) return false;
      return U.visible(el);
    });
    if (!cands.length) return null;
    cands.sort((a, b) => U.text(a).length - U.text(b).length);
    const pick = (box, pats) => {
      if (!box) return null;
      const list = Array.from(box.querySelectorAll('a,button,div,span')).filter((el) => {
        if (!U.visible(el)) return false;
        const t = U.text(el);
        return t.length <= 8 && pats.some((p) => (p instanceof RegExp ? p.test(t) : t === p));
      });
      return list[list.length - 1] || null;
    };
    // 从最小的命中容器往上找，直到找到包含按钮的那一层（避免把整页的“下一节”误当弹框按钮）
    for (const start of cands) {
      let node = start;
      for (let up = 0; up < 4 && node; up++) {
        const go = pick(node, [/^去学习$/, /^去完成$/, /^立即学习$/, /^继续学习$/]);
        const next = pick(node, [/^下一节$/, /^下一章$/, /^继续$/]);
        if (go || next) {
          if (U.text(node).length > 260) break; // 太大的是整页，不是弹框
          return { box: node, go, next };
        }
        node = node.parentElement;
      }
    }
    return null;
  };

  /** 课程内容 iframe（超星把章节内容都塞这里） */
  P.contentFrame = function () {
    const sels = ['iframe#iframe', '#iframe', 'iframe[name="iframe"]', 'iframe[src*="knowledge"]', 'iframe[src*="cards"]', 'iframe[src*="work"]'];
    for (const s of sels) {
      const el = q(s);
      if (el) return el;
    }
    return null;
  };

  /** 递归走同源 iframe（超星题目在 cards → work → api/work 三层里） */
  P.eachFrameDoc = function (fn, doc = document) {
    const visit = (d, depth) => {
      if (!d || depth > 6) return false;
      try {
        if (fn(d)) return true;
      } catch (_) {}
      let frames = [];
      try {
        frames = qa('iframe', d);
      } catch (_) {
        return false;
      }
      for (const f of frames) {
        try {
          if (f.contentDocument && visit(f.contentDocument, depth + 1)) return true;
        } catch (_) {}
      }
      return false;
    };
    return visit(doc, 0);
  };

  /**
   * 当前任务点类型：视频 / 题目检验 / 文档。
   * 只认「当前激活的页签」或「看得见的模块 iframe」，避免隐藏着的视频把答题页锁死。
   */
  P.activeJobKind = function (doc = document) {
    const fromSrc = (src) => {
      const s = String(src || '');
      if (/\/modules\/work|\/api\/work|doHomeWork|\/mooc2\/work|\/exam\/test|\/mooc2\/exam/i.test(s)) return 'work';
      if (/\/modules\/video|\/ananas\/modules\/video/i.test(s)) return 'video';
      if (/\/modules\/(pdf|doc|innerTxt|insertbook|read)/i.test(s)) return 'doc';
      return '';
    };
    const fromTab = (d) => {
      const sels = [
        'li[id^="dct"].active',
        'a[id^="dct"].active',
        'span[id^="dct"].active',
        '#prev_tab li.active',
        '.prev_list li.active',
        '.prev_title a.active',
        '.prev_title a.cur',
        '.prev_title .current',
        '.tabtags a.active',
        '.tabtags span.active',
        '.ans-cc .tabn.cur',
        '.chapter_tab .cur'
      ];
      for (const sel of sels) {
        const el = q(sel, d);
        if (!el) continue;
        const t = U.text(el);
        if (/题目|测验|作业|考试|检验/.test(t)) return 'work';
        if (/视频|播放/.test(t)) return 'video';
        return 'doc';
      }
      return '';
    };
    let tabKind = '';
    let visWork = false;
    let visVideo = false;
    let visDoc = false;
    P.eachFrameDoc((d) => {
      if (!tabKind) tabKind = fromTab(d);
      try {
        const href = d.defaultView && d.defaultView.location && d.defaultView.location.href;
        const k = fromSrc(href);
        if (k === 'work') visWork = true;
        if (k === 'video') visVideo = true;
        if (k === 'doc') visDoc = true;
      } catch (_) {}
      for (const f of qa('iframe', d)) {
        const k = fromSrc(f.getAttribute('src'));
        if (!k) continue;
        let vis = true;
        try {
          vis = U.visible(f);
        } catch (_) {}
        if (!vis) continue;
        if (k === 'work') visWork = true;
        if (k === 'video') visVideo = true;
        if (k === 'doc') visDoc = true;
      }
      return false;
    }, doc);
    if (tabKind) return tabKind;
    if (visWork && !visVideo) return 'work';
    if (visVideo) return 'video';
    if (visWork) return 'work';
    if (visDoc) return 'doc';
    return '';
  };

  /** 视频任务点都刷完后，点「题目检验 / 章节测验」页签补剩余任务 */
  P.clickWorkTab = function () {
    const sels = ['li[id^="dct"]', 'a[id^="dct"]', 'span[id^="dct"]', '#prev_tab li', '.prev_list li', '.prev_title a', '.prev_title span', '.tabtags a', '.tabtags span', '.chapter_tab a', '.chapter_tab span'];
    const want = (el) => {
      if (!el || !U.visible(el)) return false;
      const t = U.text(el);
      if (!t || t.length > 16) return false;
      if (!/题目检验|章节测验|^测验$|^作业$/.test(t)) return false;
      if (/视频|播放/.test(t)) return false;
      U.realClick(el);
      U.log('info', '点击页签：' + t);
      return true;
    };
    for (const sel of sels) {
      for (const el of qa(sel)) {
        if (want(el)) return true;
      }
    }
    let hit = false;
    P.eachFrameDoc((d) => {
      if (hit) return true;
      for (const sel of sels) {
        for (const el of qa(sel, d)) {
          if (want(el)) {
            hit = true;
            return true;
          }
        }
      }
      return false;
    });
    return hit;
  };

  P.workTabPresent = function () {
    const sels = ['li[id^="dct"]', 'a[id^="dct"]', 'span[id^="dct"]', '#prev_tab li', '.prev_list li', '.prev_title a', '.prev_title span', '.tabtags a', '.tabtags span', '.chapter_tab a', '.chapter_tab span'];
    const match = (el) => {
      if (!el || !U.visible(el)) return false;
      const t = U.text(el);
      if (!t || t.length > 16) return false;
      if (!/题目检验|章节测验|^测验$|^作业$/.test(t)) return false;
      if (/视频|播放/.test(t)) return false;
      return true;
    };
    for (const sel of sels) {
      for (const el of qa(sel)) {
        if (match(el)) return true;
      }
    }
    let hit = false;
    P.eachFrameDoc((d) => {
      if (hit) return true;
      for (const sel of sels) {
        for (const el of qa(sel, d)) {
          if (match(el)) {
            hit = true;
            return true;
          }
        }
      }
      return false;
    });
    return hit;
  };

  P.allVideoJobsFinished = function () {
    const wraps = [];
    const collect = (doc) => {
      if (!doc) return;
      qa('.ans-attach-ct, .videoContainer', doc).forEach((el) => {
        const cls = String(el.className || '');
        const hasVideo =
          /\bvideoContainer\b/i.test(cls) ||
          !!el.querySelector('iframe[src*="video"], iframe[src*="insertvideo"], iframe[src*="cards"], video');
        if (hasVideo) wraps.push(el);
      });
    };
    collect(document);
    if (P.eachFrameDoc) {
      P.eachFrameDoc((d) => {
        collect(d);
        return false;
      });
    }
    if (!wraps.length) return false;
    return wraps.every((w) => {
      try {
        if (U.jobWrapFinished && U.jobWrapFinished(w)) return true;
        if (P.jobPointFinished(w)) return true;
      } catch (_) {}
      return false;
    });
  };

  /** 直接点目录第 index 项（用于跳过已完成节点） */
  P.clickCatalogItem = function (platform, index) {
    const c = P.cfg(platform);
    const items = P.catalogItems(platform);
    const el = items[index];
    if (!el) return false;
    const target = P._firstVisible((c.catalogClickable || []).map((s) => q(s, el)).filter(Boolean)) || el;
    U.realClick(target);
    return true;
  };

  /** 超星「确认提交?」弹框：点“提交/确定”，绝不点“取消” */
  P.confirmSubmit = function () {
    const cands = Array.from(document.querySelectorAll('div,section,article')).filter((el) => {
      if (!U.visible(el)) return false;
      const t = U.text(el);
      if (t.length < 4 || t.length > 120) return false;
      if (!/确认提交|确定提交|是否提交|确认交卷|提交试卷/.test(t)) return false;
      // 必须是“弹层”而不是正文里的一句话
      const cls = String(el.className || '');
      if (/dialog|modal|popup|layer|mask|confirm|tips/i.test(cls)) return true;
      try {
        const pos = getComputedStyle(el).position;
        return pos === 'fixed' || pos === 'absolute';
      } catch (_) {
        return false;
      }
    });
    if (!cands.length) return false;
    cands.sort((a, b) => U.text(a).length - U.text(b).length);
    for (const start of cands) {
      let node = start;
      for (let up = 0; up < 3 && node; up++) {
        const ok = Array.from(node.querySelectorAll('a,button,div,span')).filter(
          (el) => U.visible(el) && /^(提交|确定|确认提交|确认|交卷)$/.test(U.text(el))
        );
        if (ok.length) {
          U.realClick(ok[ok.length - 1]);
          U.log('success', '已点「提交」确认框');
          return true;
        }
        node = node.parentElement;
      }
    }
    return false;
  };

  /** 只探测按钮存在与否，不点击（给诊断用） */
  P.probeButtons = function () {
    const find = (pats) => P._byText(pats, document, 'a,button,div,span,li');
    try {
      return {
        next: !!find([/^下一节$/, /^下一章$/, /^下一课$/, /^下一讲$/]),
        prev: !!find([/^上一节$/, /^上一章$/]),
        submit: !!find([/^提交$/, /^交卷$/]),
        quizEntry: !!find([/章节测验/, /单元测验/, /作业/])
      };
    } catch (_) {
      return null;
    }
  };

  /** 目录章标题（firstLayer），不是可刷的任务点 */
  P.itemIsChapterHead = function (el) {
    if (!el) return false;
    const cls = String(el.className || '');
    if (/\bfirstLayer\b/i.test(cls)) return true;
    try {
      if (el.querySelector(':scope > .posCatalog_title, :scope > .posCatalog_rotate') && !el.querySelector('.posCatalog_name')) return true;
    } catch (_) {
      try {
        if (el.querySelector('.posCatalog_title') && !el.querySelector('.posCatalog_name')) return true;
      } catch (__) {}
    }
    return false;
  };

  /** 超星：本节还有待完成任务点（橙色数字 / hidden input） */
  P.itemUnfinished = function (el) {
    if (!el) return false;
    try {
      const inp = el.querySelector('input.jobUnfinishCount, .jobUnfinishCount');
      if (inp) {
        const raw = inp.value != null && String(inp.value).trim() !== '' ? inp.value : inp.textContent;
        if (Number(raw) > 0) return true;
      }
      const orange = el.querySelector('.orangeNew, em.orange');
      if (orange && /[1-9]/.test(String(orange.textContent || '').trim())) return true;
      if (el.querySelector('.catalog_points_yi, .jobUnfinishCount, .orangeNew, em.orange')) return true;
      const tips = el.querySelectorAll('.prevHoverTips, .prevTips, .catalog_points_yi');
      for (const t of tips) {
        if (/待完成/.test(String(t.textContent || ''))) return true;
      }
    } catch (_) {}
    return false;
  };

  /** 目录项是否已被平台标记为完成（绿勾 / 完成图标） */
  const doneMemo = new WeakMap(); // 元素 → {t,v}，避免每次面板刷新都重建 innerHTML

  P.itemDone = function (el) {
    if (!el) return false;
    const now = Date.now();
    const memo = doneMemo.get(el);
    if (memo && now - memo.t < 200) return memo.v;

    let v = false;
    if (P.itemIsChapterHead(el)) {
      v = false;
    } else if (P.itemUnfinished(el)) {
      v = false;
    } else {
      try {
        if (
          el.querySelector(
            '.icon_Completed, .icon_complete, .icon-complete, .icon_dui, .icon-dui, .icon_ok, .is-done, [class*="icon_Completed"], [class*="icon_complete"]'
          )
        ) {
          v = true;
        }
      } catch (_) {}
      if (!v) {
        const cls = String(el.className || '');
        const hover = (() => {
          try {
            const t = el.querySelector('.prevHoverTips');
            return t ? String(t.textContent || '') : '';
          } catch (_) {
            return '';
          }
        })();
        const txt = (hover + ' ' + String(el.textContent || '')).slice(0, 80);
        if (/已完成|完成学习|icon_Completed|icon_complete|icon-complete|icon_dui|icon-dui|icon_ok|icon-ok|is-done|finished/i.test(cls + ' ' + txt)) {
          v = true;
        }
      }
    }
    doneMemo.set(el, { t: now, v });
    return v;
  };

  /** 单个视频任务点是否已完成：左上角「任务点已完成」或容器 ans-job-finished */
  P.jobPointFinished = function (el) {
    if (!el) return false;
    try {
      if (U.iframeJobFinished && String(el.tagName || '').toLowerCase() === 'iframe') return U.iframeJobFinished(el);
      if (U.jobWrapFinished) {
        const wrap = el.closest && el.closest('.ans-attach-ct, .videoContainer');
        if (wrap) return U.jobWrapFinished(wrap);
      }
    } catch (_) {}
    let n = el;
    for (let i = 0; i < 6 && n; i++) {
      const cls = String(n.className || '');
      if (/\bans-cc\b/i.test(cls)) break;
      if (/\bans-job-finished\b|\bjob-finished\b|\bans-job-finish\b/i.test(cls)) return true;
      try {
        const lab = String(n.getAttribute && (n.getAttribute('aria-label') || n.getAttribute('title')) || '');
        const txt = String(n.textContent || '').replace(/\s+/g, '');
        if (/任务点已完成/.test(lab) || /任务点已完成/.test(txt)) return true;
        if (/任务点未完成/.test(lab) || /任务点未完成/.test(txt)) return false;
      } catch (_) {}
      n = n.parentElement;
    }
    return false;
  };

  /* ------------------------------ 页面弹窗清理 ----------------------------- */
  P.dismissOverlays = function (platform) {
    const c = P.cfg(platform);
    let n = 0;
    for (const sel of c.overlays) {
      for (const el of qa(sel)) {
        if (!U.visible(el)) continue;
        const t = U.text(el);
        if (/^(确定|知道了|继续|继续学习|开始学习|我知道了|好的|关闭|立即学习)$/.test(t) || t === '') {
          U.realClick(el);
          n++;
        }
      }
    }
    return n;
  };

  /**
   * 纯结构判断：任何页面只要有「成组的选项 + 提交类按钮」就当作答题页。
   * 不依赖 class 名，换平台/改版也能认。
   */
  P.looksLikeQuiz = function (doc = document) {
    try {
      if (P.isCcet && P.isCcet()) return false;
      if (P.isStudentCoursePage && P.isStudentCoursePage()) return false;
      if (P.isCourseListPage && P.isCourseListPage()) return false;
      if (P.isSpaceHomePage && P.isSpaceHomePage()) return false;
      if (P.isCourseHomePage && P.isCourseHomePage()) return false;
      if (P.isCourseMiddlePage && P.isCourseMiddlePage()) return false;
      if (doc.querySelectorAll && doc.querySelectorAll('.chapter_item[onclick*="toOld"]').length) return false;
      const bodyText = doc.body ? doc.body.innerText : '';
      const hasSubmit = /提交|交卷|保存并提交|提交作业|确定提交|完成答题/.test(bodyText);
      const inputs = Array.from(doc.querySelectorAll('input[type=radio],input[type=checkbox]')).filter((el) => {
        if (el.closest && el.closest('.chapter_item, .catalog_title, .inputCheck, .posCatalog, nav, aside, #curChapterList')) return false;
        return true;
      });
      const texts = Array.from(doc.querySelectorAll('textarea,input[type=text]')).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 || el.offsetParent !== null;
      });
      if (inputs.length >= 2 && hasSubmit) return true;
      if (inputs.length >= 4) return true;
      if (texts.length >= 2 && hasSubmit) return true;
      // 文字型选项（超星「章节详情」测验：圆圈字母 + 选项文字，没有 input）
      if (/【\s*(单选题|多选题|判断题)\s*】/.test(bodyText)) {
        const rows = Array.from(doc.querySelectorAll('div,li')).filter((el) => {
          const t = U.text(el);
          return t.length > 2 && t.length < 200 && /^[（(]?\s*[A-Da-d](?![A-Za-z])/.test(t);
        });
        if (rows.length >= 2) return true;
      }
      return false;
    } catch (_) {
      return false;
    }
  };

  /** 是否是答题/作业页：必须有题目结构，URL 只作加权 */
  P.isWorkPage = function (platform, doc = document) {
    const c = P.cfg(platform);
    const roots = P.collectQuizRoots(platform, doc);
    if (!roots.length) return P.looksLikeQuiz(doc);
    const bodyText = doc.body ? doc.body.innerText : '';
    if (c.workUrl && c.workUrl.test(location.href)) return true;
    if (c.workUrl && doc.defaultView && c.workUrl.test(doc.defaultView.location.href)) return true;
    if (roots.length >= 2 && /提交|交卷|答题卡|已答/.test(bodyText)) return true;
    return P.looksLikeQuiz(doc);
  };

  P.collectQuizRoots = function (platform, doc = document) {
    const c = P.cfg(platform);
    for (const sel of c.quizRoot) {
      const roots = qa(sel, doc).filter((el) => U.text(el).length > 4);
      if (roots.length) return roots;
    }
    return [];
  };

  P.isCourseListPage = function () {
    return /\/visit\/interaction/i.test(location.href);
  };

  P.isSpaceHomePage = function () {
    return /i\.chaoxing\.com\/base/i.test(location.href);
  };

  P.isCourseHomePage = function () {
    return /\/mooc2-ans\/mycourse\/stu/i.test(location.href);
  };

  P.isCourseMiddlePage = function () {
    return /\/visit\/stucoursemiddle/i.test(location.href);
  };

  P.isStudentCoursePage = function () {
    return /\/mycourse\/studentcourse/i.test(location.href);
  };

  P.studentCourseDoc = function () {
    if (P.isStudentCoursePage()) return document;
    const f =
      q('#frame_content-zj') ||
      q('iframe[name="frame_content-zj"]') ||
      q('iframe[src*="studentcourse"]');
    if (!f) return null;
    try {
      return f.contentDocument || (f.contentWindow && f.contentWindow.document) || null;
    } catch (_) {
      return null;
    }
  };

  P.clickUnfinishedChapter = function () {
    if (P.isCcet && P.isCcet()) {
      if (P.isCcetPlayer && P.isCcetPlayer()) return P.ccetClickNextChapter() || { ok: false };
      return (P.ccetEnterStudy && P.ccetEnterStudy()) || { ok: false };
    }
    const d = P.studentCourseDoc();
    if (!d) {
      const f =
        q('#frame_content-zj') ||
        q('iframe[name="frame_content-zj"]') ||
        q('iframe[src*="studentcourse"]');
      if (f && (f.src || f.getAttribute('src'))) {
        try {
          location.href = f.src || f.getAttribute('src');
          return { ok: true, name: '章节目录' };
        } catch (_) {}
      }
      return { ok: false };
    }
    const items = Array.from(d.querySelectorAll('.chapter_item[onclick*="toOld"]'));
    const undone = items.filter((el) => {
      if (P.itemUnfinished(el)) return true;
      if (el.querySelector('.catalog_points_yi, .jobUnfinishCount, .orangeNew, em.orange')) return true;
      const t = U.text(el);
      return /\s[1-9]\d*\s*$/.test(t);
    });
    const pick = undone[0];
    if (!pick) return { ok: false };
    try {
      pick.setAttribute('data-dsj-toold', '1');
    } catch (_) {}
    try {
      U.realClick(pick);
    } catch (_) {
      try {
        pick.click();
      } catch (__) {}
    }
    return { ok: true, name: U.text(pick).slice(0, 40) };
  };

  P.backToCourseHome = function () {
    const a = q('a.subBack') || P._byText([/^返回课程$/], document, 'a');
    if (!a || !U.visible(a)) return false;
    try {
      a.click();
    } catch (_) {
      U.realClick(a);
    }
    return true;
  };

  P.currentCourseId = function () {
    const m = location.href.match(/courseid=(\d+)/i) || location.href.match(/courseId=(\d+)/i);
    return m ? m[1] : '';
  };

  P.learnCourseCards = function () {
    return qa('.learnCourse, .course.clearfix.learnCourse').filter((el) => {
      const cls = String(el.className || '');
      return /\blearnCourse\b/.test(cls);
    });
  };

  P.parseCourseCard = function (el) {
    if (!el) return null;
    const t = U.text(el);
    const nameEl = q('.course-name', el);
    const name = nameEl ? U.text(nameEl).slice(0, 40) : t.slice(0, 40);
    const m = t.match(/任务点进度\s*[:：]?\s*(\d+)\s*\/\s*(\d+)/);
    const doneNum = m ? Number(m[1]) : -1;
    const totalNum = m ? Number(m[2]) : -1;
    const finished = (totalNum > 0 && doneNum >= totalNum) || /\b100\s*%/.test(t);
    const a = q('a[href*="stucoursemiddle"], a[href*="courseid"]', el) || q('a', el);
    const href = a && (a.href || a.getAttribute('href') || '') || '';
    const idm = href.match(/courseid=(\d+)/i);
    return {
      el,
      a,
      name,
      href,
      courseId: idm ? idm[1] : '',
      doneNum,
      totalNum,
      finished,
      offline: /线下/.test(name + t)
    };
  };

  P.clickNextUnfinishedCourse = function (skipCourseId) {
    const skip = String(skipCourseId || '');
    const cards = P.learnCourseCards().map((el) => P.parseCourseCard(el)).filter(Boolean);
    const cands = cards.filter((c) => c.href && !c.finished && !c.offline && c.courseId && c.courseId !== skip);
    cands.sort((a, b) => {
      const ap = a.doneNum > 0 && a.doneNum < a.totalNum ? 0 : 1;
      const bp = b.doneNum > 0 && b.doneNum < b.totalNum ? 0 : 1;
      return ap - bp;
    });
    const pick = cands[0];
    if (!pick) return { ok: false };
    try {
      if (pick.a) pick.a.click();
    } catch (_) {}
    try {
      location.href = pick.href;
    } catch (_) {}
    return { ok: true, name: pick.name, courseId: pick.courseId };
  };

  P.enterCourseStudy = function () {
    if (P.isCcet && P.isCcet()) {
      const r = P.ccetEnterStudy && P.ccetEnterStudy();
      return !!(r && r.ok);
    }
    const start =
      q('a.commitBtn.agreeStart, a.agreeStart') ||
      P._byText([/^开始学习$/, /^进入课程$/, /^继续学习$/], document, 'a,button,div,span');
    if (start && U.visible(start)) {
      U.realClick(start);
      try {
        start.click();
      } catch (_) {}
      return true;
    }
    const jumped = P.clickUnfinishedChapter();
    if (jumped && jumped.ok) return true;
    if (q('#frame_content-zj') || q('iframe[src*="studentcourse"]') || /pageHeader=1/.test(location.href)) {
      return false;
    }
    const chap = P._byText([/^章节$/], document, 'a,span,div,li');
    if (chap && U.visible(chap)) {
      U.realClick(chap);
      return true;
    }
    const a = q('a[href*="studentstudy"]');
    if (a) {
      try {
        a.click();
      } catch (_) {
        U.realClick(a);
      }
      return true;
    }
    return false;
  };

  /* ------------------------------ 川大继教院 ccet.scu.edu.cn ------------------------------ */
  const ccetSkip = new Set();
  let ccetLastClick = { name: '', at: 0 };

  P.isCcet = function () {
    return /(?:^|\.)ccet\.scu\.edu\.cn$/i.test(location.hostname);
  };

  function ccetBtn(root, re) {
    const els = qa('button, a, .el-button, span', root || document);
    for (const el of els) {
      if (!U.visible(el)) continue;
      const t = U.text(el).trim();
      if (t.length > 16) continue;
      if (re.test(t)) return el;
    }
    return null;
  }

  function ccetClickEl(el) {
    if (!el) return false;
    try {
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
    } catch (_) {}
    U.realClick(el);
    try {
      el.click();
    } catch (_) {}
    return true;
  }

  function ccetProgressOf(text) {
    const ms = String(text || '').match(/(\d+(?:\.\d+)?)\s*%/g);
    if (!ms || !ms.length) return -1;
    return Math.max.apply(
      null,
      ms.map((x) => parseFloat(x))
    );
  }

  P.ccetCatalogItems = function () {
    const sels = [
      '.tree-item.video-item',
      '.tree-container .tree-item',
      '.catalog-wrap .tree-item',
      '.catalog-wrap .video-item',
      '.video-ul',
      '.tree-container > div.tree-item',
      '.tree-container > div'
    ];
    const side = '.el-menu, .sidebar-container, .first-menu, #dsj-root-host, .navbar';
    for (const sel of sels) {
      const items = qa(sel).filter((el) => {
        if (!U.visible(el)) return false;
        if (el.closest(side)) return false;
        const t = U.text(el).trim();
        if (t.length < 2 || t.length > 90) return false;
        if (/^(返回|已购|课程学习|课程直播|学习进度|证书打印|订单记录|个人信息)$/.test(t)) return false;
        return true;
      });
      if (sel === '.tree-container > div' && items.length < 2) continue;
      if (items.length) return items;
    }
    return [];
  };

  P.isCcetPlayer = function () {
    if (!P.isCcet()) return false;
    if (q('#J_prismPlayer') || q('.prism-player') || q('.player-full') || q('.newVideoPlay')) return true;
    if (q('.page-root .video-wrap') || q('.player-container') || q('.layout-container .video-wrap')) return true;
    if (q('.buyProject.player-mode')) return true;
    const n = P.ccetCatalogItems().length;
    if (n >= 2 && (q('video') || q('iframe') || q('.prism-player') || q('.video-box') || q('.video-wrap'))) return true;
    return false;
  };

  P.isCcetCourseList = function () {
    if (!P.isCcet() || P.isCcetPlayer()) return false;
    if (ccetBtn(document, /^在线学习$/)) return true;
    if (qa('.kcListBox, tr, .el-table__row').some((el) => /在线学习/.test(U.text(el)))) return true;
    if (q('.detail-wrap') && (P._byText([/^已购买课程$/], document, 'div,span') || P._byText([/^项目简介$/], document, 'div,span'))) return true;
    return false;
  };

  P.isCcetProjectList = function () {
    if (!P.isCcet() || P.isCcetPlayer() || P.isCcetCourseList()) return false;
    if (!/#\/personCenter\/(studyQuery|buyProject)/i.test(location.href)) return false;
    return !!(ccetBtn(document, /^(详情|学习)$/) || q('.el-table'));
  };

  P.ccetEnsureCourseTab = function () {
    if (P.isCcetPlayer()) return false;
    if (ccetBtn(document, /^在线学习$/)) return false;
    const tab = P._byText([/^已购买课程$/], document, 'div,span');
    if (!tab || !U.visible(tab)) return false;
    if (/\bactive\b/.test(String(tab.className || ''))) return false;
    return ccetClickEl(tab);
  };

  P.ccetCourseRows = function () {
    const rows = [];
    const add = (el, btn) => {
      if (!el || !btn || !U.visible(btn)) return;
      if (rows.some((r) => r.el === el || r.btn === btn)) return;
      const cells = Array.from(el.children || []).map((c) => U.text(c).trim());
      const tds = Array.from(el.querySelectorAll ? el.querySelectorAll('td') : []).map((td) => U.text(td).trim());
      const parts = tds.length ? tds : cells;
      const t = U.text(el);
      const progress = ccetProgressOf(parts.join(' ') || t);
      const name = (parts[0] || t.replace(/在线学习/g, '').replace(/\d+(?:\.\d+)?%/g, '').trim()).slice(0, 40);
      rows.push({
        el,
        btn,
        name,
        progress: progress < 0 ? 0 : progress,
        done: progress >= 99.5
      });
    };
    for (const el of qa('.kcListBox, tr, .el-table__row')) {
      const btn = ccetBtn(el, /^在线学习$/);
      if (btn) add(el, btn);
    }
    if (!rows.length) {
      for (const el of qa('button, a, span, .el-button')) {
        if (!U.visible(el) || U.text(el).trim() !== '在线学习') continue;
        const row = el.closest('tr, .kcListBox, .el-table__row') || el.parentElement;
        add(row, el);
      }
    }
    return rows;
  };

  P.ccetProjectRows = function () {
    const rows = [];
    const trs = qa('.el-table__body-wrapper tbody tr, .el-table__row');
    for (const el of trs) {
      const btn = ccetBtn(el, /^(详情|学习)$/);
      if (!btn) continue;
      const t = U.text(el);
      const tds = Array.from(el.querySelectorAll('td')).map((td) => U.text(td).trim());
      const name = (
        tds.find((x) => x && x.length > 4 && !/^(详情|学习|线上|线下)/.test(x) && !/^\d+(\.\d+)?%?$/.test(x)) ||
        tds[3] ||
        tds[2] ||
        t
      ).slice(0, 40);
      const progress = ccetProgressOf(t);
      rows.push({ el, btn, name, progress: progress < 0 ? 0 : progress, done: progress >= 99.5 });
    }
    return rows;
  };

  function ccetClickNamed(btn, name) {
    if (!btn) return { ok: false };
    ccetLastClick = { name: String(name || ''), at: Date.now() };
    ccetClickEl(btn);
    return { ok: true, name: String(name || U.text(btn)).slice(0, 40) };
  }

  P.ccetClickUnfinishedCourse = function () {
    P.ccetNoteBlockers();
    const rows = P.ccetCourseRows().filter((r) => r.btn && !r.done && !ccetSkip.has(r.name));
    if (!rows.length) return { ok: false };
    const last = String(ccetLastClick.name || '');
    rows.sort((a, b) => {
      const ah = last && a.name.indexOf(last) >= 0 ? 0 : 1;
      const bh = last && b.name.indexOf(last) >= 0 ? 0 : 1;
      if (ah !== bh) return ah - bh;
      const ap = a.progress > 0 && a.progress < 99.5 ? 0 : 1;
      const bp = b.progress > 0 && b.progress < 99.5 ? 0 : 1;
      if (ap !== bp) return ap - bp;
      return a.progress - b.progress;
    });
    const pick = rows[0];
    return ccetClickNamed(pick.btn, pick.name);
  };

  P.ccetClickUnfinishedProject = function () {
    P.ccetNoteBlockers();
    const rows = P.ccetProjectRows();
    const pick = rows.find((r) => r.btn && !r.done && !ccetSkip.has(r.name));
    if (!pick) return { ok: false };
    return ccetClickNamed(pick.btn, pick.name);
  };

  P.ccetAllCoursesComplete = function () {
    const rows = P.ccetCourseRows();
    if (!rows.length) return false;
    return rows.every((r) => r.done);
  };

  P.ccetMarkCurrentProjectDone = function () {
    const nameEl = q('.proName') || q('.proInfo .proName') || q('.mainHeader .proName');
    const name = nameEl ? U.text(nameEl).trim() : '';
    if (name) ccetSkip.add(name);
  };

  P.ccetEnterStudy = function () {
    if (P.isCcetPlayer()) return { ok: false };
    if (P.ccetEnsureCourseTab()) return { ok: true, name: '已购买课程' };
    if (P.isCcetCourseList()) return P.ccetClickUnfinishedCourse();
    if (P.isCcetProjectList()) return P.ccetClickUnfinishedProject();
    const study = ccetBtn(document, /^在线学习$/);
    if (study) return ccetClickNamed(study, U.text(study.closest('.kcListBox, tr') || study));
    const detail = ccetBtn(document, /^(详情|学习)$/);
    if (detail) return ccetClickNamed(detail, U.text(detail));
    return { ok: false };
  };

  P.ccetNoteBlockers = function () {
    const t = document.body ? document.body.innerText : '';
    if (/不在培训时间内/.test(t) && ccetLastClick.name) {
      ccetSkip.add(ccetLastClick.name);
      U.log('warn', '不在培训时间内，跳过：' + ccetLastClick.name);
      ccetLastClick = { name: '', at: 0 };
      const ok = ccetBtn(q('.el-message-box') || document, /^(确定|知道了)$/);
      if (ok) ccetClickEl(ok);
      return 'time';
    }
    return '';
  };

  P.ccetConfirmPlayNext = function () {
    const boxes = qa('.el-dialog, .el-message-box, .el-overlay, .el-dialog__wrapper');
    for (const box of boxes) {
      if (!U.visible(box)) continue;
      const t = U.text(box);
      if (!/当前视频播放完毕|播放下一节/.test(t)) continue;
      const ok =
        ccetBtn(box, /^确定$/) ||
        q('.el-dialog__footer .el-button--primary, .dialog-footer .el-button--primary, .el-button--primary', box);
      if (ok && U.visible(ok)) {
        ccetClickEl(ok);
        return true;
      }
    }
    return false;
  };

  P.ccetLastVideoToast = function () {
    const t = document.body ? document.body.innerText : '';
    return /已经是最后一个视频了/.test(t);
  };

  P.ccetIsLastChapter = function () {
    const items = P.ccetCatalogItems();
    if (!items.length) return false;
    const idx = P.activeIndex('ccet', items);
    return idx >= 0 && idx === items.length - 1;
  };

  P.ccetCanLeavePlayer = function () {
    if (P.ccetLastVideoToast()) return true;
    const items = P.ccetCatalogItems();
    if (items.length < 1) return false;
    const idx = P.activeIndex('ccet', items);
    return idx >= 0 && idx === items.length - 1;
  };

  P.ccetExpandCatalog = function () {
    if (P.ccetCatalogItems().length) return false;
    const btn = q('.expand-btn');
    if (btn && U.visible(btn)) {
      ccetClickEl(btn);
      return true;
    }
    return false;
  };

  P.ccetActiveKey = function () {
    const items = P.ccetCatalogItems();
    const idx = P.activeIndex('ccet', items);
    if (idx < 0 || !items[idx]) return '';
    return idx + '|' + U.text(items[idx]).slice(0, 48);
  };

  P.ccetSeesReplay = function () {
    const hit = (doc) => {
      try {
        const nodes = qa('button, a, span, div, p', doc);
        for (const el of nodes) {
          if (!U.visible(el)) continue;
          const t = U.text(el).trim();
          if (t === '重播' || t === '重新播放' || t === 'Replay') return true;
        }
      } catch (_) {}
      return false;
    };
    if (hit(document)) return true;
    let found = false;
    try {
      P.eachFrameDoc((d) => {
        if (hit(d)) {
          found = true;
          return true;
        }
        return false;
      });
    } catch (_) {}
    return found;
  };

  P.ccetVideoAtEnd = function () {
    if (P.ccetSeesReplay && P.ccetSeesReplay()) return true;
    try {
      const vs = qa('video');
      for (const v of vs) {
        if (!v) continue;
        if (v.ended) return true;
        const d = Number(v.duration) || 0;
        const t = Number(v.currentTime) || 0;
        if (d > 3 && t >= d - 1.5) return true;
      }
    } catch (_) {}
    return false;
  };

  P.ccetClickNextChapter = function () {
    if (P.ccetConfirmPlayNext()) return { ok: true, reason: 'ccet-dialog' };
    if (P.ccetExpandCatalog()) return { ok: true, reason: 'ccet-expand' };
    const items = P.ccetCatalogItems();
    if (!items.length) return { ok: false, reason: 'ccet-no-catalog' };
    let idx = P.activeIndex('ccet', items);
    if (idx < 0) idx = -1;
    for (let i = idx + 1; i < items.length; i++) {
      const el = items[i];
      if (!el) continue;
      try {
        el.setAttribute('data-dsj-ccet-pick', '1');
      } catch (_) {}
      ccetClickEl(el);
      const clickable = q('.label-text', el) || q('span', el) || el;
      if (clickable !== el) ccetClickEl(clickable);
      return { ok: true, reason: 'ccet-catalog', name: U.text(el).slice(0, 40), index: i, total: items.length };
    }
    return { ok: false, reason: 'ccet-no-next' };
  };

  P.ccetClickPlayerBack = function () {
    const scoped =
      q('.back-btn-wrap button, .back-btn-wrap .el-button, .back_btn button, .back_btn .el-button') ||
      q('.page-root .back-btn-wrap .el-button, .newVideoPlay .back_btn .el-button');
    if (scoped && U.visible(scoped)) return ccetClickEl(scoped);
    const wrap = q('.back-btn-wrap') || q('.back_btn') || q('.page-root') || q('.player-full');
    const btn = ccetBtn(wrap, /^返回$/);
    if (btn && U.visible(btn)) return ccetClickEl(btn);
    return false;
  };

  P.ccetClickListBack = function () {
    const wrap = q('.detail-wrap') || q('.mainHeader') || document;
    const btn = ccetBtn(wrap, /^返回$/);
    if (!btn || !U.visible(btn)) return false;
    if (btn.closest('.back-btn-wrap, .back_btn, .page-root, .player-full, .newVideoPlay')) return false;
    return ccetClickEl(btn);
  };

  P.ccetClickBack = function () {
    if (P.isCcetPlayer()) return P.ccetClickPlayerBack();
    return P.ccetClickListBack();
  };

  P.ccetTryPlay = function () {
    if (P.ccetSeesReplay && P.ccetSeesReplay()) return false;
    let n = 0;
    for (const v of qa('video')) {
      try {
        if (!v || v.ended) continue;
        if (v.paused && (v.readyState || 0) >= 2) {
          v.play().catch(() => {});
          n++;
        }
      } catch (_) {}
    }
    try {
      U.patchCmd && U.patchCmd('ccet-play');
    } catch (_) {}
    return n > 0;
  };

  const _catalogItems = P.catalogItems;
  P.catalogItems = function (platform) {
    if (platform === 'ccet' || (P.isCcet && P.isCcet())) {
      const items = P.ccetCatalogItems();
      if (items.length) return items;
    }
    return _catalogItems.call(P, platform);
  };

  P._ver = 30;
  window.DSJ.platforms = P;
})();














