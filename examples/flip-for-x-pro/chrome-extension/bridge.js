// 跑在页面主世界：只做一件事——用 X 编辑器（Draft.js）自己的状态接口替换输入框文字。
// 模拟粘贴/删除会让 Draft.js 的内部状态和画面错位（2026-11-27 实测），所以走 editorState。
(() => {
  if (window.__xbtBridgeLoaded) return;
  window.__xbtBridgeLoaded = true;
  const done = (rid, ok, err) => window.postMessage({ __xbt: 'set-done', rid, ok, err }, '*');

  function applyEditorSet(d) {
    if (!d || !d.rid) return;
    try {
      const ed = document.querySelector(`[data-xbt-ed="${d.rid}"]`);
      if (!ed) return done(d.rid, false, 'editor gone');
      const fk = Object.keys(ed).find((k) => k.startsWith('__reactFiber'));
      let f = fk && ed[fk];
      let p = null;
      for (let i = 0; f && i < 40; i++, f = f.return) {
        const mp = f.memoizedProps;
        if (mp && mp.editorState && typeof mp.onChange === 'function') { p = mp; break; }
      }
      if (!p) return done(d.rid, false, 'no editor state');
      const es = p.editorState;
      const ES = es.constructor;
      const CS = es.getCurrentContent().constructor;
      let next = ES.push(es, CS.createFromText(d.text), 'insert-characters');
      next = ES.moveFocusToEnd(next);
      p.onChange(next);
      done(d.rid, true);
    } catch (err) {
      done(d.rid, false, String(err));
    }
  }
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.__xbt === 'set') applyEditorSet(e.data);
  });

  // ---------- 接口预取：X 的帖子数据一到就交给插件翻译，不等页面渲染 ----------
  const unesc = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  function userMeta(u) {
    if (!u || typeof u !== 'object') return null;
    if (u.result && typeof u.result === 'object') u = u.result;
    const author = ((u.core && u.core.screen_name) || (u.legacy && u.legacy.screen_name) || u.screen_name || '').trim();
    if (!author) return null;
    const rawCountry = (u.about_profile && u.about_profile.account_based_in) || '';
    const rawBio =
      (u.location && (typeof u.location === 'string' ? u.location : u.location.location)) ||
      (u.legacy && u.legacy.location) ||
      '';
    const country = typeof rawCountry === 'string' ? rawCountry.replace(/\s+/g, ' ').trim() : '';
    const loc = typeof rawBio === 'string' ? rawBio.replace(/\s+/g, ' ').trim() : '';
    return { author, loc, country };
  }
  function tokenize(tw) {
    const lg = tw.legacy;
    if (!lg) return null;
    const nt = tw.note_tweet && tw.note_tweet.note_tweet_results && tw.note_tweet.note_tweet_results.result;
    let full, es, range;
    if (nt && nt.text) { full = nt.text; es = nt.entity_set || {}; range = null; }
    else { full = lg.full_text || ''; es = lg.entities || {}; range = lg.display_text_range; }
    const cps = Array.from(full);
    if (!range) range = [0, cps.length];
    const ents = [
      ...(es.user_mentions || []).map((e) => [e, '@' + e.screen_name]),
      ...(es.urls || []).map((e) => [e, e.display_url || e.expanded_url || e.url]),
      ...(es.hashtags || []).map((e) => [e, '#' + e.text]),
      ...(es.symbols || []).map((e) => [e, '$' + e.text]),
    ].filter(([e]) => e.indices && e.indices[0] >= range[0] && e.indices[1] <= range[1])
      .sort((a, b) => a[0].indices[0] - b[0].indices[0]);
    let out = '';
    let pos = range[0];
    ents.forEach(([e], i) => { out += unesc(cps.slice(pos, e.indices[0]).join('')) + `[[L${i}]]`; pos = e.indices[1]; });
    out += unesc(cps.slice(pos, range[1]).join(''));
    out = out.trim();
    const um = userMeta(tw.core && tw.core.user_results);
    const author = (um && um.author) || '';
    const place = lg.place && (lg.place.full_name || lg.place.country) ? String(lg.place.full_name || lg.place.country).replace(/\s+/g, ' ').trim() : '';
    const loc = (um && um.loc) || place;
    const country = (um && um.country) || '';
    return out ? { lang: lg.lang || '', text: out, ents: ents.map(([, d]) => d), author, loc, country } : null;
  }
  function collect(o, acc, users, countries, depth) {
    if (!o || typeof o !== 'object' || depth > 80) return;
    if (o.__typename === 'Tweet' && o.legacy && o.rest_id) {
      const um = userMeta(o.core && o.core.user_results);
      if (um) {
        const h = um.author.toLowerCase();
        if (um.loc) users[h] = um.loc;
        if (um.country) countries[h] = um.country;
      }
      const t = tokenize(o);
      if (t) acc.push(t);
    } else if (o.__typename === 'User' || o.about_profile || (o.core && o.core.screen_name) || (o.legacy && o.legacy.screen_name)) {
      const um = userMeta(o);
      if (um) {
        const h = um.author.toLowerCase();
        if (um.loc) users[h] = um.loc;
        if (um.country) countries[h] = um.country;
      }
    }
    for (const k in o) collect(o[k], acc, users, countries, depth + 1);
  }
  // 插件的内容脚本比这里晚启动：先缓存，等它说 ready 再补发（用 postMessage 跨世界传递，规避 Chrome 隔离世界清空 CustomEvent.detail）
  let ready = false;
  const early = [];
  function onReady() {
    if (ready) return;
    ready = true;
    early.splice(0).forEach((payload) => window.postMessage({ __xbt: 'pre', payload }, '*'));
  }
  document.addEventListener('xbt:ready', onReady);
  function emit(json) {
    const acc = [];
    const users = {};
    const countries = {};
    try { collect(json, acc, users, countries, 0); } catch {}
    if (!acc.length && !Object.keys(users).length && !Object.keys(countries).length) return;
    const payload = { items: acc, users, countries };
    if (ready) window.postMessage({ __xbt: 'pre', payload }, '*');
    else early.push(payload);
  }
  const isGql = (u) => typeof u === 'string' && u.includes('/graphql/');
  const DEFAULT_BEARER = 'Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';
  let capturedHeaders = null;
  let preferRelayApi = false;

  function hasHdr(h, name) {
    const w = name.toLowerCase();
    return Object.keys(h || {}).some((k) => k.toLowerCase() === w);
  }
  function recordHeaders(raw) {
    if (!raw) return;
    const obj = typeof raw.entries === 'function' ? Object.fromEntries(raw.entries()) : { ...raw };
    if (hasHdr(obj, 'authorization') && hasHdr(obj, 'x-csrf-token')) {
      // 去掉单次请求专用签名头，保留会话级认证头
      const clean = {};
      for (const [k, v] of Object.entries(obj)) {
        if (k.toLowerCase() === 'x-client-transaction-id') continue;
        clean[k] = v;
      }
      capturedHeaders = clean;
    }
  }

  const ofetch = window.fetch;
  window.fetch = async function (...args) {
    try {
      const u = String((args[0] && args[0].url) || args[0]);
      if (isGql(u)) {
        if (u.includes('://api.x.com/graphql/')) preferRelayApi = true;
        recordHeaders((args[1] && args[1].headers) || (args[0] && args[0].headers));
      }
    } catch {}
    const res = await ofetch.apply(this, args);
    try {
      const u = String((args[0] && args[0].url) || args[0]);
      if (isGql(u)) res.clone().json().then(emit, () => {});
    } catch {}
    return res;
  };
  const oopen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u, ...rest) {
    this.__xbtU = String(u);
    this.__xbtHdrs = {};
    if (this.__xbtU.includes('://api.x.com/graphql/')) preferRelayApi = true;
    return oopen.call(this, m, u, ...rest);
  };
  const osetHdr = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
    if (this.__xbtHdrs && typeof k === 'string') this.__xbtHdrs[k] = v;
    return osetHdr.call(this, k, v);
  };
  const osend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...a) {
    if (isGql(this.__xbtU)) {
      if (this.__xbtHdrs) recordHeaders(this.__xbtHdrs);
      this.addEventListener('load', () => {
        try { emit(this.responseType === 'json' ? this.response : JSON.parse(this.responseText)); } catch {}
      });
    }
    return osend.apply(this, a);
  };

  // ---------- 查询账号官方归属地（低频串行后台队列，绝不抢占 X 时间线自动刷新） ----------
  const bootAt = Date.now();
  let classicQid = 'XRqGa7EeokUU5kppkh13EA';
  let relayQid = '3M2SBIjPPDiTvMXkIWTx_w';
  let lockedEndpoint = ''; // 'classic' | 'relay'
  try {
    classicQid = localStorage.getItem('__xbtAboutQid') || classicQid;
    relayQid = localStorage.getItem('__xbtRelayAboutQid') || relayQid;
  } catch {}
  let discoveredOnce = false;
  let cooldownUntil = 0;
  let activeReqs = 0;
  let lastStartAt = 0;
  let pumpTimer = 0;
  const MAX_CONCURRENT = 2;
  const MIN_INTERVAL_MS = 500;
  const BOOT_DELAY_MS = 800;
  const locStack = []; // [{ key, screenName }]
  const locQueued = new Map(); // key → screenName

  function buildLookupHeaders() {
    if (capturedHeaders) return { ...capturedHeaders, 'accept-language': 'en-US,en;q=0.9' };
    const m = document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/);
    const csrf = m ? decodeURIComponent(m[1]) : '';
    if (!csrf) return null;
    return {
      authorization: DEFAULT_BEARER,
      'x-csrf-token': csrf,
      'x-twitter-active-user': 'yes',
      'x-twitter-auth-type': 'OAuth2Session',
      'content-type': 'application/json',
      'accept-language': 'en-US,en;q=0.9',
    };
  }

  // 返回对象 { country, source }；只有真的在响应里看到了 about_profile 节点才算有效结果，绝不把空壳响应误判成无国家
  function extractAboutProfile(o, depth = 0) {
    if (!o || typeof o !== 'object' || depth > 16) return null;
    if (o.about_profile && typeof o.about_profile === 'object') {
      return {
        country: String(o.about_profile.account_based_in || '').trim(),
        source: String(o.about_profile.source || '').trim(),
      };
    }
    for (const k in o) {
      const v = extractAboutProfile(o[k], depth + 1);
      if (v !== null) return v;
    }
    return null;
  }

  async function discoverAboutQid() {
    if (discoveredOnce) return false;
    discoveredOnce = true;
    const urls = new Set();
    let inlineText = '';
    for (const s of document.scripts) {
      if (s.src && (s.src.includes('responsive-web/') || s.src.includes('twimg.com/'))) urls.add(s.src);
      else if (s.textContent) inlineText += '\n' + s.textContent;
    }
    const chunkRe = /"([^"]*(?:About|AccountInfo|ProfileAbout)[^"]*)"\s*:\s*"([a-f0-9]{6,12})"/gi;
    for (const m of inlineText.matchAll(chunkRe)) {
      urls.add(`https://abs.twimg.com/responsive-web/client-web/${m[1]}.${m[2]}a.js`);
    }
    const qidRe = /queryId:"([A-Za-z0-9_-]+)",operationName:"AboutAccountQuery"|operationName:"AboutAccountQuery"[^}]{0,200}queryId:"([A-Za-z0-9_-]+)"|id:"([A-Za-z0-9_-]{18,32})"[^}]{0,160}name:"AboutAccountQuery"/;
    let updated = false;
    for (const src of urls) {
      try {
        const txt = await ofetch(src, { cache: 'force-cache' }).then((r) => (r.ok ? r.text() : ''));
        const m = txt && txt.match(qidRe);
        const id = m && (m[1] || m[2] || m[3]);
        if (id) {
          if (m[3]) {
            relayQid = id;
            try { localStorage.setItem('__xbtRelayAboutQid', id); } catch {}
          } else {
            classicQid = id;
            try { localStorage.setItem('__xbtAboutQid', id); } catch {}
          }
          updated = true;
        }
      } catch {}
    }
    return updated;
  }

  async function tryEndpoint(url, headers) {
    const baseOrigin = location.origin.startsWith('http') ? location.origin : 'https://x.com';
    const fullUrl = url.startsWith('http') ? url : baseOrigin + url;
    return ofetch(fullUrl, {
      method: 'GET',
      credentials: 'include',
      headers,
    });
  }

  async function queryAbout(screenName, retried = false) {
    if (!buildLookupHeaders()) return null;
    const classicCand = {
      mode: 'classic',
      relay: false,
      url: `/i/api/graphql/${classicQid}/AboutAccountQuery?variables=${encodeURIComponent(JSON.stringify({ screenName }))}`,
    };
    const relayCand = {
      mode: 'relay',
      relay: true,
      url: `https://api.x.com/graphql/${relayQid}/AboutAccountQuery?variables=${encodeURIComponent(JSON.stringify({
        screenName,
        __relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider: true,
      }))}`,
    };
    const candidates = lockedEndpoint === 'classic'
      ? [classicCand]
      : lockedEndpoint === 'relay'
        ? [relayCand]
        : (preferRelayApi ? [relayCand, classicCand] : [classicCand, relayCand]);

    let sawNotFound = false;
    let sawAuthFail = 0;
    for (const cand of candidates) {
      try {
        const headers = buildLookupHeaders();
        if (!headers) break;
        const res = await tryEndpoint(cand.url, headers);
        if (res.status === 429) {
          cooldownUntil = Date.now() + 5 * 60_000;
          return null;
        }
        if (res.status === 401 || res.status === 403) {
          capturedHeaders = null;
          if (lockedEndpoint === cand.mode) lockedEndpoint = '';
          sawAuthFail++;
          sawNotFound = true;
          continue;
        }
        if (res.status === 400 || res.status === 404) {
          if (lockedEndpoint === cand.mode) lockedEndpoint = '';
          sawNotFound = true;
          continue;
        }
        if (!res.ok) continue;
        const json = await res.json();
        const prof = extractAboutProfile(json);
        if (prof) {
          preferRelayApi = cand.relay;
          lockedEndpoint = cand.mode;
          return prof;
        }
        sawNotFound = true;
      } catch {}
    }
    if (sawAuthFail >= candidates.length && retried) {
      cooldownUntil = Date.now() + 5 * 60_000;
      return null;
    }
    if (sawNotFound && !retried && (await discoverAboutQid())) {
      return queryAbout(screenName, true);
    }
    return null;
  }

  function schedulePump() {
    if (pumpTimer) return;
    if (document.hidden || !locStack.length || activeReqs >= MAX_CONCURRENT) return;
    const now = Date.now();
    if (now < cooldownUntil) { locStack.length = 0; locQueued.clear(); return; }
    const bootWait = Math.max(0, BOOT_DELAY_MS - (now - bootAt));
    const rateWait = Math.max(0, MIN_INTERVAL_MS - (now - lastStartAt));
    const wait = Math.max(bootWait, rateWait);
    if (wait > 0) {
      pumpTimer = setTimeout(() => { pumpTimer = 0; schedulePump(); }, wait);
      return;
    }
    const item = locStack.pop();
    if (!item) return;
    locQueued.delete(item.key);
    activeReqs++;
    lastStartAt = Date.now();
    queryAbout(item.screenName)
      .then((prof) => {
        if (prof) {
          window.postMessage({ __xbt: 'loc-res', handle: item.key, country: prof.country, source: prof.source, checked: true }, '*');
        }
      }, () => {})
      .finally(() => {
        activeReqs--;
        schedulePump();
      });
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) schedulePump();
  });

  window.addEventListener('message', (e) => {
    if (!e.data || (e.source !== window && e.origin !== location.origin)) return;
    if (e.data.__xbt === 'ready') { onReady(); return; }
    if (e.data.__xbt !== 'loc-req') return;
    const screenName = String(e.data.screenName || e.data.handle || '').trim().replace(/^@/, '');
    if (!/^[A-Za-z0-9_]{1,15}$/.test(screenName) || Date.now() < cooldownUntil) return;
    const key = screenName.toLowerCase();
    if (locQueued.has(key)) {
      const idx = locStack.findIndex((x) => x.key === key);
      if (idx >= 0) locStack.splice(idx, 1);
    }
    locQueued.set(key, screenName);
    locStack.push({ key, screenName });
    if (locStack.length > 60) {
      const dropped = locStack.shift();
      if (dropped) locQueued.delete(dropped.key);
    }
    schedulePump();
  });
})();
