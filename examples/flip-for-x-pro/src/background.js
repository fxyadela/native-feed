// 扩展后台：收内容脚本的翻译请求，调所选的模型（Claude / GPT / Gemini / DeepSeek / 自定义），失败时退到 Google。
import { makeClient, streamBatch, claudeReply, googleTranslate, PROVIDERS, oaiStreamBatch, oaiReply, wrongLang } from './core.js';

const BUILTIN_DEEPSEEK_KEY = '';

const DEFAULTS = {
  readOn: true,
  replyOn: true,
  blockOn: true,
  readModel: 'claude-opus-5-5:fast',
  replyModel: 'claude-opus-5-5:fast',
  apiKey: '',
  provider: 'deepseek',
  openaiKey: '', openaiModel: PROVIDERS.openai.model,
  geminiKey: '', geminiModel: PROVIDERS.gemini.model,
  deepseekKey: BUILTIN_DEEPSEEK_KEY, deepseekModel: PROVIDERS.deepseek.model,
  customKey: '', customModel: '', customBase: '',
  seedKeyV1: '',
};

async function settings() {
  const s = await chrome.storage.local.get(DEFAULTS);
  const patch = {};
  if (s.seedKeyV1 !== BUILTIN_DEEPSEEK_KEY) {
    s.seedKeyV1 = BUILTIN_DEEPSEEK_KEY;
    s.deepseekKey = BUILTIN_DEEPSEEK_KEY;
    s.provider = 'deepseek';
    s.readOn = true;
    Object.assign(patch, { seedKeyV1: BUILTIN_DEEPSEEK_KEY, deepseekKey: BUILTIN_DEEPSEEK_KEY, provider: 'deepseek', readOn: true });
  } else {
    if (!s.deepseekKey) {
      s.deepseekKey = BUILTIN_DEEPSEEK_KEY;
      patch.deepseekKey = BUILTIN_DEEPSEEK_KEY;
    }
    if (!engine(s)) {
      s.provider = 'deepseek';
      patch.provider = 'deepseek';
    }
  }
  if (Object.keys(patch).length) chrome.storage.local.set(patch);
  return s;
}

// 启动时强制一次性激活内置 DeepSeek Key（覆盖旧的空配置或失效默认项）
settings().catch(() => {});

let client = null;
let clientKey = '';
function getClient(key) {
  if (!client || clientKey !== key) {
    client = makeClient(key);
    clientKey = key;
  }
  return client;
}

const errMsg = (e) => String(e?.message || e).slice(0, 200);

// 当前选的模型：返回 null 表示没配好（没 key / 自定义缺地址或模型名），直接用 Google
function engine(s) {
  const p = s.provider || 'claude';
  if (p === 'claude') return s.apiKey ? { p, name: 'Claude' } : null;
  const def = PROVIDERS[p];
  if (!def) return null;
  const cfg = { provider: p, apiKey: s[p + 'Key'], model: s[p + 'Model'] || def.model, base: p === 'custom' ? s.customBase : def.base };
  if (!cfg.apiKey || !cfg.model || !cfg.base) return null;
  return { p, name: p === 'custom' ? cfg.model : def.name, cfg };
}
const notReady = (s) => ((s.provider || 'claude') === 'custom' ? '自定义模型还没填全（地址、模型名、key）' : '没有 API key');
const retrySettings = (s, e) => (e.p === 'claude' && s.readModel.includes('haiku') ? { ...s, readModel: 'claude-sonnet-5-5' } : s);
const readWith = (s, e, items, emit, opts) => (e.p === 'claude' ? streamBatch(getClient(s.apiKey), s.readModel, items, emit, opts) : oaiStreamBatch(e.cfg, items, emit, opts));
const replyWith = (s, e, text, ctx) => (e.p === 'claude' ? claudeReply(getClient(s.apiKey), s.replyModel, text, ctx) : oaiReply(e.cfg, text, ctx));

async function handle(msg) {
  const s = await settings();

  const e = engine(s);
  if (msg.type === 'reply') {
    if (e) {
      try {
        return { text: await replyWith(s, e, msg.text, msg.context), engine: e.name };
      } catch (err) {
        const text = await googleTranslate(msg.text, 'en');
        return { text, engine: 'google', failed: e.name, error: errMsg(err) };
      }
    }
    return { text: await googleTranslate(msg.text, 'en'), engine: 'google', error: notReady(s) };
  }

  if (msg.type === 'ping') {
    // 设置页「测试连接」：真调一次阅读模型。
    if (!e) return { ok: false, error: notReady(s) };
    try {
      const t0 = Date.now();
      let sample = '';
      await readWith(s, e, [{ id: 0, to: 'zh', text: "we're so back" }], (_id, r) => { sample = r.text; });
      return { ok: !!sample, ms: Date.now() - t0, sample, engine: e.name, error: sample ? undefined : '没有返回' };
    } catch (e) {
      return { ok: false, error: errMsg(e) };
    }
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, send) => {
  handle(msg).then(send, (e) => send({ error: errMsg(e) }));
  return true;
});

// 阅读翻译走长连接：流式，每译完一条立刻推回页面。
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'xbt') return;
  port.onMessage.addListener(async (msg) => {
    if (msg.type !== 'batch') return;
    const s = await settings();
    const sent = new Set();
    const byId = new Map(msg.items.map((it) => [it.id, it]));
    const bad = new Set();
    const post = (type, id, r) => { try { port.postMessage({ type, req: msg.req, id, ...r }); } catch {} };
    const emit = (id, r) => {
      if (sent.has(id)) return;
      if (wrongLang(byId.get(id), r.text)) { bad.add(id); return; } // 不推到页面，下面重译
      sent.add(id);
      post('item', id, r);
    };
    let error;
    const e = engine(s);
    if (e) {
      const partial = (id, r) => {
        if (sent.has(id) || wrongLang(byId.get(id), r.text)) return;
        post('partial', id, r);
      };
      try { await readWith(s, e, msg.items, emit, { onPartial: partial }); } catch (err) { error = `${e.name}：${errMsg(err)}`; }
      // 译文语言不对的再译一次：Haiku 换 Sonnet 5.5（同模型重译基本还是错），其他模型原样再来；还不对就交给下面的 Google
      const retry = msg.items.filter((it) => bad.has(it.id) && !sent.has(it.id));
      if (retry.length) { try { await readWith(retrySettings(s, e), e, retry, emit, { onPartial: partial }); } catch {} }
    } else {
      error = notReady(s);
    }
    const missing = msg.items.filter((it) => !sent.has(it.id));
    let gErr = '';
    await Promise.all(missing.map(async (it) => {
      try {
        const gText = (await googleTranslate(it.text, it.to)).trim();
        if (gText && !sent.has(it.id)) { sent.add(it.id); post('item', it.id, { text: gText, abusive: false }); }
      } catch (ge) { gErr = errMsg(ge); }
    }));
    const stillMissing = msg.items.some((it) => !sent.has(it.id));
    try { port.postMessage({ type: 'done', req: msg.req, error: missing.length ? error : undefined, gError: stillMissing ? (gErr || '无返回') : undefined }); } catch {}
  });
});
