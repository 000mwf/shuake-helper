/**
 * webchat.js —— 网页版大模型驱动器（DeepSeek / 豆包 / Kimi / 文心 / 任意对话页）
 *
 * 每一步都会记 trace 并回传后台，面板能看到卡在哪：
 *   wait-input → typed → sent → waiting-reply → reply
 * 关键改进（针对"一直测试中"）：
 *   1) 每一步都有独立超时，绝不无限等
 *   2) 回复判定：能解析出答案立刻返回，否则文本稳定 0.5s；超时也返回已有文本（partial）
 *   3) 发送失败（输入框没清空、没出现新气泡）立刻报错，而不是干等
 */
(() => {
  const U = window.DSJ.util;
  if (!U || !U.IS_TOP) return;

  const sleep = U.sleep;
  const TRACE_MAX = 40;

  const INPUT_SEL = [
    'textarea#chat-input',
    'form textarea',
    '[class*="chat-input"] textarea',
    '[class*="input"] textarea',
    'textarea[placeholder]',
    'div[contenteditable="true"][data-lexical-editor]',
    'div[contenteditable="true"]',
    '[contenteditable="true"]',
    'div[role="textbox"]',
    'textarea',
    'input[type="text"]'
  ];

  const SEND_SEL = [
    'button[type="submit"]',
    '[data-testid*="send"]',
    'button[aria-label*="发送"]',
    'button[aria-label*="Send"]',
    'div[class*="send-btn"]',
    '[class*="send"] button',
    '[class*="send"]',
    '[class*="submit"]'
  ];

  const BLOCK_SEL = [
    '[data-message-author-role="assistant"]',
    '.ds-markdown',
    '[class*="markdown"]',
    '[class*="answer"]',
    '[class*="message-content"]',
    '[class*="message"]'
  ];

  const STOP_SEL = ['button[aria-label*="停止"]', '[aria-label*="Stop"]', '[class*="stop-btn"]', '[class*="stopBtn"]'];

  let trace = [];
  function step(msg) {
    trace.push({ t: Date.now(), msg });
    if (trace.length > TRACE_MAX) trace.shift();
    try {
      chrome.runtime.sendMessage({ type: 'webchat:trace', step: msg });
    } catch (_) {}
    return msg;
  }

  const area = (el) => {
    const r = el.getBoundingClientRect();
    return Math.max(0, r.width) * Math.max(0, r.height);
  };

  function findInput() {
    const cands = [];
    for (const sel of INPUT_SEL) {
      let list = [];
      try {
        list = Array.from(document.querySelectorAll(sel));
      } catch (_) {}
      list.forEach((el) => {
        if (!U.visible(el)) return;
        const r = el.getBoundingClientRect();
        if (r.width < 80 || r.height < 14) return;
        cands.push({ el, score: area(el) + r.top * 2, sel });
      });
    }
    cands.sort((a, b) => b.score - a.score);
    return cands[0] || null;
  }

  function findSend() {
    for (const sel of SEND_SEL) {
      let list = [];
      try {
        list = Array.from(document.querySelectorAll(sel));
      } catch (_) {}
      const vis = list.filter((el) => U.visible(el));
      if (vis.length) return { el: vis[vis.length - 1], sel };
    }
    return null;
  }

  /** 发送按钮兜底：在输入框所在的编辑器容器里找最后一个可点元素 / 按文字“发送” */
  function findSendNear(input) {
    let node = input && input.el ? input.el : null;
    for (let up = 0; up < 5 && node; up++) {
      let list = [];
      try {
        list = Array.from(node.querySelectorAll('button,[role="button"],[class*="send"],[class*="submit"]')).filter((el) => U.visible(el));
      } catch (_) {}
      if (list.length) return { el: list[list.length - 1], sel: 'near-input(' + node.tagName + ')' };
      node = node.parentElement;
    }
    const texts = Array.from(document.querySelectorAll('button,div[role="button"],span,a')).filter((el) => {
      if (!U.visible(el)) return false;
      const t = U.text(el);
      return t === '发送' || t === 'Send' || t === '提交';
    });
    if (texts.length) return { el: texts[texts.length - 1], sel: 'by-text' };
    return null;
  }

  function generating() {
    for (const sel of STOP_SEL) {
      let list = [];
      try {
        list = Array.from(document.querySelectorAll(sel));
      } catch (_) {}
      if (list.some((el) => U.visible(el))) return sel;
    }
    return '';
  }

  function readInput(input) {
    if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') return input.value || '';
    return input.innerText || '';
  }

  async function typeText(input, text) {
    input.focus();
    if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
      U.setInputValue(input, text);
      // React 受控输入有时需要再补一次 input 事件
      if (!input.value) {
        const desc = Object.getOwnPropertyDescriptor(
          input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
          'value'
        );
        desc.set.call(input, text);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return readInput(input).length;
    }
    // contenteditable：先全选删除，再 insertText
    try {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(input);
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand('delete', false, null);
      document.execCommand('insertText', false, text);
    } catch (_) {}
    if (!readInput(input).trim()) {
      // 兜底：模拟粘贴
      input.textContent = text;
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      input.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
      input.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
    }
    return readInput(input).length;
  }

  function blockList() {
    const set = new Set();
    for (const sel of BLOCK_SEL) {
      let list = [];
      try {
        list = Array.from(document.querySelectorAll(sel));
      } catch (_) {}
      list.forEach((el) => {
        if (!el || !U.visible(el)) return;
        const t = (el.innerText || '').trim();
        if (t.length < 1) return;
        set.add(el);
      });
    }
    const arr = Array.from(set);
    arr.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    return arr.map((el) => ({ el, text: (el.innerText || '').trim() }));
  }

  async function pressEnter(input) {
    const ev = (type, extra) =>
      new KeyboardEvent(type, Object.assign({ key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }, extra || {}));
    input.dispatchEvent(ev('keydown'));
    input.dispatchEvent(ev('keypress'));
    input.dispatchEvent(ev('keyup'));
  }

  async function submit(input) {
    const send = findSend() || findSendNear(input);
    if (send) {
      step('点击发送按钮：' + send.sel);
      U.realClick(send.el);
      await sleep(150);
      if (!readInput(input).trim()) return 'button';
    }
    step('按 Enter 发送');
    await pressEnter(input);
    await sleep(150);
    if (!readInput(input).trim()) return 'enter';

    step('按 Ctrl+Enter 兜底');
    await pressEnter(input, { ctrlKey: true });
    await sleep(120);
    if (send) U.realClick(send.el);
    await sleep(180);
    return readInput(input).trim() ? '' : 'ctrl-enter';
  }

  function cleanReply(text, prompt) {
    let t = String(text || '').trim();
    const p = String(prompt || '').trim();
    if (p && t.startsWith(p)) t = t.slice(p.length).trim();
    t = t.replace(/^(已深度思考|思考过程|推理过程)[\s\S]{0,20}?\n/, '').trim();
    return t;
  }

  function replyLooksReady(text) {
    const s = String(text || '').trim();
    if (!s) return false;
    const m = s.match(/\{[\s\S]*?"answer"\s*:\s*"[\s\S]*?"[\s\S]*?\}/);
    if (m) {
      try {
        const j = JSON.parse(m[0].replace(/```(?:json)?/gi, '').trim());
        if (j && j.answer != null && String(j.answer).trim()) return true;
      } catch (_) {}
    }
    if (/^[A-H]{1,8}$/i.test(s)) return true;
    if (/^(正确|错误|对|错|√|×)$/.test(s)) return true;
    return false;
  }

  /** 等回复：能解析出答案立刻返回；否则稳定 0.5s。超时返回已有内容 */
  async function waitReply(promptText, budgetMs) {
    const t0 = Date.now();
    let last = '';
    let stableAt = 0;
    let sawBlock = false;
    let lastTrace = 0;
    const beforeTexts = new Set(blockList().map((b) => b.text));

    while (Date.now() - t0 < budgetMs) {
      await sleep(120);
      const head = String(promptText || '').slice(0, 40);
      const arr = blockList().filter((b) => {
        if (!b.text) return false;
        if (beforeTexts.has(b.text)) return false;
        if (b.text === promptText) return false;
        if (head && b.text.includes(head)) return false;            // 自己发出去的那条
        if (/你是一个高校网课答题助手/.test(b.text)) return false;    // 提示词回显
        return true;
      });
      const cand = arr.length ? arr[arr.length - 1].text : '';

      if (!cand) {
        if (Date.now() - t0 > 6000 && !sawBlock) {
          step('6 秒内没有出现任何回复气泡');
          return { text: '', reason: 'no-reply' };
        }
        continue;
      }
      if (!sawBlock) {
        sawBlock = true;
        step('出现回复气泡（' + cand.length + ' 字）');
      }
      if (cand !== last) {
        last = cand;
        stableAt = Date.now();
        if (Date.now() - lastTrace > 2000) {
          lastTrace = Date.now();
          step('回复生成中：' + cand.length + ' 字');
        }
        if (replyLooksReady(last) && !generating()) {
          step('已解析到答案，提前返回（' + last.length + ' 字）');
          return { text: cleanReply(last, promptText), reason: 'ready' };
        }
        continue;
      }
      const ready = replyLooksReady(last);
      const hold = ready ? 280 : 500;
      if (stableAt && Date.now() - stableAt > hold) {
        const gen = generating();
        if (gen && !ready) {
          step('页面显示仍在生成（' + gen + '），继续等');
          stableAt = Date.now();
          continue;
        }
        step((ready ? '已解析到答案' : '回复已稳定') + '（' + last.length + ' 字）');
        return { text: cleanReply(last, promptText), reason: ready ? 'ready' : 'stable' };
      }
    }
    step('等待超时，返回已有的 ' + last.length + ' 字');
    return { text: cleanReply(last, promptText), reason: 'partial' };
  }

  async function run(prompt, timeoutMs = 45000) {
    trace = [];
    if (!/^https?:/.test(location.href)) throw new Error('当前页不是网页版对话页');

    // 1) 输入框
    step('查找输入框…');
    const t0 = Date.now();
    let found = null;
    while (Date.now() - t0 < 4000) {
      found = findInput();
      if (found) break;
      const head = (document.body.innerText || '').slice(0, 1500);
      if (/登录|登入|注册|Sign in|Log in/i.test(head) && Date.now() - t0 > 1500) {
        step('检测到登录界面');
        throw new Error('网页版未登录：请先在该页面登录');
      }
      await sleep(200);
    }
    if (!found) throw new Error('未找到输入框（页面可能未加载完）');
    step('输入框：' + found.sel);

    // 2) 输入
    const typed = await typeText(found.el, prompt);
    step('已写入 ' + typed + ' 字');
    if (!typed) throw new Error('无法写入输入框（可能是受控编辑器，试试用 API 方式）');

    // 3) 发送
    const before = blockList().length;
    const how = await submit(found.el);
    if (!how) throw new Error('发送失败：输入框内容没有清空');
    step('发送方式：' + how);

    // 4) 确认发出去了
    const sent = await U.waitFor(() => blockList().length > before || !readInput(found.el).trim(), { timeout: 2500, interval: 150 });
    if (!sent) {
      step('未检测到新消息气泡');
    } else {
      step('消息已发出');
    }

    // 5) 等回复
    step('等待回复…');
    const r = await waitReply(prompt, Math.max(12000, timeoutMs - 8000));
    if (!r.text) throw new Error(r.reason === 'no-reply' ? '等待 6 秒没有回复（可能被风控或该页不是对话页）' : '没有取到回复内容');
    return r.text;
  }

  /** 诊断：把页面结构摸一遍，返回给面板 */
  function diag() {
    const input = findInput();
    const send = findSend();
    const blocks = blockList();
    return {
      url: location.href,
      title: document.title,
      hasInput: !!input,
      inputSel: input ? input.sel : '',
      inputTag: input ? input.el.tagName : '',
      inputReadable: input ? readInput(input.el).length : 0,
      hasSend: !!send,
      sendSel: send ? send.sel : '',
      blockCount: blocks.length,
      sampleBlocks: blocks.slice(-3).map((b) => b.text.slice(0, 60)),
      generating: generating(),
      loginWords: /登录|登入|注册|Sign in|Log in/i.test((document.body.innerText || '').slice(0, 1500)),
      textareas: document.querySelectorAll('textarea').length,
      editables: document.querySelectorAll('[contenteditable="true"]').length
    };
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg) return;
    if (msg.type === 'webchat:run') {
      run(msg.prompt, msg.timeoutMs)
        .then((text) => sendResponse({ ok: true, text, trace }))
        .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e), trace }));
      return true;
    }
    if (msg.type === 'webchat:diag') {
      try {
        sendResponse({ ok: true, diag: diag() });
      } catch (e) {
        sendResponse({ ok: false, error: String((e && e.message) || e) });
      }
      return true;
    }
  });

  window.__DSJ_WEBCHAT__ = { findInput, findSend, blockList, generating, run, diag };
})();


