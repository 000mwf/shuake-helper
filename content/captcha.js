/**
 * captcha.js —— 超星风控页（【9010】）
 *
 * 过关方式就是抓这一包（页面表单本身也是 GET，无额外签名）：
 *   GET /html/processVerify.ac?app=0&ucode=XXXX
 * 不能点 #ccc 换图：每次请求 /processVerifyPng.ac 都会作废 session 里的答案。
 */
(() => {
  const U = window.DSJ.util;
  if (!U) return;

  const RISK_PAT = /9010|操作异常|请输入图片中的验证码|访问过于频繁|验证码错误，请重新输入/;
  const CX = /(^|\.)chaoxing\.com$/i;

  function bodyText() {
    return document.body ? document.body.innerText : '';
  }

  function inExt(el) {
    try {
      const host = document.getElementById('dsj-root-host');
      return !!(host && el && (host === el || host.contains(el)));
    } catch (_) {
      return false;
    }
  }

  function labelOf(el) {
    if (!el) return '';
    return String(el.value || el.innerText || el.textContent || el.getAttribute('aria-label') || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function findInput() {
    const preferred = document.querySelector('#ucode, input[name="ucode"]');
    if (preferred && U.visible(preferred) && !inExt(preferred)) return preferred;
    const list = Array.from(document.querySelectorAll('input')).filter((el) => {
      if (inExt(el) || !U.visible(el)) return false;
      if (el.type && el.type !== 'text') return false;
      const t = (el.getAttribute('placeholder') || '') + (el.className || '') + (el.id || '') + (el.name || '');
      return /验证码|code|captcha|ucode|yzm/i.test(t) || el.type === 'text' || !el.type;
    });
    return list[0] || null;
  }

  function findImage() {
    const byId = document.getElementById('ccc');
    if (byId && U.visible(byId) && !inExt(byId)) return byId;
    const imgs = Array.from(document.querySelectorAll('img')).filter((el) => U.visible(el) && !inExt(el));
    return (
      imgs.find((el) => /code|captcha|validate|verify|check|yzm/i.test((el.src || '') + (el.id || ''))) ||
      imgs.find((el) => el.naturalWidth >= 60 && el.naturalWidth <= 220 && el.naturalHeight <= 100) ||
      null
    );
  }

  function findSubmit() {
    const form =
      (findInput() && findInput().form) || document.querySelector('form[action*="processVerify"], form[action*="Verify"]');
    if (form) {
      const native = form.querySelector('input[type="submit"], button[type="submit"], button:not([type])');
      if (native && U.visible(native) && !inExt(native)) return native;
    }
    const list = Array.from(
      document.querySelectorAll('input[type="submit"], input[type="button"], button, a, div[role="button"]')
    ).filter((el) => {
      if (!U.visible(el) || inExt(el)) return false;
      return /^(提交|确定|确认|提交验证码)$/.test(labelOf(el));
    });
    return list[0] || null;
  }

  function findForm() {
    const input = findInput();
    return (input && input.form) || document.querySelector('form[action*="processVerify"], form[action*="Verify"]');
  }

  function info() {
    try {
      const text = bodyText();
      if (!RISK_PAT.test(text)) return null;
      const input = findInput();
      const img = findImage();
      if (!input && !img) return null;
      return {
        input,
        img,
        btn: findSubmit(),
        imgSrc: img ? img.src : '',
        maxLen: input && input.maxLength > 0 ? input.maxLength : 4,
        hint: (text.match(/【?\d{3,5}】?[^\n]{0,40}/) || [''])[0].trim(),
        at: Date.now()
      };
    } catch (_) {
      return null;
    }
  }

  const detect = () => !!info();

  function waitImg(img, ms = 3500) {
    if (!img) return Promise.resolve(false);
    if (img.complete && img.naturalWidth > 0) return Promise.resolve(true);
    return new Promise((res) => {
      const t = setTimeout(() => res(!!(img.complete && img.naturalWidth)), ms);
      const done = () => {
        clearTimeout(t);
        res(!!(img.complete && img.naturalWidth));
      };
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
    });
  }

  async function settle() {
    await waitImg(findImage());
  }

  /** 不再主动换图。换图 = 新的 processVerifyPng 包 = session 答案作废。 */
  async function refresh() {
    return false;
  }

  function packetUrl(code) {
    const form = findForm();
    const params = new URLSearchParams();
    if (form) {
      for (const el of Array.from(form.elements || [])) {
        if (!el.name || el.disabled) continue;
        if (el.type === 'submit' || el.type === 'button') continue;
        params.set(el.name, el.name === 'ucode' ? code : el.value);
      }
    }
    if (!params.has('app')) params.set('app', '0');
    params.set('ucode', code);
    const action = (form && form.action) || new URL('/html/processVerify.ac', location.href).href;
    const u = new URL(action, location.href);
    params.forEach((v, k) => u.searchParams.set(k, v));
    return u;
  }

  async function waitLeft(ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      await U.sleep(200);
      if (!detect()) return true;
      if (/验证码错误/.test(bodyText())) return false;
    }
    return !detect();
  }

  /**
   * 超星：直接打表单那一包 GET /html/processVerify.ac?app=0&ucode=XXXX
   * 本地夹具：仍走 requestSubmit，方便回归。
   */
  async function submit(code) {
    const i = info();
    if (!i || !i.input) return false;
    const raw = String(code || '').replace(/[^A-Za-z0-9]/g, '');
    if (!raw) return false;
    const need = i.maxLen > 0 ? i.maxLen : 4;
    if (raw.length !== need) {
      U.log('warn', '验证码长度不对：' + raw + '（需要 ' + need + ' 位），不发包');
      return false;
    }
    U.setInputValue(i.input, raw);
    await U.sleep(50);

    if (CX.test(location.hostname)) {
      const u = packetUrl(raw);
      U.log('info', '提交验证码包：' + u.pathname + '?app=' + u.searchParams.get('app') + '&ucode=' + raw);
      location.assign(u.pathname + u.search);
      return waitLeft(6000);
    }

    const form = findForm();
    const btn = i.btn || findSubmit();
    let fired = false;
    if (form && typeof form.requestSubmit === 'function') {
      try {
        if (btn && btn.form === form) form.requestSubmit(btn);
        else form.requestSubmit();
        fired = true;
      } catch (_) {}
    }
    if (!fired && btn && typeof btn.click === 'function') {
      btn.click();
      fired = true;
    }
    if (!fired) U.realClick(btn || i.input);
    return waitLeft(4000);
  }

  function askHookedPng() {
    return new Promise((res) => {
      const t = setTimeout(() => {
        window.removeEventListener('message', onMsg);
        res('');
      }, 400);
      function onMsg(e) {
        const d = e && e.data;
        if (!d || d.__dsj !== 'captcha-png') return;
        clearTimeout(t);
        window.removeEventListener('message', onMsg);
        res(String(d.dataUrl || ''));
      }
      window.addEventListener('message', onMsg);
      window.postMessage({ __dsj: 'patch', cmd: 'captcha-png' }, '*');
    });
  }

  async function imageDataUrl() {
    const hooked = await askHookedPng();
    if (hooked && hooked.startsWith('data:image')) return hooked;
    const i = info();
    if (!i || !i.img) return '';
    try {
      const img = i.img;
      await waitImg(img);
      if ((img.src || '').startsWith('data:')) return img.src;
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || img.width;
      c.height = img.naturalHeight || img.height;
      if (c.width < 8 || c.height < 8) return i.imgSrc || '';
      c.getContext('2d').drawImage(img, 0, 0);
      return c.toDataURL('image/png');
    } catch (_) {
      return i.imgSrc || '';
    }
  }

  window.DSJ.captcha = { detect, info, submit, imageDataUrl, refresh, settle, packetUrl };
})();
