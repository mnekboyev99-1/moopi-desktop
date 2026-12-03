// node --test extension/test/upload.test.js — the work folders' files going to MOOPI (0.9.13). Seen 28.11.2026 on a
// Windows computer: every file Claude wrote into tayyor/ first existed as "<name>.tmp.<process>.<letters>"; 2.5 s
// later that name was gone, the person got "could not upload" and the owner a "Yangi xato".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const shown = [];
const anything = () => new Proxy(function () {}, { get: (_, k) => (k === 'then' ? undefined : anything()), apply: () => anything() });
const vscode = new Proxy({
  version: '1.143.1', env: { appName: 'MOOPI Desktop', language: 'uz' },
  extensions: { getExtension: () => undefined, all: [] },
  window: new Proxy({ showInformationMessage: (m) => { shown.push(['info', m]); }, showWarningMessage: (m) => { shown.push(['warn', m]); },
    showErrorMessage: (m) => { shown.push(['error', m]); }, setStatusBarMessage: () => {} }, { get: (o, k) => (k in o ? o[k] : anything()) }),
}, { get: (o, k) => (k in o ? o[k] : anything()) });
const load = Module._load;
Module._load = function (request, ...rest) { return request === 'vscode' ? vscode : load.call(this, request, ...rest); };
const ext = require('../extension')._test;
Module._load = load;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moopi-upload-'));
const state = {};
const context = { globalState: { get: (k) => state[k], update: async (k, v) => { state[k] = v; } }, globalStorageUri: { fsPath: path.join(dir, 'storage') },
  logUri: { fsPath: path.join(dir, 'logs') }, extension: { packageJSON: { version: '0.9.15' } } };
const api = { base: 'https://moopi.uz/api', token: 'app-token', post: async () => ({}) };
let calls = [];
let nextId = 1000;
test.before(() => { global.fetch = async (url, opts = {}) => { const p = String(url).replace('https://moopi.uz/api', ''); calls.push([opts.method || 'GET', p]); return { ok: true, status: 200, json: async () => (p.startsWith('/files') ? { id: ++nextId } : {}), text: async () => '' }; }; ext.setErrorApi(api, '0.9.13'); });
// The real fetch is NOT put back: a reported failure sends its log report three seconds later, after the tests
// are over — with the real fetch that report went to moopi.uz and the owner got a "Yangi xato (sendLogs, darwin
// 0.9.13): HTTP 401" from this very file (28.11.2026). Whatever still runs after the tests meets a closed door.
test.after(() => { global.fetch = async () => { throw new Error('tests never reach the network'); }; fs.rmSync(dir, { recursive: true, force: true }); });
const settle = () => new Promise((r) => setTimeout(r, 30));

test('temporary names are never sent — Claude Code\'s own among them', () => {
  for (const name of ['Murod-aka-safar-cheklisti-2026-11-30.md.tmp.20424.b7f524036463', 'hisobot.xlsx.tmp.731.0a9fDe', 'x.tmp', '~$jadval.xlsx', '.DS_Store', 'video.mp4.crdownload', 'a.part', '.x.swp'])
    assert.equal(ext.temporaryName(name), true, name);
  for (const name of ['Murod-aka-safar-cheklisti-2026-11-30.md', 'reja.tmp.2026.docx', 'template.docx', 'tmp.pdf', 'hisobot.tmp.12.pdf'])
    assert.equal(ext.temporaryName(name), false, name);
  assert.equal(ext.wantsSync(context, path.join(dir, 'tayyor', 'hisobot.md.tmp.20424.b7f524036463')), false);
  assert.equal(ext.wantsSync(context, path.join(dir, 'tayyor', 'hisobot.md')), true);
});

test('a file that is gone before it is looked at is not an error: nothing sent, nothing shown', async () => {
  calls = []; shown.length = 0;
  await ext.uploadToMoopi(context, api, path.join(dir, 'tayyor', 'renamed-away.docx'));
  await settle();
  assert.deepEqual(calls, []);
  assert.deepEqual(shown, []);
});

test('a real file still goes up, once; a real failure is still told', async () => {
  calls = []; shown.length = 0;
  fs.mkdirSync(path.join(dir, 'tayyor'), { recursive: true });
  const file = path.join(dir, 'tayyor', 'hisobot.md'); fs.writeFileSync(file, '# Hisobot');
  await ext.uploadToMoopi(context, api, file);
  assert.deepEqual(calls, [['POST', '/files']]);
  assert.equal(shown.filter((s) => s[0] === 'info').length, 1);
  await ext.uploadToMoopi(context, api, file); // unchanged: not again
  assert.equal(calls.length, 1);

  const failed = path.join(dir, 'tayyor', 'katta.md'); fs.writeFileSync(failed, 'x');
  const ok = global.fetch;
  global.fetch = async (url, opts = {}) => (String(url).endsWith('/files') ? { ok: false, status: 500, text: async () => 'Internal Server Error' } : ok(url, opts));
  shown.length = 0;
  try { await ext.uploadToMoopi(context, api, failed); await settle(); } finally { global.fetch = ok; }
  assert.equal(shown.filter((s) => s[0] === 'warn').length, 1, 'the person is told the upload failed');
  assert.ok(calls.some((c) => c[1] === '/client/errors'), 'and so is MOOPI');
  assert.equal(state['moopi.uploaded'][failed], undefined, 'nothing is remembered of a failure: it is tried again');
});

// 0.9.15. One person, 03.12.2026, Windows: Claude copied four .html working files into tayyor/ beside the PDFs it
// had made from them. MOOPI does not keep that type ("HTTP 422 … Bu turdagi fayl qo'llab-quvvatlanmaydi"): four
// warnings for the person, a "Yangi xato (upload)" for the owner, and the same again at every start.
test('files of a type MOOPI does not keep: one calm notice for all of them, nothing reported, not offered again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  calls = []; shown.length = 0;
  const ok = global.fetch;
  global.fetch = async (url, opts = {}) => (/\/files(\?|$)/.test(String(url)) && opts.method === 'POST'
    ? (calls.push(['POST', String(url).replace('https://moopi.uz/api', '')]), { ok: false, status: 422, text: async () => '{"detail":"Bu turdagi fayl qo\'llab-quvvatlanmaydi."}' })
    : ok(url, opts));
  const names = ['yoriqnoma-1.html', 'yoriqnoma-2.html', 'yoriqnoma-3.html', 'yoriqnoma-4.html'];
  const paths = names.map((n) => path.join(dir, 'tayyor', n));
  try {
    for (const p of paths) fs.writeFileSync(p, '<h1>Yo\'riqnoma</h1>');
    for (const p of paths) await ext.uploadToMoopi(context, api, p);
    assert.equal(calls.filter((c) => c[1] === '/files').length, 4);
    assert.deepEqual(shown, [], 'nothing yet: the four are gathered');
    t.mock.timers.tick(1500);
    assert.equal(shown.length, 1, 'one notice for the four');
    assert.equal(shown[0][0], 'info');
    assert.match(shown[0][1], /yoriqnoma-1\.html, yoriqnoma-2\.html, yoriqnoma-3\.html va yana 1 ta/);
    assert.doesNotMatch(shown[0][1], /HTTP|422|detail/);
    assert.equal(calls.some((c) => c[1] === '/client/errors'), false, 'the owner is not told: nothing broke');

    // The next start looks over the folder again: the same files are not offered, nothing is said.
    calls = []; shown.length = 0;
    for (const p of paths) await ext.uploadToMoopi(context, api, p);
    t.mock.timers.tick(1500);
    assert.deepEqual(calls, []);
    assert.deepEqual(shown, []);

    // Claude saves one of them again: offered once more (the server's list may have grown), said no more.
    fs.writeFileSync(paths[0], '<h1>Yo\'riqnoma, 2</h1>'); fs.utimesSync(paths[0], new Date(), new Date(Date.now() + 5000));
    await ext.uploadToMoopi(context, api, paths[0]);
    t.mock.timers.tick(1500);
    assert.deepEqual(calls, [['POST', '/files']]);
    assert.deepEqual(shown, []);
  } finally { global.fetch = ok; }

  // The type is taken after all (a later server): the file goes up like any other and is remembered as sent.
  fs.writeFileSync(paths[1], '<h1>Yo\'riqnoma, yangi</h1>'); fs.utimesSync(paths[1], new Date(), new Date(Date.now() + 7000));
  calls = []; shown.length = 0;
  await ext.uploadToMoopi(context, api, paths[1]);
  assert.deepEqual(calls.filter((c) => c[1].startsWith('/files')), [['POST', '/files']]);
  assert.ok(Number.isInteger(state['moopi.uploaded'][paths[1]].id));
  assert.equal(state['moopi.uploaded'][paths[1]].no, undefined);
});

test('the work folder\'s rules tell Claude which files MOOPI keeps and to leave working files out of tayyor/', () => {
  const rules = fs.readFileSync(path.join(__dirname, '..', 'workspace', 'CLAUDE.md'), 'utf8');
  assert.match(rules, /MOOPI faqat shu turdagi fayllarni saqlaydi/);
  assert.match(rules, /Oraliq ishchi fayllarni[^]*?ko'chirma/);
});

test('a file saved again is sent as the newer version of the same file, not as one more', async () => {
  calls = []; shown.length = 0;
  const file = path.join(dir, 'tayyor', 'taqdimot.pptx');
  fs.writeFileSync(file, 'v1');
  await ext.uploadToMoopi(context, api, file);
  const first = state['moopi.uploaded'][file].id;
  assert.ok(Number.isInteger(first));
  assert.deepEqual(calls.filter((c) => c[1].startsWith('/files')), [['POST', '/files']]);

  fs.writeFileSync(file, 'v2 - tuzatilgan'); fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
  await ext.uploadToMoopi(context, api, file);
  assert.deepEqual(calls.filter((c) => c[1].startsWith('/files'))[1], ['POST', '/files?replaces=' + first]);
  const second = state['moopi.uploaded'][file].id;
  assert.notEqual(second, first);

  fs.writeFileSync(file, 'v3'); fs.utimesSync(file, new Date(), new Date(Date.now() + 9000));
  await ext.uploadToMoopi(context, api, file);
  assert.deepEqual(calls.filter((c) => c[1].startsWith('/files'))[2], ['POST', '/files?replaces=' + second]);
});

test('what an older version remembered (a time, no id) still works: sent once more, remembered with its id', async () => {
  calls = [];
  const file = path.join(dir, 'tayyor', 'eski.md'); fs.writeFileSync(file, 'eski');
  const m = fs.statSync(file).mtimeMs;
  state['moopi.uploaded'] = { ...state['moopi.uploaded'], [file]: m };
  await ext.uploadToMoopi(context, api, file);
  assert.deepEqual(calls.filter((c) => c[1].startsWith('/files')), [], 'unchanged since it was sent: nothing');
  fs.writeFileSync(file, 'yangi'); fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
  await ext.uploadToMoopi(context, api, file);
  assert.deepEqual(calls.filter((c) => c[1].startsWith('/files')), [['POST', '/files']], 'no id known yet: a plain upload');
  assert.ok(Number.isInteger(state['moopi.uploaded'][file].id));
});

