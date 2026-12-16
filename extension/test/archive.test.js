// node --test extension/test — the diary's and the decisions' old entries move into arxiv/, and none is lost.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const a = require('../archive');
const m = require('../memory');

const day = (i) => new Date(Date.UTC(2026, 11, 16) - i * 86400000).toISOString().slice(0, 10);
const words = (n, seed) => Array.from({ length: n }, (_, i) => 'so‘z' + seed + '-' + i).join(' ');
/** [n] decisions, the newest at the top (one person's file) or at the bottom (another's), three a day. */
function decisions(n, top = true, size = 90) {
  const list = Array.from({ length: n }, (_, i) => `- ${day(Math.floor(i / 3))} ~14:${String(59 - (i % 60)).padStart(2, '0')} — qaror ${i}: ${words(size, i)}\n  - sababi ${i}\n`);
  return '# Qarorlar\n\n(sana — qaror — sababi — natijasi)\n\n' + (top ? list : list.reverse()).join('');
}
function diary(n) {
  return '# Ish kundaligi\n\nEng yangisi tepada.\n\n' + Array.from({ length: n }, (_, i) =>
    `## ${day(Math.floor(i / 4))} ~1${i % 10}:00 — ish ${i}\n\n- 2026-11-${String(1 + (i % 28)).padStart(2, '0')} dagi reja: ${words(60, i)}\n- Davom etish: ${i}\n\n`).join('');
}
const entries = (t) => a.parse(t).filter((b) => b.kind === 'entry').map((b) => b.text.trim());

test('the blocks of a file are the file, character for character', () => {
  for (const t of [decisions(40), decisions(40, false), diary(50), diary(5).replace(/\n/g, '\r\n'), '# X\n- 2026-12-01 a\n## Doimiy\nmatn\n- 2026-11-01 b']) {
    assert.strictEqual(a.parse(t).map((b) => b.text).join(''), t);
  }
  assert.strictEqual(a.parse('# Narxlar\n\n- non 6000\n'), null);
});

test('the newest entries stay, the rest is in the archives by month, every one word for word', () => {
  for (const [rel, text] of [['qarorlar.md', decisions(160)], ['qarorlar.md', decisions(160, false)], ['kundalik.md', diary(190)]]) {
    assert.ok(text.length > 100000, String(text.length));
    const r = a.split(rel, { [rel]: text, 'odamlar.md': '# Odamlar\n' });
    assert.ok(r.main.length < a.KEEP + 500 && r.main.length > a.KEEP / 2, String(r.main.length));
    for (const p of Object.values(r.parts)) assert.ok(p.length < a.PART + 2000, String(p.length));
    const left = entries(r.main), moved = Object.values(r.parts).flatMap(entries);
    assert.deepStrictEqual([...left, ...moved].sort(), entries(text).sort());
    const date = (e) => /\d{4}-\d\d-\d\d/.exec(e)[0];
    assert.ok(left.map(date).sort()[0] >= moved.map(date).sort().pop(), 'what stays is newer than what went');
    assert.deepStrictEqual(left, entries(text).filter((e) => left.includes(e)), 'in the order it had');
    assert.match(r.main, /^# (Qarorlar|Ish kundaligi)\n/);
    for (const name of Object.keys(r.parts)) { assert.ok(r.main.includes(name)); assert.strictEqual(m.safeRel(name), true); }
    for (const [name, p] of Object.entries(r.parts)) for (const e of entries(p)) assert.ok(name.includes(date(e).slice(0, 7)), name);
  }
});

test('a file that is short, has no dated entries, or one entry only is left alone', () => {
  assert.strictEqual(a.split('qarorlar.md', { 'qarorlar.md': decisions(20) }), null);
  assert.strictEqual(a.split('qarorlar.md', { 'qarorlar.md': '# Q\n\n' + words(20000, 1) }), null);
  assert.strictEqual(a.split('qarorlar.md', { 'qarorlar.md': '# Q\n\n- 2026-12-01 ' + words(20000, 1) }), null);
});

test('a section without a date stays in the file', () => {
  const t = diary(140).replace('## ' + day(20), '## Doimiy eslatma\n\nBuni unutma.\n\n## ' + day(20));
  const r = a.split('kundalik.md', { 'kundalik.md': t });
  assert.match(r.main, /## Doimiy eslatma\n\nBuni unutma\./);
  assert.ok(!Object.values(r.parts).join('').includes('Doimiy eslatma'));
});

test('months of work: run after run the file stays small and everything written is still there, once', () => {
  for (const top of [true, false]) {
    const files = { 'qarorlar.md': '# Qarorlar\n\n' };
    const all = [];
    for (let i = 0; i < 400; i++) {
      const d = new Date(Date.UTC(2026, 9, 20) + Math.floor(i / 6) * 86400000).toISOString().slice(0, 10);
      const e = `- ${d} 1${i % 10}:00 — qaror ${i}: ${words(150, i)}`;
      all.push(e);
      const t = files['qarorlar.md'];
      const at = a.parse(t) ? a.parse(t)[0].text.length : t.length;
      files['qarorlar.md'] = top ? t.slice(0, at) + e + '\n' + t.slice(at) : t + e + '\n';
      const r = a.split('qarorlar.md', files);
      if (r) { files['qarorlar.md'] = r.main; Object.assign(files, r.parts); }
      assert.ok(files['qarorlar.md'].length < a.OVER + 4000);
    }
    const found = Object.values(files).flatMap(entries);
    assert.deepStrictEqual(found.slice().sort(), all.slice().sort());
    for (const t of Object.values(files)) assert.ok(t.length < 100000, String(t.length));
    assert.ok(Object.keys(files).length > 8);
    assert.strictEqual(files['qarorlar.md'].split(a.POINTER).length, 2, 'one line about the archives');
  }
});

test('entries written on the other side are put in at their time; an edited or an archived one is not put twice', () => {
  const e = (d, t, x) => `## ${d} ${t} — ${x} haqida uzun sarlavhali yozuv\n\n- ${x} bo'ldi\n\n`;
  const A = e('2026-12-16', '19:40', 'ombor'), B = e('2026-12-16', '09:00', 'filial'), C = e('2026-12-14', '10:00', 'shartnoma');
  const phone = e('2026-12-16', '22:00', 'telefon'), noon = e('2026-12-15', '12:00', 'tushlik');
  const head = '# Ish kundaligi\n\n';
  assert.strictEqual(a.merge(head + A + B + C, head + phone + B + noon + C), head + phone + A + B + noon + C);
  assert.strictEqual(a.merge(head + C + B + A, head + C + noon + B + phone), head + C + noon + B + A + phone); // the newest at the bottom
  assert.strictEqual(a.merge(head + A + B, head + B.replace("filial bo'ldi", "filial ochildi") + A), null, 'the same entry, edited here');
  assert.strictEqual(a.merge(head + A, head + A + C, [head + C]), null, 'it is in the archive already');
  assert.strictEqual(a.merge(head + A, '# Boshqa\n\nmatn\n'), null);
  assert.strictEqual(a.merge(head, head + A + B), head + A + B);
  // a bare date begins many entries: told apart by the whole text
  assert.strictEqual(a.merge('# K\n\n## 2026-12-16\n\nbir\n', '# K\n\n## 2026-12-16\n\nikki\n').split('## 2026-12-16').length, 3);
  // the last line without its end
  assert.strictEqual(a.merge('# Q\n\n- 2026-12-15 — biznes qarori: narx oshadi, barcha filialda', '# Q\n\n- 2026-12-14 — eski qaror: ombor soat 9 da ochiladi\n'),
    '# Q\n\n- 2026-12-15 — biznes qarori: narx oshadi, barcha filialda\n- 2026-12-14 — eski qaror: ombor soat 9 da ochiladi\n');
});

// ---------- in the folder ----------
function api0(rows) {
  let clock = Date.parse('2026-12-16T10:00:00Z');
  const tick = () => new Date(clock += 1000).toISOString().replace('Z', '');
  const r = {}; for (const [p, c] of Object.entries(rows)) r[p] = { content: c, at: tick() };
  return { token: 't', me: { id: 2 }, rows: r,
    edit: (p, c) => { r[p] = { content: c, at: tick() }; },
    get: async (p) => (p === '/memory' ? Object.entries(r).map(([path_, v]) => ({ path: path_, updated_at: v.at })) : { content: r[decodeURIComponent(p.split('path=')[1])].content }),
    request: async (method, p, body) => {
      if (method !== 'PUT') { delete r[decodeURIComponent(p.split('path=')[1])]; return {}; }
      if (body.content.length > 100000) throw new Error('HTTP 422');
      r[body.path] = { content: body.content, at: tick() }; return body;
    } };
}
function store() { let v = null; return { get: () => v, set: async (x) => { v = JSON.parse(JSON.stringify(x)); } }; }
const old = (file) => { const t = new Date(Date.now() - 10 * 60000); fs.utimesSync(file, t, t); };
async function folder(text) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xotira-'));
  const api = api0({ '/memories/qarorlar.md': text, '/memories/saboqlar.md': '# Saboqlar\n' });
  const logged = [];
  const sync = new m.MemorySync({ root, api, store: store(), log: (where, e) => { if (e) logged.push(where + ': ' + e.message); } });
  await sync.sync();
  return { root, api, sync, logged, file: path.join(root, 'qarorlar.md'), all: () => Object.entries(api.rows).filter(([p]) => p.includes('qarorlar')).flatMap(([, v]) => entries(v.content)) };
}

test('16.12.2026 as it was: a file past the limit that could not go up gets there, with everything in it', async () => {
  const f = await folder(decisions(20));
  const big = decisions(160);
  assert.ok(big.length > 100000);
  fs.writeFileSync(f.file, big); // just written: past the limit it does not wait for a quiet minute
  await f.sync.sync();
  assert.deepStrictEqual(f.logged, []);
  assert.deepStrictEqual(f.all().sort(), entries(big).sort());
  for (const v of Object.values(f.api.rows)) assert.ok(v.content.length < 100000);
  assert.strictEqual(fs.readFileSync(f.file, 'utf8'), f.api.rows['/memories/qarorlar.md'].content);
  assert.match(f.api.rows['/memories/MEMORY.md'].content, /\(arxiv\/qarorlar-2026-1\d(-\d)?\.md\) — Qarorlar arxivi/);
  const kept = fs.readdirSync(path.join(f.root, '.zaxira'));
  assert.strictEqual(kept.length, 1);
  assert.strictEqual(fs.readFileSync(path.join(f.root, '.zaxira', kept[0]), 'utf8'), big);
  assert.ok(!Object.keys(f.api.rows).some((p) => p.includes('zaxira')), 'the copy stays on the computer');
  const before = JSON.stringify(f.api.rows);
  await f.sync.sync();
  assert.strictEqual(JSON.stringify(f.api.rows), before, 'nothing more to do');
  fs.rmSync(f.root, { recursive: true, force: true });
});

test('what the phone wrote meanwhile comes down first; a file being written in waits', async () => {
  const text = decisions(90);
  assert.ok(text.length > a.OVER && text.length < 100000, String(text.length));
  const f = await folder(text);
  assert.strictEqual(fs.readFileSync(f.file, 'utf8'), text, 'it has just been written: not now');
  old(f.file);
  const phone = text.replace('- ' + day(0), `- ${day(0)} 20:00 — telefondan yozilgan\n- ${day(0)}`);
  f.api.edit('/memories/qarorlar.md', phone);
  await f.sync.sync();
  assert.strictEqual(fs.readFileSync(f.file, 'utf8'), phone);
  old(f.file);
  await f.sync.sync();
  assert.ok(f.api.rows['/memories/qarorlar.md'].content.length < a.KEEP + 500);
  assert.deepStrictEqual(f.all().sort(), entries(phone).sort());
  assert.match(f.api.rows['/memories/qarorlar.md'].content, /telefondan yozilgan/);
  fs.rmSync(f.root, { recursive: true, force: true });
});

test('a run cut off after the archives were written, before the file was cut, puts nothing twice', async () => {
  const f = await folder(decisions(20));
  const big = decisions(160);
  fs.writeFileSync(f.file, big);
  const real = fs.writeFileSync;
  fs.writeFileSync = (p, ...rest) => { if (p === f.file) throw new Error('EBUSY'); return real(p, ...rest); };
  try { await f.sync.sync(); } finally { fs.writeFileSync = real; }
  assert.strictEqual(fs.readFileSync(f.file, 'utf8'), big);
  assert.ok(f.logged.some((l) => /archive/.test(l)));
  await f.sync.sync();
  assert.deepStrictEqual(f.all().sort(), entries(big).sort());
  fs.rmSync(f.root, { recursive: true, force: true });
});

test('22:00 on 16.12.2026: MOOPI wrote in the diary on the server while the file here was stuck — both are kept', async () => {
  for (const size of [160, 60]) { // past the limit, and an ordinary one
    const f = await folder(decisions(40));
    const big = decisions(size);
    const ours = big.replace('- ' + day(0), `- ${day(0)} 21:30 — shu kompyuterda yozilgan qaror\n- ${day(0)}`);
    const theirs = `- ${day(0)} 22:00 — serverda MOOPI yozgan qaror`;
    f.api.edit('/memories/qarorlar.md', decisions(40).replace('- ' + day(0), theirs + '\n- ' + day(0)));
    fs.writeFileSync(f.file, ours);
    await f.sync.sync();
    assert.deepStrictEqual(f.logged, []);
    assert.deepStrictEqual(f.all().sort(), [...entries(ours), theirs].sort());
    const main = f.api.rows['/memories/qarorlar.md'].content;
    assert.ok(main.indexOf('serverda MOOPI') < main.indexOf('shu kompyuterda') && main.indexOf('serverda MOOPI') > 0);
    assert.strictEqual(fs.readFileSync(f.file, 'utf8'), main);
    const before = JSON.stringify(f.api.rows);
    await f.sync.sync();
    assert.strictEqual(JSON.stringify(f.api.rows), before);
    fs.rmSync(f.root, { recursive: true, force: true });
  }
});

test('two computers on one account move the same old entries at the same time: nothing is lost or doubled', async () => {
  const one = await folder(decisions(80));
  const root2 = fs.mkdtempSync(path.join(os.tmpdir(), 'xotira2-'));
  const two = new m.MemorySync({ root: root2, api: one.api, store: store() });
  await two.sync();
  const file2 = path.join(root2, 'qarorlar.md');
  const grown = (who, n) => decisions(110).replace('- ' + day(0), Array.from({ length: n }, (_, i) => `- ${day(0)} 2${i}:00 — ${who} kompyuterda yozilgan ${i}-qaror`).join('\n') + '\n- ' + day(0));
  fs.writeFileSync(one.file, grown('birinchi', 2)); fs.writeFileSync(file2, grown('ikkinchi', 3));
  old(one.file); old(file2);
  for (let i = 0; i < 4; i++) { await one.sync.sync(); old(one.file); await two.sync(); old(file2); }
  const want = new Set([...entries(grown('birinchi', 2)), ...entries(grown('ikkinchi', 3))]);
  assert.deepStrictEqual(one.all().sort(), [...want].sort());
  assert.strictEqual(fs.readFileSync(one.file, 'utf8'), fs.readFileSync(file2, 'utf8'));
  fs.rmSync(one.root, { recursive: true, force: true }); fs.rmSync(root2, { recursive: true, force: true });
});
