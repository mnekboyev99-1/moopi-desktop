// node --test extension/test/start.test.js — what Claude knows at the start of a conversation (0.9.16). One
// person, 05.12.2026: "the old MOOPI was smart; this one's knowledge is not the same, its memory is weak".
// Claude in Desktop started with a page of rules and a line to open four memory files itself; now MOOPI's
// standing rules and its ready picture of the user stand at the end of the work folder's CLAUDE.md.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

// The work folder is ~/MOOPI: this file's home is a folder of its own, so the real one is never touched.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'moopi-start-'));
process.env.HOME = home; process.env.USERPROFILE = home;
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

const start = require('../start');
const template = fs.readFileSync(path.join(__dirname, '..', 'workspace', 'CLAUDE.md'), 'utf8');
const vars = { language: "o'zbek tili (lotin)", timezone: 'Asia/Tashkent', subscription: '' };
const RULES = '# MOOPI maslahatchining ish qoidalari\n\n## How you help\n- Candour first, no flattery.';
const STATE = "# Hozirgi holat\n\nIsm: Rustam\n\n# xotira/saboqlar.md\n- 2026-12-01: Narxni so'ramasdan o'zgartirma\n— xotira/saboqlar.md tugadi —\n- Narx: $100 va $& belgisi, $1 ham";

test('the bundled page: its placeholders, the tools by name, and nothing left unfilled', () => {
  for (const mark of ['{language}', '{timezone}', '{start}', '{subscription}']) assert.ok(template.includes(mark), mark);
  const page = start.compose(template, { ...vars, start: null });
  assert.doesNotMatch(page, /\{(language|timezone|start|subscription|rules|state)\}/);
  // MOOPI's tools are named, with what each is for: in 179 tool calls one person's Claude used none of them.
  for (const tool of ['search_knowledge', 'read_conversation', 'list_files', 'open_file', 'create_task', 'connection_get', 'query_tracker',
    'create_routine', 'telegram_read_messages', 'instagram_inbox', 'pending_requests', 'sheet_read'])
    assert.ok(page.includes('`' + tool + '`'), tool);
  assert.match(page, /select:mcp__moopi__<nom>/);
  assert.match(page, /qayta so'rama/);            // never ask again what was already told
  assert.match(page, /«Eslab qol», «yozib qo'y»/); // "remember this" is written down in the same answer
});

test('without MOOPI\'s answer the page tells Claude to read the memory files itself; with it, the rules and the picture follow', () => {
  const bare = start.compose(template, { ...vars, start: null });
  assert.ok(bare.includes(start.FALLBACK) && !bare.includes(start.READY));
  assert.ok(!bare.includes('# Hozirgi holat'));
  for (const empty of [{ rules: RULES, state: '' }, { rules: RULES, state: '   ' }, { rules: RULES }, {}])
    assert.strictEqual(start.compose(template, { ...vars, start: empty }), bare);

  const page = start.compose(template, { ...vars, start: { rules: RULES, state: STATE } });
  assert.ok(page.includes(start.READY) && !page.includes(start.FALLBACK));
  assert.ok(page.startsWith(bare.slice(0, bare.indexOf('## Suhbat boshida'))));
  assert.ok(page.endsWith(RULES + '\n\n' + STATE + '\n'));       // after the bundled page, in this order
  assert.ok(page.includes('- Narx: $100 va $& belgisi, $1 ham')); // memory text is joined on as it is
  assert.ok(page.includes("Uning tili: o'zbek tili (lotin)."));
});

test('the kept answer is one account\'s: another account, or nobody, gets none', () => {
  const file = path.join(home, 'store', 'start.json');
  assert.strictEqual(start.load(file, 2), null); // nothing kept yet
  start.save(file, 2, { rules: RULES, state: STATE });
  const kept = start.load(file, 2);
  assert.deepStrictEqual([kept.user, kept.rules, kept.state], [2, RULES, STATE]);
  assert.strictEqual(start.load(file, 5), null);
  assert.strictEqual(start.load(file, null), null);
  assert.strictEqual(start.load(file, undefined), null);
  fs.writeFileSync(file, '{ broken');
  assert.strictEqual(start.load(file, 2), null);
  start.forget(file); start.forget(file);
  assert.strictEqual(fs.existsSync(file), false);
});

test('asking MOOPI: an older server (404) and an ended sign-in (401) are no answer, not an error; a failure is one', async () => {
  const api = { base: 'https://moopi.uz/api', token: 'app-token' };
  const seen = [];
  const answer = (status, body) => async (url, opts) => { seen.push([url, opts.headers.Authorization]); return { status, ok: status >= 200 && status < 300, json: async () => body }; };
  assert.deepStrictEqual(await start.ask(api, answer(200, { rules: RULES, state: STATE })), { rules: RULES, state: STATE });
  assert.deepStrictEqual(seen[0], ['https://moopi.uz/api/desktop/start', 'Bearer app-token']);
  assert.strictEqual(await start.ask(api, answer(404, { detail: 'Not Found' })), null);
  assert.strictEqual(await start.ask(api, answer(401, {})), null);
  assert.strictEqual(await start.ask(api, answer(200, { rules: RULES })), null); // not the shape: nothing kept
  await assert.rejects(start.ask(api, answer(500, {})), /HTTP 500/);
});

// ---------- in the window (extension.js) ----------
const anything = () => new Proxy(function () {}, { get: (_, k) => (k === 'then' ? undefined : anything()), apply: () => anything() });
const vscode = new Proxy({
  version: '1.143.1', env: { appName: 'MOOPI Desktop', language: 'uz' },
  extensions: { getExtension: () => undefined, all: [] },
  workspace: new Proxy({ getConfiguration: () => ({ get: (k, d) => d }) }, { get: (o, k) => (k in o ? o[k] : anything()) }),
}, { get: (o, k) => (k in o ? o[k] : anything()) });
const load = Module._load;
Module._load = function (request, ...rest) { return request === 'vscode' ? vscode : load.call(this, request, ...rest); };
const ext = require('../extension')._test;
Module._load = load;

const state = {};
const context = { globalState: { get: (k) => state[k], update: async (k, v) => { state[k] = v; } }, globalStorageUri: { fsPath: path.join(home, 'storage') },
  extensionUri: { fsPath: path.join(__dirname, '..') }, extension: { packageJSON: { version: '0.9.16' } } };
const api = { base: 'https://moopi.uz/api', token: 'app-token', me: { id: 2, language: 'uz', timezone: 'Asia/Tashkent', billing: 'shared' } };
let served = { status: 200, body: { rules: RULES, state: STATE } }, asked = 0;
test.before(() => {
  ext.setErrorApi(null, '0.9.16'); // nothing is reported from here
  global.fetch = async (url) => {
    if (String(url).endsWith('/desktop/start')) { asked += 1; if (served.fail) throw new TypeError('fetch failed'); return { status: served.status, ok: served.status === 200, json: async () => served.body }; }
    return { status: 200, ok: true, json: async () => ({}), text: async () => '' };
  };
});
test.after(() => { global.fetch = async () => { throw new Error('tests never reach the network'); }; });
const page = () => fs.readFileSync(path.join(home, 'MOOPI', 'CLAUDE.md'), 'utf8');

test('the work folder\'s page: MOOPI\'s answer is kept and written in; a failure leaves the last one; signed out, it is gone', async () => {
  fs.mkdirSync(path.join(home, 'MOOPI'), { recursive: true });
  await ext.writeClaudeMd(context, api);
  assert.ok(page().includes(start.FALLBACK) && !page().includes('# Hozirgi holat')); // before MOOPI's first answer

  await ext.refreshStart(context, api, true);
  assert.strictEqual(asked, 1);
  assert.ok(page().includes(start.READY));
  assert.ok(page().endsWith(RULES + '\n\n' + STATE + '\n'));
  assert.strictEqual(start.load(ext.startFile(context), 2).state, STATE);

  // Asked again within a minute without need (the window came to the front): not asked.
  await ext.refreshStart(context, api, false);
  assert.strictEqual(asked, 1);

  // The memory changed: the new picture replaces the old.
  served = { status: 200, body: { rules: RULES, state: STATE + '\n- 2026-12-05: yangi qoida' } };
  await ext.refreshStart(context, api, true);
  assert.ok(page().endsWith('- 2026-12-05: yangi qoida\n'));

  // The connection is away, then an older server: the last answer stays on the page.
  served = { fail: true };
  await ext.refreshStart(context, api, true);
  served = { status: 404, body: { detail: 'Not Found' } };
  await ext.refreshStart(context, api, true);
  assert.ok(page().endsWith('- 2026-12-05: yangi qoida\n'));

  // Another account at this computer never gets the first one's picture.
  await ext.writeClaudeMd(context, { ...api, me: { ...api.me, id: 5 } });
  assert.ok(page().includes(start.FALLBACK) && !page().includes('Ism: Rustam'));
  // Signed out: the same.
  await ext.writeClaudeMd(context, { ...api, token: null, me: null });
  assert.ok(page().includes(start.FALLBACK) && !page().includes('Ism: Rustam'));
  await ext.refreshStart(context, { ...api, token: null, me: null }, true); // nobody to ask for
  assert.strictEqual(asked, 4);
});

test('an answer that comes after the window became another account\'s, or nobody\'s, is dropped', async () => {
  const realFetch = global.fetch;
  const live = { base: api.base, token: 'token-a', me: { ...api.me, id: 7 } };
  let release; const held = new Promise((r) => { release = r; });
  global.fetch = async (url) => { if (!String(url).endsWith('/desktop/start')) return realFetch(url); await held; return { status: 200, ok: true, json: async () => ({ rules: RULES, state: '# Hozirgi holat\n\nIsm: A-hisob' }) }; };
  try {
    // Account A's request is on its way; the window becomes account B's.
    let asking = ext.refreshStart(context, live, true);
    live.token = 'token-b'; live.me = { ...api.me, id: 8 };
    release(); await asking;
    assert.strictEqual(start.load(ext.startFile(context), 8), null);
    assert.strictEqual(start.load(ext.startFile(context), 7), null);
    assert.ok(!page().includes('A-hisob'));
    // Signed out while it was on its way: nothing kept, nothing thrown.
    live.token = 'token-a'; live.me = { ...api.me, id: 7 };
    let release2; const held2 = new Promise((r) => { release2 = r; });
    global.fetch = async () => { await held2; return { status: 200, ok: true, json: async () => ({ rules: RULES, state: '# Hozirgi holat\n\nIsm: A-hisob' }) }; };
    asking = ext.refreshStart(context, live, true);
    live.token = null; live.me = null;
    release2(); await asking;
    assert.strictEqual(start.load(ext.startFile(context), 7), null);
  } finally { global.fetch = realFetch; }
});

test('a server fault is reported once in a run and not asked about again for half an hour', async () => {
  const before = ext.ownErrors.length, askedBefore = asked;
  served = { status: 500, body: {} };
  await ext.refreshStart(context, api, true);
  assert.strictEqual(asked, askedBefore + 1);
  assert.strictEqual(ext.ownErrors.length, before + 1);
  assert.match(ext.ownErrors.at(-1), /start: .*HTTP 500/);
  await ext.refreshStart(context, api, true); // five minutes on, the window in front, the memory changed…
  await ext.refreshStart(context, api, true);
  assert.strictEqual(asked, askedBefore + 1);
  assert.strictEqual(ext.ownErrors.length, before + 1);
});
