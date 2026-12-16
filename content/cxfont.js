/**
 * cxfont.js —— 超星 font-cxsecret 字体解密
 * 页面把生僻字码点显示成正常汉字；innerText 仍是乱码，题库/AI 对不上。
 * 用内嵌 TTF 的字形轮廓 MD5 对照思源黑体表，还原真实文字。
 */
(() => {
  const U = window.DSJ && window.DSJ.util;
  const KX_FROM =
    '⼀⼁⼂⼃⼄⼅⼆⼇⼈⼉⼊⼋⼌⼍⼎⼏⼐⼑⼒⼓⼔⼕⼖⼗⼘⼙⼚⼛⼜⼝⼞⼟⼠⼡⼢⼣⼤⼥⼦⼧⼨⼩⼪⼫⼬⼭⼮⼯⼰⼱⼲⼳⼴⼵⼶⼷⼸⼹⼺⼻⼼⼽⼾⼿⽀⽁⽂⽃⽄⽅⽆⽇⽈⽉⽊⽋⽌⽍⽎⽏⽐⽑⽒⽓⽔⽕⽖⽗⽘⽙⽚⽛⽜⽝⽞⽟⽠⽡⽢⽣⽤⽥⽦⽧⽨⽩⽪⽫⽬⽭⽮⽯⽰⽱⽲⽳⽴⽵⽶⽷⽸⽹⽺⽻⽼⽽⽾⽿⾀⾁⾂⾃⾄⾅⾆⾇⾈⾉⾊⾋⾌⾍⾎⾏⾐⾑⾒⾓⾔⾕⾖⾗⾘⾙⾚⾛⾜⾝⾞⾟⾠⾡⾢⾣⾤⾥⾦⾧⾨⾩⾪⾫⾬⾭⾮⾯⾰⾱⾲⾳⾴⾵⾶⾷⾸⾹⾺⾻⾼髙⾽⾾⾿⿀⿁⿂⿃⿄⿅⿆⿇⿈⿉⿊⿋⿌⿍⿎⿏⿐⿑⿒⿓⿔⿕⺠⻬⻩⻢⻜⻅⺟⻓';
  const KX_TO =
    '一丨丶丿乙亅二亠人儿入八冂冖冫几凵刀力勹匕匚匸十卜卩厂厶又口囗土士夂夊夕大女子宀寸小尢尸屮山巛工己巾干幺广廴廾弋弓彐彡彳心戈戶手支攴文斗斤方无日曰月木欠止歹殳毋比毛氏气水火爪父爻爿片牙牛犬玄玉瓜瓦甘生用田疋疒癶白皮皿目矛矢石示禸禾穴立竹米糸缶网羊羽老而耒耳聿肉臣自至臼舌舛舟艮色艸虍虫血行衣襾見角言谷豆豕豸貝赤走足身車辛辰辵邑酉采里金長門阜隶隹雨青非面革韋韭音頁風飛食首香馬骨高高髟鬥鬯鬲鬼魚鳥鹵鹿麥麻黃黍黑黹黽鼎鼓鼠鼻齊齒龍龜龠民齐黄马飞见母长';
  const KX = new Map();
  for (let i = 0; i < KX_FROM.length; i++) KX.set(KX_FROM[i], KX_TO[i]);

  function md5hex(s) {
    function add(a, b) {
      const l = (a & 0xffff) + (b & 0xffff);
      return (((a >>> 16) + (b >>> 16) + (l >>> 16)) << 16) | (l & 0xffff);
    }
    function rol(n, c) {
      return (n << c) | (n >>> (32 - c));
    }
    function cmn(q, a, b, x, s, t) {
      return add(rol(add(add(a, q), add(x, t)), s), b);
    }
    function ff(a, b, c, d, x, s, t) {
      return cmn((b & c) | (~b & d), a, b, x, s, t);
    }
    function gg(a, b, c, d, x, s, t) {
      return cmn((b & d) | (c & ~d), a, b, x, s, t);
    }
    function hh(a, b, c, d, x, s, t) {
      return cmn(b ^ c ^ d, a, b, x, s, t);
    }
    function ii(a, b, c, d, x, s, t) {
      return cmn(c ^ (b | ~d), a, b, x, s, t);
    }
    const bytes = [];
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i) & 0xff);
    const len = bytes.length;
    bytes.push(0x80);
    while ((bytes.length % 64) !== 56) bytes.push(0);
    const bitsLo = (len * 8) >>> 0;
    const bitsHi = Math.floor(len / 0x20000000);
    for (let i = 0; i < 4; i++) bytes.push((bitsLo >>> (8 * i)) & 0xff);
    for (let i = 0; i < 4; i++) bytes.push((bitsHi >>> (8 * i)) & 0xff);
    const x = [];
    for (let i = 0; i < bytes.length; i += 4) {
      x.push(bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24));
    }
    let a = 1732584193;
    let b = -271733879;
    let c = -1732584194;
    let d = 271733878;
    for (let i = 0; i < x.length; i += 16) {
      const oa = a;
      const ob = b;
      const oc = c;
      const od = d;
      a = ff(a, b, c, d, x[i + 0], 7, -680876936);
      d = ff(d, a, b, c, x[i + 1], 12, -389564586);
      c = ff(c, d, a, b, x[i + 2], 17, 606105819);
      b = ff(b, c, d, a, x[i + 3], 22, -1044525330);
      a = ff(a, b, c, d, x[i + 4], 7, -176418897);
      d = ff(d, a, b, c, x[i + 5], 12, 1200080426);
      c = ff(c, d, a, b, x[i + 6], 17, -1473231341);
      b = ff(b, c, d, a, x[i + 7], 22, -45705983);
      a = ff(a, b, c, d, x[i + 8], 7, 1770035416);
      d = ff(d, a, b, c, x[i + 9], 12, -1958414417);
      c = ff(c, d, a, b, x[i + 10], 17, -42063);
      b = ff(b, c, d, a, x[i + 11], 22, -1990404162);
      a = ff(a, b, c, d, x[i + 12], 7, 1804603682);
      d = ff(d, a, b, c, x[i + 13], 12, -40341101);
      c = ff(c, d, a, b, x[i + 14], 17, -1502002290);
      b = ff(b, c, d, a, x[i + 15], 22, 1236535329);
      a = gg(a, b, c, d, x[i + 1], 5, -165796510);
      d = gg(d, a, b, c, x[i + 6], 9, -1069501632);
      c = gg(c, d, a, b, x[i + 11], 14, 643717713);
      b = gg(b, c, d, a, x[i + 0], 20, -373897302);
      a = gg(a, b, c, d, x[i + 5], 5, -701558691);
      d = gg(d, a, b, c, x[i + 10], 9, 38016083);
      c = gg(c, d, a, b, x[i + 15], 14, -660478335);
      b = gg(b, c, d, a, x[i + 4], 20, -405537848);
      a = gg(a, b, c, d, x[i + 9], 5, 568446438);
      d = gg(d, a, b, c, x[i + 14], 9, -1019803690);
      c = gg(c, d, a, b, x[i + 3], 14, -187363961);
      b = gg(b, c, d, a, x[i + 8], 20, 1163531501);
      a = gg(a, b, c, d, x[i + 13], 5, -1444681467);
      d = gg(d, a, b, c, x[i + 2], 9, -51403784);
      c = gg(c, d, a, b, x[i + 7], 14, 1735328473);
      b = gg(b, c, d, a, x[i + 12], 20, -1926607734);
      a = hh(a, b, c, d, x[i + 5], 4, -378558);
      d = hh(d, a, b, c, x[i + 8], 11, -2022574463);
      c = hh(c, d, a, b, x[i + 11], 16, 1839030562);
      b = hh(b, c, d, a, x[i + 14], 23, -35309556);
      a = hh(a, b, c, d, x[i + 1], 4, -1530992060);
      d = hh(d, a, b, c, x[i + 4], 11, 1272893353);
      c = hh(c, d, a, b, x[i + 7], 16, -155497632);
      b = hh(b, c, d, a, x[i + 10], 23, -1094730640);
      a = hh(a, b, c, d, x[i + 13], 4, 681279174);
      d = hh(d, a, b, c, x[i + 0], 11, -358537222);
      c = hh(c, d, a, b, x[i + 3], 16, -722521979);
      b = hh(b, c, d, a, x[i + 6], 23, 76029189);
      a = hh(a, b, c, d, x[i + 9], 4, -640364487);
      d = hh(d, a, b, c, x[i + 12], 11, -421815835);
      c = hh(c, d, a, b, x[i + 15], 16, 530742520);
      b = hh(b, c, d, a, x[i + 2], 23, -995338651);
      a = ii(a, b, c, d, x[i + 0], 6, -198630844);
      d = ii(d, a, b, c, x[i + 7], 10, 1126891415);
      c = ii(c, d, a, b, x[i + 14], 15, -1416354905);
      b = ii(b, c, d, a, x[i + 5], 21, -57434055);
      a = ii(a, b, c, d, x[i + 12], 6, 1700485571);
      d = ii(d, a, b, c, x[i + 3], 10, -1894986606);
      c = ii(c, d, a, b, x[i + 10], 15, -1051523);
      b = ii(b, c, d, a, x[i + 1], 21, -2054922799);
      a = ii(a, b, c, d, x[i + 8], 6, 1873313359);
      d = ii(d, a, b, c, x[i + 15], 10, -30611744);
      c = ii(c, d, a, b, x[i + 6], 15, -1560198380);
      b = ii(b, c, d, a, x[i + 13], 21, 1309151649);
      a = ii(a, b, c, d, x[i + 4], 6, -145523070);
      d = ii(d, a, b, c, x[i + 11], 10, -1120210379);
      c = ii(c, d, a, b, x[i + 2], 15, 718787259);
      b = ii(b, c, d, a, x[i + 9], 21, -343485551);
      a = add(a, oa);
      b = add(b, ob);
      c = add(c, oc);
      d = add(d, od);
    }
    function hex(n) {
      let o = '';
      for (let i = 0; i < 4; i++) o += ('0' + ((n >>> (8 * i)) & 0xff).toString(16)).slice(-2);
      return o;
    }
    return hex(a) + hex(b) + hex(c) + hex(d);
  }

  function b64ToU8(b64) {
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }

  function parseFont(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const numTables = dv.getUint16(4);
    const tables = {};
    for (let i = 0; i < numTables; i++) {
      const o = 12 + i * 16;
      const tag = String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
      tables[tag] = { offset: dv.getUint32(o + 8), length: dv.getUint32(o + 12) };
    }
    if (!tables.glyf || !tables.loca || !tables.head || !tables.maxp || !tables.cmap) return null;
    const indexToLocFormat = dv.getInt16(tables.head.offset + 50);
    const numGlyphs = dv.getUint16(tables.maxp.offset + 4);
    const locaOff = tables.loca.offset;
    const locaAt = (i) => (indexToLocFormat === 0 ? dv.getUint16(locaOff + i * 2) * 2 : dv.getUint32(locaOff + i * 4));
    function parseSimpleGlyph(offset, length) {
      if (length < 10) return null;
      const numberOfContours = dv.getInt16(offset);
      if (numberOfContours <= 0) return { numberOfContours, coords: [], flags: [], endPts: [] };
      let p = offset + 10;
      const endPts = [];
      for (let i = 0; i < numberOfContours; i++) {
        endPts.push(dv.getUint16(p));
        p += 2;
      }
      const instructionLength = dv.getUint16(p);
      p += 2 + instructionLength;
      const nPoints = endPts[endPts.length - 1] + 1;
      const flags = [];
      for (let i = 0; i < nPoints; ) {
        const f = dv.getUint8(p++);
        flags.push(f);
        i++;
        if (f & 8) {
          const rep = dv.getUint8(p++);
          for (let r = 0; r < rep; r++) {
            flags.push(f);
            i++;
          }
        }
      }
      const xs = [];
      let x = 0;
      for (let i = 0; i < nPoints; i++) {
        const f = flags[i];
        if (f & 2) {
          const v = dv.getUint8(p++);
          x += f & 16 ? v : -v;
        } else if (!(f & 16)) {
          x += dv.getInt16(p);
          p += 2;
        }
        xs.push(x);
      }
      const ys = [];
      let y = 0;
      for (let i = 0; i < nPoints; i++) {
        const f = flags[i];
        if (f & 4) {
          const v = dv.getUint8(p++);
          y += f & 32 ? v : -v;
        } else if (!(f & 32)) {
          y += dv.getInt16(p);
          p += 2;
        }
        ys.push(y);
      }
      return { numberOfContours, endPts, flags, coords: xs.map((xx, i) => [xx, ys[i]]) };
    }
    function hashGlyph(g) {
      if (!g || g.numberOfContours <= 0) return '';
      let pos = '';
      let last = 0;
      for (let i = 0; i < g.numberOfContours; i++) {
        for (let j = last; j <= g.endPts[i]; j++) pos += `${g.coords[j][0]}${g.coords[j][1]}${g.flags[j] & 0x01}`;
        last = g.endPts[i] + 1;
      }
      return md5hex(pos);
    }
    const glyphs = new Array(numGlyphs);
    for (let i = 0; i < numGlyphs; i++) {
      const a = locaAt(i);
      const b = locaAt(i + 1);
      glyphs[i] = parseSimpleGlyph(tables.glyf.offset + a, b - a);
    }
    const cmap = tables.cmap.offset;
    const numGroups = dv.getUint16(cmap + 2);
    let cmap4 = 0;
    for (let i = 0; i < numGroups; i++) {
      const o = cmap + 4 + i * 8;
      const plat = dv.getUint16(o);
      const coff = dv.getUint32(o + 4);
      const fmt = dv.getUint16(cmap + coff);
      if (fmt === 4 && (plat === 3 || plat === 0)) {
        cmap4 = cmap + coff;
        break;
      }
    }
    if (!cmap4) return null;
    const segCount = dv.getUint16(cmap4 + 6) / 2;
    const endOff = cmap4 + 14;
    const startOff = endOff + 2 + segCount * 2;
    const deltaOff = startOff + segCount * 2;
    const rangeOff = deltaOff + segCount * 2;
    function gidOf(cp) {
      for (let i = 0; i < segCount; i++) {
        const end = dv.getUint16(endOff + i * 2);
        const start = dv.getUint16(startOff + i * 2);
        if (cp < start || cp > end) continue;
        const range = dv.getUint16(rangeOff + i * 2);
        const delta = dv.getInt16(deltaOff + i * 2);
        if (range === 0) return (cp + delta) & 0xffff;
        const g = dv.getUint16(rangeOff + i * 2 + (cp - start) * 2 + range);
        return g === 0 ? 0 : (g + delta) & 0xffff;
      }
      return 0;
    }
    function eachCp(fn) {
      for (let i = 0; i < segCount; i++) {
        const end = dv.getUint16(endOff + i * 2);
        const start = dv.getUint16(startOff + i * 2);
        if (start === 0xffff) continue;
        for (let cp = start; cp <= end && cp <= 0xffff; cp++) fn(cp);
      }
    }
    return { glyphs, gidOf, hashGlyph, eachCp };
  }

  function findSecretCss(doc) {
    const d = doc || document;
    const el = d.getElementById && d.getElementById('cxSecretStyle');
    if (el && el.textContent) return el.textContent;
    const list = d.querySelectorAll ? d.querySelectorAll('style') : [];
    for (const s of list) {
      const t = s.textContent || '';
      if (/font-cxsecret/.test(t) && /base64,/.test(t)) return t;
    }
    return '';
  }

  let hash2char = window.__DSJ_CXMAP__ || null;
  let charMap = null;
  let mapPromise = null;
  let lastCss = '';

  function setMap(obj) {
    if (obj && typeof obj === 'object') hash2char = obj;
  }

  async function loadMap() {
    if (hash2char) return hash2char;
    if (mapPromise) return mapPromise;
    mapPromise = (async () => {
      if (window.__DSJ_CXMAP__) {
        hash2char = window.__DSJ_CXMAP__;
        return hash2char;
      }
      try {
        const url = chrome.runtime.getURL('content/cxfont-map.json');
        const r = await fetch(url);
        if (!r.ok) throw new Error('map ' + r.status);
        hash2char = await r.json();
      } catch (e) {
        if (U && U.log) U.log('warn', '超星字体对照表加载失败：' + (e.message || e));
        hash2char = {};
      }
      return hash2char;
    })();
    return mapPromise;
  }

  function buildCharMap(font, table) {
    const map = Object.create(null);
    if (!font || !table) return map;
    const walk = font.eachCp
      ? (fn) => font.eachCp(fn)
      : (fn) => {
          for (let cp = 0x4e00; cp <= 0x9fff; cp++) fn(cp);
        };
    walk((cp) => {
      const gid = font.gidOf(cp);
      if (!gid) return;
      const h = font.hashGlyph(font.glyphs[gid]);
      const real = h && table[h];
      if (real && real !== String.fromCharCode(cp)) map[String.fromCharCode(cp)] = real;
    });
    return map;
  }

  async function prepare(doc) {
    const css = findSecretCss(doc || document);
    if (!css) {
      charMap = charMap || Object.create(null);
      return charMap;
    }
    if (charMap && css === lastCss) return charMap;
    const m = css.match(/base64,([A-Za-z0-9+/=]+)/);
    if (!m) {
      charMap = Object.create(null);
      return charMap;
    }
    const table = await loadMap();
    let font = null;
    try {
      font = parseFont(b64ToU8(m[1]));
    } catch (e) {
      if (U && U.log) U.log('warn', '超星字体解析失败：' + (e.message || e));
    }
    charMap = buildCharMap(font, table);
    lastCss = css;
    const n = Object.keys(charMap).length;
    if (n && U && U.log) U.log('info', '超星字体已解密（' + n + ' 字）');
    return charMap;
  }

  function kangxi(s) {
    let o = '';
    for (const ch of s) o += KX.get(ch) || ch;
    return o;
  }

  function decode(text) {
    if (!text) return text;
    const map = charMap;
    if (!map) return text;
    let o = '';
    let hit = false;
    for (const ch of text) {
      const r = map[ch];
      if (r) {
        o += r;
        hit = true;
      } else o += ch;
    }
    return hit ? kangxi(o) : text;
  }

  function ready() {
    return !!(charMap && Object.keys(charMap).length);
  }

  window.DSJ = window.DSJ || {};
  window.DSJ.cxfont = { prepare, decode, ready, setMap, loadMap };
})();
