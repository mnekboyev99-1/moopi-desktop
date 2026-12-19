// node --test extension/test — the memory sync, the index, the Stop hook and the settings (no VS Code needed).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const m = require('../memory');

test('a change on one side goes to the other; on both, this copy wins; first meeting goes to the newer', () => {
  const h = (t) => m.hash(t);
  const local = { 'a.md': { text: 'A2', mtime: 0 }, 'b.md': { text: 'B', mtime: 0 }, 'c.md': { text: 'C2', mtime: 0 },
    'new.md': { text: 'N', mtime: 0 }, 'gone-there.md': { text: 'G', mtime: 0 }, 'both.md': { text: 'old', mtime: Date.parse('2026-11-07T10:00:00Z') } };
  const remote = { 'a.md': { at: '1' }, 'b.md': { at: '2' }, 'c.md': { at: '9' }, 'theirs.md': { at: '1' }, 'gone-here.md': { at: '1' },
    'both.md': { at: '2026-11-07T11:00:00' } };
  const state = { 'a.md': { hash: h('A1'), at: '1' }, 'b.md': { hash: h('B'), at: '1' }, 'c.md': { hash: h('C1'), at: '1' },
    'gone-there.md': { hash: h('G'), at: '1' }, 'gone-here.md': { hash: h('X'), at: '1' }, 'old.md': { hash: 'x', at: '1' } };
  const ops = Object.fromEntries(m.plan(local, remote, state).map((o) => [o.rel, o.op + (o.conflict ? '!' : '')]));
  assert.deepStrictEqual(ops, { 'a.md': 'push', 'b.md': 'pull', 'c.md': 'push!', 'new.md': 'push', 'theirs.md': 'pull',
    'gone-there.md': 'deleteLocal', 'gone-here.md': 'deleteRemote', 'old.md': 'forget', 'both.md': 'pull' });
});

test('only plain .md files under /memories/ are kept in the folder', () => {
  assert.strictEqual(m.relOf('/memories/odamlar/akmal.md'), 'odamlar/akmal.md');
  for (const bad of ['/memories/../x.md', '/memories/.hidden.md', '/memories/a.txt', '/etc/x.md', '/memories/a//b.md']) assert.strictEqual(m.relOf(bad), null, bad);
});

test('the index names every file once, and adds a line for a file it does not mention', () => {
  const files = { 'saboqlar.md': { text: '# Saboqlar va qoidalar\n' }, 'narx.md': { text: '---\nname: narx\ndescription: Non narxi 6000\n---\nx' } };
  const first = m.indexText(null, files);
  assert.match(first, /\[saboqlar\]\(saboqlar\.md\) — Saboqlar va qoidalar/);
  assert.match(first, /\[narx\]\(narx\.md\) — Non narxi 6000/);
  assert.strictEqual(m.indexText(first, files), null);
  const more = m.indexText(first, { ...files, 'odamlar.md': { text: '# Odamlar\n' } });
  assert.ok(more.startsWith(first) && more.endsWith('- [odamlar](odamlar.md) — Odamlar\n'));
});

test('a reminder comes after several messages without a memory write, not after a write or a reminder', () => {
  const dir = path.join(os.homedir(), 'MOOPI', 'xotira');
  const user = (text, extra = {}) => JSON.stringify({ type: 'user', message: { role: 'user', content: text }, ...extra });
  const write = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: path.join(dir, 'odamlar.md') } }] } });
  const elsewhere = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: path.join(os.homedir(), 'MOOPI', 'tayyor', 'x.md') } }] } });
  const mcp = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__moopi__memory', input: { command: 'insert' } }] } });
  const result = JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] } });
  const four = [user('1'), user('2'), result, user('3'), user('<command-name>/usage</command-name>'), user('4')];
  assert.strictEqual(m.messagesSinceMemory(four, dir), 4);
  assert.strictEqual(m.messagesSinceMemory([...four.slice(0, 3), write, user('5')], dir), 1);
  assert.strictEqual(m.messagesSinceMemory([...four, mcp], dir), 0);
  assert.strictEqual(m.messagesSinceMemory([...four, elsewhere], dir), 4);
  assert.strictEqual(m.messagesSinceMemory([...four, user('Stop hook feedback:\n' + m.nudgeText(4), { isMeta: true }), user('6')], dir), 1);
  assert.strictEqual(m.messagesSinceMemory([user('summary', { isCompactSummary: true }), user('7')], dir), 1);
});

test("Claude Code's local settings point at the folder and keep the person's own entries", () => {
  const before = { permissions: { allow: ['Bash(ls)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo hi' }, { type: 'http', url: 'http://127.0.0.1:47821/stop', headers: { 'X-Moopi-Hook': 'old' } }] }] } };
  const s = m.localSettings(before, 'http://127.0.0.1:47822/stop', 'tok');
  assert.strictEqual(s.autoMemoryDirectory, '~/MOOPI/xotira');
  assert.strictEqual(s.autoDreamEnabled, true);
  assert.deepStrictEqual(s.permissions, before.permissions);
  assert.deepStrictEqual(s.hooks.Stop, [{ hooks: [{ type: 'command', command: 'echo hi' }] },
    { hooks: [{ type: 'http', url: 'http://127.0.0.1:47822/stop', headers: { 'X-Moopi-Hook': 'tok' }, timeout: 10 }] }]);
  assert.deepStrictEqual(m.localSettings(s, 'http://127.0.0.1:47822/stop', 'tok'), s);
  // 0.9.24: the hook after a write, beside the person's own; an older address of ours is replaced, not doubled
  const own = { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo done' }] };
  const moved = m.localSettings({ hooks: { PostToolUse: [own, { matcher: 'Write|Edit', hooks: [{ type: 'http', url: 'http://127.0.0.1:47821/wrote', headers: { 'X-Moopi-Hook': 'old' } }] }] } }, 'http://127.0.0.1:47823/stop', 'tok');
  assert.deepStrictEqual(moved.hooks.PostToolUse, [own,
    { matcher: 'Write|Edit', hooks: [{ type: 'http', url: 'http://127.0.0.1:47823/wrote', headers: { 'X-Moopi-Hook': 'tok' }, timeout: 10 }] }]);
  assert.deepStrictEqual(s.hooks.PostToolUse, [{ matcher: 'Write|Edit', hooks: [{ type: 'http', url: 'http://127.0.0.1:47822/wrote', headers: { 'X-Moopi-Hook': 'tok' }, timeout: 10 }] }]);
});

test('the briefing time becomes a UTC cron line', () => {
  assert.strictEqual(m.cronFor('07:00', 'Asia/Tashkent'), '0 2 * * *');
  assert.strictEqual(m.cronFor('03:30', 'Asia/Tashkent'), '30 22 * * *');
  assert.strictEqual(m.cronFor('08:15', 'Europe/Moscow'), '15 5 * * *');
});

/** MOOPI's memory API, in memory. */
function fakeApi(files) {
  let clock = 0;
  const tick = () => `2026-11-07T12:00:${String(++clock).padStart(2, '0')}`;
  const rows = Object.fromEntries(Object.entries(files).map(([p, c]) => [p, { content: c, at: tick() }]));
  const fixed = new Set(['/memories/README.md', '/memories/saboqlar.md']);
  const api = { token: 't', me: { id: 7 }, rows, log: [],
    async get(p) {
      if (p === '/memory') return Object.entries(rows).map(([path, r]) => ({ path, size: r.content.length, updated_by: 'user', updated_at: r.at }));
      const q = decodeURIComponent(p.split('path=')[1]);
      return { path: q, content: rows[q].content };
    },
    async request(method, p, body) {
      api.log.push(method + ' ' + p.split('?')[0]);
      if (method === 'PUT') { rows[body.path] = { content: body.content, at: tick() }; return body; }
      const q = decodeURIComponent(p.split('path=')[1]);
      if (fixed.has(q)) throw new Error('fixed');
      delete rows[q]; return { ok: true };
    } };
  api.edit = (p, c) => { rows[p] = { content: c, at: tick() }; };
  return api;
}
function store() { let v = null; return { get: () => v, set: async (x) => { v = JSON.parse(JSON.stringify(x)); } }; }

test("the folder and MOOPI's memory stay the same both ways, and nothing MOOPI keeps is lost", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xotira-'));
  const api = fakeApi({ '/memories/README.md': '# Bilim bazasi tuzilmasi\n', '/memories/saboqlar.md': '# Saboqlar\n', '/memories/odamlar.md': '# Odamlar\n' });
  const sync = new m.MemorySync({ root, api, store: store() });
  await sync.sync();
  assert.strictEqual(fs.readFileSync(path.join(root, 'odamlar.md'), 'utf8'), '# Odamlar\n');
  assert.match(fs.readFileSync(path.join(root, 'MEMORY.md'), 'utf8'), /\(saboqlar\.md\)/);
  assert.ok(api.rows['/memories/MEMORY.md'], 'the index goes up too');
  // Claude writes a new fact file and edits one; the app edits another
  fs.mkdirSync(path.join(root, 'mijozlar'));
  fs.writeFileSync(path.join(root, 'mijozlar', 'akmal.md'), '# Akmal\n\n- 20 qop, 07.11.2026\n');
  fs.writeFileSync(path.join(root, 'odamlar.md'), '# Odamlar\n\n- Ravshan — omborchi\n');
  api.edit('/memories/saboqlar.md', '# Saboqlar\n\n- Narxni so\'mda yoz\n');
  await sync.sync();
  assert.strictEqual(api.rows['/memories/mijozlar/akmal.md'].content, '# Akmal\n\n- 20 qop, 07.11.2026\n');
  assert.match(api.rows['/memories/odamlar.md'].content, /Ravshan/);
  assert.match(fs.readFileSync(path.join(root, 'saboqlar.md'), 'utf8'), /so'mda/);
  assert.match(api.rows['/memories/MEMORY.md'].content, /mijozlar\/akmal\.md/);
  // a sync with nothing new sends nothing
  const before = api.log.length;
  await sync.sync();
  assert.strictEqual(api.log.length, before);
  // deleted here: deleted there — except a file MOOPI keeps, which comes back
  fs.rmSync(path.join(root, 'odamlar.md'));
  fs.rmSync(path.join(root, 'saboqlar.md'));
  await sync.sync();
  assert.ok(!api.rows['/memories/odamlar.md']);
  assert.match(fs.readFileSync(path.join(root, 'saboqlar.md'), 'utf8'), /so'mda/);
  // deleted in the app: gone from the folder
  delete api.rows['/memories/mijozlar/akmal.md'];
  await sync.sync();
  assert.ok(!fs.existsSync(path.join(root, 'mijozlar', 'akmal.md')));
  // another account signs in: the folder is moved aside, never deleted
  api.me = { id: 8 };
  await sync.sync();
  const aside = fs.readdirSync(path.dirname(root)).filter((n) => n.startsWith(path.basename(root) + '-7-'));
  assert.strictEqual(aside.length, 1);
  fs.rmSync(root, { recursive: true, force: true });
  for (const n of aside) fs.rmSync(path.join(path.dirname(root), n), { recursive: true, force: true });
});

test("another account on the same computer: its folder is moved aside whole — and while it cannot be, nothing is synced", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moopi-two-'));
  const root = path.join(dir, 'xotira');
  const kept = store();
  // the first person: their rules and a file of their own, both newer here than anything MOOPI has for the second
  const first = fakeApi({ '/memories/saboqlar.md': '# Saboqlar\n\n- Birinchi odamning qoidasi\n', '/memories/mijozlar/akmal.md': '# Akmal\n' });
  const theirs = new m.MemorySync({ root, api: first, store: kept });
  await theirs.sync();
  fs.writeFileSync(path.join(root, 'saboqlar.md'), '# Saboqlar\n\n- Birinchi odamning qoidasi\n- yana biri\n');
  const second = fakeApi({ '/memories/saboqlar.md': '# Saboqlar\n\n- Ikkinchi odamning qoidasi\n' });
  second.me = { id: 8 };
  let told = 0; const logged = [];
  const sync = new m.MemorySync({ root, api: second, store: kept, onStuck: () => { told += 1; }, log: (where) => logged.push(where) });
  const asides = () => fs.readdirSync(dir).filter((n) => n.startsWith('xotira-7-'));
  const rename = fs.renameSync;
  try {
    // the folder cannot be moved (Windows: a file in it is open in another program): no sync at all, said once
    fs.renameSync = (from, to) => { if (from === root) { const e = new Error('EPERM: operation not permitted, rename'); e.code = 'EPERM'; throw e; } return rename(from, to); };
    await sync.sync();
    await sync.sync();
    assert.deepStrictEqual(second.log, [], "nothing of the first person's went up into the second account");
    assert.match(second.rows['/memories/saboqlar.md'].content, /Ikkinchi/);
    assert.match(fs.readFileSync(path.join(root, 'saboqlar.md'), 'utf8'), /yana biri/, 'and nothing of theirs was overwritten here');
    assert.ok(fs.existsSync(path.join(root, 'mijozlar', 'akmal.md')));
    assert.strictEqual(kept.get().user, 7, "the folder is still known as the first account's");
    assert.strictEqual(told, 1);
    assert.strictEqual(logged.length, 1);
    assert.deepStrictEqual(asides(), []);
    // the first person back in on the folder that stayed: an ordinary sync, and nothing of theirs is deleted
    const before = Object.keys(first.rows).length;
    await theirs.sync();
    assert.match(first.rows['/memories/saboqlar.md'].content, /yana biri/);
    assert.strictEqual(Object.keys(first.rows).length, before);
    assert.ok(!first.log.some((l) => l.startsWith('DELETE')));
  } finally { fs.renameSync = rename; }
  // it can be moved (the window was opened again): whole, under the first account's number; the second starts clean
  await sync.sync();
  assert.strictEqual(asides().length, 1);
  const aside = path.join(dir, asides()[0]);
  assert.match(fs.readFileSync(path.join(aside, 'saboqlar.md'), 'utf8'), /yana biri/);
  assert.strictEqual(fs.readFileSync(path.join(aside, 'mijozlar', 'akmal.md'), 'utf8'), '# Akmal\n');
  assert.match(fs.readFileSync(path.join(root, 'saboqlar.md'), 'utf8'), /Ikkinchi/);
  assert.ok(!fs.existsSync(path.join(root, 'mijozlar', 'akmal.md')));
  assert.ok(!second.rows['/memories/mijozlar/akmal.md'], "the first person's file is not in the second account");
  assert.ok(!/Birinchi/.test(second.rows['/memories/saboqlar.md'].content));
  assert.strictEqual(kept.get().user, 8);
  assert.match(first.rows['/memories/saboqlar.md'].content, /Birinchi/, "and the first account's memory in MOOPI was not touched");
  assert.strictEqual(told, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the Stop hook answers Claude Code on 127.0.0.1, with the token only', async () => {
  const projects = path.join(os.homedir(), '.claude', 'projects', 'moopi-hook-test');
  fs.mkdirSync(projects, { recursive: true });
  const file = path.join(projects, 's.jsonl');
  fs.writeFileSync(file, ['a', 'b', 'c', 'd'].map((t) => JSON.stringify({ type: 'user', message: { content: t } })).join('\n') + '\n');
  const started = await m.startHookServer({ token: 'tok', memoryDir: '/x', port: 0, isOn: () => true, log: () => {} });
  const url = `http://127.0.0.1:${started.port}/stop`;
  const post = (body, token = 'tok') => fetch(url, { method: 'POST', headers: { 'X-Moopi-Hook': token }, body: JSON.stringify(body) });
  const r = await post({ transcript_path: file, stop_hook_active: false });
  const j = await r.json();
  assert.strictEqual(j.decision, 'block');
  assert.ok(j.reason.startsWith(m.MARK));
  assert.deepStrictEqual(await (await post({ transcript_path: file, stop_hook_active: true })).json(), {});
  assert.deepStrictEqual(await (await post({ transcript_path: '/etc/passwd.jsonl' })).json(), {});
  assert.strictEqual((await post({ transcript_path: file }, 'wrong')).status, 403);
  started.server.close();
  fs.rmSync(projects, { recursive: true, force: true });
});

// ---------- 0.9.24: what Claude is told at the write ----------
const filler = (n, seed = 0) => Array.from({ length: n }, (_, i) => 'gap' + seed + '-' + i).join(' ');
test('after a write into the memory folder Claude is told of a line, a section or a file grown too long — and of nothing else', () => {
  const today = '2026-12-19';
  const small = '# Narxlar\n\n- non 6000\n- sut 12000\n';
  assert.strictEqual(m.writeNote('narxlar.md', small, [small], today), null);
  // 19.12.2026: one line that Claude went on adding to.
  const line = '- 2-qadam: ' + filler(900);
  const file = '# Ish\n\n## 2026-12-18 — ish\n\n- 1-qadam: qisqa\n' + line + '\n- 3-qadam: qisqa\n';
  assert.ok(line.length > m.LONG_LINE);
  const added = line.slice(-200);
  const said = m.writeNote('ish-yoriqnomasi.md', file, [added], today);
  assert.strictEqual(said.kind, 'line');
  assert.ok(said.text.startsWith(m.MARK) && said.text.includes('xotira/ish-yoriqnomasi.md') && said.text.includes(String(line.length).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')), said.text);
  assert.match(said.text, /## 2026-12-19 14:30/);
  assert.strictEqual(m.writeNote('ish-yoriqnomasi.md', file, ['- 3-qadam: qisqa'], today), null, 'a write elsewhere in the file says nothing of the old long line');
  assert.strictEqual(m.writeNote('ish-yoriqnomasi.md', file, [file], today).kind, 'line', 'the whole file written at once');
  // One dated section of many ordinary lines.
  const section = '## 2026-12-18 — ish\n\n' + Array.from({ length: 80 }, (_, i) => `- ${i}: ${filler(60, i)}\n`).join('');
  const log = '# Ish\n\n## 2026-12-17 — kecha\n\n- bir\n\n' + section;
  assert.ok(section.length > m.LONG_ENTRY && log.length < 60000);
  const e = m.writeNote('ish-yoriqnomasi.md', log, ['- 79: ' + filler(60, 79)], today);
  assert.strictEqual(e.kind, 'entry');
  assert.match(e.text, /"## 2026-12-18 — ish" bo'limi/);
  assert.strictEqual(m.writeNote('ish-yoriqnomasi.md', log, ['- bir'.padEnd(12, ' ') + 'yo‘q'], today), null);
  assert.strictEqual(m.writeNote('ish-yoriqnomasi.md', log, ['## 2026-12-17 — kecha'], today), null, 'the short section was written in');
  // A topic file without dates: nothing moves its old part away.
  const topic = '# Ombor tartibi\n\n' + Array.from({ length: 140 }, (_, i) => `- ${i}: ${filler(60, i)}\n`).join('');
  assert.ok(topic.length > 60000);
  const t = m.writeNote('ombor.md', topic, ['- 139: ' + filler(60, 139)], today);
  assert.strictEqual(t.kind, 'file');
  assert.match(t.text, /yangi fayl ochiladi/);
  assert.strictEqual(m.writeNote('saboqlar.md', topic, [topic], today), null);
  // A long dated file with short sections: the sync moves the old ones by itself.
  const many = '# K\n\n' + Array.from({ length: 30 }, (_, i) => `## 2026-12-${String(i % 19 + 1).padStart(2, '0')} ~10:0${i % 10} — ish ${i}\n\n- ${filler(300, i)}\n\n`).join('');
  assert.ok(many.length > 60000);
  assert.strictEqual(m.writeNote('ish-yoriqnomasi.md', many, ['## 2026-12-19 ~10:08 — ish 18'], today), null);
  // The archive is not written in.
  const arch = m.writeNote('arxiv/ish-yoriqnomasi-2026-12-2.md', '# x\n\n## 2026-12-18 — ish\n\n- yangi\n', ['- yangi qator qo‘shildi'], today);
  assert.strictEqual(arch.kind, 'archive');
  assert.match(arch.text, /xotira\/ish-yoriqnomasi\.md/);
});

test('the PostToolUse hook answers for a file of the memory folder only, reads it from the disk, and says a thing once in ten minutes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moopi-wrote-'));
  const root = path.join(dir, 'xotira');
  fs.mkdirSync(path.join(root, 'ish'), { recursive: true });
  const line = '- qadam: ' + filler(900);
  const file = path.join(root, 'ish', 'reja.md');
  fs.writeFileSync(file, '# Reja\n\n' + line + '\n');
  fs.writeFileSync(path.join(dir, 'boshqa.md'), '# X\n\n' + line + '\n');
  const said = new Map();
  const edit = (p, extra = {}) => ({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: p, old_string: 'x', new_string: line.slice(-300) }, ...extra });
  const first = m.wroteAnswer(edit(file), root, said, 1000);
  assert.strictEqual(first.hookSpecificOutput.hookEventName, 'PostToolUse');
  assert.ok(first.hookSpecificOutput.additionalContext.includes('xotira/ish/reja.md'));
  assert.ok(first.hookSpecificOutput.additionalContext.length < 2000);
  assert.deepStrictEqual(m.wroteAnswer(edit(file), root, said, 1000 + 9 * 60000), {}, 'not again within ten minutes');
  assert.ok(m.wroteAnswer(edit(file), root, said, 1000 + 11 * 60000).hookSpecificOutput);
  assert.deepStrictEqual(m.wroteAnswer(edit(path.join(dir, 'boshqa.md')), root, new Map()), {}, 'not a memory file');
  assert.deepStrictEqual(m.wroteAnswer(edit(path.join(root, '..', 'boshqa.md')), root, new Map()), {});
  assert.deepStrictEqual(m.wroteAnswer(edit(path.join(root, 'yoq.md')), root, new Map()), {}, 'no such file');
  assert.deepStrictEqual(m.wroteAnswer({ tool_name: 'Bash', tool_input: { command: 'ls' } }, root, new Map()), {});
  assert.deepStrictEqual(m.wroteAnswer({ tool_name: 'Write', tool_input: {} }, root, new Map()), {});
  assert.ok(m.wroteAnswer({ tool_name: 'Write', tool_input: { file_path: file, content: 'what the tool said, not what stands there' } }, root, new Map()).hookSpecificOutput);
  if (process.platform === 'win32') assert.ok(m.wroteAnswer(edit(file.toUpperCase().replace(/\//g, '\\')), root, new Map()).hookSpecificOutput, 'Windows: another case, backslashes');

  let on = true;
  // A port of its own: on the one the Stop hook's test has just left, fetch would write into that server's closed line.
  const port = await new Promise((resolve) => { const s = require('net').createServer(); s.listen(0, '127.0.0.1', () => { const n = s.address().port; s.close(() => resolve(n)); }); });
  const started = await m.startHookServer({ token: 'tok', memoryDir: root, port, isOn: () => on, log: () => {} });
  assert.strictEqual(started.port, port);
  try {
    const post = (body, token = 'tok') => fetch(`http://127.0.0.1:${started.port}/wrote`, { method: 'POST', headers: { 'X-Moopi-Hook': token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await (await post(edit(file))).json();
    assert.ok(j.hookSpecificOutput.additionalContext.startsWith(m.MARK));
    assert.deepStrictEqual(await (await post(edit(file))).json(), {}, 'the server remembers what it said');
    assert.strictEqual((await post(edit(file), 'wrong')).status, 403);
    const second = path.join(root, 'ish', 'reja-2.md');
    fs.writeFileSync(second, '# Reja 2\n\n' + line + '\n');
    on = false;
    assert.deepStrictEqual(await (await post(edit(second))).json(), {}, 'signed out of MOOPI: nothing is said');
    on = true;
    assert.ok((await (await post(edit(second))).json()).hookSpecificOutput);
  } finally { started.server.close(); }
  fs.rmSync(dir, { recursive: true, force: true });
});
