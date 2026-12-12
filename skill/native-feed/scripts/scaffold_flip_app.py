#!/usr/bin/env python3
"""
flip-web-app 一键脚手架生成器
输入一份平台配置 JSON 或内置 --preset，一键生成：
  1. 通用脚本 (<app_name>.user.js)
  2. 电脑 Chrome 插件 (chrome-extension/)
  3. Mac 电脑桌面独立 App 源码并可选直接编译 <app_name>.app (MacApp/)
  4. iPhone 手机桌面独立 App Xcode 工程 + 一键无线安装脚本 (iOSApp/)
"""

import argparse
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

DEFAULT_DEEPSEEK_KEY = os.environ.get("FLIP_DEEPSEEK_KEY", "")
DEFAULT_TEAM_ID = os.environ.get("FLIP_APPLE_TEAM_ID", "")

PRESETS = {
    "reddit": {
        "app_name": "反转Reddit",
        "bundle_slug": "FlipReddit",
        "bundle_id": "com.flipwebapp.FlipReddit",
        "home_url": "https://www.reddit.com/",
        "hosts": ["reddit.com", "www.reddit.com", "sh.reddit.com", "old.reddit.com"],
        "post_selector": 'shreddit-post [slot="title"], shreddit-post [slot="text-body"] p, shreddit-post [slot="text-body"] li, shreddit-comment [slot="comment"] p, shreddit-comment [slot="comment"] li, [data-testid="post-title"], .md p',
        "exclude_selector": "pre, code, nav, header, button, [data-xbt]",
        "author_selector": 'a[href*="/user/"]',
        "author_regex": "/user/([A-Za-z0-9_-]{2,32})",
        "upsell_selectors": 'shreddit-async-loader[bundlename*="app_selector"], xpromo-app-selector, shreddit-experience-tree',
        "block_schemes": ["reddit", "itms-apps", "itms-appss"],
        "icon_letter": "R",
    },
    "hn": {
        "app_name": "反转HN",
        "bundle_slug": "FlipHN",
        "bundle_id": "com.flipwebapp.FlipHN",
        "home_url": "https://news.ycombinator.com/",
        "hosts": ["news.ycombinator.com"],
        "post_selector": ".titleline > a, .commtext",
        "exclude_selector": "pre, code, .reply, [data-xbt]",
        "author_selector": "a.hnuser",
        "author_regex": r"user\?id=([A-Za-z0-9_-]+)",
        "upsell_selectors": "",
        "block_schemes": ["itms-apps", "itms-appss"],
        "icon_letter": "Y",
    },
    "producthunt": {
        "app_name": "反转PH",
        "bundle_slug": "FlipPH",
        "bundle_id": "com.flipwebapp.FlipPH",
        "home_url": "https://www.producthunt.com/",
        "hosts": ["producthunt.com", "www.producthunt.com"],
        "post_selector": '[data-test^="post-item"] a[href^="/posts/"], [data-test="post-tagline"], [data-test="comment-body"] p, main article p',
        "exclude_selector": "pre, code, nav, header, button, [data-xbt]",
        "author_selector": 'a[href^="/@"]',
        "author_regex": "/@([A-Za-z0-9_-]+)",
        "upsell_selectors": "",
        "block_schemes": ["producthunt", "itms-apps", "itms-appss"],
        "icon_letter": "P",
    },
    "bluesky": {
        "app_name": "反转Bluesky",
        "bundle_slug": "FlipBluesky",
        "bundle_id": "com.flipwebapp.FlipBluesky",
        "home_url": "https://bsky.app/",
        "hosts": ["bsky.app"],
        "post_selector": '[data-testid="postText"], [data-testid="profileHeaderDescription"]',
        "exclude_selector": "pre, code, button, [data-xbt]",
        "author_selector": 'a[href^="/profile/"]',
        "author_regex": "/profile/([A-Za-z0-9._-]+)",
        "upsell_selectors": "",
        "block_schemes": ["bluesky", "bsky", "itms-apps", "itms-appss"],
        "icon_letter": "B",
    },
    "threads": {
        "app_name": "反转Threads",
        "bundle_slug": "FlipThreads",
        "bundle_id": "com.flipwebapp.FlipThreads",
        "home_url": "https://www.threads.net/",
        "hosts": ["threads.net", "www.threads.net", "threads.com", "www.threads.com"],
        "post_selector": 'article div[dir="auto"], div[dir="auto"] > span[dir="auto"]',
        "exclude_selector": "pre, code, nav, header, button, [data-xbt]",
        "author_selector": 'a[href^="/@"]',
        "author_regex": "/@([A-Za-z0-9._]+)",
        "upsell_selectors": "",
        "block_schemes": ["barcelona", "instagram", "itms-apps", "itms-appss"],
        "icon_letter": "@",
    },
    "substack": {
        "app_name": "反转Substack",
        "bundle_slug": "FlipSubstack",
        "bundle_id": "com.flipwebapp.FlipSubstack",
        "home_url": "https://substack.com/home",
        "hosts": ["substack.com"],
        "post_selector": ".feed-item-body p, .post-preview-title, .post-preview-description, .available-content p, .body.markup p, .comment-body p",
        "exclude_selector": "pre, code, nav, header, button, [data-xbt]",
        "author_selector": 'a[href*="/@"]',
        "author_regex": "/@([A-Za-z0-9_-]+)",
        "upsell_selectors": "",
        "block_schemes": ["substack", "itms-apps", "itms-appss"],
        "icon_letter": "S",
    },
    "github": {
        "app_name": "反转GitHub",
        "bundle_slug": "FlipGitHub",
        "bundle_id": "com.flipwebapp.FlipGitHub",
        "home_url": "https://github.com/trending",
        "hosts": ["github.com"],
        "post_selector": "article.Box-row > p, .markdown-body p, .markdown-body li, .js-issue-title, .markdown-title",
        "exclude_selector": "pre, code, .blob-code, .pl-s, nav, header, button, [data-xbt]",
        "author_selector": "a.author",
        "author_regex": "^/([A-Za-z0-9-]+)$",
        "upsell_selectors": "",
        "block_schemes": ["github", "itms-apps", "itms-appss"],
        "icon_letter": "G",
    },
}


def generate_icons(cfg: dict, out_dir: Path) -> dict:
    """生成反转配色白底黑标 1024px 方形图标（iOS）与圆角图标（macOS / Chrome 扩展）。"""
    icons_dir = out_dir / "icons"
    icons_dir.mkdir(parents=True, exist_ok=True)
    src_img_path = cfg.get("icon_invert_from", "").strip()

    if src_img_path and Path(src_img_path).is_file():
        im = Image.open(src_img_path).convert("RGBA")
        bg = Image.new("RGBA", im.size, (0, 0, 0, 255))
        flat = Image.alpha_composite(bg, im).convert("RGB")
        inv = ImageOps.invert(flat).resize((1024, 1024), Image.Resampling.LANCZOS)
        base_1024 = inv
    else:
        letter = (cfg.get("icon_letter") or cfg.get("bundle_slug", "F")[0]).upper()[:2]
        big = Image.new("RGB", (2048, 2048), (255, 255, 255))
        draw = ImageDraw.Draw(big)
        # 外圈极简黑框 + 居中粗黑字母
        draw.rounded_rectangle([240, 240, 1808, 1808], radius=380, outline=(0, 0, 0), width=76)
        font = None
        for fp in [
            "/System/Library/Fonts/SFNSRounded.ttf",
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
            "/System/Library/Fonts/Helvetica.ttc",
        ]:
            if os.path.exists(fp):
                try:
                    font = ImageFont.truetype(fp, 1020 if len(letter) == 1 else 760)
                    break
                except Exception:
                    pass
        if font is None:
            font = ImageFont.load_default()
        bbox = draw.textbbox((0, 0), letter, font=font)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        draw.text(((2048 - tw) / 2 - bbox[0], (2048 - th) / 2 - bbox[1]), letter, fill=(0, 0, 0), font=font)
        base_1024 = big.resize((1024, 1024), Image.Resampling.LANCZOS)

    ios_1024 = icons_dir / "icon1024.png"
    base_1024.save(ios_1024, "PNG")

    # 圆角透明底版（用于 Chrome 插件与 macOS .icns）
    mask = Image.new("L", (1024, 1024), 0)
    mdraw = ImageDraw.Draw(mask)
    mdraw.rounded_rectangle([24, 24, 1000, 1000], radius=220, fill=255)
    rgba = base_1024.convert("RGBA")
    bordered = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    bordered.paste(rgba, (0, 0), mask)
    bdraw = ImageDraw.Draw(bordered)
    bdraw.rounded_rectangle([24, 24, 1000, 1000], radius=220, outline=(0, 0, 0, 42), width=12)

    for sz in (512, 256, 128, 48, 32, 16):
        bordered.resize((sz, sz), Image.Resampling.LANCZOS).save(icons_dir / f"icon{sz}.png", "PNG")

    return {"ios_1024": ios_1024, "icons_dir": icons_dir}


def build_core_js(cfg: dict, mode: str) -> str:
    """生成跨平台通用反转翻译核心脚本。mode='native' 用于 iOS/Mac 原生端及油猴，mode='chrome' 用于 Chrome 扩展。"""
    app_name = cfg["app_name"]
    slug = re.sub(r"[^a-z0-9]+", "_", cfg["bundle_slug"].lower())
    hosts = cfg["hosts"]
    post_sel = cfg["post_selector"]
    excl_sel = cfg.get("exclude_selector") or "pre, code, nav, header, button, [data-xbt]"
    author_sel = cfg.get("author_selector") or ""
    author_re = cfg.get("author_regex") or ""
    upsell_sel = cfg.get("upsell_selectors") or ""
    deepseek_key = cfg.get("deepseek_key") or DEFAULT_DEEPSEEK_KEY

    matches_meta = "\n".join(f"// @match        https://{h}/*" for h in hosts)
    host_regex_parts = [re.escape(h).replace(r"\*\.", "(?:.+\\.)?") for h in hosts]
    host_check_re = "^(?:" + "|".join(f"(?:.+\\.)?{p}" if not p.startswith("(?:") else p for p in host_regex_parts) + ")$"

    config_json = json.dumps(
        {
            "appName": app_name,
            "storeKey": f"__flip_{slug}_cfg_v1",
            "hostRe": host_check_re,
            "postSelector": post_sel,
            "excludeSelector": excl_sel,
            "authorSelector": author_sel,
            "authorRegex": author_re,
            "upsellSelector": upsell_sel,
            "builtinKey": deepseek_key,
            "mode": mode,
        },
        ensure_ascii=False,
    )

    header = f"""// ==UserScript==
// @name         {app_name}（反转翻译专享版）
// @namespace    https://local.flip-web-app/{slug}
// @version      1.0.0
// @description  {app_name} 全语种地道口语自动翻译 + 12语种自由勾选 + 作者看原文白名单 + 回复一键中译英
{matches_meta}
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      api.deepseek.com
// @connect      translate.googleapis.com
// @run-at       document-idle
// ==/UserScript==
""" if mode == "native" else ""

    body = r"""(() => {
  'use strict';
  const CFG = __FLIP_CONFIG_JSON__;
  if (!new RegExp(CFG.hostRe, 'i').test(location.hostname || '')) return;
  if (window.__flipWebAppLoaded) return;
  window.__flipWebAppLoaded = true;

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
    deepseekKey: CFG.builtinKey,
    deepseekModel: 'deepseek-flash',
    keepAuthors: new Set(),
    enabledLangs: new Set(DEFAULT_LANGS),
  };

  const CSS = `
    .xbt-hide { display: none !important; }
    .xbt-pending { opacity: .48; transition: opacity .18s; }
    .xbt-out { white-space: pre-wrap; word-break: break-word; }
    html.xbt-dark .xbt-out[data-xbt="tr"] { color: rgb(231, 233, 234); }
    .xbt-out.xbt-only-chip { display: inline-block; margin-left: 4px; }
    html.xbt-off [data-xbt="tr"] { display: none !important; }
    html.xbt-off .xbt-hide { display: revert !important; }
    html.xbt-off .xbt-pending { opacity: 1; }
    a[href*="apps.apple.com"], a[href*="itunes.apple.com"], a[href*=".app.link"] { display: none !important; }
    ${CFG.upsellSelector ? CFG.upsellSelector + ' { display: none !important; }' : ''}
    .xbt-chip {
      display: inline-block; margin-left: 6px; padding: 0 7px; border-radius: 999px;
      font: 500 11.5px/18px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
      color: rgb(113, 118, 123); border: 1px solid rgba(113, 118, 123, .38);
      cursor: pointer; user-select: none; vertical-align: 1px; white-space: nowrap;
    }
    .xbt-reply-pill {
      display: inline-flex; align-items: center; gap: 4px; margin: 6px 8px 4px 0; padding: 4px 12px;
      border-radius: 999px; font: 600 12.5px/18px -apple-system, "PingFang SC", sans-serif;
      color: #fff; background: rgb(29, 155, 240); border: 0; cursor: pointer;
      box-shadow: 0 2px 8px rgba(29, 155, 240, .3);
    }
    .xbt-fab {
      position: fixed; left: 14px; bottom: calc(22px + env(safe-area-inset-bottom, 0px));
      z-index: 2147483645; width: 36px; height: 36px; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      font: 700 15px/1 -apple-system, sans-serif;
      color: #1A1A18; background: rgba(255, 210, 63, .94);
      border: 1.5px solid rgba(26, 26, 24, .2);
      box-shadow: 0 3px 12px rgba(0, 0, 0, .24); cursor: pointer; user-select: none;
    }
    .xbt-fab.off { background: rgba(130, 130, 130, .78); color: #fff; }
    .xbt-mask {
      position: fixed; inset: 0; z-index: 2147483646; background: rgba(0, 0, 0, .48);
      display: flex; align-items: flex-end; justify-content: center;
    }
    .xbt-sheet {
      width: 100%; max-width: 460px; background: #F5F3EE; color: #1A1A18;
      border-radius: 20px 20px 0 0; padding: 16px 16px calc(20px + env(safe-area-inset-bottom, 0px));
      font: 14px/1.45 -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
      box-shadow: 0 -6px 28px rgba(0, 0, 0, .28); max-height: 82vh; overflow-y: auto;
    }
    .xbt-hd { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
    .xbt-hd b { font-size: 16px; }
    .xbt-close { border: 0; background: #EAE6DD; color: #1A1A18; border-radius: 999px; padding: 4px 13px; font-weight: 600; cursor: pointer; }
    .xbt-card { background: #fff; border-radius: 14px; padding: 4px 14px; margin-bottom: 10px; }
    .xbt-row { display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid #EEEAE2; gap: 10px; }
    .xbt-row:last-child { border-bottom: 0; }
    .xbt-row small { display: block; font-size: 12px; color: #66625A; }
    .xbt-btn { border: 0; border-radius: 999px; padding: 6px 13px; font-size: 12.5px; font-weight: 600; background: #1A1A18; color: #fff; cursor: pointer; }
    .xbt-btn.yel { background: #FFD23F; color: #1A1A18; }
    .xbt-presets { display: flex; gap: 5px; flex-shrink: 0; }
    .xbt-presets button { border: 1px solid #DCD7CC; background: #F0EDE6; color: #1A1A18; border-radius: 999px; padding: 3px 9px; font-size: 11.5px; font-weight: 600; cursor: pointer; }
    .xbt-langs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px; padding: 4px 0 12px; }
    .xbt-lang { border: 1.5px solid #E4DFD4; background: #F8F6F1; color: #66625A; border-radius: 10px; padding: 7px 2px; font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap; }
    .xbt-lang.on { background: #1A1A18; color: #fff; border-color: #1A1A18; }
    .xbt-lang.on::before { content: "✓ "; color: #FFD23F; font-weight: 800; }
    .xbt-tags { display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 0 10px; align-items: center; }
    .xbt-tag { background: #F5F3EE; border-radius: 999px; padding: 3px 8px 3px 10px; font-size: 12.5px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px; }
    .xbt-tag button { border: 0; background: none; font-size: 14px; color: #66625A; padding: 0 2px; cursor: pointer; }
    .xbt-inp { border: 1px solid #CFC9BC; border-radius: 999px; padding: 5px 11px; font-size: 13px; flex: 1; min-width: 0; background: #fff; color: #1A1A18; outline: 0; }
  `;

  function injectStyle() {
    if (document.querySelector('style[data-xbt="style"]')) return;
    const st = document.createElement('style');
    st.dataset.xbt = 'style';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  // ---------------- 存储层（同时兼容 Chrome Extension storage / 油猴 GM / localStorage） ----------------
  async function loadConfig() {
    if (CFG.mode === 'chrome' && typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      return new Promise((res) => chrome.storage.local.get(null, (v) => res(v || {})));
    }
    try {
      const raw = localStorage.getItem(CFG.storeKey);
      if (raw) return JSON.parse(raw);
    } catch {}
    return {};
  }

  function saveConfig() {
    const payload = {
      readOn: S.readOn,
      replyOn: S.replyOn,
      deepseekKey: S.deepseekKey || CFG.builtinKey,
      deepseekModel: S.deepseekModel || 'deepseek-flash',
      keepAuthors: [...S.keepAuthors],
      enabledLangs: DEFAULT_LANGS.filter((c) => S.enabledLangs.has(c)),
    };
    if (CFG.mode === 'chrome' && typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set(payload);
    }
    try { localStorage.setItem(CFG.storeKey, JSON.stringify(payload)); } catch {}
  }

  // ---------------- 跨域请求桥接（优先 Swift 原生 URLSession -> Chrome 后台 -> GM -> fetch） ----------------
  function httpRequest({ method = 'POST', url, headers = {}, data = '', timeout = 15000 }) {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.xbtHttp) {
      return window.webkit.messageHandlers.xbtHttp.postMessage({ method, url, headers, data, timeout }).then((r) => {
        if (r && r.error) throw new Error(r.error);
        const status = (r && r.status) || 0;
        return { ok: status >= 200 && status < 300, status, text: (r && r.text) || '' };
      });
    }
    if (CFG.mode === 'chrome' && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      return chrome.runtime.sendMessage({ type: 'http', method, url, headers, data, timeout }).then((r) => {
        if (!r || r.error) throw new Error((r && r.error) || 'bg error');
        return { ok: r.status >= 200 && r.status < 300, status: r.status, text: r.text || '' };
      });
    }
    const gmFn = (typeof GM_xmlhttpRequest === 'function' && GM_xmlhttpRequest) ||
      (typeof GM !== 'undefined' && typeof GM.xmlHttpRequest === 'function' && GM.xmlHttpRequest);
    if (gmFn) {
      return new Promise((resolve, reject) => {
        gmFn({
          method, url, headers, data, timeout, responseType: 'text',
          onload: (r) => resolve({ ok: r.status >= 200 && r.status < 300, status: r.status, text: r.responseText || '' }),
          onerror: (e) => reject(new Error((e && e.error) || 'network error')),
          ontimeout: () => reject(new Error('timeout')),
        });
      });
    }
    const ac = new AbortController();
    const tm = setTimeout(() => ac.abort(), timeout);
    return fetch(url, { method, headers, body: method === 'GET' ? undefined : data, signal: ac.signal })
      .then(async (r) => ({ ok: r.ok, status: r.status, text: await r.text() }))
      .finally(() => clearTimeout(tm));
  }

  // ---------------- 地道口语互译提示词与双引擎容灾 ----------------
  const READ_SYSTEM = `You translate posts and comments for a Chinese tech/community reader. Chinese text is translated into idiomatic English; non-Chinese text in ANY language is translated into natural, spoken Simplified Chinese (口语、自然、无AI翻译腔).
Rules:
- Chinese output: keep common tech terms in English (agent, token, prompt, vibe coding, benchmark, eval, SOTA, API, repo, PR, demo, workflow, context). Full-width Chinese punctuation, no extra spaces.
- Never translate product/company/model names, @handles, URLs, code snippets, or [[L0]] link placeholders. Keep [[L0]] tokens intact in place.
- Output ONLY the final translated text, nothing else.`;

  const REPLY_SYSTEM = `Turn the user's Chinese draft comment/reply into natural, concise, idiomatic English matching a native community member's tone. Keep @mentions, URLs, code and product names intact. Output only the final English text.`;

  let workingModel = '';
  async function callDeepseek(system, user, timeout = 14000) {
    const apiKey = (S.deepseekKey || CFG.builtinKey).trim();
    if (!apiKey) throw new Error('no key');
    const first = workingModel || S.deepseekModel || 'deepseek-flash';
    const cands = [
      { model: first, extra: first === 'deepseek-flash' ? { thinking: { type: 'disabled' } } : {} },
      { model: first === 'deepseek-chat' ? 'deepseek-flash' : 'deepseek-chat', extra: {} },
    ];
    let lastErr;
    for (const c of cands) {
      try {
        const res = await httpRequest({
          method: 'POST',
          url: 'https://api.deepseek.com/chat/completions',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          data: JSON.stringify({
            model: c.model, stream: false, ...c.extra,
            messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
          }),
          timeout,
        });
        if (!res.ok) {
          const err = new Error(`DeepSeek ${res.status}`);
          err.status = res.status;
          if (res.status === 401 || res.status === 402 || res.status === 429) throw err;
          lastErr = err;
          continue;
        }
        const out = (JSON.parse(res.text).choices?.[0]?.message?.content || '').trim();
        if (out) { workingModel = c.model; return out; }
      } catch (e) {
        lastErr = e;
        if (e.status === 401 || e.status === 402 || e.status === 429) break;
      }
    }
    throw lastErr || new Error('DeepSeek empty');
  }

  async function googleTranslate(text, to) {
    const tl = to === 'zh' ? 'zh-CN' : 'en';
    let lastErr;
    for (const client of ['gtx', 'dict-chrome-ex']) {
      try {
        const res = await httpRequest({
          method: 'POST',
          url: `https://translate.googleapis.com/translate_a/single?client=${client}&sl=auto&tl=${tl}&dt=t`,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          data: 'q=' + encodeURIComponent(text),
          timeout: 4500,
        });
        if (!res.ok) throw new Error(`google ${res.status}`);
        const out = (JSON.parse(res.text)[0] || []).map((x) => x && x[0]).filter(Boolean).join('');
        if (out) return out;
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('google empty');
  }

  // ---------------- 12 语种识别与过滤 ----------------
  const HAN = /\p{Script=Han}/gu;
  const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}\u31F0-\u31FF\uFF66-\uFF9F]/gu;
  const HANGUL = /[\p{Script=Hangul}\u1100-\u11FF\u3130-\u318F]/gu;
  const ANY_LETTER = /\p{L}/gu;
  const NON_CJK_WORD = /(?:[^\P{L}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]\p{M}*){2,}/gu;
  const NO_LANG = new Set(['', 'und', 'qme', 'qam', 'qht', 'qct', 'qst', 'zxx']);
  const OTHER_SCRIPT_RE = /[\p{Script=Thai}\p{Script=Devanagari}\p{Script=Greek}\p{Script=Hebrew}\p{Script=Bengali}\p{Script=Tamil}\p{Script=Georgian}\p{Script=Armenian}]/u;
  const VI_ONLY_RE = /[ăĂđĐơƠưƯảẢẩẨẫẪậẬắẮằẰẳẲẵẴặẶẻẺẽẼếẾềỀểỂễỄệỆỉỈĩĨịỊỏỎổỔỗỖộỘớỚờỜởỞỡỠợỢủỦũŨứỨừỪửỬữỮựỰỳỲỷỶỹỸỵỴ]/u;

  const stripNoise = (t) => (t || '').replace(/\[\[L\d+\]\]/g, ' ').replace(/https?:\/\/\S+/g, ' ').replace(/[@#$][\p{L}\p{N}_]+/gu, ' ');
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

  function elemLang(el) {
    const direct = el.getAttribute && el.getAttribute('lang');
    if (direct) return direct.toLowerCase();
    const anc = el.closest && el.closest('[lang]:not(html):not(body):not(button)');
    return anc ? (anc.getAttribute('lang') || '').toLowerCase() : '';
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

  function direction(el, text) {
    const src = classifySourceLang(elemLang(el), text);
    if (!src || !S.enabledLangs.has(src)) return null;
    return src === 'zh' ? 'en' : 'zh';
  }

  async function translateOne(text, to) {
    const target = to === 'en' ? 'English (from Chinese)' : 'Simplified Chinese (from non-Chinese)';
    try {
      const out = (await callDeepseek(READ_SYSTEM, `Translate into ${target}:\n${text}`, 14000)).trim();
      if (out) return out;
    } catch {}
    return (await googleTranslate(text, to)).trim();
  }

  // ---------------- DOM 抽取、渲染与日夜主题字色/顶栏同步 ----------------
  function extract(el) {
    const links = [];
    let moreBtn = null;
    let s = '';
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) s += c.nodeValue;
        else if (c.nodeType === 1) {
          if (c.dataset && c.dataset.xbt) continue;
          if (c.tagName === 'PRE' || c.tagName === 'CODE') { s += `[[L${links.length}]]`; links.push(c); continue; }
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
    return matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function syncColor(el, out) {
    if (!out) return;
    const raw = (el && el.isConnected ? (el.style.color || getComputedStyle(el).color) : out.style.color) || '';
    const rgb = parseRgb(raw);
    const lum = rgb ? lumOf(rgb) : -1;
    out.style.color = darkPage ? (lum >= 0 && lum < 55 ? 'rgb(231, 233, 234)' : raw) : (lum > 215 ? 'rgb(15, 20, 25)' : raw);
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
        window.webkit.messageHandlers.xbtHttp.postMessage({ type: 'theme', r: rgb.r, g: rgb.g, b: rgb.b, dark: darkPage }).catch(() => {});
      }
    } catch {}
  }

  function chip(label, title, fn) {
    const b = document.createElement('span');
    b.dataset.xbt = 'chip';
    b.className = 'xbt-chip';
    b.textContent = label;
    b.title = title;
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); fn(); }, true);
    return b;
  }

  function cloneNodeKeepClick(node) {
    const c = node.cloneNode(true);
    c.dataset.xbt = 'link';
    if (node.tagName === 'A') {
      c.addEventListener('click', (e) => {
        if (!node.isConnected) return;
        e.preventDefault(); e.stopPropagation(); node.click();
      });
    }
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
        out = document.createElement(el.tagName === 'A' ? 'SPAN' : el.tagName);
        out.dataset.xbt = 'tr';
        el.after(out);
      }
      out.__xbtFor = el;
      el.__xbtOut = out;
    }
    out.className = el.className;
    out.classList.remove('xbt-hide', 'xbt-pending');
    out.classList.add('xbt-out');
    out.textContent = '';
    if (el.__xbtShowOrig) {
      el.classList.remove('xbt-hide');
      out.classList.add('xbt-only-chip');
      out.append(chip('⇄ 译文', '切回译文', () => { el.__xbtShowOrig = false; render(el); }));
      return;
    }
    out.classList.remove('xbt-only-chip');
    const wrapHref = el.tagName === 'A' ? el : null;
    const targetBox = wrapHref ? el.cloneNode(false) : out;
    if (wrapHref) {
      targetBox.textContent = '';
      targetBox.classList.remove('xbt-hide', 'xbt-pending');
      out.appendChild(targetBox);
    }
    const used = new Set();
    for (const part of job.tr.split(/(\[\[L\d+\]\])/)) {
      const m = part.match(/^\[\[L(\d+)\]\]$/);
      if (m) {
        const i = +m[1];
        if (job.links[i] && !used.has(i)) { used.add(i); targetBox.append(cloneNodeKeepClick(job.links[i])); }
      } else if (part) targetBox.append(document.createTextNode(part));
    }
    job.links.forEach((a, i) => { if (!used.has(i)) targetBox.append(' ', cloneNodeKeepClick(a)); });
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
    if (!CFG.authorSelector) return '';
    const re = CFG.authorRegex ? new RegExp(CFG.authorRegex, 'i') : null;
    for (let c = el.parentElement, d = 0; c && c !== document.body && d < 8; c = c.parentElement, d++) {
      const a = c.querySelector(CFG.authorSelector);
      if (a) {
        const href = a.getAttribute('href') || '';
        if (re) { const m = href.match(re); if (m && m[1]) return m[1].toLowerCase(); }
        return (a.textContent || '').trim().replace(/^@|^u\//i, '').toLowerCase();
      }
    }
    return '';
  }

  const cache = new Map();
  const waiting = new Map();
  let inflight = 0;
  const MAX_INFLIGHT = 5;
  const keyOf = (to, text) => to + '\u0001' + text.replace(/\s+/g, ' ').slice(0, 800);

  function pump() {
    while (inflight < MAX_INFLIGHT) {
      const next = [...waiting.entries()].find(([, w]) => !w.sent);
      if (!next) return;
      const [key, w] = next;
      w.sent = true;
      inflight++;
      translateOne(w.text, w.to)
        .then((tr) => {
          cache.set(key, tr);
          waiting.delete(key);
          w.els.forEach((el) => {
            el.classList.remove('xbt-pending');
            if (el.__xbtJob && el.__xbtJob.key === key) { el.__xbtJob.tr = tr; render(el); }
          });
        })
        .catch(() => {
          waiting.delete(key);
          w.els.forEach((el) => { el.classList.remove('xbt-pending'); el.__xbtSrc = null; });
        })
        .finally(() => { inflight--; pump(); });
    }
  }

  function process(el) {
    if (!S.readOn || !el.isConnected) return;
    const { text, links, moreBtn } = extract(el);
    if (text.length < 2 || el.__xbtSrc === text) return;
    el.__xbtSrc = text;
    const au = authorOf(el);
    if (au && S.keepAuthors.has(au)) return unrender(el);
    const to = direction(el, text);
    if (!to) return unrender(el);
    const key = keyOf(to, text);
    el.__xbtJob = { key, to, links, moreBtn, tr: null };
    if (cache.has(key)) { el.__xbtJob.tr = cache.get(key); render(el); return; }
    let w = waiting.get(key);
    if (!w) { w = { to, text, els: new Set(), sent: false }; waiting.set(key, w); }
    w.els.add(el);
    el.classList.add('xbt-pending');
    pump();
  }

  const seen = new WeakSet();
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) { en.target.__xbtVisible = true; process(en.target); }
  }, { rootMargin: '1400px 0px' });

  function register(el) {
    if (seen.has(el)) return;
    if (CFG.excludeSelector && el.closest(CFG.excludeSelector)) return;
    if (el.closest('[contenteditable="true"], textarea, input')) return;
    seen.add(el);
    io.observe(el);
  }

  function hideUpsells() {
    const RE = /^(get the app|open app|open in app|use app|continue in app|下载应用|获取应用|在应用内打开|打开应用)$/i;
    document.querySelectorAll('a, button, [role="button"]').forEach((el) => {
      if (el.dataset && el.dataset.xbt) return;
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (t && t.length <= 24 && RE.test(t)) el.style.setProperty('display', 'none', 'important');
    });
  }

  function replyHelper() {
    if (!S.replyOn) return;
    document.querySelectorAll('textarea, [contenteditable="true"]').forEach((ed) => {
      if (ed.closest('[data-xbt]')) return;
      const val = ((ed.tagName === 'TEXTAREA' ? ed.value : ed.textContent) || '').trim();
      const hasZh = /\p{Script=Han}/u.test(val) && !isJapanese(counts(val));
      const host = ed.parentElement;
      if (!host) return;
      let btn = host.parentElement && host.parentElement.querySelector('[data-xbt="reply-pill"]');
      if (!hasZh) { if (btn) btn.remove(); return; }
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.xbt = 'reply-pill';
        btn.className = 'xbt-reply-pill';
        btn.textContent = '⇄ 译成英文填入';
        btn.addEventListener('click', async (e) => {
          e.preventDefault(); e.stopPropagation();
          const draft = ((ed.tagName === 'TEXTAREA' ? ed.value : ed.textContent) || '').trim();
          if (!draft) return;
          btn.disabled = true; btn.textContent = '翻译中…';
          try {
            const en = await callDeepseek(REPLY_SYSTEM, draft, 16000);
            ed.focus();
            if (ed.tagName === 'TEXTAREA') {
              const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
              if (setter) setter.call(ed, en); else ed.value = en;
              ed.dispatchEvent(new Event('input', { bubbles: true }));
            } else {
              document.execCommand('selectAll', false, null);
              document.execCommand('insertText', false, en);
            }
            btn.remove();
          } catch {
            btn.disabled = false; btn.textContent = '⇄ 重试中译英';
          }
        });
        (host.parentElement || host).appendChild(btn);
      }
    });
  }

  function scan() {
    injectStyle();
    try { hideUpsells(); } catch {}
    try { document.querySelectorAll(CFG.postSelector).forEach(register); } catch {}
    try { replyHelper(); } catch {}
  }

  function applyReadMode() {
    document.documentElement.classList.toggle('xbt-off', !S.readOn);
    const fab = document.querySelector('[data-xbt="fab"]');
    if (fab) fab.classList.toggle('off', !S.readOn);
    if (S.readOn) {
      scan();
      document.querySelectorAll(CFG.postSelector).forEach((el) => {
        if (el.__xbtVisible || el.__xbtOut || el.__xbtJob) { el.__xbtSrc = null; process(el); }
      });
    }
  }

  function openSheet() {
    if (document.querySelector('[data-xbt="mask"]')) return;
    const mask = document.createElement('div');
    mask.className = 'xbt-mask';
    mask.dataset.xbt = 'mask';
    const sheet = document.createElement('div');
    sheet.className = 'xbt-sheet';
    sheet.addEventListener('click', (e) => e.stopPropagation());
    mask.addEventListener('click', () => mask.remove());

    const draw = () => {
      sheet.innerHTML = `
        <div class="xbt-hd">
          <b>⇄ ${CFG.appName} 设置</b>
          <button type="button" class="xbt-close" id="xbtClose">完成</button>
        </div>
        <div class="xbt-card">
          <div class="xbt-row">
            <div><b>自动阅读翻译</b><small>按下方勾选的语种实时互译</small></div>
            <button type="button" class="xbt-btn ${S.readOn ? 'yel' : ''}" id="xbtRead">${S.readOn ? '已开启' : '已关闭'}</button>
          </div>
          <div class="xbt-row">
            <div><b>输入框一键中译英</b><small>写中文评论时显示「译成英文填入」</small></div>
            <button type="button" class="xbt-btn ${S.replyOn ? 'yel' : ''}" id="xbtReply">${S.replyOn ? '已开启' : '已关闭'}</button>
          </div>
        </div>
        <div class="xbt-card">
          <div class="xbt-row" style="border:0;padding-bottom:6px">
            <div><b>需要翻译的语言（${S.enabledLangs.size}/${LANG_OPTIONS.length}）</b><small>未勾选的语种保持原文</small></div>
            <div class="xbt-presets">
              <button type="button" id="xbtForeign">仅翻外语</button>
              <button type="button" id="xbtAll">全选</button>
              <button type="button" id="xbtNone">清空</button>
            </div>
          </div>
          <div class="xbt-langs" id="xbtLangs"></div>
        </div>
        <div class="xbt-card">
          <div class="xbt-row" style="border:0;padding-bottom:4px">
            <div><b>不翻译的作者（${S.keepAuthors.size}）</b><small>输入作者用户名回车添加</small></div>
          </div>
          <div class="xbt-tags" id="xbtTags"></div>
          <div style="display:flex;gap:6px;padding-bottom:10px">
            <input class="xbt-inp" id="xbtAuthorInp" placeholder="用户名">
            <button type="button" class="xbt-btn" id="xbtAddBtn">添加</button>
          </div>
        </div>
      `;
      sheet.querySelector('#xbtClose').onclick = () => mask.remove();
      sheet.querySelector('#xbtRead').onclick = () => { S.readOn = !S.readOn; saveConfig(); applyReadMode(); draw(); };
      sheet.querySelector('#xbtReply').onclick = () => { S.replyOn = !S.replyOn; saveConfig(); draw(); };
      const setLangs = (arr) => { S.enabledLangs = new Set(arr); saveConfig(); applyReadMode(); draw(); };
      sheet.querySelector('#xbtForeign').onclick = () => setLangs(FOREIGN_LANGS);
      sheet.querySelector('#xbtAll').onclick = () => setLangs(DEFAULT_LANGS);
      sheet.querySelector('#xbtNone').onclick = () => setLangs([]);
      const lbox = sheet.querySelector('#xbtLangs');
      for (const opt of LANG_OPTIONS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'xbt-lang' + (S.enabledLangs.has(opt.code) ? ' on' : '');
        b.textContent = opt.label;
        b.onclick = () => {
          if (S.enabledLangs.has(opt.code)) S.enabledLangs.delete(opt.code);
          else S.enabledLangs.add(opt.code);
          saveConfig(); applyReadMode(); draw();
        };
        lbox.appendChild(b);
      }
      const tbox = sheet.querySelector('#xbtTags');
      for (const a of S.keepAuthors) {
        const sp = document.createElement('span');
        sp.className = 'xbt-tag';
        sp.textContent = '@' + a;
        const rm = document.createElement('button');
        rm.textContent = '×';
        rm.onclick = () => { S.keepAuthors.delete(a); saveConfig(); applyReadMode(); draw(); };
        sp.appendChild(rm);
        tbox.appendChild(sp);
      }
      const inp = sheet.querySelector('#xbtAuthorInp');
      const doAdd = () => {
        const v = inp.value.trim().replace(/^@|^u\//i, '').toLowerCase();
        if (!v) return;
        S.keepAuthors.add(v); saveConfig(); applyReadMode(); draw();
      };
      sheet.querySelector('#xbtAddBtn').onclick = doAdd;
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') doAdd(); });
    };
    draw();
    mask.appendChild(sheet);
    document.body.appendChild(mask);
  }

  function mountFab() {
    if (!document.body || document.querySelector('[data-xbt="fab"]')) return;
    const fab = document.createElement('div');
    fab.dataset.xbt = 'fab';
    fab.className = 'xbt-fab' + (S.readOn ? '' : ' off');
    fab.textContent = '⇄';
    fab.title = CFG.appName + ' 语言与翻译设置';
    fab.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openSheet(); });
    document.body.appendChild(fab);
  }

  (async () => {
    const saved = await loadConfig();
    if (typeof saved.readOn === 'boolean') S.readOn = saved.readOn;
    if (typeof saved.replyOn === 'boolean') S.replyOn = saved.replyOn;
    if (saved.deepseekKey) S.deepseekKey = saved.deepseekKey;
    if (Array.isArray(saved.keepAuthors)) S.keepAuthors = new Set(saved.keepAuthors.map((x) => String(x).toLowerCase()));
    if (Array.isArray(saved.enabledLangs)) S.enabledLangs = new Set(saved.enabledLangs.map((x) => String(x).toLowerCase()));

    if (CFG.mode === 'chrome' && typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((ch) => {
        if (ch.readOn) S.readOn = Boolean(ch.readOn.newValue);
        if (ch.replyOn) S.replyOn = Boolean(ch.replyOn.newValue);
        if (ch.keepAuthors) S.keepAuthors = new Set((ch.keepAuthors.newValue || []).map((x) => String(x).toLowerCase()));
        if (ch.enabledLangs) S.enabledLangs = new Set((ch.enabledLangs.newValue || []).map((x) => String(x).toLowerCase()));
        applyReadMode();
      });
    }

    refreshTheme();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', refreshTheme);
    new MutationObserver(refreshTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
    if (document.body) new MutationObserver(refreshTheme).observe(document.body, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });

    mountFab();
    let timer = 0;
    new MutationObserver(() => {
      if (!timer) timer = setTimeout(() => { timer = 0; scan(); }, 60);
    }).observe(document.body, { childList: true, subtree: true });

    applyReadMode();
    scan();
  })();
})();
"""
    return header + body.replace("__FLIP_CONFIG_JSON__", config_json)


def write_chrome_extension(cfg: dict, icons_dir: Path, out_dir: Path):
    ext = out_dir / "chrome-extension"
    ext.mkdir(parents=True, exist_ok=True)
    for sz in (16, 32, 48, 128):
        shutil.copyfile(icons_dir / f"icon{sz}.png", ext / f"icon{sz}.png")

    matches = [f"https://{h}/*" for h in cfg["hosts"]]
    manifest = {
        "manifest_version": 3,
        "name": cfg["app_name"],
        "version": "1.0.0",
        "description": f"{cfg['app_name']}：全语种口语互译 + 12语种自由勾选",
        "permissions": ["storage"],
        "host_permissions": matches + ["https://api.deepseek.com/*", "https://translate.googleapis.com/*"],
        "background": {"service_worker": "background.js"},
        "content_scripts": [{"matches": matches, "js": ["content.js"], "run_at": "document_idle"}],
        "icons": {"16": "icon16.png", "32": "icon32.png", "48": "icon48.png", "128": "icon128.png"},
    }
    (ext / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (ext / "background.js").write_text(
        """chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== 'http') return false;
  const ac = new AbortController();
  const tm = setTimeout(() => ac.abort(), msg.timeout || 15000);
  fetch(msg.url, {
    method: msg.method || 'POST',
    headers: msg.headers || {},
    body: msg.method === 'GET' ? undefined : msg.data,
    signal: ac.signal,
  })
    .then(async (r) => sendResponse({ status: r.status, text: await r.text() }))
    .catch((e) => sendResponse({ error: String(e.message || e) }))
    .finally(() => clearTimeout(tm));
  return true;
});
""",
        encoding="utf-8",
    )
    (ext / "content.js").write_text(build_core_js(cfg, mode="chrome"), encoding="utf-8")


def write_mac_app(cfg: dict, icons_dir: Path, userscript_path: Path, out_dir: Path, build_now: bool):
    mac_src_dir = out_dir / "MacApp"
    mac_src_dir.mkdir(parents=True, exist_ok=True)
    app_name = cfg["app_name"]
    slug = cfg["bundle_slug"]
    bundle_id = cfg["bundle_id"] + ".mac"
    home_url = cfg["home_url"]
    schemes = cfg.get("block_schemes") or ["itms-apps", "itms-appss"]
    schemes_swift = ", ".join(f'"{s.lower()}"' for s in schemes)

    swift_code = f'''import Cocoa
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply {{
    var window: NSWindow!
    var webView: WKWebView!
    private static let extWorld = WKContentWorld.world(name: "FlipIsolated")
    private static let allowedHosts: Set<String> = [
        "api.deepseek.com", "translate.googleapis.com", "api.openai.com", "api.anthropic.com", "generativelanguage.googleapis.com"
    ]
    private static let blockedSchemes: Set<String> = [{schemes_swift}]

    func applicationDidFinishLaunching(_ notification: Notification) {{
        setupMainMenu()

        let ucc = WKUserContentController()
        ucc.addScriptMessageHandler(self, contentWorld: Self.extWorld, name: "xbtHttp")
        if let url = Bundle.main.url(forResource: "flip_script", withExtension: "js"),
           let js = try? String(contentsOf: url, encoding: .utf8) {{
            ucc.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: Self.extWorld))
        }}

        let osVer = ProcessInfo.processInfo.operatingSystemVersion
        let wcfg = WKWebViewConfiguration()
        wcfg.websiteDataStore = .default()
        wcfg.userContentController = ucc
        wcfg.applicationNameForUserAgent = "Version/\\(osVer.majorVersion).\\(osVer.minorVersion) Safari/605.1.15"
        wcfg.preferences.javaScriptCanOpenWindowsAutomatically = true

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1220, height: 840),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.center()
        window.title = "{app_name}"
        window.setFrameAutosaveName("{slug}MainWindow")
        window.backgroundColor = .white

        webView = WKWebView(frame: window.contentView!.bounds, configuration: wcfg)
        webView.autoresizingMask = [.width, .height]
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        window.contentView?.addSubview(webView)

        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        loadHome()
    }}

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {{ true }}

    @objc func loadHome() {{
        if let u = URL(string: "{home_url}") {{
            webView.load(URLRequest(url: u))
        }}
    }}

    @objc func reloadPage() {{ webView.reload() }}
    @objc func goBack() {{ if webView.canGoBack {{ webView.goBack() }} }}
    @objc func goForward() {{ if webView.canGoForward {{ webView.goForward() }} }}

    private func setupMainMenu() {{
        let mainMenu = NSMenu()
        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "退出 {app_name}", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu

        let editItem = NSMenuItem()
        mainMenu.addItem(editItem)
        let editMenu = NSMenu(title: "编辑")
        editMenu.addItem(withTitle: "撤销", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "重做", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "复制", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu

        let navItem = NSMenuItem()
        mainMenu.addItem(navItem)
        let navMenu = NSMenu(title: "浏览")
        navMenu.addItem(withTitle: "刷新", action: #selector(reloadPage), keyEquivalent: "r")
        navMenu.addItem(withTitle: "回到首页", action: #selector(loadHome), keyEquivalent: "H")
        navMenu.addItem(withTitle: "后退", action: #selector(goBack), keyEquivalent: "[")
        navMenu.addItem(withTitle: "前进", action: #selector(goForward), keyEquivalent: "]")
        navItem.submenu = navMenu

        NSApp.mainMenu = mainMenu
    }}

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {{ webView.reload() }}

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {{
        guard let url = navigationAction.request.url else {{ decisionHandler(.allow); return }}
        let scheme = (url.scheme ?? "").lowercased()
        if Self.blockedSchemes.contains(scheme) {{ decisionHandler(.cancel); return }}
        decisionHandler(.allow)
    }}

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {{
        if navigationAction.targetFrame == nil, let url = navigationAction.request.url {{
            webView.load(URLRequest(url: url))
        }}
        return nil
    }}

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {{
        guard message.name == "xbtHttp", let dict = message.body as? [String: Any] else {{
            replyHandler(["error": "invalid"], nil); return
        }}
        if (dict["type"] as? String) == "theme" {{
            let r = (dict["r"] as? Double) ?? 255
            let g = (dict["g"] as? Double) ?? 255
            let b = (dict["b"] as? Double) ?? 255
            let dark = (dict["dark"] as? Bool) ?? false
            window.backgroundColor = NSColor(red: r / 255, green: g / 255, blue: b / 255, alpha: 1)
            window.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
            replyHandler(["ok": true], nil)
            return
        }}
        guard let urlStr = dict["url"] as? String, let url = URL(string: urlStr),
              let host = url.host?.lowercased(), Self.allowedHosts.contains(host) else {{
            replyHandler(["error": "blocked host"], nil); return
        }}
        var req = URLRequest(url: url)
        req.httpMethod = (dict["method"] as? String) ?? "POST"
        req.timeoutInterval = max(3.0, ((dict["timeout"] as? Double) ?? 15000) / 1000.0)
        for (k, v) in ((dict["headers"] as? [String: String]) ?? [:]) {{ req.setValue(v, forHTTPHeaderField: k) }}
        if let body = dict["data"] as? String, req.httpMethod != "GET", !body.isEmpty {{
            req.httpBody = body.data(using: .utf8)
        }}
        Task {{
            do {{
                let (data, resp) = try await URLSession.shared.data(for: req)
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 200
                replyHandler(["status": code, "text": String(data: data, encoding: .utf8) ?? ""], nil)
            }} catch {{
                replyHandler(["error": error.localizedDescription], nil)
            }}
        }}
    }}
}}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
'''
    (mac_src_dir / "main.swift").write_text(swift_code, encoding="utf-8")

    build_sh = f'''#!/bin/zsh
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
APP_BUNDLE="$DIR/../{app_name}.app"
rm -rf "$APP_BUNDLE"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources"

ICONSET="/tmp/{slug}.iconset"
rm -rf "$ICONSET" && mkdir -p "$ICONSET"
sips -z 16 16     "$DIR/../icons/icon512.png" --out "$ICONSET/icon_16x16.png" >/dev/null
sips -z 32 32     "$DIR/../icons/icon512.png" --out "$ICONSET/icon_16x16@2x.png" >/dev/null
sips -z 32 32     "$DIR/../icons/icon512.png" --out "$ICONSET/icon_32x32.png" >/dev/null
sips -z 64 64     "$DIR/../icons/icon512.png" --out "$ICONSET/icon_32x32@2x.png" >/dev/null
sips -z 128 128   "$DIR/../icons/icon512.png" --out "$ICONSET/icon_128x128.png" >/dev/null
sips -z 256 256   "$DIR/../icons/icon512.png" --out "$ICONSET/icon_128x128@2x.png" >/dev/null
sips -z 256 256   "$DIR/../icons/icon512.png" --out "$ICONSET/icon_256x256.png" >/dev/null
sips -z 512 512   "$DIR/../icons/icon512.png" --out "$ICONSET/icon_256x256@2x.png" >/dev/null
sips -z 512 512   "$DIR/../icons/icon512.png" --out "$ICONSET/icon_512x512.png" >/dev/null
cp "$DIR/../icons/icon512.png" "$ICONSET/icon_512x512@2x.png"
iconutil -c icns "$ICONSET" -o "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
rm -rf "$ICONSET"

cp "{userscript_path.name}" "$APP_BUNDLE/Contents/Resources/flip_script.js" 2>/dev/null || cp "$DIR/../{userscript_path.name}" "$APP_BUNDLE/Contents/Resources/flip_script.js"

cat > "$APP_BUNDLE/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDisplayName</key><string>{app_name}</string>
  <key>CFBundleExecutable</key><string>{slug}</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleIdentifier</key><string>{bundle_id}</string>
  <key>CFBundleName</key><string>{app_name}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
EOF

swiftc "$DIR/main.swift" -O -framework Cocoa -framework WebKit -o "$APP_BUNDLE/Contents/MacOS/{slug}"
codesign --force --deep --sign - "$APP_BUNDLE" >/dev/null 2>&1 || true
echo "✅ Mac 桌面应用已生成：$APP_BUNDLE"
'''
    build_script_path = mac_src_dir / "编译Mac桌面App.command"
    build_script_path.write_text(build_sh, encoding="utf-8")
    os.chmod(build_script_path, 0o755)

    if build_now:
        subprocess.run(["/bin/zsh", str(build_script_path)], check=True)


def write_ios_app(cfg: dict, ios_icon_path: Path, userscript_path: Path, out_dir: Path):
    app_name = cfg["app_name"]
    slug = cfg["bundle_slug"]
    bundle_id = cfg["bundle_id"]
    home_url = cfg["home_url"]
    team_id = cfg.get("apple_team_id") or DEFAULT_TEAM_ID
    schemes = cfg.get("block_schemes") or ["itms-apps", "itms-appss"]
    schemes_swift = ", ".join(f'"{s.lower()}"' for s in schemes)
    hosts_swift = ", ".join(f'"{h.lower()}"' for h in cfg["hosts"])

    ios_root = out_dir / "iOSApp"
    src_dir = ios_root / slug
    iconset = src_dir / "Assets.xcassets" / "AppIcon.appiconset"
    proj_dir = ios_root / f"{slug}.xcodeproj"
    iconset.mkdir(parents=True, exist_ok=True)
    proj_dir.mkdir(parents=True, exist_ok=True)

    shutil.copyfile(ios_icon_path, iconset / "universal-icon-1024@1x.png")
    shutil.copyfile(userscript_path, src_dir / "flip_script.js")
    (src_dir / "Assets.xcassets" / "Contents.json").write_text('{"info":{"author":"xcode","version":1}}\n', encoding="utf-8")
    (iconset / "Contents.json").write_text(
        json.dumps(
            {
                "images": [
                    {"size": "1024x1024", "idiom": "universal", "filename": "universal-icon-1024@1x.png", "platform": "ios"},
                    {"size": "1024x1024", "appearances": [{"appearance": "luminosity", "value": "dark"}], "idiom": "universal", "filename": "universal-icon-1024@1x.png", "platform": "ios"},
                    {"size": "1024x1024", "appearances": [{"appearance": "luminosity", "value": "tinted"}], "idiom": "universal", "filename": "universal-icon-1024@1x.png", "platform": "ios"},
                ],
                "info": {"version": 1, "author": "xcode"},
            },
            indent=2,
        ) + "\n",
        encoding="utf-8",
    )

    (src_dir / "Info.plist").write_text(
        f'''<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>zh_CN</string>
  <key>CFBundleDisplayName</key><string>{app_name}</string>
  <key>CFBundleExecutable</key><string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key><string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>{app_name}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSRequiresIPhoneOS</key><true/>
  <key>UILaunchScreen</key><dict/>
  <key>UIRequiredDeviceCapabilities</key><array><string>arm64</string></array>
  <key>UISupportedInterfaceOrientations</key>
  <array>
    <string>UIInterfaceOrientationPortrait</string>
    <string>UIInterfaceOrientationLandscapeLeft</string>
    <string>UIInterfaceOrientationLandscapeRight</string>
  </array>
  <key>UIViewControllerBasedStatusBarAppearance</key><true/>
</dict>
</plist>
''',
        encoding="utf-8",
    )

    (src_dir / "App.swift").write_text(
        f'''import UIKit
import WebKit
import SafariServices

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {{
    var window: UIWindow?
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {{
        let win = UIWindow(frame: UIScreen.main.bounds)
        win.rootViewController = FlipBrowserViewController()
        win.makeKeyAndVisible()
        self.window = win
        return true
    }}
}}

@MainActor
final class FlipBrowserViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply {{
    private var webView: WKWebView!
    private var progressView: UIProgressView!
    private var isDarkTheme = false
    private static let extWorld = WKContentWorld.world(name: "FlipIsolated")
    private static let allowedApiHosts: Set<String> = [
        "api.deepseek.com", "translate.googleapis.com", "api.openai.com", "api.anthropic.com", "generativelanguage.googleapis.com"
    ]
    private static let blockedSchemes: Set<String> = [{schemes_swift}, "x-safari-https"]
    private static let internalHosts: [String] = [{hosts_swift}, "google.com", "apple.com", "cloudflare.com"]

    override var preferredStatusBarStyle: UIStatusBarStyle {{ isDarkTheme ? .lightContent : .darkContent }}

    override func viewDidLoad() {{
        super.viewDidLoad()
        view.backgroundColor = .white
        overrideUserInterfaceStyle = .light

        let ucc = WKUserContentController()
        ucc.addScriptMessageHandler(self, contentWorld: Self.extWorld, name: "xbtHttp")
        if let url = Bundle.main.url(forResource: "flip_script", withExtension: "js"),
           let js = try? String(contentsOf: url, encoding: .utf8) {{
            ucc.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: Self.extWorld))
        }}

        let osVer = ProcessInfo.processInfo.operatingSystemVersion
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()
        cfg.userContentController = ucc
        cfg.applicationNameForUserAgent = "Version/\\(osVer.majorVersion).\\(osVer.minorVersion) Mobile/15E148 Safari/604.1"
        cfg.allowsInlineMediaPlayback = true
        cfg.preferences.javaScriptCanOpenWindowsAutomatically = true

        webView = WKWebView(frame: .zero, configuration: cfg)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.backgroundColor = .white
        webView.scrollView.backgroundColor = .white

        let rc = UIRefreshControl()
        rc.addTarget(self, action: #selector(handleRefresh(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = rc

        progressView = UIProgressView(progressViewStyle: .bar)
        progressView.translatesAutoresizingMaskIntoConstraints = false

        view.addSubview(webView)
        view.addSubview(progressView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            progressView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            progressView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            progressView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            progressView.heightAnchor.constraint(equalToConstant: 2.5)
        ])

        loadHome()
    }}

    @objc func loadHome() {{
        if let u = URL(string: "{home_url}") {{
            webView.load(URLRequest(url: u, timeoutInterval: 20))
        }}
    }}

    @objc private func handleRefresh(_ sender: UIRefreshControl) {{
        webView.reload()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) {{ sender.endRefreshing() }}
    }}

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {{ webView.reload() }}
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {{ progressView.isHidden = true }}

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {{
        guard let url = navigationAction.request.url else {{ decisionHandler(.allow); return }}
        let scheme = (url.scheme ?? "").lowercased()
        let host = (url.host ?? "").lowercased()
        if Self.blockedSchemes.contains(scheme) || host == "apps.apple.com" || host == "itunes.apple.com" || host.hasSuffix(".app.link") {{
            decisionHandler(.cancel)
            return
        }}
        if scheme != "http" && scheme != "https" && scheme != "about" && scheme != "blob" && scheme != "data" {{
            decisionHandler(.cancel)
            return
        }}
        decisionHandler(.allow)
    }}

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {{
        if navigationAction.targetFrame == nil, let url = navigationAction.request.url {{
            webView.load(URLRequest(url: url))
        }}
        return nil
    }}

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor (Any?, String?) -> Void) {{
        guard message.name == "xbtHttp", let dict = message.body as? [String: Any] else {{
            replyHandler(["error": "invalid"], nil); return
        }}
        if (dict["type"] as? String) == "theme" {{
            let r = CGFloat((dict["r"] as? Double) ?? 255) / 255.0
            let g = CGFloat((dict["g"] as? Double) ?? 255) / 255.0
            let b = CGFloat((dict["b"] as? Double) ?? 255) / 255.0
            let dark = (dict["dark"] as? Bool) ?? false
            let c = UIColor(red: r, green: g, blue: b, alpha: 1.0)
            isDarkTheme = dark
            overrideUserInterfaceStyle = dark ? .dark : .light
            view.backgroundColor = c
            webView.backgroundColor = c
            webView.scrollView.backgroundColor = c
            setNeedsStatusBarAppearanceUpdate()
            replyHandler(["ok": true], nil)
            return
        }}
        guard let urlStr = dict["url"] as? String, let url = URL(string: urlStr),
              let host = url.host?.lowercased(), Self.allowedApiHosts.contains(host) else {{
            replyHandler(["error": "blocked"], nil); return
        }}
        var req = URLRequest(url: url)
        req.httpMethod = (dict["method"] as? String) ?? "POST"
        req.timeoutInterval = max(3.0, ((dict["timeout"] as? Double) ?? 15000) / 1000.0)
        for (k, v) in ((dict["headers"] as? [String: String]) ?? [:]) {{ req.setValue(v, forHTTPHeaderField: k) }}
        if let body = dict["data"] as? String, req.httpMethod != "GET", !body.isEmpty {{
            req.httpBody = body.data(using: .utf8)
        }}
        Task {{
            do {{
                let (data, resp) = try await URLSession.shared.data(for: req)
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 200
                replyHandler(["status": code, "text": String(data: data, encoding: .utf8) ?? ""], nil)
            }} catch {{
                replyHandler(["error": error.localizedDescription], nil)
            }}
        }}
    }}
}}
''',
        encoding="utf-8",
    )

    (proj_dir / "project.pbxproj").write_text(
        f'''// !$*UTF8*$!
{{
	archiveVersion = 1;
	classes = {{}};
	objectVersion = 56;
	objects = {{
		A10000000000000000000001 /* App.swift in Sources */ = {{isa = PBXBuildFile; fileRef = A20000000000000000000001 /* App.swift */; }};
		A10000000000000000000002 /* Assets.xcassets in Resources */ = {{isa = PBXBuildFile; fileRef = A20000000000000000000002 /* Assets.xcassets */; }};
		A10000000000000000000003 /* flip_script.js in Resources */ = {{isa = PBXBuildFile; fileRef = A20000000000000000000003 /* flip_script.js */; }};
		A20000000000000000000000 /* {slug}.app */ = {{isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = {slug}.app; sourceTree = BUILT_PRODUCTS_DIR; }};
		A20000000000000000000001 /* App.swift */ = {{isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = App.swift; sourceTree = "<group>"; }};
		A20000000000000000000002 /* Assets.xcassets */ = {{isa = PBXFileReference; lastKnownFileType = folder.assetcatalog; path = Assets.xcassets; sourceTree = "<group>"; }};
		A20000000000000000000003 /* flip_script.js */ = {{isa = PBXFileReference; lastKnownFileType = sourcecode.javascript; path = flip_script.js; sourceTree = "<group>"; }};
		A20000000000000000000004 /* Info.plist */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = Info.plist; sourceTree = "<group>"; }};
		A30000000000000000000001 /* Frameworks */ = {{isa = PBXFrameworksBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0; }};
		A40000000000000000000000 = {{isa = PBXGroup; children = (A40000000000000000000001, A40000000000000000000002); sourceTree = "<group>"; }};
		A40000000000000000000001 /* {slug} */ = {{isa = PBXGroup; children = (A20000000000000000000001, A20000000000000000000002, A20000000000000000000003, A20000000000000000000004); path = {slug}; sourceTree = "<group>"; }};
		A40000000000000000000002 /* Products */ = {{isa = PBXGroup; children = (A20000000000000000000000); name = Products; sourceTree = "<group>"; }};
		A50000000000000000000001 /* {slug} */ = {{
			isa = PBXNativeTarget;
			buildConfigurationList = A80000000000000000000002;
			buildPhases = (A60000000000000000000001, A30000000000000000000001, A70000000000000000000001);
			buildRules = ();
			dependencies = ();
			name = {slug};
			productName = {slug};
			productReference = A20000000000000000000000;
			productType = "com.apple.product-type.application";
		}};
		A60000000000000000000001 /* Sources */ = {{isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = (A10000000000000000000001); runOnlyForDeploymentPostprocessing = 0; }};
		A70000000000000000000001 /* Resources */ = {{isa = PBXResourcesBuildPhase; buildActionMask = 2147483647; files = (A10000000000000000000002, A10000000000000000000003); runOnlyForDeploymentPostprocessing = 0; }};
		A80000000000000000000001 = {{isa = XCConfigurationList; buildConfigurations = (AA0000000000000000000001, AA0000000000000000000002); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release; }};
		A80000000000000000000002 = {{isa = XCConfigurationList; buildConfigurations = (AA0000000000000000000003, AA0000000000000000000004); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release; }};
		A90000000000000000000000 = {{
			isa = PBXProject;
			attributes = {{BuildIndependentTargetsInParallel = 1; LastSwiftUpdateCheck = 1600; LastUpgradeCheck = 1600; }};
			buildConfigurationList = A80000000000000000000001;
			compatibilityVersion = "Xcode 14.0";
			developmentRegion = zh_CN;
			hasScannedForEncodings = 0;
			knownRegions = (zh_CN, en, Base);
			mainGroup = A40000000000000000000000;
			productRefGroup = A40000000000000000000002;
			projectDirPath = "";
			projectRoot = "";
			targets = (A50000000000000000000001);
		}};
		AA0000000000000000000001 /* Debug */ = {{isa = XCBuildConfiguration; buildSettings = {{CLANG_ENABLE_MODULES = YES; IPHONEOS_DEPLOYMENT_TARGET = 17.0; SDKROOT = iphoneos; SWIFT_OPTIMIZATION_LEVEL = "-Onone"; SWIFT_VERSION = 5.0; }}; name = Debug; }};
		AA0000000000000000000002 /* Release */ = {{isa = XCBuildConfiguration; buildSettings = {{CLANG_ENABLE_MODULES = YES; IPHONEOS_DEPLOYMENT_TARGET = 17.0; SDKROOT = iphoneos; SWIFT_COMPILATION_MODE = wholemodule; SWIFT_VERSION = 5.0; }}; name = Release; }};
		AA0000000000000000000003 /* Debug */ = {{isa = XCBuildConfiguration; buildSettings = {{ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon; CODE_SIGN_STYLE = Automatic; CURRENT_PROJECT_VERSION = 1; DEVELOPMENT_TEAM = {team_id}; GENERATE_INFOPLIST_FILE = NO; INFOPLIST_FILE = {slug}/Info.plist; IPHONEOS_DEPLOYMENT_TARGET = 17.0; MARKETING_VERSION = 1.0; PRODUCT_BUNDLE_IDENTIFIER = {bundle_id}; PRODUCT_NAME = "$(TARGET_NAME)"; SWIFT_VERSION = 5.0; TARGETED_DEVICE_FAMILY = 1; }}; name = Debug; }};
		AA0000000000000000000004 /* Release */ = {{isa = XCBuildConfiguration; buildSettings = {{ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon; CODE_SIGN_STYLE = Automatic; CURRENT_PROJECT_VERSION = 1; DEVELOPMENT_TEAM = {team_id}; GENERATE_INFOPLIST_FILE = NO; INFOPLIST_FILE = {slug}/Info.plist; IPHONEOS_DEPLOYMENT_TARGET = 17.0; MARKETING_VERSION = 1.0; PRODUCT_BUNDLE_IDENTIFIER = {bundle_id}; PRODUCT_NAME = "$(TARGET_NAME)"; SWIFT_VERSION = 5.0; TARGETED_DEVICE_FAMILY = 1; }}; name = Release; }};
	}};
	rootObject = A90000000000000000000000;
}}
''',
        encoding="utf-8",
    )

    install_cmd = out_dir / "一键安装到iPhone.command"
    install_cmd.write_text(
        f'''#!/bin/zsh
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
cp "$DIR/{userscript_path.name}" "$DIR/iOSApp/{slug}/flip_script.js"
cd "$DIR/iOSApp"
DEV_ID=$(xcrun devicectl list devices | awk '/available|connected/ && /iPhone/ {{for(i=1;i<=NF;i++) if($i ~ /^[0-9A-F-]{{36}}$/) {{print $i; exit}}}}')
if [[ -z "$DEV_ID" ]]; then
  echo "未检测到已配对连接的 iPhone，请解锁手机并连上同一网络或数据线后再试。"
  exit 1
fi
UDID=$(xcodebuild -project {slug}.xcodeproj -scheme {slug} -showdestinations 2>/dev/null | awk -F'id:' '/platform:iOS,/ && !/Simulator/ && !/placeholder/ {{split($2,a,","); gsub(/ /,"",a[1]); print a[1]; exit}}')
DEST="${{UDID:+id=$UDID}}"
DEST="${{DEST:-generic/platform=iOS}}"
echo "正在签名编译《{app_name}》($DEST)..."
rm -rf /tmp/{slug.lower()}-ios-build
xcodebuild -project {slug}.xcodeproj -scheme {slug} -configuration Release -destination "$DEST" -derivedDataPath /tmp/{slug.lower()}-ios-build -allowProvisioningUpdates build | tail -n 8
echo "正在无线推送到 iPhone ($DEV_ID)..."
xcrun devicectl device install app --device "$DEV_ID" "/tmp/{slug.lower()}-ios-build/Build/Products/Release-iphoneos/{slug}.app"
sleep 1
xcrun devicectl device process launch --terminate-existing --device "$DEV_ID" {bundle_id} || true
rm -rf /tmp/{slug.lower()}-ios-build
echo "✅ 《{app_name}》已安装到你的 iPhone！"
''',
        encoding="utf-8",
    )
    os.chmod(install_cmd, 0o755)


def main():
    ap = argparse.ArgumentParser(description="一键生成反转翻译三端桌面 App 套件")
    ap.add_argument("--preset", choices=sorted(PRESETS.keys()), help="使用内置平台预设")
    ap.add_argument("--config", help="自定义平台 JSON 路径")
    ap.add_argument("--out", required=True, help="输出文件夹路径")
    ap.add_argument("--icon-from", default="", help="可选：原平台图标路径（自动反转颜色）")
    ap.add_argument("--build-mac", action="store_true", help="直接编译生成 Mac 桌面独立 .app")
    args = ap.parse_args()

    if args.config:
        cfg = json.loads(Path(args.config).read_text(encoding="utf-8"))
    elif args.preset:
        cfg = dict(PRESETS[args.preset])
    else:
        raise SystemExit("请指定 --preset 或 --config")

    if args.icon_from:
        cfg["icon_invert_from"] = args.icon_from

    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    (out_dir / "platform.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    icons = generate_icons(cfg, out_dir)

    userscript_path = out_dir / f"{cfg['app_name']}.user.js"
    userscript_path.write_text(build_core_js(cfg, mode="native"), encoding="utf-8")

    write_chrome_extension(cfg, icons["icons_dir"], out_dir)
    write_mac_app(cfg, icons["icons_dir"], userscript_path, out_dir, build_now=args.build_mac)
    write_ios_app(cfg, icons["ios_1024"], userscript_path, out_dir)

    print(f"🎉 已生成《{cfg['app_name']}》全套工程 -> {out_dir}")


if __name__ == "__main__":
    main()
