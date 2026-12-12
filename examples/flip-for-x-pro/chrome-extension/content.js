// 反转X：页面上中文→英文、英文→中文；回复/发帖里的中文发出前翻成英文。
(() => {
  if (window.__xbtLoaded) return;
  window.__xbtLoaded = true;

  const DEFAULT_LANGS = ['zh', 'en', 'ja', 'ko', 'de', 'fr', 'es', 'pt', 'tr', 'ru', 'ar', 'other'];
  const KNOWN_FOREIGN = new Set(['en', 'ja', 'ko', 'de', 'fr', 'es', 'pt', 'tr', 'ru', 'ar']);
  const S = {
    readOn: true,
    replyOn: true,
    blockOn: true,
    keepOrig: false,
    replyLang: 'follow',
    keepAuthors: new Set(),
    enabledLangs: new Set(DEFAULT_LANGS),
  };

  // ---------------- 语言判断（按用户勾选的语种决定是否翻译） ----------------
  // 中文帖 ('zh') → 翻成英文 ('en')；外语帖 ('en'/'ja'/'ko'/'de'/'fr'/'es'/'pt'/'tr'/'ru'/'ar'/'other') → 翻成简体中文 ('zh')
  const HAN = /\p{Script=Han}/gu;
  const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}\u31F0-\u31FF\uFF66-\uFF9F]/gu;
  const HANGUL = /[\p{Script=Hangul}\u1100-\u11FF\u3130-\u318F]/gu;
  const ANY_LETTER = /\p{L}/gu;
  const NON_CJK_WORD = /(?:[^\P{L}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]\p{M}*){2,}/gu;
  const NO_LANG = new Set(['', 'und', 'qme', 'qam', 'qht', 'qct', 'qst', 'zxx']);
  const OTHER_SCRIPT_RE = /[\p{Script=Thai}\p{Script=Devanagari}\p{Script=Greek}\p{Script=Hebrew}\p{Script=Bengali}\p{Script=Tamil}\p{Script=Georgian}\p{Script=Armenian}\p{Script=Myanmar}\p{Script=Khmer}\p{Script=Lao}\p{Script=Sinhala}\p{Script=Ethiopic}]/u;
  const VI_ONLY_RE = /[ăĂđĐơƠưƯảẢẩẨẫẪậẬắẮằẰẳẲẵẴặẶẻẺẽẼếẾềỀểỂễỄệỆỉỈĩĨịỊỏỎổỔỗỖộỘớỚờỜởỞỡỠợỢủỦũŨứỨừỪửỬữỮựỰỳỲỷỶỹỸỵỴ]/u;

  function stripNoise(text) {
    return (text || '')
      .replace(/\[\[L\d+\]\]/g, ' ')
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/[@#$][\p{L}\p{N}_]+/gu, ' ');
  }

  function counts(text) {
    const t = stripNoise(text);
    return {
      letters: (t.match(ANY_LETTER) || []).length,
      h: (t.match(HAN) || []).length,
      k: (t.match(KANA) || []).length,
      ko: (t.match(HANGUL) || []).length,
      w: (t.match(NON_CJK_WORD) || []).length,
    };
  }
  const isJapanese = ({ h, k }) => k >= 2 || (k >= 1 && h <= 4);

  function guessUntaggedLang(text, c = counts(text)) {
    if (c.letters < 2) return null;
    if (isJapanese(c)) return 'ja';
    if (c.ko >= 1 && c.ko >= c.h) return 'ko';
    if ((c.h >= 2 && c.h >= c.w) || (c.h >= 1 && c.w === 0)) return 'zh';
    const clean = stripNoise(text);
    if (/\p{Script=Cyrillic}/u.test(clean)) return 'ru';
    if (/\p{Script=Arabic}/u.test(clean)) return 'ar';
    if (OTHER_SCRIPT_RE.test(clean) || VI_ONLY_RE.test(clean)) return 'other';
    if (/[ğĞşŞıİ]/u.test(clean)) return 'tr';
    if (/[ßẞäöüÄÖÜ]/u.test(clean)) return 'de';
    if (/[ãõÃÕ]/u.test(clean)) return 'pt';
    if (/[ñÑ¿¡]/u.test(clean)) return 'es';
    if (/[œæŒÆçÇèêëàâùûîïÈÊËÀÂÙÛÎÏ]/u.test(clean)) return 'fr';
    return 'en';
  }

  // 识别帖子的源语言分类：'zh' | 'en' | 'ja' | 'ko' | 'de' | 'fr' | 'es' | 'pt' | 'tr' | 'ru' | 'ar' | 'other' | null
  function classifySourceLang(lang, text) {
    const l = (lang || '').toLowerCase().trim();
    const c = counts(text);
    if (c.letters === 0) return null;
    if (l.startsWith('ja') || isJapanese(c)) return 'ja';
    if (l.startsWith('ko') || (c.ko >= 1 && c.ko >= c.h)) return 'ko';
    if (c.h >= 2 && c.h >= c.w) return 'zh';
    if (l.startsWith('zh')) return c.h >= 1 ? 'zh' : (c.letters >= 2 ? guessUntaggedLang(text, c) : null);
    if (!NO_LANG.has(l)) {
      const base = l.split(/[-_]/)[0];
      return KNOWN_FOREIGN.has(base) ? base : 'other';
    }
    return guessUntaggedLang(text, c);
  }

  // 无过滤版（用于发帖/回复区判断对方帖子本身是不是中文）
  function rawDirectionFor(lang, text) {
    const src = classifySourceLang(lang, text);
    if (!src) return null;
    return src === 'zh' ? 'en' : 'zh';
  }
  function detect(text) {
    return rawDirectionFor('', text);
  }
  function elemLang(el) {
    const direct = el.getAttribute('lang');
    if (direct) return direct.toLowerCase();
    const sub = el.querySelector && el.querySelector('[lang]:not(button)');
    if (sub) return (sub.getAttribute('lang') || '').toLowerCase();
    const anc = el.closest && el.closest('article [lang]:not(button)');
    return anc ? (anc.getAttribute('lang') || '').toLowerCase() : '';
  }
  function direction(el, text) {
    return directionFor(elemLang(el), text);
  }
  function directionFor(lang, text) {
    const src = classifySourceLang(lang, text);
    if (!src || !S.enabledLangs.has(src)) return null;
    return src === 'zh' ? 'en' : 'zh';
  }
  function needsReplyTr(text) {
    if (!text.trim()) return false;
    const c = counts(text);
    return c.h >= 1 && !isJapanese(c);
  }

  // ---------------- 抽取正文（链接/@/# 换成占位符；跳过内嵌「显示更多」按钮并保留引用） ----------------
  function extract(el) {
    const links = [];
    let moreBtn = null;
    let s = '';
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) s += c.nodeValue;
        else if (c.nodeType === 1) {
          if (c.dataset && c.dataset.xbt) continue;
          if (c.tagName === 'BUTTON') { if (!moreBtn) moreBtn = c; continue; }
          if (c.tagName === 'A') { s += `[[L${links.length}]]`; links.push(c); }
          else if (c.tagName === 'IMG') s += c.alt || '';
          else if (c.tagName === 'BR') s += '\n';
          else walk(c);
        }
      }
    };
    walk(el);
    return { text: s.trim(), links, moreBtn };
  }

  // ---------------- 帖主国家/地区归属（挂在昵称后面）+「不翻译」名单 ----------------
  const LOC_TTL_OK = 30 * 86400_000; // 查到的国家缓存 30 天
  const LOC_TTL_EMPTY = 86400_000;   // 暂无归属地的缓存 1 天，避免反复请求
  const countryMap = new Map();      // handle → 官方归属地原文（'' 表示查过但无数据）
  const countryTime = new Map();     // handle → 时间戳
  const bioLocMap = new Map();       // handle → 简介自填地区（兜底）
  const requestedLoc = new Set();    // 本次页面已发起过 AboutAccountQuery 的账号
  let saveLocTimer = 0;

  const normLocKey = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\u4e00-\u9fff]+/g, '');
  const flagOf = (cc) => String.fromCodePoint(0x1f1e6 + cc.charCodeAt(0) - 65, 0x1f1e6 + cc.charCodeAt(1) - 65);
  const SHORT_ZH = {
    HK: '香港', MO: '澳门', TW: '台湾', CN: '中国', AE: '阿联酋', GB: '英国', US: '美国',
    KR: '韩国', KP: '朝鲜', VN: '越南', RU: '俄罗斯', CZ: '捷克', BA: '波黑', SA: '沙特',
    NZ: '新西兰', CD: '刚果（金）', CG: '刚果（布）',
  };
  const REGION_MAP = new Map(); // normKey → '🇺🇸 美国'
  try {
    const enReg = new Intl.DisplayNames(['en'], { type: 'region' });
    const zhReg = new Intl.DisplayNames(['zh-CN'], { type: 'region' });
    for (let i = 0; i < 26; i++) {
      for (let j = 0; j < 26; j++) {
        const cc = String.fromCharCode(65 + i, 65 + j);
        let enName = '', zhName = '';
        try { enName = enReg.of(cc) || ''; zhName = zhReg.of(cc) || ''; } catch { continue; }
        if (!enName || enName === cc || /unknown/i.test(enName)) continue;
        const zhLabel = SHORT_ZH[cc] || zhName.replace(/^中国(.+特别行政区)$/, '$1');
        const badge = `${flagOf(cc)} ${zhLabel}`;
        REGION_MAP.set(cc.toLowerCase(), badge);
        REGION_MAP.set(normLocKey(enName), badge);
        REGION_MAP.set(normLocKey(zhName), badge);
        REGION_MAP.set(normLocKey(zhLabel), badge);
      }
    }
  } catch {}

  const ALIAS_CC = {
    usa: 'us', unitedstatesofamerica: 'us', america: 'us',
    uk: 'gb', greatbritain: 'gb', britain: 'gb', england: 'gb', scotland: 'gb', wales: 'gb',
    hongkong: 'hk', macau: 'mo', macao: 'mo', uae: 'ae',
    korea: 'kr', southkorea: 'kr', republicofkorea: 'kr', northkorea: 'kp',
    turkiye: 'tr', turkey: 'tr', vietnam: 'vn', russia: 'ru', russianfederation: 'ru',
    czechrepublic: 'cz', deutschland: 'de', nippon: 'jp', nihon: 'jp', bharat: 'in',
  };
  for (const [k, cc] of Object.entries(ALIAS_CC)) {
    const b = REGION_MAP.get(cc);
    if (b) REGION_MAP.set(k, b);
  }
  const CONTINENT_MAP = {
    northamerica: '🌎 北美', southamerica: '🌎 南美', latinamerica: '🌎 拉美', latinamericathecaribbean: '🌎 拉美',
    europe: '🌍 欧洲', easterneurope: '🌍 东欧', westerneurope: '🌍 西欧',
    eastasiapacific: '🌏 亚太', eastasia: '🌏 东亚', asiapacific: '🌏 亚太', asia: '🌏 亚洲',
    southeastasia: '🌏 东南亚', southasia: '🌏 南亚', centralasia: '🌏 中亚',
    middleeastnorthafrica: '🌍 中东', middleeast: '🌍 中东', westasia: '🌍 西亚',
    subsaharanafrica: '🌍 非洲', africa: '🌍 非洲', oceania: '🌏 大洋洲',
  };
  const CITY_CC = {
    sanfrancisco: 'us', sf: 'us', bayarea: 'us', siliconvalley: 'us', paloalto: 'us', mountainview: 'us',
    newyork: 'us', nyc: 'us', seattle: 'us', austin: 'us', losangeles: 'us', boston: 'us', chicago: 'us',
    california: 'us', texas: 'us', washington: 'us',
    london: 'gb', cambridge: 'gb', oxford: 'gb', manchester: 'gb',
    tokyo: 'jp', osaka: 'jp', kyoto: 'jp', 東京: 'jp', 大阪: 'jp',
    beijing: 'cn', shanghai: 'cn', shenzhen: 'cn', hangzhou: 'cn', guangzhou: 'cn', chengdu: 'cn',
    北京: 'cn', 上海: 'cn', 深圳: 'cn', 杭州: 'cn', 广州: 'cn', 成都: 'cn',
    台北: 'tw', taipei: 'tw', 新加坡: 'sg',
    浙江: 'cn', 江苏: 'cn', 广东: 'cn', 四川: 'cn', 湖北: 'cn', 湖南: 'cn', 福建: 'cn', 山东: 'cn', 河南: 'cn', 陕西: 'cn', 重庆: 'cn', 天津: 'cn', 武汉: 'cn', 南京: 'cn', 苏州: 'cn', 西安: 'cn', 厦门: 'cn', 长沙: 'cn',
    湾区: 'us', 硅谷: 'us', 纽约: 'us', 加州: 'us', 西雅图: 'us', 波士顿: 'us', 洛杉矶: 'us',
    伦敦: 'gb', 东京: 'jp', 首尔: 'kr', 多伦多: 'ca', 温哥华: 'ca', 悉尼: 'au', 墨尔本: 'au', 巴黎: 'fr', 柏林: 'de',
    bangalore: 'in', bengaluru: 'in', mumbai: 'in', delhi: 'in', hyderabad: 'in',
    toronto: 'ca', vancouver: 'ca', montreal: 'ca',
    sydney: 'au', melbourne: 'au', paris: 'fr', berlin: 'de', munich: 'de',
    seoul: 'kr', 서울: 'kr', dubai: 'ae', zurich: 'ch', amsterdam: 'nl', telaviv: 'il',
  };

  function toCountryBadge(raw) {
    if (!raw) return '';
    const k = normLocKey(raw);
    if (!k) return '';
    if (k.length > 2 && REGION_MAP.has(k)) return REGION_MAP.get(k);
    if (CONTINENT_MAP[k]) return CONTINENT_MAP[k];
    if (REGION_MAP.has(k)) return REGION_MAP.get(k);
    return `🌐 ${raw}`;
  }

  function inferFromBio(bio) {
    if (!bio) return '';
    const fm = bio.match(/([\u{1F1E6}-\u{1F1FF}])([\u{1F1E6}-\u{1F1FF}])/u);
    if (fm) {
      const cc = String.fromCharCode(fm[1].codePointAt(0) - 0x1f1e6 + 65, fm[2].codePointAt(0) - 0x1f1e6 + 65).toLowerCase();
      if (REGION_MAP.has(cc)) return REGION_MAP.get(cc);
    }
    const parts = bio.split(/[,·|/•\-\s]+/).map((p) => normLocKey(p)).filter(Boolean);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (p.length >= 3 && REGION_MAP.has(p)) return REGION_MAP.get(p);
      if (CITY_CC[p] && REGION_MAP.has(CITY_CC[p])) return REGION_MAP.get(CITY_CC[p]);
      if (p === 'ca' || p === 'ny' || p === 'tx' || p === 'wa' || p === 'ma') {
        if (parts.length >= 2) return REGION_MAP.get('us') || '';
      }
    }
    const whole = normLocKey(bio);
    if (whole.length >= 2 && CITY_CC[whole] && REGION_MAP.has(CITY_CC[whole])) return REGION_MAP.get(CITY_CC[whole]);
    return '';
  }

  const BIDI_RE = /[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
  const RESERVED_HANDLES = new Set([
    'home', 'explore', 'notifications', 'messages', 'search', 'settings', 'i', 'compose',
    'bookmarks', 'lists', 'communities', 'grok', 'jobs', 'tos', 'privacy', 'hashtag', 'logout', 'login', 'signup',
  ]);

  function extractScreenName(un) {
    if (!un) return '';
    for (const a of un.querySelectorAll('a[href^="/"]')) {
      if (a.closest('[data-testid="tweetText"], [data-testid="UserDescription"], [data-xbt]')) continue;
      const hm = (a.getAttribute('href') || '').match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
      if (hm && !RESERVED_HANDLES.has(hm[1].toLowerCase())) return hm[1];
    }
    for (const leaf of un.querySelectorAll('span, div')) {
      if (leaf.children.length > 0 || leaf.closest('[data-xbt]')) continue;
      const txt = leaf.textContent.replace(BIDI_RE, '').trim();
      const lm = txt.match(/^@([A-Za-z0-9_]{1,15})$/);
      if (lm && !RESERVED_HANDLES.has(lm[1].toLowerCase())) return lm[1];
    }
    const cleanText = un.textContent.replace(BIDI_RE, '');
    const all = [...cleanText.matchAll(/@([A-Za-z0-9_]{1,15})/g)];
    return all.length ? all[all.length - 1][1] : '';
  }

  function inferFromSource(src) {
    if (!src) return '';
    const words = src.trim().split(/\s+/);
    for (let i = words.length; i > 0; i--) {
      const k = normLocKey(words.slice(0, i).join(' '));
      if (k.length >= 3 && REGION_MAP.has(k)) return words.slice(0, i).join(' ');
    }
    return '';
  }

  function scheduleSaveLocCache() {
    if (saveLocTimer) return;
    saveLocTimer = setTimeout(() => {
      saveLocTimer = 0;
      const obj = {};
      for (const [h, c] of countryMap) {
        obj[h] = { c: c || '', t: countryTime.get(h) || Date.now() };
      }
      chrome.storage.local.set({ locCacheV2: obj });
    }, 1500);
  }

  function setOfficialCountry(handle, country, persist = true, allowEmpty = false) {
    if (!handle) return false;
    const h = handle.toLowerCase();
    const clean = String(country || '').replace(/\s+/g, ' ').trim();
    if (!clean && !allowEmpty) return false;
    if (!clean && countryMap.get(h)) return false; // 已有真实国家时绝不用空值覆盖
    if (countryMap.has(h) && countryMap.get(h) === clean) return false;
    countryMap.set(h, clean);
    countryTime.set(h, Date.now());
    if (countryMap.size > 5000) {
      const oldest = countryMap.keys().next().value;
      countryMap.delete(oldest);
      countryTime.delete(oldest);
    }
    if (persist) scheduleSaveLocCache();
    return Boolean(clean);
  }

  function setBioLoc(handle, loc) {
    if (!handle || !loc) return false;
    const h = handle.toLowerCase();
    const clean = String(loc).replace(/\s+/g, ' ').trim();
    if (!clean || bioLocMap.get(h) === clean) return false;
    bioLocMap.set(h, clean);
    if (bioLocMap.size > 5000) bioLocMap.delete(bioLocMap.keys().next().value);
    return true;
  }

  function originInfo(handle) {
    const h = handle.toLowerCase();
    const official = countryMap.get(h);
    const bio = bioLocMap.get(h) || '';
    if (official) {
      const badge = toCountryBadge(official);
      const tip = bio && normLocKey(bio) !== normLocKey(official)
        ? `账号归属地：${official} · 简介位置：${bio}`
        : `账号归属地：${official}`;
      return { badge, tip };
    }
    const guessed = inferFromBio(bio);
    if (guessed) return { badge: guessed, tip: `根据简介位置识别：${bio}` };
    if (countryMap.has(h) && bio && !/https?:\/\//i.test(bio) && bio.length <= 20) {
      return { badge: `📍 ${bio}`, tip: `简介位置：${bio}` };
    }
    return null;
  }

  // 同时支持旧版 [data-testid="User-Name"] 与新版 x-web [id$="-author"] 作者栏
  function findAuthorNodes() {
    const list = [...document.querySelectorAll('[data-testid="User-Name"], [data-testid="primaryColumn"] [data-testid="UserName"], [id$="-author"]')];
    const covered = new Set(list);
    document.querySelectorAll('article a[href^="/"], main a[href^="/"]').forEach((a) => {
      if (a.closest('[data-testid="User-Name"], [data-testid="UserName"], [id$="-author"], [data-testid="tweetText"], [contenteditable="true"], [data-xbt], nav')) return;
      const href = a.getAttribute('href') || '';
      const hm = href.match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
      if (!hm) return;
      if (a.textContent.replace(BIDI_RE, '').trim().toLowerCase() !== '@' + hm[1].toLowerCase()) return;
      let row = a.parentElement;
      for (let i = 0; i < 6 && row && row.tagName !== 'ARTICLE' && row.tagName !== 'MAIN'; i++, row = row.parentElement) {
        const sameLinks = [...row.querySelectorAll('a[href^="/"]')].filter((x) => {
          const xh = (x.getAttribute('href') || '').replace(/\/$/, '').toLowerCase();
          return xh === '/' + hm[1].toLowerCase();
        });
        if (sameLinks.length >= 2) {
          if (!covered.has(row)) { covered.add(row); list.push(row); }
          return;
        }
      }
    });
    return list;
  }

  function mountLocBadge(un, badge, handle) {
    // 新版 x-web [id$="-author"]：第一个子 span 是「昵称+蓝标」，直接紧贴其后（在 @handle 之前）
    if (un.id && un.id.endsWith('-author') && un.firstElementChild && un.firstElementChild !== badge) {
      if (un.firstElementChild.nextElementSibling !== badge) un.firstElementChild.after(badge);
      return;
    }
    // 优先紧贴在「人物昵称」链接容器的后面（在 @handle 之前）
    const nameLink = [...un.querySelectorAll('a[href^="/"]')].find((a) => {
      const xh = (a.getAttribute('href') || '').replace(/\/$/, '').toLowerCase();
      return xh === '/' + handle && !a.textContent.trim().startsWith('@');
    });
    if (nameLink) {
      let box = nameLink;
      while (box.parentElement && box.parentElement !== un && getComputedStyle(box.parentElement).flexDirection !== 'row') {
        box = box.parentElement;
      }
      if (box.parentElement && getComputedStyle(box.parentElement).flexDirection === 'row') {
        if (box.nextElementSibling !== badge) box.after(badge);
        return;
      }
    }
    if (getComputedStyle(un).flexDirection === 'row') {
      const anchor = un.firstElementChild;
      if (anchor && anchor !== badge) {
        if (anchor.nextElementSibling !== badge) anchor.after(badge);
      } else if (un.lastElementChild !== badge) {
        un.append(badge);
      }
      return;
    }
    const first = un.firstElementChild;
    const row = (first && getComputedStyle(first).flexDirection === 'row' && first) ||
      (first && [...first.querySelectorAll('div')].reverse().find((d) => getComputedStyle(d).flexDirection === 'row')) ||
      first || un;
    if (row.lastElementChild !== badge) row.append(badge);
  }

  function renderUserNode(un) {
    if (!un || !un.isConnected) return;
    const sn = extractScreenName(un);
    if (!sn) return;
    const h = sn.toLowerCase();
    const info = originInfo(h);
    let badge = un.querySelector('[data-xbt="loc"]');
    if (!info) {
      if (badge) badge.remove();
      return;
    }
    if (!badge) {
      badge = document.createElement('span');
      badge.dataset.xbt = 'loc';
      badge.className = 'xbt-loc';
    }
    if (badge.textContent !== info.badge) badge.textContent = info.badge;
    if (badge.title !== info.tip) badge.title = info.tip;
    mountLocBadge(un, badge, h);
  }

  function refreshUserBadges(handles) {
    findAuthorNodes().forEach((un) => {
      if (handles) {
        const sn = extractScreenName(un);
        if (!sn || !handles.has(sn.toLowerCase())) return;
      }
      renderUserNode(un);
    });
  }

  function requestCountryIfNeeded(un) {
    const sn = extractScreenName(un);
    if (!sn) return;
    const h = sn.toLowerCase();
    if (countryMap.has(h) || requestedLoc.has(h)) return;
    requestedLoc.add(h);
    window.postMessage({ __xbt: 'loc-req', screenName: sn }, '*');
  }

  // 从正文往上找最近的作者栏：引用卡片里的正文会先碰到被引用者自己的作者栏
  function authorOf(el) {
    for (let c = el.parentElement; c && c !== document.body; c = c.parentElement) {
      const u = c.querySelector('[data-testid="User-Name"], [data-testid="UserName"], [id$="-author"]');
      if (u) { const sn = extractScreenName(u); return sn ? sn.toLowerCase() : ''; }
      const hLink = [...c.querySelectorAll('a[href^="/"]')].find((a) => !a.closest('[data-testid="tweetText"], [data-xbt]') && /^@[A-Za-z0-9_]{1,15}$/.test(a.textContent.replace(BIDI_RE, '').trim()));
      if (hLink) return hLink.textContent.replace(BIDI_RE, '').trim().slice(1).toLowerCase();
      if (c.tagName === 'ARTICLE') break;
    }
    return '';
  }
  function toggleKeepAuthor(a) {
    if (!a) return;
    chrome.storage.local.get({ keepAuthors: [] }, (v) => {
      const list = Array.isArray(v.keepAuthors) ? v.keepAuthors : [];
      const on = list.includes(a);
      chrome.storage.local.set({ keepAuthors: on ? list.filter((h) => h !== a) : [...list, a] });
      toast(on ? `@${a} 的帖子恢复翻译` : `以后 @${a} 的帖子都看原文`, 'ok', 2500);
    });
  }

  function urlProfileHandle() {
    const m = location.pathname.match(/^\/([A-Za-z0-9_]{1,15})(?:\/(?:with_replies|highlights|articles|media|likes|superfollows|affiliates|creator-subscriptions))?\/?$/i);
    if (!m) return '';
    return RESERVED_HANDLES.has(m[1].toLowerCase()) ? '' : m[1];
  }

  // 顺手采集页面上已渲染出来的个人主页 / 悬浮资料卡里的地区节点
  function collectDomLocations() {
    const changed = new Set();
    const profUser = document.querySelector('[data-testid="primaryColumn"] [data-testid="UserName"], main [data-testid="UserName"]');
    const profLoc = document.querySelector('[data-testid="primaryColumn"] [data-testid="UserLocation"], main [data-testid="UserLocation"]');
    if (profLoc) {
      const sn = extractScreenName(profUser) || urlProfileHandle();
      if (sn && setBioLoc(sn, profLoc.textContent)) changed.add(sn.toLowerCase());
    }
    document.querySelectorAll('[data-testid="HoverCard"]').forEach((card) => {
      const locEl = card.querySelector('[data-testid="UserLocation"]');
      if (!locEl) return;
      const sn = extractScreenName(card);
      if (sn && setBioLoc(sn, locEl.textContent)) changed.add(sn.toLowerCase());
    });
    if (changed.size) refreshUserBadges(changed);
  }

  function syncAuthorChip(c, a) {
    const on = S.keepAuthors.has(a);
    if (c.dataset.h === a && c.dataset.on === String(on)) return;
    c.dataset.h = a;
    c.dataset.on = String(on);
    c.textContent = on ? '这个账号看原文中 · 恢复翻译' : '⇄ 这个账号的帖子都看原文';
    c.title = on ? `@${a} 的帖子现在不翻译，点一下恢复` : `以后 @${a} 的帖子都不翻译`;
  }

  function findProfileAnchor(urlH) {
    const col = document.querySelector('[data-testid="primaryColumn"]') || document.querySelector('main');
    if (!col) return null;
    const un = [...col.querySelectorAll('[data-testid="UserName"]')].find((el) => !el.closest('article, [data-testid="HoverCard"]'));
    if (un) {
      let anchor = un;
      if (anchor.parentElement && anchor.parentElement !== col && getComputedStyle(anchor.parentElement).flexDirection === 'row') {
        anchor = anchor.parentElement;
      }
      return { mode: 'after', el: anchor, nameRoot: un };
    }
    if (!urlH) return null;
    const beforeEl = [...col.querySelectorAll('[data-testid="UserDescription"], [data-testid="UserProfileHeader_Items"]')].find((el) => !el.closest('article, [data-testid="HoverCard"]'));
    if (beforeEl) return { mode: 'before', el: beforeEl, nameRoot: col };
    const want = '@' + urlH.toLowerCase();
    for (const node of col.querySelectorAll('span, div')) {
      if (node.children.length > 0 || node.closest('article, nav, [role="tablist"], [data-testid="HoverCard"], [data-xbt]')) continue;
      if (node.textContent.replace(BIDI_RE, '').trim().toLowerCase() === want) {
        let row = node;
        for (let i = 0; i < 4 && row.parentElement && row.parentElement !== col; i++) {
          const p = row.parentElement;
          const pLen = p.textContent.replace(BIDI_RE, '').trim().length;
          if (pLen > 90) break;
          row = p;
          if (p.tagName === 'DIV' && getComputedStyle(p).flexDirection === 'column' && pLen > want.length) break;
        }
        return { mode: 'after', el: row, nameRoot: row };
      }
    }
    return null;
  }

  // 个人主页 + 悬浮资料卡：名字下面放一个小入口，切换「这个账号的帖子看原文」
  function profileEntry() {
    collectDomLocations();
    const old = document.querySelector('[data-xbt="author"]');
    if (!S.readOn) {
      if (old) old.remove();
      document.querySelectorAll('[data-xbt="hover-author"]').forEach((n) => n.remove());
      return;
    }
    const urlH = urlProfileHandle();
    const target = findProfileAnchor(urlH);
    if (!target) {
      if (old) old.remove();
    } else {
      const detected = extractScreenName(target.nameRoot);
      const a = (urlH && (!detected || target.nameRoot.textContent.replace(BIDI_RE, '').toLowerCase().includes('@' + urlH.toLowerCase())) ? urlH : (detected || urlH)).toLowerCase();
      if (!a) {
        if (old) old.remove();
      } else {
        const expectedSib = target.mode === 'after' ? target.el.nextElementSibling : target.el.previousElementSibling;
        let c = expectedSib && expectedSib.dataset && expectedSib.dataset.xbt === 'author' ? expectedSib : null;
        if (!c) {
          if (old) old.remove();
          c = chip('', '', () => toggleKeepAuthor(c.dataset.h));
          c.dataset.xbt = 'author';
          c.classList.add('xbt-author');
          if (target.mode === 'after') target.el.after(c);
          else target.el.before(c);
        }
        syncAuthorChip(c, a);
      }
    }

    // 悬浮资料卡里也同步给一个快捷入口，不用进主页也能一键加/移出名单
    document.querySelectorAll('[data-testid="HoverCard"]').forEach((card) => {
      const sn = extractScreenName(card);
      const oldHc = card.querySelector('[data-xbt="hover-author"]');
      if (!sn) { if (oldHc) oldHc.remove(); return; }
      const a = sn.toLowerCase();
      let c = oldHc;
      if (!c) {
        c = chip('', '', () => toggleKeepAuthor(c.dataset.h));
        c.dataset.xbt = 'hover-author';
        c.classList.add('xbt-author');
        const desc = card.querySelector('[data-testid="UserDescription"]');
        if (desc) desc.before(c);
        else card.append(c);
      }
      syncAuthorChip(c, a);
    });
  }
  function unrender(el) {
    el.__xbtJob = null;
    el.__xbtShowOrig = false; // 以后移出名单时直接回到译文
    el.classList.remove('xbt-hide', 'xbt-pending');
    const sib = el.nextElementSibling;
    if (sib && sib.dataset && sib.dataset.xbt === 'tr') sib.remove();
    if (el.__xbtOut) { el.__xbtOut.remove(); el.__xbtOut = null; }
  }

  // ---------------- 渲染 ----------------
  // X（React Native Web）的文字原子类默认写死 color: rgba(0,0,0,1)，真正的主题字色挂在原节点的行内 style.color 上；
  // 译文节点同步原节点字色，并在系统/页面切换夜间模式时实时刷新，兜底防黑字。
  function parseRgb(str) {
    if (!str) return null;
    const m = str.match(/\d+(\.\d+)?/g);
    if (!m || m.length < 3) return null;
    return { r: +m[0], g: +m[1], b: +m[2], a: m.length >= 4 ? +m[3] : 1 };
  }
  const lumOf = ({ r, g, b }) => (r * 299 + g * 587 + b * 114) / 1000;

  function detectDarkPage() {
    for (const n of [document.body, document.documentElement]) {
      if (!n) continue;
      const bg = parseRgb(getComputedStyle(n).backgroundColor);
      if (bg && bg.a > 0.2) return lumOf(bg) < 128;
    }
    const cs = document.documentElement && getComputedStyle(document.documentElement).colorScheme;
    if (cs === 'dark') return true;
    if (cs === 'light') return false;
    return matchMedia('(prefers-color-scheme: dark)').matches;
  }

  let darkPage = false;

  function isDarkAt(el) {
    for (let n = el && el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      const bg = parseRgb(getComputedStyle(n).backgroundColor);
      if (bg && bg.a > 0.4) return lumOf(bg) < 128;
    }
    return darkPage;
  }

  function rawColor(el) {
    if (el.style && el.style.color) return el.style.color;
    const leaf = el.querySelector('[data-text="true"]:not(a *), span:not(a *):not([data-xbt] *)');
    if (leaf && leaf.style && leaf.style.color) return leaf.style.color;
    const cs = getComputedStyle(el).color;
    const rgb = parseRgb(cs);
    if (rgb && (rgb.r || rgb.g || rgb.b)) return cs;
    if (leaf) return getComputedStyle(leaf).color;
    return cs;
  }

  function resolveColor(c, elForBg) {
    const rgb = parseRgb(c);
    const lum = rgb ? lumOf(rgb) : -1;
    if (darkPage) {
      if (lum < 50) return isDarkAt(elForBg) ? 'rgb(231, 233, 234)' : c;
      return c;
    }
    if (lum < 0) return 'rgb(15, 20, 25)';
    if (lum > 215 && !isDarkAt(elForBg)) return 'rgb(15, 20, 25)';
    return c;
  }

  function syncColor(el, out) {
    if (!out) return;
    const base = el && el.isConnected ? rawColor(el) : out.style.color;
    out.style.color = resolveColor(base, out);
    if (el && el.style) {
      for (const p of ['fontSize', 'lineHeight', 'fontWeight', 'letterSpacing']) {
        if (el.style[p]) out.style[p] = el.style[p];
      }
    }
    out.querySelectorAll('a[data-xbt="link"]').forEach((c) => {
      const a = c.__xbtOrigLink;
      const lc = a && a.isConnected ? (a.style.color || getComputedStyle(a).color) : c.style.color;
      if (lc) c.style.color = resolveColor(lc, c);
    });
  }

  let themeTimer1 = 0;
  let themeTimer2 = 0;
  function refreshTheme() {
    darkPage = detectDarkPage();
    if (document.documentElement && document.documentElement.classList.contains('xbt-dark') !== darkPage) {
      document.documentElement.classList.toggle('xbt-dark', darkPage);
    }
    document.querySelectorAll('[data-xbt="tr"]').forEach((out) => syncColor(out.__xbtFor, out));
  }
  function scheduleThemeRefresh() {
    refreshTheme();
    clearTimeout(themeTimer1);
    clearTimeout(themeTimer2);
    themeTimer1 = setTimeout(refreshTheme, 100);
    themeTimer2 = setTimeout(refreshTheme, 350);
  }

  function cloneLink(a) {
    const c = a.cloneNode(true);
    c.dataset.xbt = 'link';
    c.__xbtOrigLink = a;
    c.addEventListener('click', (e) => {
      if (!a.isConnected) return; // 原链接已被 X 重渲染掉，走浏览器默认跳转
      e.preventDefault();
      e.stopPropagation();
      a.click(); // 让 X 自己的路由处理，保持站内跳转
    });
    return c;
  }

  function outFor(el) {
    let out = el.__xbtOut;
    if (out && out.isConnected) return out;
    const sib = el.nextElementSibling;
    if (sib && sib.dataset && sib.dataset.xbt === 'tr') out = sib; // X 换了元素，复用旧的译文节点
    else {
      out = document.createElement(el.tagName);
      out.dataset.xbt = 'tr';
      el.after(out);
    }
    out.__xbtFor = el;
    el.__xbtOut = out;
    return out;
  }

  function chip(label, title, onClick) {
    const b = document.createElement('span');
    b.dataset.xbt = 'chip';
    b.className = 'xbt-chip';
    b.textContent = label;
    b.title = title;
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(); }, true);
    return b;
  }

  function render(el) {
    const job = el.__xbtJob;
    if (!job || !el.isConnected) return;
    const out = outFor(el);
    out.className = el.className;
    out.classList.remove('xbt-hide', 'xbt-pending'); // 流式译文会多次 render，此时原文已带隐藏类，不能抄过来
    out.setAttribute('dir', 'auto');
    out.setAttribute('lang', job.to === 'en' ? 'en' : 'zh-CN');
    out.classList.add('xbt-out');
    out.textContent = '';
    if (el.__xbtShowOrig) {
      el.classList.remove('xbt-hide');
      out.classList.add('xbt-only-chip');
      out.append(chip('⇄ 译文', '切回译文', () => { el.__xbtShowOrig = false; render(el); }));
      return;
    }
    out.classList.remove('xbt-only-chip');
    const used = new Set();
    for (const part of job.tr.split(/(\[\[L\d+\]\])/)) {
      const m = part.match(/^\[\[L(\d+)\]\]$/);
      if (m) {
        const i = +m[1];
        const useLink = job.links[i] && (!job.ents || job.links.length === job.ents.length);
        if (useLink && !used.has(i)) { used.add(i); out.append(cloneLink(job.links[i])); }
        else if (job.ents && job.ents[i]) out.append(document.createTextNode(job.ents[i]));
      } else if (part) out.append(document.createTextNode(part));
    }
    if (!job.ents || job.links.length === job.ents.length) job.links.forEach((a, i) => { if (!used.has(i)) out.append(' ', cloneLink(a)); });
    if (job.moreBtn && job.moreBtn.isConnected) {
      const mb = job.moreBtn.cloneNode(true);
      mb.dataset.xbt = 'more';
      mb.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); job.moreBtn.click(); });
      out.append(' ', mb);
    }
    out.append(chip('⇄', '看原文', () => { el.__xbtShowOrig = true; render(el); }));
    syncColor(el, out);
    el.classList.add('xbt-hide');
  }

  // ---------------- 翻译队列（长连接流式） ----------------
  const cache = new Map(); // key → {text, abusive}
  const waiting = new Map(); // key → {to, text, els:Set, sent}
  const reqs = new Map(); // req → [[key, w], ...]
  let inflight = 0;
  let flushTimer = 0;
  let reqSeq = 0;
  let warnedEngine = false;
  let warnedGoogle = false;
  const MAX_INFLIGHT = 10;
  const MAX_PREFETCH_INFLIGHT = 4;
  const MAX_ITEMS = 1;
  const MAX_CHARS = 2500;

  function cacheSet(k, v) {
    cache.set(k, v);
    if (cache.size > 4000) cache.delete(cache.keys().next().value);
  }

  let port = null;
  function getPort() {
    if (port) return port;
    port = chrome.runtime.connect({ name: 'xbt' });
    port.onMessage.addListener(onPortMsg);
    port.onDisconnect.addListener(() => {
      port = null;
      // 后台被回收：把没回来的重新排队
      for (const batch of reqs.values()) for (const [, w] of batch) w.sent = false;
      reqs.clear();
      inflight = 0;
      scheduleFlush();
    });
    return port;
  }

  const blockedKeys = new Set();
  function block(el, key) {
    const art = el.closest('article');
    if (!art) return;
    art.classList.add('xbt-blocked');
    if (!blockedKeys.has(key)) {
      blockedKeys.add(key);
      chrome.storage.local.get({ blockedCount: 0 }, (v) => chrome.storage.local.set({ blockedCount: v.blockedCount + 1 }));
    }
  }

  let diagTimer = 0;
  const diag = { queued: 0, rendered: 0, lastErr: '' };
  function saveDiag(err) {
    if (err) diag.lastErr = String(err).slice(0, 120);
    if (diagTimer) return;
    diagTimer = setTimeout(() => {
      diagTimer = 0;
      try {
        chrome.storage.local.set({
          xbtDiag: {
            ts: Date.now(),
            host: location.host,
            readOn: S.readOn,
            articles: document.querySelectorAll('article').length,
            tweets: document.querySelectorAll(SEL).length,
            rendered: document.querySelectorAll('[data-xbt="tr"]').length,
            locs: document.querySelectorAll('[data-xbt="loc"]').length,
            queued: diag.queued,
            inflight,
            err: diag.lastErr,
          },
        });
      } catch {}
    }, 600);
  }

  function apply(el, key, r) {
    el.classList.remove('xbt-pending');
    if (!el.__xbtJob || el.__xbtJob.key !== key) return;
    el.__xbtJob.tr = r.text;
    el.__xbtJob.ents = r.ents;
    render(el);
    diag.rendered++;
    saveDiag();
    if (r.abusive) block(el, key);
  }

  function onPortMsg(m) {
    const batch = reqs.get(m.req);
    if (!batch) return;
    if (m.type === 'partial') {
      const pair = batch[m.id];
      if (!pair || pair.got) return;
      const [k, w] = pair;
      const text = m.text.replace(/\[\[?L?\d*\]?$/, ''); // 去掉写了一半的链接占位符
      w.els.forEach((el) => apply(el, k, { text, abusive: !!m.abusive, ents: w.ents }));
      return;
    }
    if (m.type === 'item') {
      const pair = batch[m.id];
      if (!pair || pair.got) return;
      pair.got = true;
      const [k, w] = pair;
      const r = { text: m.text, abusive: !!m.abusive, ents: w.ents };
      cacheSet(k, r);
      waiting.delete(k);
      w.els.forEach((el) => apply(el, k, r));
    } else if (m.type === 'done') {
      reqs.delete(m.req);
      inflight--;
      for (const pair of batch) {
        if (!pair.got) {
          waiting.delete(pair[0]);
          pair[1].els.forEach((el) => {
            el.classList.remove('xbt-pending');
            el.__xbtSrc = null; // 未拿到译文时不锁死原文，允许后续重扫重试
          });
        }
      }
      if (m.gError && !warnedGoogle) {
        warnedGoogle = true;
        saveDiag((m.error ? m.error + '；' : '') + 'Google: ' + m.gError);
        toast(`翻译失败：${m.error ? m.error + '；' : ''}Google 兜底也未连通（${m.gError}）`, 'err', 9000);
      } else if (m.error && !warnedEngine) {
        warnedEngine = true;
        saveDiag(m.error);
        toast(`翻译模型暂时不可用，先用 Google 翻译顶上（${m.error}）`, 'err', 6000);
      }
      scheduleFlush();
    }
  }

  function scheduleFlush() {
    if (!flushTimer) flushTimer = setTimeout(flush, 30);
  }

  function flush() {
    flushTimer = 0;
    while (inflight < MAX_INFLIGHT) {
      const batch = [];
      let chars = 0;
      const order = [...waiting].filter(([, w]) => !w.sent);
      order.sort((a, b) => (b[1].prio ? 1 : 0) - (a[1].prio ? 1 : 0));
      for (const [k, w] of order) {
        if (!w.prio && inflight >= MAX_PREFETCH_INFLIGHT) break; // 永远给眼前可见帖子留出快速通道
        if (batch.length && (batch.length >= MAX_ITEMS || chars + w.text.length > MAX_CHARS)) break;
        w.sent = true;
        batch.push([k, w]);
        chars += w.text.length;
      }
      if (!batch.length) return;
      const req = ++reqSeq;
      reqs.set(req, batch);
      inflight++;
      try {
        diag.queued += batch.length;
        saveDiag();
        getPort().postMessage({ type: 'batch', req, items: batch.map(([, w], i) => ({ id: i, to: w.to, text: w.text })) });
      } catch (err) {
        port = null;
        reqs.delete(req);
        inflight--;
        batch.forEach(([, w]) => { w.sent = false; });
        saveDiag('port: ' + err);
        if (!chrome.runtime?.id || /context invalidated/i.test(String(err))) {
          toast('插件刚刚更新过，请按 Cmd+R 刷新一下当前 X 页面即可恢复自动翻译', 'err', 8000);
          return;
        }
        return scheduleFlush();
      }
    }
  }

  // 缓存键用「骨架」：去掉链接占位符、@、#、网址和空白。页面上的文字和接口里的原文骨架一致，就能共用一份译文。
  const skeleton = (t) => t
    .replace(/\[\[L\d+\]\]/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[@#$][\p{L}\p{N}_]+/gu, '')
    .replace(/[\s\u200b\ufe0f]+/g, '');
  const keyOf = (to, text) => to + '\u0001' + skeleton(text);

  // 接口预取与归属地结果（通过 window.postMessage 跨世界通信）
  function handlePrePayload(payload) {
    if (!payload) return;
    const list = Array.isArray(payload) ? payload : payload.items || [];
    const users = (!Array.isArray(payload) && payload.users) || {};
    const countries = (!Array.isArray(payload) && payload.countries) || {};
    const changed = new Set();
    for (const [h, loc] of Object.entries(users)) {
      if (setBioLoc(h, loc)) changed.add(h.toLowerCase());
    }
    for (const [h, c] of Object.entries(countries)) {
      if (setOfficialCountry(h, c, true)) changed.add(h.toLowerCase());
    }
    for (const it of list) {
      if (it.author && it.loc && setBioLoc(it.author, it.loc)) changed.add(it.author.toLowerCase());
      if (it.author && it.country && setOfficialCountry(it.author, it.country, true)) changed.add(it.author.toLowerCase());
    }
    if (changed.size) refreshUserBadges(changed);
    if (!S.readOn) return;
    for (const it of list) {
      if (!it.text || it.text.length < 2) continue;
      if (it.author && S.keepAuthors.has(it.author.toLowerCase())) continue;
      const to = directionFor((it.lang || '').toLowerCase(), it.text);
      if (!to) continue;
      const key = keyOf(to, it.text);
      if (cache.has(key) || waiting.has(key)) continue;
      waiting.set(key, { to, text: it.text, els: new Set(), ents: it.ents, prio: false });
    }
    scheduleFlush();
  }

  window.addEventListener('message', (e) => {
    if (!e.data || (e.source !== window && e.origin !== location.origin)) return;
    if (e.data.__xbt === 'pre') {
      handlePrePayload(e.data.payload);
    } else if (e.data.__xbt === 'loc-res' && e.data.handle) {
      const h = String(e.data.handle).toLowerCase();
      const resolved = e.data.country || inferFromSource(e.data.source || '');
      if (setOfficialCountry(h, resolved, true, Boolean(e.data.checked))) refreshUserBadges(new Set([h]));
    }
  });

  function process(el) {
    if (!S.readOn || !el.isConnected) return;
    const { text, links, moreBtn } = extract(el);
    if (text.length < 2) return;
    if (el.__xbtSrc === text) return;
    el.__xbtSrc = text;
    if (S.keepAuthors.size && S.keepAuthors.has(authorOf(el))) return unrender(el);
    const to = direction(el, text);
    if (!to) return unrender(el);
    const key = keyOf(to, text);
    el.__xbtJob = { key, to, links, moreBtn, tr: null };
    const hit = cache.get(key);
    if (hit) { apply(el, key, hit); return; }
    let w = waiting.get(key);
    if (!w) { w = { to, text, els: new Set() }; waiting.set(key, w); }
    w.prio = true;
    w.els.add(el);
    el.classList.add('xbt-pending');
    scheduleFlush();
  }

  // ---------------- 找要翻的东西 & 找作者栏挂国家徽章 ----------------
  // 同时兼容旧版 [data-testid="tweetText"] 与新版 x-web（无 data-testid）的 article div[lang][dir="auto"]
  const SEL = [
    '[data-testid="tweetText"]',
    'article div[lang][dir="auto"]',
    '[data-testid="twitter-article-title"]',
    '[data-testid="twitterArticleRichTextView"] [data-block="true"]',
  ].join(',');
  const USER_SEL = '[data-testid="User-Name"], [data-testid="primaryColumn"] [data-testid="UserName"], [id$="-author"]';

  let locCacheLoaded = false;
  const seenUsers = new WeakSet();
  const locIo = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      renderUserNode(en.target);
      requestCountryIfNeeded(en.target);
    }
  }, { rootMargin: '800px 0px' });

  const seen = new WeakSet();
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const t = en.target;
      t.__xbtVisible = true;
      process(t);
    }
  }, { rootMargin: '3000px 0px' });

  function register(el) {
    if (seen.has(el)) return;
    if (el.closest('[data-xbt]')) return;
    if (el.closest('[contenteditable="true"]')) return; // 自己的输入框不碰
    if (el.closest('[data-testid="User-Name"], [data-testid="UserName"], [id$="-author"]')) return;
    if (!el.dataset.testid && el.querySelector('[data-testid="tweetText"], div[lang][dir="auto"]')) return;
    seen.add(el);
    io.observe(el);
    const rect = el.getBoundingClientRect();
    if (rect.bottom >= -3000 && rect.top <= (window.innerHeight || 1000) + 3000) {
      el.__xbtVisible = true;
      process(el);
    }
  }

  function articleCardLeaves() {
    // 时间线/通知里的 Article 卡片：标题和摘要没有专门标识，从封面图往上找文字叶子
    document.querySelectorAll('[data-testid="article-cover-image"]').forEach((cover) => {
      let c = cover;
      for (let i = 0; i < 6 && c.parentElement; i++) {
        c = c.parentElement;
        if (c.tagName === 'ARTICLE') break;
        const leaves = [...c.querySelectorAll('div[dir="auto"]')].filter((d) =>
          !d.querySelector('div') && !d.dataset.testid && !d.closest('[data-xbt]') &&
          !d.closest('[data-testid="User-Name"]') && d.textContent.trim().length >= 4);
        if (leaves.length) { leaves.forEach(register); break; }
      }
    });
  }

  function scan() {
    try { document.querySelectorAll(SEL).forEach(register); } catch (e) { saveDiag('sel:' + e); }
    try {
      findAuthorNodes().forEach((un) => {
        renderUserNode(un);
        if (locCacheLoaded && !seenUsers.has(un)) {
          seenUsers.add(un);
          locIo.observe(un);
        }
      });
    } catch (e) { saveDiag('loc:' + e); }
    try { articleCardLeaves(); } catch (e) { saveDiag('art:' + e); }
    try { keepChips(); } catch (e) { saveDiag('keep:' + e); }
    try { profileEntry(); } catch (e) { saveDiag('prof:' + e); }
    // 清掉宿主已经消失的译文节点
    try { document.querySelectorAll('[data-xbt="tr"]').forEach((o) => { if (!o.__xbtFor || !o.__xbtFor.isConnected) o.remove(); }); } catch {}
    saveDiag();
  }

  const dirty = new Set();
  let scanTimer = 0;
  const mo = new MutationObserver((muts) => {
    for (const m of muts) {
      const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (!t || t.closest('[data-xbt]')) continue;
      const host = t.closest(SEL);
      if (host && host.__xbtVisible) dirty.add(host); // 正文变了（比如长帖展开）→ 重翻
    }
    if (!scanTimer) scanTimer = setTimeout(() => {
      scanTimer = 0;
      scan();
      dirty.forEach((el) => process(el));
      dirty.clear();
    }, 30);
  });

  // ---------------- 发送前把中文翻成英文 ----------------
  const SEND_SEL = '[data-testid="tweetButton"],[data-testid="tweetButtonInline"]';
  const EDITOR_SEL = '[data-testid^="tweetTextarea_"][contenteditable="true"]';
  let bypass = false;
  const busy = new WeakSet();

  const editorsIn = (c) => [...c.querySelectorAll(EDITOR_SEL)].filter((e) => /^tweetTextarea_\d+$/.test(e.dataset.testid));
  const editorText = (ed) => {
    const blocks = ed.querySelectorAll('[data-block="true"]');
    return blocks.length ? [...blocks].map((b) => b.textContent).join('\n') : ed.textContent;
  };
  const norm = (t) => t.replace(/\s+/g, ' ').trim();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (fn()) return true; await sleep(80); }
    return fn();
  }

  // 从某个节点往上，找同时含输入框和发送按钮的那一层
  function composerOf(node) {
    for (let c = node; c && c !== document.documentElement; c = c.parentElement) {
      if (editorsIn(c).length && c.querySelector(SEND_SEL)) return c;
    }
    return null;
  }

  function replyTarget(comp) {
    const ed = editorsIn(comp)[0];
    const dialog = comp.closest('[role="dialog"]');
    const scope = dialog || document.querySelector('[data-testid="primaryColumn"]') || document.querySelector('main') || document;
    const arts = [...scope.querySelectorAll('article[data-testid="tweet"], article')];
    let best = null;
    for (const a of arts) if (a.compareDocumentPosition(ed) & Node.DOCUMENT_POSITION_FOLLOWING) best = a;
    if (!best && dialog) best = arts[0];
    return best && best.querySelector('[data-testid="tweetText"], div[lang][dir="auto"]:not([data-xbt])');
  }
  function replyContext(comp) {
    const tt = replyTarget(comp);
    return tt ? extract(tt).text.replace(/\[\[L\d+\]\]/g, '').slice(0, 3000) : '';
  }
  // 被回复的那条是中文吗（不受阅读语种勾选影响，始终按帖子真实源语言判断）
  function replyingToChinese(comp) {
    const tt = replyTarget(comp);
    if (!tt) return false;
    return classifySourceLang(elemLang(tt), extract(tt).text) === 'zh';
  }

  function setEditorText(ed, text) {
    return new Promise((resolve, reject) => {
      const rid = Math.random().toString(36).slice(2);
      ed.setAttribute('data-xbt-ed', rid);
      const timer = setTimeout(() => { window.removeEventListener('message', on); reject(new Error('编辑器没响应')); }, 2000);
      function on(e) {
        if (e.source !== window || !e.data || e.data.__xbt !== 'set-done' || e.data.rid !== rid) return;
        clearTimeout(timer);
        window.removeEventListener('message', on);
        e.data.ok ? resolve() : reject(new Error(e.data.err || '写入失败'));
      }
      window.addEventListener('message', on);
      window.postMessage({ __xbt: 'set', rid, text }, '*');
    });
  }

  const btnReady = (b) => b && b.isConnected && !b.disabled && b.getAttribute('aria-disabled') !== 'true';

  async function translateAndSend(comp, eds) {
    busy.add(comp);
    const t = toast('正在翻成英文…', 'busy', 0);
    try {
      const context = replyContext(comp);
      const results = [];
      for (const ed of eds) {
        const r = await chrome.runtime.sendMessage({ type: 'reply', text: editorText(ed).trim(), context });
        if (!r || !r.text) throw new Error((r && r.error) || '翻译失败');
        results.push({ ed, ...r });
      }
      for (const r of results) await setEditorText(r.ed, r.text);
      const ok = await waitFor(() => results.every((r) => norm(editorText(r.ed)) === norm(r.text)), 3000);
      if (!ok) throw new Error('英文没能写进输入框');
      const anchor = results[0].ed;
      let btn = null;
      const ready = await waitFor(() => { btn = (composerOf(anchor) || comp).querySelector(SEND_SEL); return btnReady(btn); }, 2500);
      if (!ready) throw new Error('发送按钮不可用（可能超出字数），英文已填好，请检查后手动发送');
      bypass = true;
      try { btn.click(); } finally { bypass = false; }
      const viaGoogle = results.some((r) => r.engine === 'google');
      const failed = (results.find((r) => r.failed) || {}).failed || '翻译模型';
      t.remove();
      toast((viaGoogle ? `已发出（${failed}不可用，这次用的 Google 翻译）：\n` : '已翻成英文发出：\n') + results.map((r) => r.text).join('\n—\n'), viaGoogle ? 'err' : 'ok', 7000);
    } catch (err) {
      t.remove();
      toast('没有发出：' + (err.message || err), 'err', 9000);
    } finally {
      busy.delete(comp);
    }
  }

  // 回复框的发送按钮写着 Reply/回复；发帖、引用、串推是 Post/Post all
  const isReplyBtn = (b) => /^(reply|回复|回覆)$/i.test(b.textContent.trim());

  // 发帖框里的「保持原文」开关：开着就按原文发，不翻译。回复框不放，照常翻。
  const KEEP_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path class="b" d="M5 4.5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7.5L7 21v-3.5H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><text x="12" y="14.6" text-anchor="middle" font-size="9.5" font-weight="700" fill="currentColor" font-family="PingFang SC,Microsoft YaHei,sans-serif">文</text></svg>';
  function keepChips() {
    document.querySelectorAll(SEND_SEL).forEach((btn) => {
      const comp = composerOf(btn);
      const old = comp && comp.querySelector('[data-xbt="keep"]');
      const show = comp && S.replyOn && !isReplyBtn(btn) && editorsIn(comp).some((ed) => needsReplyTr(editorText(ed)));
      if (!show) { if (old) old.remove(); return; }
      let c = old;
      if (!c) {
        c = document.createElement('div');
        c.dataset.xbt = 'keep';
        c.className = 'xbt-keep';
        c.setAttribute('role', 'button');
        c.tabIndex = 0;
        c.innerHTML = KEEP_SVG;
        c.addEventListener('mousedown', (e) => e.preventDefault()); // 不抢输入框焦点
        const flip = (e) => { e.preventDefault(); e.stopPropagation(); chrome.storage.local.set({ keepOrig: !S.keepOrig }); };
        c.addEventListener('click', flip, true);
        c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') flip(e); });
        const list = comp.querySelector('[data-testid="toolBar"] [data-testid="ScrollSnap-List"]');
        if (list) list.append(c); else btn.before(c);
      }
      if (c.classList.contains('xbt-on') !== S.keepOrig || !c.title) {
        c.classList.toggle('xbt-on', S.keepOrig);
        c.title = S.keepOrig ? '保持原文：开着，这条按中文原样发出（点一下关掉）' : '保持原文：点一下，这条按中文原样发出，不翻译';
        c.setAttribute('aria-pressed', String(S.keepOrig));
      }
    });
  }


  function intercept(e, from) {
    if (bypass || !S.replyOn) return;
    const comp = composerOf(from);
    if (!comp) return;
    const sendBtn = comp.querySelector(SEND_SEL);
    const isReply = sendBtn && isReplyBtn(sendBtn);
    if (S.keepOrig && sendBtn && !isReply) return;
    if (isReply && S.replyLang === 'follow' && replyingToChinese(comp)) { toast('对方写的是中文，按中文原样回复', 'ok', 2500); return; } // 对方写中文，就用中文回
    const eds = editorsIn(comp).filter((ed) => needsReplyTr(editorText(ed)));
    if (!eds.length) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!busy.has(comp)) translateAndSend(comp, eds);
  }

  window.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest && e.target.closest(SEND_SEL);
    if (btn) intercept(e, btn);
  }, true);

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || e.isComposing) return;
    const ed = e.target && e.target.closest && e.target.closest(EDITOR_SEL);
    if (ed) intercept(e, ed);
  }, true);

  // ---------------- 提示条 ----------------
  let toastBox = null;
  function toast(text, kind, ms) {
    if (!toastBox || !toastBox.isConnected) {
      toastBox = document.createElement('div');
      toastBox.className = 'xbt-toasts';
      toastBox.dataset.xbt = 'toasts';
      document.body.append(toastBox);
    }
    const n = document.createElement('div');
    n.className = 'xbt-toast xbt-' + kind;
    n.textContent = text;
    n.addEventListener('click', () => n.remove());
    toastBox.append(n);
    if (ms) setTimeout(() => n.remove(), ms);
    return n;
  }

  // ---------------- 开关 ----------------
  function applyReadMode() {
    document.documentElement.classList.toggle('xbt-off', !S.readOn);
    document.documentElement.classList.toggle('xbt-noblock', !S.blockOn);
    if (S.readOn) {
      scan();
      document.querySelectorAll(SEL).forEach((el) => {
        if (el.__xbtVisible || el.__xbtOut || el.__xbtJob) {
          el.__xbtSrc = null;
          process(el);
        }
      });
    }
  }

  refreshTheme();
  const themeMo = new MutationObserver((muts) => {
    if (muts.every((m) => m.attributeName === 'class' && m.target === document.documentElement) && detectDarkPage() === darkPage) return;
    scheduleThemeRefresh();
  });
  if (document.documentElement) themeMo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
  if (document.body) themeMo.observe(document.body, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
  const darkMq = matchMedia('(prefers-color-scheme: dark)');
  if (darkMq.addEventListener) darkMq.addEventListener('change', scheduleThemeRefresh);

  chrome.storage.local.remove('locCache'); // 清理旧版可能写入空字符串的脏缓存
  chrome.storage.local.get({ readOn: true, replyOn: true, blockOn: true, keepOrig: false, replyLang: 'follow', keepAuthors: [], enabledLangs: DEFAULT_LANGS, locCacheV2: {} }, (v) => {
    const now = Date.now();
    const rawCache = v.locCacheV2 && typeof v.locCacheV2 === 'object' ? v.locCacheV2 : {};
    for (const [h, item] of Object.entries(rawCache)) {
      if (!item || typeof item !== 'object') continue;
      const ttl = item.c ? LOC_TTL_OK : LOC_TTL_EMPTY;
      if (typeof item.c === 'string' && now - (item.t || 0) < ttl) {
        countryMap.set(h, item.c);
        countryTime.set(h, item.t || now);
      }
    }
    window.addEventListener('popstate', () => setTimeout(profileEntry, 60));
    locCacheLoaded = true;
    const rawAuthors = Array.isArray(v.keepAuthors) ? v.keepAuthors : [];
    const rawLangs = Array.isArray(v.enabledLangs) ? v.enabledLangs : DEFAULT_LANGS;
    Object.assign(S, v, {
      keepAuthors: new Set(rawAuthors.map((a) => String(a).toLowerCase())),
      enabledLangs: new Set(rawLangs.map((x) => String(x).toLowerCase())),
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    try { refreshTheme(); } catch (e) { saveDiag('theme:' + e); }
    try { applyReadMode(); } catch (e) { saveDiag('mode:' + e); }
    scan();
    if (!S.readOn) {
      toast('反转X 当前是「关闭」状态（按 Option+T 或点右上角插件图标可开启）', 'err', 5000);
    }
    // 等首屏可见帖子先排进高优队列，再放行后台接口预取，避免预取占满并发槽位
    setTimeout(() => {
      document.dispatchEvent(new CustomEvent('xbt:ready'));
      window.postMessage({ __xbt: 'ready' }, '*');
    }, 150);
  });
  chrome.storage.onChanged.addListener((ch) => {
    for (const k of ['readOn', 'replyOn', 'blockOn', 'keepOrig', 'replyLang']) if (ch[k]) S[k] = ch[k].newValue;
    if (ch.keepAuthors) S.keepAuthors = new Set((ch.keepAuthors.newValue || []).map((a) => a.toLowerCase()));
    if (ch.enabledLangs) {
      const next = Array.isArray(ch.enabledLangs.newValue) ? ch.enabledLangs.newValue : DEFAULT_LANGS;
      S.enabledLangs = new Set(next.map((x) => String(x).toLowerCase()));
    }
    if (ch.readOn || ch.blockOn || ch.keepAuthors || ch.enabledLangs) applyReadMode();
    if (ch.keepOrig || ch.replyOn) keepChips();
    if (ch.keepAuthors || ch.readOn) profileEntry();
  });

  // Alt+T：一键切换阅读翻译
  window.addEventListener('keydown', (e) => {
    if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyT') {
      e.preventDefault();
      chrome.storage.local.set({ readOn: !S.readOn });
      toast(S.readOn ? '阅读翻译：关' : '阅读翻译：开', 'ok', 1500);
    }
  }, true);
})();
