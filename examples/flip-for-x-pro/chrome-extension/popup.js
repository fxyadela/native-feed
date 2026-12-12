const BUILTIN_DEEPSEEK_KEY = '';
const LANG_OPTIONS = [
  { code: 'zh', label: '中文→英', tip: '中文帖子翻成英文（取消勾选则中文帖保持中文原文）' },
  { code: 'en', label: '英语', tip: '英语帖子翻成简体中文' },
  { code: 'ja', label: '日语', tip: '日语帖子翻成简体中文' },
  { code: 'ko', label: '韩语', tip: '韩语帖子翻成简体中文' },
  { code: 'de', label: '德语', tip: '德语帖子翻成简体中文' },
  { code: 'fr', label: '法语', tip: '法语帖子翻成简体中文' },
  { code: 'es', label: '西语', tip: '西班牙语帖子翻成简体中文' },
  { code: 'pt', label: '葡语', tip: '葡萄牙语帖子翻成简体中文' },
  { code: 'tr', label: '土语', tip: '土耳其语帖子翻成简体中文' },
  { code: 'ru', label: '俄语', tip: '俄语帖子翻成简体中文' },
  { code: 'ar', label: '阿语', tip: '阿拉伯语帖子翻成简体中文' },
  { code: 'other', label: '其他外语', tip: '意/荷/越/泰/印地/印尼/波兰等其他所有外语翻成简体中文' },
];
const DEFAULT_LANGS = LANG_OPTIONS.map((o) => o.code);
const FOREIGN_LANGS = DEFAULT_LANGS.filter((c) => c !== 'zh');
const DEFAULTS = {
  readOn: true, replyOn: true, blockOn: true, replyLang: 'follow', keepAuthors: [], enabledLangs: DEFAULT_LANGS, blockedCount: 0,
  provider: 'deepseek', readModel: 'claude-opus-5-5:fast', replyModel: 'claude-opus-5-5:fast', apiKey: '',
  openaiKey: '', openaiModel: 'gpt-6.2-sol', geminiKey: '', geminiModel: 'gemini-3.8-flash',
  deepseekKey: BUILTIN_DEEPSEEK_KEY, deepseekModel: 'deepseek-flash', customKey: '', customModel: '', customBase: '',
  seedKeyV1: '', xbtDiag: null,
};
const $ = (id) => document.getElementById(id);
const set = (o) => chrome.storage.local.set(o);
const NAMES = { claude: 'Claude', openai: 'GPT', gemini: 'Gemini', deepseek: 'DeepSeek', custom: '自定义' };

function status(text, kind) {
  const el = $('status');
  el.textContent = '';
  if (kind) {
    const b = document.createElement('b');
    b.textContent = kind === 'ok' ? '正常' : '没连上';
    if (kind !== 'ok') b.className = 'err';
    el.append(b);
  }
  el.append(text || '');
}

// ---------- 顶部状态 ----------
function showDiag(d) {
  const el = $('diag');
  if (!el) return;
  if (!d || !d.ts || Date.now() - d.ts > 5 * 60_000) {
    el.textContent = '页面状态：尚未检测到 x.com 页面脚本（请在 x.com 页面按 Cmd+R 刷新）';
    return;
  }
  const parts = [`${d.host || 'x.com'}`, `帖子 ${d.tweets || 0}/${d.articles || 0}`, `已译 ${d.rendered || 0}`, `归属地 ${d.locs || 0}`];
  if (!d.readOn) parts.push('开关已关');
  if (d.err) parts.push(`错误：${d.err}`);
  el.textContent = '页面状态：' + parts.join(' · ');
}

function showTop(s) {
  $('blocked').textContent = s.blockedCount || 0;
  $('keepN').textContent = (s.keepAuthors || []).length;
  $('pill').textContent = s.readOn ? '翻译开着' : '翻译关着';
  $('pill').classList.toggle('off', !s.readOn);
  showDiag(s.xbtDiag);
}

// ---------- 两页切换 ----------
function showTab(name) {
  document.querySelectorAll('[role=tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
  $('tab-main').hidden = name !== 'main';
  $('tab-model').hidden = name !== 'model';
  try { localStorage.setItem('xbtTab', name); } catch {}
}
document.querySelectorAll('[role=tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

// ---------- 分段选择 ----------
function showSeg(box, v) {
  box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
}
function showReplyLang(v) {
  showSeg($('replyLang'), v);
  $('replyLangHint').textContent = v === 'follow' ? '对方写中文就回中文' : '一律翻成英文再发';
}
$('replyLang').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  showReplyLang(b.dataset.v); set({ replyLang: b.dataset.v });
});

function showProvider(p) {
  showSeg($('provider'), p);
  document.querySelectorAll('[data-p]').forEach((el) => { el.hidden = el.dataset.p !== p; });
  status('');
}
$('provider').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  showProvider(b.dataset.v); set({ provider: b.dataset.v });
});

// ---------- 「需要翻译的语言」多选面板 ----------
let curLangSet = new Set(DEFAULT_LANGS);

function initLangGrid() {
  const grid = $('langGrid');
  grid.textContent = '';
  for (const opt of LANG_OPTIONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.lang = opt.code;
    b.textContent = opt.label;
    b.title = opt.tip;
    b.setAttribute('aria-pressed', 'true');
    b.addEventListener('click', () => {
      if (curLangSet.has(opt.code)) curLangSet.delete(opt.code);
      else curLangSet.add(opt.code);
      const next = DEFAULT_LANGS.filter((c) => curLangSet.has(c));
      showLangs(next);
      set({ enabledLangs: next });
    });
    grid.append(b);
  }
}
initLangGrid();

function showLangs(list) {
  const arr = Array.isArray(list) ? list : DEFAULT_LANGS;
  curLangSet = new Set(arr);
  $('langGrid').querySelectorAll('button').forEach((b) => {
    b.setAttribute('aria-pressed', String(curLangSet.has(b.dataset.lang)));
  });
  const n = curLangSet.size;
  const hint = $('langHint');
  if (n === 0) hint.textContent = '当前未选语种（所有帖子都看原文）';
  else if (n === DEFAULT_LANGS.length) hint.textContent = `全部 ${n} 种开启（外语→中，中文→英）`;
  else if (!curLangSet.has('zh') && n === FOREIGN_LANGS.length) hint.textContent = '仅翻外语（中文帖保持原文）';
  else hint.textContent = `已开启 ${n}/${DEFAULT_LANGS.length} 种 · 未勾选的保持原文`;
}

$('langPresets').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const p = b.dataset.preset;
  const next = p === 'foreign' ? [...FOREIGN_LANGS] : (p === 'none' ? [] : [...DEFAULT_LANGS]);
  showLangs(next);
  set({ enabledLangs: next });
});

// ---------- 「不翻译」名单 & 剪贴板粘贴桥接 ----------
const BIDI_RE = /[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
const RESERVED_PATHS = new Set([
  'home', 'explore', 'notifications', 'messages', 'search', 'settings', 'i', 'compose',
  'bookmarks', 'lists', 'communities', 'grok', 'jobs', 'tos', 'privacy', 'hashtag', 'intent', 'share',
]);

function extractHandle(raw) {
  const s = String(raw || '').replace(BIDI_RE, '').trim();
  if (!s) return '';
  const urlM = s.match(/(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:[/?#]|$)/i);
  if (urlM && !RESERVED_PATHS.has(urlM[1].toLowerCase())) return urlM[1].toLowerCase();
  const atAll = [...s.matchAll(/@([A-Za-z0-9_]{1,15})/g)];
  if (atAll.length) return atAll[atAll.length - 1][1].toLowerCase();
  const bare = s.replace(/^@/, '').trim().toLowerCase();
  if (/^[a-z0-9_]{1,15}$/.test(bare) && !RESERVED_PATHS.has(bare)) return bare;
  return '';
}

function addAuthorFromRaw(raw) {
  const a = extractHandle(raw);
  const input = $('addAuthor');
  if (!a) {
    input.value = '';
    input.placeholder = '格式不对（填 @handle 或主页链接）';
    setTimeout(() => { if (!input.value) input.placeholder = '＋ @handle 回车'; }, 2200);
    return false;
  }
  chrome.storage.local.get({ keepAuthors: [] }, (v) => {
    const list = Array.isArray(v.keepAuthors) ? v.keepAuthors : [];
    if (!list.includes(a)) set({ keepAuthors: [...list, a] });
  });
  input.value = '';
  input.placeholder = `已添加 @${a}`;
  setTimeout(() => { if (!input.value) input.placeholder = '＋ @handle 回车'; }, 1500);
  return true;
}

function showAuthors(list) {
  const box = $('authors');
  box.querySelectorAll('.tag, .empty').forEach((n) => n.remove());
  for (const a of (list || [])) {
    const t = document.createElement('span');
    t.className = 'tag';
    t.textContent = '@' + a;
    const x = document.createElement('button');
    x.textContent = '×';
    x.title = `移出名单，恢复翻译 @${a}`;
    x.addEventListener('click', () => chrome.storage.local.get({ keepAuthors: [] }, (v) => set({ keepAuthors: (v.keepAuthors || []).filter((h) => h !== a) })));
    t.append(x);
    box.insertBefore(t, $('addAuthor'));
  }
}

$('addAuthor').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  addAuthorFromRaw($('addAuthor').value);
});

$('addAuthor').addEventListener('paste', (e) => {
  const clip = e.clipboardData && e.clipboardData.getData('text');
  if (!clip) return;
  const h = extractHandle(clip);
  if (h) {
    e.preventDefault();
    $('addAuthor').value = '@' + h;
  }
});

async function readClipText() {
  try {
    return await navigator.clipboard.readText();
  } catch {
    if (chrome.permissions && chrome.permissions.request) {
      try {
        const ok = await chrome.permissions.request({ permissions: ['clipboardRead'] });
        if (ok) return await navigator.clipboard.readText();
      } catch {}
    }
    return '';
  }
}

$('pasteAuthor').addEventListener('click', async () => {
  const typed = $('addAuthor').value.trim();
  if (typed) { addAuthorFromRaw(typed); return; }
  const clip = await readClipText();
  if (clip && clip.trim()) {
    addAuthorFromRaw(clip);
    return;
  }
  $('addAuthor').focus();
  try { document.execCommand('paste'); } catch {}
  if ($('addAuthor').value.trim()) {
    addAuthorFromRaw($('addAuthor').value);
  } else {
    $('addAuthor').placeholder = '剪贴板为空或未授权';
    setTimeout(() => { if (!$('addAuthor').value) $('addAuthor').placeholder = '＋ @handle 回车'; }, 1800);
  }
});

// 修复 macOS 部分 Chromium 浏览器扩展弹窗不把系统菜单 Cmd+V/A/C/X 转发给输入框的问题
document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
  const el = document.activeElement;
  if (!el || el.tagName !== 'INPUT' || el.type === 'checkbox') return;
  const key = (e.key || '').toLowerCase();
  const code = e.code || '';
  if (code === 'KeyA' || key === 'a') {
    e.preventDefault();
    el.select();
    return;
  }
  if ((code === 'KeyC' || key === 'c') && el.type !== 'password') {
    const sel = el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0);
    if (sel && navigator.clipboard && navigator.clipboard.writeText) {
      e.preventDefault();
      navigator.clipboard.writeText(sel).catch(() => {});
    }
    return;
  }
  if ((code === 'KeyX' || key === 'x') && el.type !== 'password' && !el.readOnly && !el.disabled) {
    const s = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    if (end > s && navigator.clipboard && navigator.clipboard.writeText) {
      e.preventDefault();
      navigator.clipboard.writeText(el.value.slice(s, end)).catch(() => {});
      el.setRangeText('', s, end, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return;
  }
  if ((code === 'KeyV' || key === 'v') && !el.readOnly && !el.disabled) {
    if (navigator.clipboard && navigator.clipboard.readText) {
      e.preventDefault();
      const s = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? el.value.length;
      readClipText().then((clip) => {
        if (!clip) return;
        const clean = clip.replace(/[\r\n]+/g, ' ').trim();
        const toInsert = el.id === 'addAuthor' ? (extractHandle(clean) ? '@' + extractHandle(clean) : clean) : clean;
        el.setRangeText(toInsert, s, end, 'end');
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }).catch(() => {});
    }
  }
});

function hasActiveKey(s) {
  const p = s.provider || 'claude';
  if (p === 'claude') return Boolean(s.apiKey);
  if (p === 'custom') return Boolean(s.customKey && s.customModel && s.customBase);
  return Boolean(s[p + 'Key']);
}

// ---------- 读入设置 ----------
chrome.storage.local.get(DEFAULTS, (s) => {
  const patch = {};
  if (BUILTIN_DEEPSEEK_KEY && s.seedKeyV1 !== BUILTIN_DEEPSEEK_KEY) {
    s.seedKeyV1 = BUILTIN_DEEPSEEK_KEY;
    s.deepseekKey = BUILTIN_DEEPSEEK_KEY;
    s.provider = 'deepseek';
    s.readOn = true;
    Object.assign(patch, { seedKeyV1: BUILTIN_DEEPSEEK_KEY, deepseekKey: BUILTIN_DEEPSEEK_KEY, provider: 'deepseek', readOn: true });
  } else {
    if (BUILTIN_DEEPSEEK_KEY && !s.deepseekKey) { s.deepseekKey = BUILTIN_DEEPSEEK_KEY; patch.deepseekKey = BUILTIN_DEEPSEEK_KEY; }
    if (BUILTIN_DEEPSEEK_KEY && !hasActiveKey(s)) { s.provider = 'deepseek'; patch.provider = 'deepseek'; }
  }
  if (Object.keys(patch).length) set(patch);
  for (const id of ['readOn', 'replyOn', 'blockOn']) $(id).checked = s[id];
  showTop(s);
  showReplyLang(s.replyLang);
  showLangs(s.enabledLangs);
  showAuthors(s.keepAuthors);
  showProvider(s.provider);
  $('readModel').value = s.readModel;
  $('replyModel').value = s.replyModel;
  $('apiKey').value = s.apiKey;
  document.querySelectorAll('[data-key]').forEach((el) => { el.value = s[el.dataset.key] || ''; });
  let tab = 'main';
  try { tab = localStorage.getItem('xbtTab') || 'main'; } catch {}
  showTab(tab);
});

for (const id of ['readOn', 'replyOn', 'blockOn']) $(id).addEventListener('change', () => set({ [id]: $(id).checked }));
for (const id of ['readModel', 'replyModel']) $(id).addEventListener('change', () => set({ [id]: $(id).value }));
for (const ev of ['input', 'change']) {
  $('apiKey').addEventListener(ev, () => set({ apiKey: $('apiKey').value.trim() }));
  document.querySelectorAll('[data-key]').forEach((el) => el.addEventListener(ev, () => set({ [el.dataset.key]: el.value.trim() })));
}

chrome.storage.onChanged.addListener(() => chrome.storage.local.get(DEFAULTS, (s) => {
  showTop(s);
  showLangs(s.enabledLangs);
  showAuthors(s.keepAuthors);
}));

// ---------- 测试连接 ----------
// 自定义接口不在预先声明的域名里，要在点按钮时（用户手势）申请这个域名的访问权限
async function grantCustom() {
  if (!$('tab-model').querySelector('[data-p="custom"]:not([hidden])')) return true;
  let origin;
  try { origin = new URL(document.querySelector('[data-key="customBase"]').value.trim()).origin + '/*'; } catch { status('接口地址格式不对', 'err'); return false; }
  if (await chrome.permissions.contains({ origins: [origin] })) return true;
  // 不等用户点弹窗：很多兼容接口本身允许跨域，没授权也能连；连不上时测试结果会说明
  chrome.permissions.request({ origins: [origin] }).catch(() => {});
  return true;
}

$('test').addEventListener('click', async () => {
  // 先把还没失焦的输入存进去
  const pending = {};
  document.querySelectorAll('[data-key]').forEach((el) => { pending[el.dataset.key] = el.value.trim(); });
  pending.apiKey = $('apiKey').value.trim();
  await set(pending);
  if (!(await grantCustom())) return;
  $('test').disabled = true;
  status('测试中…');
  const r = await chrome.runtime.sendMessage({ type: 'ping' }).catch((e) => ({ error: String(e.message || e) }));
  $('test').disabled = false;
  if (r && r.ok) status(`${r.engine} · ${(r.ms / 1000).toFixed(1)} 秒 · 「${r.sample}」`, 'ok');
  else status((r && r.error) || '未知错误', 'err');
});
