// ==UserScript==
// @name         母语刷 X（iPhone 专享版）
// @namespace    https://github.com/alchaincyf/flip-for-x
// @version      1.0.0
// @description  X(Twitter) 全语种自动翻成简体中文、中文帖翻成英文 + 昵称后显示国家归属地 + 不翻译名单 + 一键中译英回复（支持自定义 DeepSeek Key + 免费 Google 翻译零配置兜底）
// @author       Flip for X Custom
// @match        https://x.com/*
// @match        https://*.x.com/*
// @match        https://twitter.com/*
// @match        https://*.twitter.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM.getValue
// @grant        GM.setValue
// @connect      api.deepseek.com
// @connect      translate.googleapis.com
// @connect      api.x.com
// @connect      *
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';
  if (!/(^|\.)(x|twitter)\.com$/i.test(location.hostname || '')) return;
  if (window.__xbtMobileLoaded) return;
  window.__xbtMobileLoaded = true;

  const BUILTIN_DEEPSEEK_KEY = '';
  const STORE_KEY = '__xbt_iphone_cfg_v1';
  const LOC_KEY = '__xbt_iphone_loc_v1';
  const LANG_OPTIONS = [
    { code: 'zh', label: '中文→英' },
    { code: 'en', label: '英语' },
    { code: 'ja', label: '日语' },
    { code: 'ko', label: '韩语' },
    { code: 'de', label: '德语' },
    { code: 'fr', label: '法语' },
    { code: 'es', label: '西语' },
    { code: 'pt', label: '葡语' },
    { code: 'tr', label: '土语' },
    { code: 'ru', label: '俄语' },
    { code: 'ar', label: '阿语' },
    { code: 'other', label: '其他外语' },
  ];
  const DEFAULT_LANGS = LANG_OPTIONS.map((o) => o.code);
  const FOREIGN_LANGS = DEFAULT_LANGS.filter((c) => c !== 'zh');
  const KNOWN_FOREIGN = new Set(['en', 'ja', 'ko', 'de', 'fr', 'es', 'pt', 'tr', 'ru', 'ar']);

  const S = {
    readOn: true,
    replyOn: true,
    blockOn: true,
    deepseekKey: BUILTIN_DEEPSEEK_KEY,
    deepseekModel: 'deepseek-flash',
    keepAuthors: new Set(),
    enabledLangs: new Set(DEFAULT_LANGS),
  };

  // ---------------- 样式注入（适配 iPhone 夜间模式 + 刘海/底部安全区） ----------------
  const CSS = `
    .xbt-hide { display: none !important; }
    .xbt-blocked { display: none !important; }
    /* 隐藏 X 手机网页版诱导跳原生 App 的「Get the app / 在应用中打开」按钮和横幅 */
    a[href^="twitter://"], a[href^="x://"],
    a[href*="apps.apple.com"], a[href*="itunes.apple.com"],
    a[href*="x.app.link"], a[href*="twitter.app.link"],
    [data-testid="sheetDialog"] a[href*="apple.com"] { display: none !important; }
    html.xbt-noblock .xbt-blocked, html.xbt-off .xbt-blocked { display: revert !important; }
    .xbt-pending { opacity: .45; transition: opacity .2s; }
    .xbt-out { white-space: pre-wrap; word-break: break-word; }
    html.xbt-dark .xbt-out[data-xbt="tr"],
    html[style*="color-scheme: dark"] .xbt-out[data-xbt="tr"],
    html[style*="color-scheme:dark"] .xbt-out[data-xbt="tr"] { color: rgb(231, 233, 234); }
    .xbt-out.xbt-only-chip { display: block; margin-top: 3px; }
    .xbt-out.xbt-only-chip .xbt-chip { margin-left: 0; }
    html.xbt-off [data-xbt="tr"] { display: none !important; }
    html.xbt-off .xbt-hide { display: revert !important; }
    html.xbt-off .xbt-pending { opacity: 1; }

    .xbt-chip {
      display: inline-block; margin-left: 6px; padding: 0 8px; border-radius: 9999px;
      font-size: 12px; line-height: 19px; color: rgb(113, 118, 123);
      border: 1px solid rgba(113, 118, 123, .38); cursor: pointer; user-select: none;
      vertical-align: 1px; white-space: nowrap; -webkit-tap-highlight-color: transparent;
    }
    .xbt-loc {
      display: inline-flex; align-items: center; margin: 0 4px 0 5px; padding: 0 6px;
      height: 18px; border-radius: 9999px;
      font: 500 11px/18px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
      color: rgb(83, 100, 113); background: rgba(83, 100, 113, .12);
      white-space: nowrap; flex-shrink: 0; vertical-align: middle; user-select: none;
    }
    html.xbt-dark .xbt-loc { color: rgb(186, 196, 204); background: rgba(231, 233, 234, .14); }

    .xbt-author {
      display: inline-flex; align-items: center; align-self: flex-start; width: fit-content;
      margin: 6px 0 4px; padding: 3px 11px; font-size: 12.5px; line-height: 20px;
    }
    html.xbt-dark .xbt-author {
      color: rgb(231, 233, 234); background: rgba(231, 233, 234, .09); border-color: rgba(231, 233, 234, .28);
    }
    .xbt-author[data-on="true"] {
      color: rgb(29, 155, 240) !important; background: rgba(29, 155, 240, .13) !important; border-color: rgba(29, 155, 240, .55) !important;
    }

    .xbt-reply-pill {
      display: inline-flex; align-items: center; gap: 4px; margin: 6px 8px 4px 0; padding: 4px 12px;
      border-radius: 9999px; font: 600 12.5px/18px -apple-system, "PingFang SC", sans-serif;
      color: #fff; background: rgb(29, 155, 240); border: 0; cursor: pointer;
      box-shadow: 0 2px 8px rgba(29, 155, 240, .32); -webkit-tap-highlight-color: transparent;
    }

    /* 左下角轻量悬浮球（避开 X 底部导航栏与右下角发帖按钮） */
    .xbt-fab {
      position: fixed; left: 12px; bottom: calc(68px + env(safe-area-inset-bottom, 0px));
      z-index: 2147483645; width: 34px; height: 34px; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      font: 700 14px/1 -apple-system, sans-serif;
      color: #1A1A18; background: rgba(255, 210, 63, .92);
      border: 1.5px solid rgba(26, 26, 24, .18);
      box-shadow: 0 3px 12px rgba(0, 0, 0, .24); cursor: pointer;
      user-select: none; -webkit-tap-highlight-color: transparent; backdrop-filter: blur(6px);
    }
    .xbt-fab.off { background: rgba(130, 130, 130, .75); color: #fff; }

    /* 手机底部设置抽屉 */
    .xbt-mask {
      position: fixed; inset: 0; z-index: 2147483646; background: rgba(0, 0, 0, .48);
      display: flex; align-items: flex-end; justify-content: center;
    }
    .xbt-sheet {
      width: 100%; max-width: 480px; background: #F5F3EE; color: #1A1A18;
      border-radius: 20px 20px 0 0; padding: 16px 16px calc(20px + env(safe-area-inset-bottom, 0px));
      font: 14px/1.45 -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
      box-shadow: 0 -6px 28px rgba(0, 0, 0, .28); max-height: 82vh; overflow-y: auto;
    }
    .xbt-sheet-hd { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
    .xbt-sheet-hd b { font-size: 16px; }
    .xbt-close { border: 0; background: #EAE6DD; color: #1A1A18; border-radius: 999px; padding: 4px 12px; font-weight: 600; cursor: pointer; }
    .xbt-card { background: #fff; border-radius: 14px; padding: 4px 14px; margin-bottom: 10px; }
    .xbt-row { display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid #EEEAE2; gap: 10px; }
    .xbt-row:last-child { border-bottom: 0; }
    .xbt-row small { display: block; font-size: 12px; color: #66625A; }
    .xbt-tags { display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 0 10px; align-items: center; }
    .xbt-tag { background: #F5F3EE; border-radius: 999px; padding: 3px 8px 3px 10px; font-size: 12.5px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px; }
    .xbt-tag button { border: 0; background: none; font-size: 14px; color: #66625A; padding: 0 2px; cursor: pointer; }
    .xbt-inp { border: 1px solid #CFC9BC; border-radius: 999px; padding: 5px 11px; font-size: 13px; width: 145px; background: #fff; color: #1A1A18; outline: 0; }
    .xbt-btn { border: 0; border-radius: 999px; padding: 6px 13px; font-size: 12.5px; font-weight: 600; background: #1A1A18; color: #fff; cursor: pointer; }
    .xbt-btn.yel { background: #FFD23F; color: #1A1A18; }
    .xbt-presets { display: flex; gap: 5px; flex-shrink: 0; }
    .xbt-presets button { border: 1px solid #DCD7CC; background: #F0EDE6; color: #1A1A18; border-radius: 999px; padding: 3px 9px; font-size: 11.5px; font-weight: 600; cursor: pointer; }
    .xbt-langs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px; padding: 4px 0 12px; }
    .xbt-lang-btn { border: 1.5px solid #E4DFD4; background: #F8F6F1; color: #66625A; border-radius: 10px; padding: 7px 2px; font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap; -webkit-tap-highlight-color: transparent; }
    .xbt-lang-btn.on { background: #1A1A18; color: #fff; border-color: #1A1A18; }
    .xbt-lang-btn.on::before { content: "✓ "; color: #FFD23F; font-weight: 800; }

    .xbt-toasts {
      position: fixed; left: 50%; bottom: calc(74px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%); z-index: 2147483647; display: flex; flex-direction: column;
      gap: 8px; align-items: center; width: min(90vw, 400px); pointer-events: none;
    }
    .xbt-toast {
      pointer-events: auto; padding: 9px 14px; border-radius: 12px;
      font: 13px/1.4 -apple-system, "PingFang SC", sans-serif; color: #fff;
      background: rgba(15, 20, 25, .94); box-shadow: 0 6px 20px rgba(0, 0, 0, .3);
      white-space: pre-wrap; word-break: break-word; text-align: center;
    }
    .xbt-toast.xbt-ok { background: rgba(0, 150, 90, .95); }
    .xbt-toast.xbt-err { background: rgba(190, 50, 50, .95); }
    .xbt-toast.xbt-busy { background: rgba(29, 155, 240, .95); }
  `;

  function injectStyle() {
    if (document.querySelector('style[data-xbt="style"]')) return;
    const st = document.createElement('style');
    st.dataset.xbt = 'style';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }
  injectStyle();

  // ---------------- 跨扩展存储（兼容 Stay / Userscripts / Tampermonkey / localStorage） ----------------
  async function readKV(key, fallback) {
    try {
      if (typeof GM !== 'undefined' && typeof GM.getValue === 'function') {
        const v = await GM.getValue(key);
        if (v !== undefined) return typeof v === 'string' ? JSON.parse(v) : v;
      } else if (typeof GM_getValue === 'function') {
        const v = GM_getValue(key);
        if (v !== undefined) return typeof v === 'string' ? JSON.parse(v) : v;
      }
    } catch {}
    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch {}
    return fallback;
  }

  function writeKV(key, val) {
    const str = JSON.stringify(val);
    try { localStorage.setItem(key, str); } catch {}
    try {
      if (typeof GM !== 'undefined' && typeof GM.setValue === 'function') GM.setValue(key, str);
      else if (typeof GM_setValue === 'function') GM_setValue(key, str);
    } catch {}
  }

  function persistSettings() {
    writeKV(STORE_KEY, {
      readOn: S.readOn,
      replyOn: S.replyOn,
      blockOn: S.blockOn,
      deepseekKey: S.deepseekKey || BUILTIN_DEEPSEEK_KEY,
      deepseekModel: S.deepseekModel || 'deepseek-flash',
      keepAuthors: [...S.keepAuthors],
      enabledLangs: DEFAULT_LANGS.filter((c) => S.enabledLangs.has(c)),
    });
  }

  // ---------------- 跨域请求桥接（优先走 iOS 原生 Swift URLSession，其次油猴 GM，最后 fetch） ----------------
  function gmRequest({ method = 'POST', url, headers = {}, data = '', timeout = 15000 }) {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.xbtHttp) {
      return window.webkit.messageHandlers.xbtHttp.postMessage({ method, url, headers, data, timeout }).then((res) => {
        if (res && res.error) throw new Error(res.error);
        const status = (res && res.status) || 0;
        return { ok: status >= 200 && status < 300, status, text: (res && res.text) || '' };
      });
    }
    return new Promise((resolve, reject) => {
      const gmFn = (typeof GM_xmlhttpRequest === 'function' && GM_xmlhttpRequest) ||
        (typeof GM !== 'undefined' && typeof GM.xmlHttpRequest === 'function' && GM.xmlHttpRequest);
      if (gmFn) {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) { settled = true; reject(new Error('timeout')); }
        }, timeout + 500);
        try {
          gmFn({
            method,
            url,
            headers,
            data,
            timeout,
            responseType: 'text',
            onload: (res) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              resolve({ ok: res.status >= 200 && res.status < 300, status: res.status, text: res.responseText || '' });
            },
            onerror: (err) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              reject(new Error((err && err.error) || 'network error'));
            },
            ontimeout: () => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              reject(new Error('timeout'));
            },
          });
          return;
        } catch (e) {
          clearTimeout(timer);
        }
      }
      // 兜底标准 fetch
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), timeout);
      fetch(url, { method, headers, body: method === 'GET' ? undefined : data, signal: ac.signal })
        .then(async (r) => ({ ok: r.ok, status: r.status, text: await r.text() }))
        .then(resolve, reject)
        .finally(() => clearTimeout(timer));
    });
  }

  // ---------------- 翻译提示词与引擎（DeepSeek 极速通道 + Google 双通道兜底） ----------------
  const READ_SYSTEM = `You translate posts on X (Twitter) for one reader: a Chinese speaker who follows global X and wants to read it without a language barrier. Chinese posts are shown in English; non-Chinese posts in ANY language (English, Japanese, Korean, Turkish, Portuguese, Spanish, French, German, Russian, Arabic, etc.) are shown in Simplified Chinese. Never translate a non-Chinese post into English—when the header says "into Simplified Chinese", always write natural Simplified Chinese regardless of the source language.

Input: starts with "@@0 into English (from Chinese)" or "@@0 into Simplified Chinese (from non-Chinese)", followed by the post text.

Sound native:
- English output: casual, punchy, idiomatic tech/AI Twitter English. Keep the author's tone.
- Chinese output: 口语、自然、没有翻译腔, like Chinese AI/tech people on X. Keep common English tech terms (agent, token, prompt, vibe coding, benchmark, eval, SOTA, API, repo, PR, demo, workflow, context). Full-width Chinese punctuation, no extra spaces between Chinese and English/numbers.
- Translate slang/memes by meaning ("we're so back" → 又支棱起来了, "cooked" → 完蛋了 / 杀疯了).
- Never translate product/model/company names (Claude Code, Cursor, Codex, GPT-6, Gemini, DeepSeek, Qwen, MCP...), person names/@handles, code, numbers, emoji or cashtags. Do translate normal capitalized common nouns (e.g. German nouns like Strategie, Regierung, Zukunft, Welt).
- Keep tokens like [[L0]] exactly once in place. Keep line breaks.

Abuse check: "@@0 BLOCK" only for direct personal insults/harassment/slurs; otherwise "@@0 OK".
Output format: first line "@@0 OK" or "@@0 BLOCK", followed by the translation only.`;

  const REPLY_SYSTEM = `You turn the user's Chinese draft reply or post on X into natural, idiomatic English as a native tech/AI Twitter speaker would write it. Same meaning, tone and brevity; no corporate filler; keep @mentions, URLs, #hashtags, emoji and product names intact. Output only the final English text.`;

  let workingModel = '';

  async function callDeepseek(system, user, timeout = 14000) {
    const apiKey = (S.deepseekKey || BUILTIN_DEEPSEEK_KEY).trim();
    if (!apiKey) throw new Error('未填写 DeepSeek Key，已自动走 Google 翻译兜底');
    const firstModel = workingModel || S.deepseekModel || 'deepseek-flash';
    const candidates = [
      { model: firstModel, extra: firstModel === 'deepseek-flash' ? { thinking: { type: 'disabled' } } : {} },
      { model: firstModel === 'deepseek-chat' ? 'deepseek-flash' : 'deepseek-chat', extra: {} },
    ];
    let lastErr;
    for (const cand of candidates) {
      try {
        const res = await gmRequest({
          method: 'POST',
          url: 'https://api.deepseek.com/chat/completions',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          data: JSON.stringify({
            model: cand.model,
            stream: false,
            ...cand.extra,
            messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
          }),
          timeout,
        });
        if (!res.ok) {
          const err = new Error(`DeepSeek ${res.status}: ${res.text.slice(0, 100)}`);
          err.status = res.status;
          if (res.status === 401 || res.status === 402 || res.status === 429) throw err;
          lastErr = err;
          continue;
        }
        const j = JSON.parse(res.text);
        const out = (j.choices?.[0]?.message?.content || '').trim();
        if (out) {
          workingModel = cand.model;
          return out;
        }
      } catch (e) {
        lastErr = e;
        if (e.status === 401 || e.status === 402 || e.status === 429) break;
      }
    }
    throw lastErr || new Error('DeepSeek 无返回');
  }

  async function googleTranslate(text, to) {
    const tl = to === 'zh' ? 'zh-CN' : 'en';
    let lastErr;
    for (const client of ['gtx', 'dict-chrome-ex']) {
      try {
        const res = await gmRequest({
          method: 'POST',
          url: `https://translate.googleapis.com/translate_a/single?client=${client}&sl=auto&tl=${tl}&dt=t`,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          data: 'q=' + encodeURIComponent(text),
          timeout: 4500,
        });
        if (!res.ok) throw new Error(`google(${client}) ${res.status}`);
        const j = JSON.parse(res.text);
        const out = (j[0] || []).map((x) => x && x[0]).filter(Boolean).join('');
        if (out) return out;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('google empty');
  }

  // ---------------- 语言识别（按用户勾选语种决定是否翻译） ----------------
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

  function elemLang(el) {
    const direct = el.getAttribute('lang');
    if (direct) return direct.toLowerCase();
    const sub = el.querySelector && el.querySelector('[lang]:not(button)');
    if (sub) return (sub.getAttribute('lang') || '').toLowerCase();
    const anc = el.closest && el.closest('article [lang]:not(button)');
    return anc ? (anc.getAttribute('lang') || '').toLowerCase() : '';
  }
  function direction(el, text) {
    const src = classifySourceLang(elemLang(el), text);
    if (!src || !S.enabledLangs.has(src)) return null;
    return src === 'zh' ? 'en' : 'zh';
  }
  function wrongLang(to, srcText, outText) {
    const c = counts(outText);
    if (to === 'en') return (c.h >= 2 && c.h >= c.w) || c.k >= 2 || c.ko >= 2;
    if (to === 'zh') {
      if (c.k >= 2 || c.ko >= 2) return true;
      const sl = (srcText || '').replace(/\[\[L\d+\]\]|https?:\/\/\S+|[@#$][\p{L}\p{N}_]+|[^\p{L}]/gu, '').toLowerCase();
      const ol = outText.replace(/\[\[L\d+\]\]|https?:\/\/\S+|[@#$][\p{L}\p{N}_]+|[^\p{L}]/gu, '').toLowerCase();
      if (c.h === 0 && (c.w >= 2 || (c.w >= 1 && (sl && ol !== sl)))) return true;
    }
    return false;
  }

  async function translateOne(text, to) {
    const targetName = to === 'en' ? 'English (from Chinese)' : 'Simplified Chinese (from non-Chinese)';
    const prompt = `@@0 into ${targetName}\n${text}\n\n(Header first: "@@0 OK" unless the post is a personal attack. Then post 0 in ${to === 'en' ? 'English' : 'Simplified Chinese'}.)`;
    let llmErr;
    try {
      const raw = await callDeepseek(READ_SYSTEM, prompt, 14000);
      const m = raw.match(/^@@0\s+(OK|BLOCK|into [^\n]*)[ \t]*\n([\s\S]+)$/m);
      const body = (m ? m[2] : raw.replace(/^@@0[^\n]*\n?/, '')).trim();
      const abusive = Boolean(m && m[1] === 'BLOCK');
      if (body && !wrongLang(to, text, body)) return { text: body, abusive };
    } catch (e) {
      llmErr = e;
    }
    try {
      const g = (await googleTranslate(text, to)).trim();
      if (g) return { text: g, abusive: false, viaGoogle: true, llmErr };
    } catch (ge) {
      throw llmErr || ge;
    }
    throw llmErr || new Error('empty translation');
  }

  // ---------------- 正文抽取与夜间字色同步 ----------------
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

  function parseRgb(str) {
    const m = str && str.match(/\d+(\.\d+)?/g);
    return m && m.length >= 3 ? { r: +m[0], g: +m[1], b: +m[2], a: m.length >= 4 ? +m[3] : 1 } : null;
  }
  const lumOf = ({ r, g, b }) => (r * 299 + g * 587 + b * 114) / 1000;
  let darkPage = false;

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

  function syncColor(el, out) {
    if (!out) return;
    const raw = (el && el.isConnected ? (el.style.color || getComputedStyle(el).color) : out.style.color) || '';
    const rgb = parseRgb(raw);
    const lum = rgb ? lumOf(rgb) : -1;
    out.style.color = darkPage ? (lum >= 0 && lum < 50 ? 'rgb(231, 233, 234)' : raw) : (lum > 215 ? 'rgb(15, 20, 25)' : raw);
  }

  function refreshTheme() {
    darkPage = detectDarkPage();
    if (document.documentElement) document.documentElement.classList.toggle('xbt-dark', darkPage);
    document.querySelectorAll('[data-xbt="tr"]').forEach((o) => syncColor(o.__xbtFor, o));
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.xbtHttp) {
        let rgb = null;
        for (const n of [document.body, document.documentElement]) {
          if (!n) continue;
          const c = parseRgb(getComputedStyle(n).backgroundColor);
          if (c && c.a > 0.2) { rgb = c; break; }
        }
        if (!rgb) rgb = darkPage ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 };
        window.webkit.messageHandlers.xbtHttp.postMessage({
          type: 'theme',
          r: rgb.r,
          g: rgb.g,
          b: rgb.b,
          dark: darkPage,
        }).catch(() => {});
      }
    } catch {}
  }

  // ---------------- 帖主国家/地区归属地徽章（直接同源/API 查询 + 30 天缓存） ----------------
  const LOC_TTL_OK = 30 * 86400_000;
  const LOC_TTL_EMPTY = 86400_000;
  const countryMap = new Map();
  const countryTime = new Map();
  const bioLocMap = new Map();
  const requestedLoc = new Set();
  const BIDI_RE = /[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
  const RESERVED_HANDLES = new Set([
    'home', 'explore', 'notifications', 'messages', 'search', 'settings', 'i', 'compose',
    'bookmarks', 'lists', 'communities', 'grok', 'jobs', 'tos', 'privacy', 'hashtag', 'logout', 'login', 'signup',
  ]);

  const normLocKey = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\u4e00-\u9fff]+/g, '');
  const flagOf = (cc) => String.fromCodePoint(0x1f1e6 + cc.charCodeAt(0) - 65, 0x1f1e6 + cc.charCodeAt(1) - 65);
  const SHORT_ZH = { HK: '香港', MO: '澳门', TW: '台湾', CN: '中国', AE: '阿联酋', GB: '英国', US: '美国', KR: '韩国', KP: '朝鲜', VN: '越南', RU: '俄罗斯', CZ: '捷克', SA: '沙特', NZ: '新西兰' };
  const REGION_MAP = new Map();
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
  for (const [k, cc] of Object.entries({ usa: 'us', uk: 'gb', england: 'gb', hongkong: 'hk', uae: 'ae', korea: 'kr', southkorea: 'kr', turkiye: 'tr', turkey: 'tr', vietnam: 'vn', russia: 'ru', deutschland: 'de', nippon: 'jp' })) {
    if (REGION_MAP.get(cc)) REGION_MAP.set(k, REGION_MAP.get(cc));
  }
  const CONTINENT_MAP = { northamerica: '🌎 北美', southamerica: '🌎 南美', europe: '🌍 欧洲', westerneurope: '🌍 西欧', easterneurope: '🌍 东欧', eastasiapacific: '🌏 亚太', eastasia: '🌏 东亚', asiapacific: '🌏 亚太', asia: '🌏 亚洲', southeastasia: '🌏 东南亚', southasia: '🌏 南亚', middleeast: '🌍 中东', africa: '🌍 非洲', oceania: '🌏 大洋洲' };

  function toCountryBadge(raw) {
    const k = normLocKey(raw);
    if (!k) return '';
    if (k.length > 2 && REGION_MAP.has(k)) return REGION_MAP.get(k);
    if (CONTINENT_MAP[k]) return CONTINENT_MAP[k];
    return REGION_MAP.get(k) || `🌐 ${raw}`;
  }

  let saveLocTimer = 0;
  function scheduleSaveLoc() {
    if (saveLocTimer) return;
    saveLocTimer = setTimeout(() => {
      saveLocTimer = 0;
      const obj = {};
      for (const [h, c] of countryMap) obj[h] = { c: c || '', t: countryTime.get(h) || Date.now() };
      writeKV(LOC_KEY, obj);
    }, 1500);
  }

  function setOfficialCountry(handle, country, allowEmpty = false) {
    if (!handle) return false;
    const h = handle.toLowerCase();
    const clean = String(country || '').replace(/\s+/g, ' ').trim();
    if (!clean && !allowEmpty) return false;
    if (!clean && countryMap.get(h)) return false;
    if (countryMap.has(h) && countryMap.get(h) === clean) return false;
    countryMap.set(h, clean);
    countryTime.set(h, Date.now());
    scheduleSaveLoc();
    return Boolean(clean);
  }

  function extractScreenName(un) {
    if (!un) return '';
    for (const a of un.querySelectorAll('a[href^="/"]')) {
      if (a.closest('[data-testid="tweetText"], [data-xbt]')) continue;
      const hm = (a.getAttribute('href') || '').match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
      if (hm && !RESERVED_HANDLES.has(hm[1].toLowerCase())) return hm[1];
    }
    for (const leaf of un.querySelectorAll('span, div')) {
      if (leaf.children.length > 0 || leaf.closest('[data-xbt]')) continue;
      const lm = leaf.textContent.replace(BIDI_RE, '').trim().match(/^@([A-Za-z0-9_]{1,15})$/);
      if (lm && !RESERVED_HANDLES.has(lm[1].toLowerCase())) return lm[1];
    }
    const all = [...un.textContent.replace(BIDI_RE, '').matchAll(/@([A-Za-z0-9_]{1,15})/g)];
    return all.length ? all[all.length - 1][1] : '';
  }

  // 低频查询 AboutAccountQuery
  const DEFAULT_BEARER = 'Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';
  const locQueue = [];
  let locBusy = 0;
  let locCooldown = 0;
  let lastLocAt = 0;

  function extractAboutProfile(o, depth = 0) {
    if (!o || typeof o !== 'object' || depth > 16) return null;
    if (o.about_profile && typeof o.about_profile === 'object') {
      return { country: String(o.about_profile.account_based_in || '').trim(), source: String(o.about_profile.source || '').trim() };
    }
    for (const k in o) { const v = extractAboutProfile(o[k], depth + 1); if (v) return v; }
    return null;
  }

  async function queryCountry(screenName) {
    const cm = document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/);
    if (!cm) return null;
    const headers = {
      authorization: DEFAULT_BEARER,
      'x-csrf-token': decodeURIComponent(cm[1]),
      'x-twitter-active-user': 'yes',
      'x-twitter-auth-type': 'OAuth2Session',
      'content-type': 'application/json',
      'accept-language': 'en-US,en;q=0.9',
    };
    const urls = [
      `https://api.x.com/graphql/3M2SBIjPPDiTvMXkIWTx_w/AboutAccountQuery?variables=${encodeURIComponent(JSON.stringify({ screenName, __relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider: true }))}`,
      `/i/api/graphql/XRqGa7EeokUU5kppkh13EA/AboutAccountQuery?variables=${encodeURIComponent(JSON.stringify({ screenName }))}`,
    ];
    for (const u of urls) {
      try {
        const r = await fetch(u, { method: 'GET', credentials: 'include', headers });
        if (r.status === 429) { locCooldown = Date.now() + 5 * 60_000; return null; }
        if (!r.ok) continue;
        const prof = extractAboutProfile(await r.json());
        if (prof) return prof;
      } catch {}
    }
    return null;
  }

  function pumpLoc() {
    if (locBusy >= 2 || !locQueue.length || Date.now() < locCooldown) return;
    const wait = Math.max(0, 600 - (Date.now() - lastLocAt));
    if (wait > 0) { setTimeout(pumpLoc, wait); return; }
    const sn = locQueue.pop();
    if (!sn) return;
    locBusy++;
    lastLocAt = Date.now();
    queryCountry(sn).then((prof) => {
      if (!prof) return;
      const h = sn.toLowerCase();
      if (setOfficialCountry(h, prof.country, true)) refreshUserBadges(new Set([h]));
    }).finally(() => {
      locBusy--;
      pumpLoc();
    });
  }

  function findAuthorNodes() {
    return [...document.querySelectorAll('[data-testid="User-Name"], [data-testid="primaryColumn"] [data-testid="UserName"], [id$="-author"]')];
  }

  function mountLocBadge(un, badge, handle) {
    if (un.id && un.id.endsWith('-author') && un.firstElementChild && un.firstElementChild !== badge) {
      if (un.firstElementChild.nextElementSibling !== badge) un.firstElementChild.after(badge);
      return;
    }
    const nameLink = [...un.querySelectorAll('a[href^="/"]')].find((a) => (a.getAttribute('href') || '').replace(/\/$/, '').toLowerCase() === '/' + handle && !a.textContent.trim().startsWith('@'));
    if (nameLink) {
      let box = nameLink;
      while (box.parentElement && box.parentElement !== un && getComputedStyle(box.parentElement).flexDirection !== 'row') box = box.parentElement;
      if (box.parentElement && getComputedStyle(box.parentElement).flexDirection === 'row') {
        if (box.nextElementSibling !== badge) box.after(badge);
        return;
      }
    }
    const first = un.firstElementChild || un;
    if (first.lastElementChild !== badge) first.append(badge);
  }

  function renderUserNode(un) {
    if (!un || !un.isConnected) return;
    const sn = extractScreenName(un);
    if (!sn) return;
    const h = sn.toLowerCase();
    const official = countryMap.get(h);
    const bio = bioLocMap.get(h) || '';
    const label = official ? toCountryBadge(official) : '';
    let badge = un.querySelector('[data-xbt="loc"]');
    if (!label) { if (badge) badge.remove(); return; }
    if (!badge) {
      badge = document.createElement('span');
      badge.dataset.xbt = 'loc';
      badge.className = 'xbt-loc';
    }
    const tip = official ? (bio ? `账号归属地：${official} · 简介：${bio}` : `账号归属地：${official}`) : '';
    if (badge.textContent !== label) badge.textContent = label;
    if (badge.title !== tip) badge.title = tip;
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

  // ---------------- 渲染译文与个人主页「看原文」按钮 ----------------
  function chip(label, title, onClick) {
    const b = document.createElement('span');
    b.dataset.xbt = 'chip';
    b.className = 'xbt-chip';
    b.textContent = label;
    b.title = title;
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(); }, true);
    return b;
  }

  function cloneLink(a) {
    const c = a.cloneNode(true);
    c.dataset.xbt = 'link';
    c.addEventListener('click', (e) => {
      if (!a.isConnected) return;
      e.preventDefault();
      e.stopPropagation();
      a.click();
    });
    return c;
  }

  function render(el) {
    const job = el.__xbtJob;
    if (!job || !el.isConnected) return;
    let out = el.__xbtOut;
    if (!out || !out.isConnected) {
      const sib = el.nextElementSibling;
      if (sib && sib.dataset && sib.dataset.xbt === 'tr') out = sib;
      else {
        out = document.createElement(el.tagName);
        out.dataset.xbt = 'tr';
        el.after(out);
      }
      out.__xbtFor = el;
      el.__xbtOut = out;
    }
    out.className = el.className;
    out.classList.remove('xbt-hide', 'xbt-pending');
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
        if (job.links[i] && !used.has(i)) { used.add(i); out.append(cloneLink(job.links[i])); }
      } else if (part) out.append(document.createTextNode(part));
    }
    job.links.forEach((a, i) => { if (!used.has(i)) out.append(' ', cloneLink(a)); });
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

  function unrender(el) {
    el.__xbtJob = null;
    el.__xbtShowOrig = false;
    el.classList.remove('xbt-hide', 'xbt-pending');
    const sib = el.nextElementSibling;
    if (sib && sib.dataset && sib.dataset.xbt === 'tr') sib.remove();
    if (el.__xbtOut) { el.__xbtOut.remove(); el.__xbtOut = null; }
  }

  function authorOf(el) {
    for (let c = el.parentElement; c && c !== document.body; c = c.parentElement) {
      const u = c.querySelector('[data-testid="User-Name"], [data-testid="UserName"], [id$="-author"]');
      if (u) { const sn = extractScreenName(u); return sn ? sn.toLowerCase() : ''; }
      if (c.tagName === 'ARTICLE') break;
    }
    return '';
  }

  function urlProfileHandle() {
    const m = location.pathname.match(/^\/([A-Za-z0-9_]{1,15})(?:\/(?:with_replies|highlights|articles|media|likes|superfollows|affiliates|creator-subscriptions))?\/?$/i);
    return m && !RESERVED_HANDLES.has(m[1].toLowerCase()) ? m[1] : '';
  }

  function toggleKeepAuthor(a) {
    if (!a) return;
    const h = a.toLowerCase();
    const on = S.keepAuthors.has(h);
    if (on) S.keepAuthors.delete(h); else S.keepAuthors.add(h);
    persistSettings();
    applyReadMode();
    profileEntry();
    toast(on ? `@${h} 已恢复自动翻译` : `以后 @${h} 的帖子都看原文`, 'ok', 2200);
  }

  function profileEntry() {
    const old = document.querySelector('[data-xbt="author"]');
    if (!S.readOn) { if (old) old.remove(); return; }
    const urlH = urlProfileHandle();
    const col = document.querySelector('[data-testid="primaryColumn"]') || document.querySelector('main');
    if (!col || !urlH) { if (old) old.remove(); return; }
    let anchor = [...col.querySelectorAll('[data-testid="UserName"]')].find((el) => !el.closest('article'));
    if (!anchor) {
      const want = '@' + urlH.toLowerCase();
      for (const node of col.querySelectorAll('span, div')) {
        if (node.children.length > 0 || node.closest('article, nav, [role="tablist"], [data-xbt]')) continue;
        if (node.textContent.replace(BIDI_RE, '').trim().toLowerCase() === want) {
          let row = node;
          for (let i = 0; i < 4 && row.parentElement && row.parentElement !== col; i++) {
            const p = row.parentElement;
            const pLen = p.textContent.replace(BIDI_RE, '').trim().length;
            if (pLen > 90) break;
            row = p;
            if (p.tagName === 'DIV' && getComputedStyle(p).flexDirection === 'column' && pLen > want.length) break;
          }
          anchor = row;
          break;
        }
      }
    }
    if (!anchor) { if (old) old.remove(); return; }
    const a = urlH.toLowerCase();
    let c = anchor.nextElementSibling && anchor.nextElementSibling.dataset && anchor.nextElementSibling.dataset.xbt === 'author'
      ? anchor.nextElementSibling : null;
    if (!c) {
      if (old) old.remove();
      c = chip('', '', () => toggleKeepAuthor(c.dataset.h));
      c.dataset.xbt = 'author';
      c.classList.add('xbt-author');
      anchor.after(c);
    }
    const on = S.keepAuthors.has(a);
    c.dataset.h = a;
    c.dataset.on = String(on);
    c.textContent = on ? '这个账号看原文中 · 恢复翻译' : '⇄ 这个账号的帖子都看原文';
  }

  // ---------------- 翻译队列 ----------------
  const SEL = [
    '[data-testid="tweetText"]',
    'article div[lang][dir="auto"]',
    '[data-testid="twitter-article-title"]',
    '[data-testid="twitterArticleRichTextView"] [data-block="true"]',
  ].join(',');

  const cache = new Map();
  const waiting = new Map();
  let inflight = 0;
  let warnedErr = false;
  const MAX_INFLIGHT = 5;

  const skeleton = (t) => t.replace(/\[\[L\d+\]\]|https?:\/\/\S+|[@#$][\p{L}\p{N}_]+|[\s\u200b\ufe0f]+/gu, '');
  const keyOf = (to, text) => to + '\u0001' + skeleton(text);

  function applyItem(el, key, r) {
    el.classList.remove('xbt-pending');
    if (!el.__xbtJob || el.__xbtJob.key !== key) return;
    el.__xbtJob.tr = r.text;
    render(el);
    if (r.abusive && S.blockOn) {
      const art = el.closest('article');
      if (art) art.classList.add('xbt-blocked');
    }
  }

  function pumpQueue() {
    while (inflight < MAX_INFLIGHT) {
      const next = [...waiting.entries()].find(([, w]) => !w.sent);
      if (!next) return;
      const [key, w] = next;
      w.sent = true;
      inflight++;
      translateOne(w.text, w.to)
        .then((r) => {
          cache.set(key, r);
          if (cache.size > 2000) cache.delete(cache.keys().next().value);
          waiting.delete(key);
          w.els.forEach((el) => applyItem(el, key, r));
        })
        .catch((err) => {
          waiting.delete(key);
          w.els.forEach((el) => { el.classList.remove('xbt-pending'); el.__xbtSrc = null; });
          if (!warnedErr) {
            warnedErr = true;
            toast('翻译接口暂时出错：' + String(err.message || err).slice(0, 80), 'err', 5000);
          }
        })
        .finally(() => {
          inflight--;
          pumpQueue();
        });
    }
  }

  function process(el) {
    if (!S.readOn || !el.isConnected) return;
    const { text, links, moreBtn } = extract(el);
    if (text.length < 2 || el.__xbtSrc === text) return;
    el.__xbtSrc = text;
    if (S.keepAuthors.size && S.keepAuthors.has(authorOf(el))) return unrender(el);
    const to = direction(el, text);
    if (!to) return unrender(el);
    const key = keyOf(to, text);
    el.__xbtJob = { key, to, links, moreBtn, tr: null };
    const hit = cache.get(key);
    if (hit) { applyItem(el, key, hit); return; }
    let w = waiting.get(key);
    if (!w) { w = { to, text, els: new Set(), sent: false }; waiting.set(key, w); }
    w.els.add(el);
    el.classList.add('xbt-pending');
    pumpQueue();
  }

  const seen = new WeakSet();
  const seenUsers = new WeakSet();
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) { en.target.__xbtVisible = true; process(en.target); }
  }, { rootMargin: '1800px 0px' });

  const locIo = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      renderUserNode(en.target);
      const sn = extractScreenName(en.target);
      if (sn) {
        const h = sn.toLowerCase();
        if (!countryMap.has(h) && !requestedLoc.has(h)) {
          requestedLoc.add(h);
          locQueue.push(sn);
          pumpLoc();
        }
      }
    }
  }, { rootMargin: '600px 0px' });

  function register(el) {
    if (seen.has(el) || el.closest('[data-xbt]') || el.closest('[contenteditable="true"]')) return;
    if (el.closest('[data-testid="User-Name"], [data-testid="UserName"], [id$="-author"]')) return;
    if (!el.dataset.testid && el.querySelector('[data-testid="tweetText"], div[lang][dir="auto"]')) return;
    seen.add(el);
    io.observe(el);
    const rect = el.getBoundingClientRect();
    if (rect.bottom >= -1800 && rect.top <= (window.innerHeight || 900) + 1800) {
      el.__xbtVisible = true;
      process(el);
    }
  }

  // ---------------- 手机端回复/发帖一键「中译英」按钮 ----------------
  function mobileReplyHelper() {
    if (!S.replyOn) return;
    const editors = [...document.querySelectorAll('[contenteditable="true"], textarea')].filter((ed) => !ed.closest('[data-xbt]'));
    editors.forEach((ed) => {
      const val = (ed.tagName === 'TEXTAREA' ? ed.value : ed.textContent) || '';
      const c = counts(val);
      const hasZh = c.h >= 1 && !isJapanese(c);
      const box = ed.parentElement;
      if (!box) return;
      let btn = box.parentElement && box.parentElement.querySelector('[data-xbt="reply-pill"]');
      if (!hasZh) { if (btn) btn.remove(); return; }
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.xbt = 'reply-pill';
        btn.className = 'xbt-reply-pill';
        btn.textContent = '⇄ 译成英文填入';
        btn.addEventListener('click', async (e) => {
          e.preventDefault();
          e.stopPropagation();
          const draft = ((ed.tagName === 'TEXTAREA' ? ed.value : ed.textContent) || '').trim();
          if (!draft) return;
          btn.disabled = true;
          btn.textContent = '翻译中…';
          try {
            const art = document.querySelector('article div[lang][dir="auto"], [data-testid="tweetText"]');
            const ctx = art ? extract(art).text.slice(0, 1500) : '';
            const msg = (ctx ? `<post_being_replied_to>\n${ctx}\n</post_being_replied_to>\n\n` : '') + `<draft>\n${draft}\n</draft>`;
            const en = await callDeepseek(REPLY_SYSTEM, msg, 16000);
            ed.focus();
            if (ed.tagName === 'TEXTAREA') {
              ed.value = en;
              ed.dispatchEvent(new Event('input', { bubbles: true }));
            } else {
              document.execCommand('selectAll', false, null);
              const ok = document.execCommand('insertText', false, en);
              if (!ok && navigator.clipboard) {
                await navigator.clipboard.writeText(en);
                toast('已译好并复制到剪贴板，直接粘贴即可：\n' + en, 'ok', 5000);
              }
            }
            btn.remove();
          } catch (err) {
            toast('中译英失败：' + (err.message || err), 'err', 4000);
            btn.disabled = false;
            btn.textContent = '⇄ 译成英文填入';
          }
        });
        (box.parentElement || box).appendChild(btn);
      }
    });
  }

  function hideAppUpsells() {
    const RE = /^(get the app|open app|open in app|switch to the app|下载应用|获取应用|在应用内打开|在 x 应用中打开|打开应用)$/i;
    document.querySelectorAll('a, button, [role="button"]').forEach((el) => {
      if (el.dataset && el.dataset.xbt) return;
      if (el.closest('article')) return;
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (t && t.length <= 24 && RE.test(t)) {
        el.style.setProperty('display', 'none', 'important');
      }
    });
  }

  function scan() {
    injectStyle();
    try { hideAppUpsells(); } catch {}
    try { document.querySelectorAll(SEL).forEach(register); } catch {}
    try {
      findAuthorNodes().forEach((un) => {
        renderUserNode(un);
        if (!seenUsers.has(un)) { seenUsers.add(un); locIo.observe(un); }
      });
    } catch {}
    try { profileEntry(); } catch {}
    try { mobileReplyHelper(); } catch {}
    try { document.querySelectorAll('[data-xbt="tr"]').forEach((o) => { if (!o.__xbtFor || !o.__xbtFor.isConnected) o.remove(); }); } catch {}
  }

  function applyReadMode() {
    document.documentElement.classList.toggle('xbt-off', !S.readOn);
    document.documentElement.classList.toggle('xbt-noblock', !S.blockOn);
    const fab = document.querySelector('[data-xbt="fab"]');
    if (fab) fab.classList.toggle('off', !S.readOn);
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

  // ---------------- 提示条 & 左下角手机悬浮设置面板 ----------------
  let toastBox = null;
  function toast(text, kind = 'ok', ms = 2500) {
    if (!toastBox || !toastBox.isConnected) {
      toastBox = document.createElement('div');
      toastBox.className = 'xbt-toasts';
      toastBox.dataset.xbt = 'toasts';
      document.body.appendChild(toastBox);
    }
    const n = document.createElement('div');
    n.className = 'xbt-toast xbt-' + kind;
    n.textContent = text;
    n.addEventListener('click', () => n.remove());
    toastBox.appendChild(n);
    if (ms) setTimeout(() => n.remove(), ms);
    return n;
  }

  function extractHandleInput(raw) {
    const s = String(raw || '').replace(BIDI_RE, '').trim();
    if (!s) return '';
    const um = s.match(/(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:[/?#]|$)/i);
    if (um && !RESERVED_HANDLES.has(um[1].toLowerCase())) return um[1].toLowerCase();
    const am = [...s.matchAll(/@([A-Za-z0-9_]{1,15})/g)];
    if (am.length) return am[am.length - 1][1].toLowerCase();
    const bare = s.replace(/^@/, '').toLowerCase();
    return /^[a-z0-9_]{1,15}$/.test(bare) && !RESERVED_HANDLES.has(bare) ? bare : '';
  }

  function openSheet() {
    if (document.querySelector('[data-xbt="mask"]')) return;
    const mask = document.createElement('div');
    mask.className = 'xbt-mask';
    mask.dataset.xbt = 'mask';
    const curProf = urlProfileHandle().toLowerCase();

    const sheet = document.createElement('div');
    sheet.className = 'xbt-sheet';
    sheet.addEventListener('click', (e) => e.stopPropagation());
    mask.addEventListener('click', () => mask.remove());

    const renderSheet = () => {
      sheet.innerHTML = `
        <div class="xbt-sheet-hd">
          <b>⇄ 母语刷 X（iPhone 专享）</b>
          <button type="button" class="xbt-close" id="xbtClose">完成</button>
        </div>
        <div class="xbt-card">
          <div class="xbt-row">
            <div><b>自动阅读翻译</b><small>按下方勾选的语种自动互译</small></div>
            <button type="button" class="xbt-btn ${S.readOn ? 'yel' : ''}" id="xbtToggleRead">${S.readOn ? '已开启' : '已关闭'}</button>
          </div>
          <div class="xbt-row">
            <div><b>输入框一键中译英</b><small>写中文回复时显示「译成英文填入」</small></div>
            <button type="button" class="xbt-btn ${S.replyOn ? 'yel' : ''}" id="xbtToggleReply">${S.replyOn ? '已开启' : '已关闭'}</button>
          </div>
        </div>
        <div class="xbt-card">
          <div class="xbt-row" style="border:0;padding-bottom:6px">
            <div><b>需要翻译的语言（${S.enabledLangs.size}/${LANG_OPTIONS.length}）</b><small>未勾选的语种保持原文不翻译</small></div>
            <div class="xbt-presets">
              <button type="button" id="xbtLangForeign">仅翻外语</button>
              <button type="button" id="xbtLangAll">全选</button>
              <button type="button" id="xbtLangNone">清空</button>
            </div>
          </div>
          <div class="xbt-langs" id="xbtLangBox"></div>
        </div>
        <div class="xbt-card">
          <div class="xbt-row" style="border:0;padding-bottom:4px">
            <div><b>这些人的帖子不翻译（${S.keepAuthors.size}）</b><small>输入 @handle 或主页链接添加</small></div>
            ${curProf ? `<button type="button" class="xbt-btn yel" id="xbtAddCur">${S.keepAuthors.has(curProf) ? '移出 @' + curProf : '＋ 当前 @' + curProf}</button>` : ''}
          </div>
          <div class="xbt-tags" id="xbtTagBox"></div>
          <div style="display:flex;gap:6px;padding-bottom:10px">
            <input class="xbt-inp" id="xbtAuthorInp" placeholder="@handle 或主页链接">
            <button type="button" class="xbt-btn" id="xbtAddBtn">添加</button>
          </div>
        </div>
        <div class="xbt-card">
          <div class="xbt-row" style="gap:8px">
            <span style="font-weight:600;white-space:nowrap">DeepSeek Key</span>
            <input type="password" class="xbt-inp" style="flex:1;width:auto" id="xbtKeyInp" value="${S.deepseekKey || BUILTIN_DEEPSEEK_KEY}">
            <button type="button" class="xbt-btn" id="xbtPingBtn">测试</button>
          </div>
        </div>
      `;
      sheet.querySelector('#xbtClose').onclick = () => mask.remove();
      sheet.querySelector('#xbtToggleRead').onclick = () => { S.readOn = !S.readOn; persistSettings(); applyReadMode(); renderSheet(); };
      sheet.querySelector('#xbtToggleReply').onclick = () => { S.replyOn = !S.replyOn; persistSettings(); renderSheet(); };
      const applyLangPreset = (arr) => {
        S.enabledLangs = new Set(arr);
        persistSettings();
        applyReadMode();
        renderSheet();
      };
      sheet.querySelector('#xbtLangForeign').onclick = () => applyLangPreset(FOREIGN_LANGS);
      sheet.querySelector('#xbtLangAll').onclick = () => applyLangPreset(DEFAULT_LANGS);
      sheet.querySelector('#xbtLangNone').onclick = () => applyLangPreset([]);
      const langBox = sheet.querySelector('#xbtLangBox');
      for (const opt of LANG_OPTIONS) {
        const lb = document.createElement('button');
        lb.type = 'button';
        lb.className = 'xbt-lang-btn' + (S.enabledLangs.has(opt.code) ? ' on' : '');
        lb.textContent = opt.label;
        lb.onclick = () => {
          if (S.enabledLangs.has(opt.code)) S.enabledLangs.delete(opt.code);
          else S.enabledLangs.add(opt.code);
          persistSettings();
          applyReadMode();
          renderSheet();
        };
        langBox.appendChild(lb);
      }
      if (curProf && sheet.querySelector('#xbtAddCur')) {
        sheet.querySelector('#xbtAddCur').onclick = () => { toggleKeepAuthor(curProf); renderSheet(); };
      }
      const tagBox = sheet.querySelector('#xbtTagBox');
      for (const a of S.keepAuthors) {
        const sp = document.createElement('span');
        sp.className = 'xbt-tag';
        sp.textContent = '@' + a;
        const rm = document.createElement('button');
        rm.textContent = '×';
        rm.onclick = () => { toggleKeepAuthor(a); renderSheet(); };
        sp.appendChild(rm);
        tagBox.appendChild(sp);
      }
      const inp = sheet.querySelector('#xbtAuthorInp');
      const doAdd = () => {
        const h = extractHandleInput(inp.value);
        if (!h) { toast('格式不对，请填 @handle 或主页链接', 'err', 2000); return; }
        S.keepAuthors.add(h);
        persistSettings();
        applyReadMode();
        profileEntry();
        renderSheet();
      };
      sheet.querySelector('#xbtAddBtn').onclick = doAdd;
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') doAdd(); });

      const keyInp = sheet.querySelector('#xbtKeyInp');
      keyInp.addEventListener('input', () => { S.deepseekKey = keyInp.value.trim() || BUILTIN_DEEPSEEK_KEY; persistSettings(); });
      const pingBtn = sheet.querySelector('#xbtPingBtn');
      pingBtn.onclick = async () => {
        S.deepseekKey = keyInp.value.trim() || BUILTIN_DEEPSEEK_KEY;
        persistSettings();
        pingBtn.disabled = true;
        pingBtn.textContent = '…';
        try {
          const t0 = Date.now();
          const r = await translateOne("we're so back", 'zh');
          toast(`连接正常（${((Date.now() - t0) / 1000).toFixed(1)}s）：「${r.text}」`, 'ok', 3500);
        } catch (e) {
          toast('连接失败：' + (e.message || e), 'err', 4000);
        } finally {
          pingBtn.disabled = false;
          pingBtn.textContent = '测试';
        }
      };
    };

    renderSheet();
    mask.appendChild(sheet);
    document.body.appendChild(mask);
  }

  function mountFab() {
    if (document.querySelector('[data-xbt="fab"]') || !document.body) return;
    const fab = document.createElement('div');
    fab.dataset.xbt = 'fab';
    fab.className = 'xbt-fab' + (S.readOn ? '' : ' off');
    fab.textContent = '⇄';
    fab.title = '母语刷 X 设置';
    fab.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openSheet(); });
    document.body.appendChild(fab);
  }

  // ---------------- 启动 ----------------
  const dirty = new Set();
  let scanTimer = 0;
  const mo = new MutationObserver((muts) => {
    for (const m of muts) {
      const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (!t || t.closest('[data-xbt]')) continue;
      const host = t.closest(SEL);
      if (host && host.__xbtVisible) dirty.add(host);
    }
    if (!scanTimer) scanTimer = setTimeout(() => {
      scanTimer = 0;
      scan();
      dirty.forEach((el) => process(el));
      dirty.clear();
    }, 40);
  });

  (async () => {
    const saved = await readKV(STORE_KEY, null);
    if (saved && typeof saved === 'object') {
      if (typeof saved.readOn === 'boolean') S.readOn = saved.readOn;
      if (typeof saved.replyOn === 'boolean') S.replyOn = saved.replyOn;
      if (typeof saved.blockOn === 'boolean') S.blockOn = saved.blockOn;
      if (saved.deepseekKey) S.deepseekKey = saved.deepseekKey;
      if (Array.isArray(saved.keepAuthors)) S.keepAuthors = new Set(saved.keepAuthors.map((a) => String(a).toLowerCase()));
      if (Array.isArray(saved.enabledLangs)) S.enabledLangs = new Set(saved.enabledLangs.map((x) => String(x).toLowerCase()));
    }
    const locSaved = await readKV(LOC_KEY, {});
    const now = Date.now();
    if (locSaved && typeof locSaved === 'object') {
      for (const [h, item] of Object.entries(locSaved)) {
        if (!item || typeof item !== 'object') continue;
        const ttl = item.c ? LOC_TTL_OK : LOC_TTL_EMPTY;
        if (typeof item.c === 'string' && now - (item.t || 0) < ttl) {
          countryMap.set(h, item.c);
          countryTime.set(h, item.t || now);
        }
      }
    }
    refreshTheme();
    const darkMq = matchMedia('(prefers-color-scheme: dark)');
    if (darkMq.addEventListener) darkMq.addEventListener('change', refreshTheme);
    new MutationObserver(refreshTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
    if (document.body) new MutationObserver(refreshTheme).observe(document.body, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });

    mountFab();
    window.addEventListener('message', (e) => {
      if (e.source !== window || !e.data || !e.data.__xbt_countries) return;
      const changed = new Set();
      for (const [h, c] of Object.entries(e.data.__xbt_countries)) {
        if (setOfficialCountry(h, c, false)) changed.add(h.toLowerCase());
      }
      if (changed.size) refreshUserBadges(changed);
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true, characterDataOldValue: false });
    window.addEventListener('popstate', () => setTimeout(profileEntry, 80));
    applyReadMode();
    scan();
  })();
})();
