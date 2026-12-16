// The window's settings file: written by one hand at a time, and freed when it is stuck (0.9.20; the owner's Windows, 16.12.2026).
const test = require('node:test');
const assert = require('node:assert');
const { make } = require('../settings.js');

const URI = 'vscode-userdata:/c:/Users/a/AppData/Roaming/MOOPI Desktop/User/settings.json';
/** A window as VS Code behaves: `stuck` = an unsaved copy stands in the way of every write. */
function window({ stuck = false, tab = false, revertable = true } = {}) {
  const w = { values: {}, writes: [], kept: [], closed: 0, atOnce: 0, most: 0, stuck, others: 0 };
  const doc = { get isDirty() { return w.stuck; }, uri: { scheme: 'vscode-userdata', path: URI.slice(16), toString: () => URI }, getText: () => '{ "left": 1 }' };
  let tabs = tab ? [{ input: { uri: doc.uri } }, { input: { viewType: 'moopi.app' } }] : [{ input: { viewType: 'moopi.app' } }];
  w.vscode = {
    ConfigurationTarget: { Global: 1 },
    workspace: {
      get textDocuments() { return [{ isDirty: true, uri: { scheme: 'file', path: '/x/settings.json', toString: () => 'file:/x/settings.json' } }, doc]; },
      getConfiguration: () => ({
        inspect: (key) => (key.startsWith('claudeCode.') ? { key } : { key, defaultValue: 'd', globalValue: w.values[key] }),
        update: async (key, value) => {
          w.most = Math.max(w.most, ++w.atOnce); await new Promise((r) => setImmediate(r)); w.atOnce--;
          if (key.startsWith('claudeCode.')) { w.others++; throw new Error('not a registered configuration'); }
          if (w.onWrite) w.onWrite(key);
          if (w.stuck) throw new Error('Unable to write into user settings because the file has unsaved changes.');
          w.values[key] = value; w.writes.push(key);
        },
      }),
    },
    window: {
      activeTextEditor: undefined,
      showTextDocument: async (d) => { w.vscode.window.activeTextEditor = { document: d }; if (!tabs.some((x) => x.input.uri)) tabs = [...tabs, { input: { uri: d.uri } }]; },
      tabGroups: { get all() { return [{ tabs }]; }, close: async (x) => { tabs = tabs.filter((y) => y !== x); w.closed++; } },
    },
    commands: { executeCommand: async (c) => { assert.strictEqual(c, 'workbench.action.files.revert'); if (revertable) w.stuck = false; } },
  };
  w.tabs = () => tabs.length;
  return w;
}
const own = (w, now) => make({ vscode: w.vscode, keepCopy: (text) => w.kept.push(text), pause: async () => {}, now });

test('only what differs is written, one after another, whoever asks', async () => {
  const w = window(), s = own(w);
  w.values['a'] = false;
  const [x, y] = await Promise.all([s.write([['a', false], ['b', 1], ['c', { m: [1] }]]), s.write([['b', 2], ['c', { m: [1] }]])]);
  assert.deepStrictEqual([x, y], [[], []]);
  assert.deepStrictEqual(w.writes, ['b', 'c', 'b']);
  assert.strictEqual(w.most, 1);
  assert.deepStrictEqual(w.kept, []);
});

test('a copy left unsaved by an earlier run is kept aside, let go and its tab closed; then everything is written', async () => {
  const w = window({ stuck: true, tab: true });
  assert.deepStrictEqual(await own(w).write([['a', 1], ['b', 2]]), []);
  assert.deepStrictEqual(w.values, { a: 1, b: 2 });
  assert.deepStrictEqual(w.kept, ['{ "left": 1 }']);
  assert.strictEqual(w.closed, 1);
  assert.strictEqual(w.tabs(), 1); // MOOPI's own page stays
});

test('it gets stuck in the middle, with no tab, long after the start: freed the same way', async () => {
  const w = window(); let now = 0; const s = own(w, () => now); now = 3600 * 1000;
  w.onWrite = (key) => { if (key === 'b' && !w.kept.length) w.stuck = true; };
  assert.deepStrictEqual(await s.write([['a', 1], ['b', 2], ['c', 3]]), []);
  assert.deepStrictEqual(w.values, { a: 1, b: 2, c: 3 });
});

test('a file the person has open and is writing in is left alone', async () => {
  const w = window({ stuck: true, tab: true }); let now = 0; const s = own(w, () => now); now = 3600 * 1000;
  const failed = await s.write([['a', 1]]);
  assert.deepStrictEqual(failed.map((f) => [f.key, f.busy]), [['a', true]]);
  assert.strictEqual(w.stuck, true); assert.deepStrictEqual(w.kept, []);
});

test('a setting of an extension that is not installed is tried once and does not stop the rest', async () => {
  const w = window();
  const failed = await own(w).write([['claudeCode.focusView', true], ['a', 1]]);
  assert.deepStrictEqual(failed.map((f) => [f.key, f.busy]), [['claudeCode.focusView', false]]);
  assert.strictEqual(w.others, 1); assert.deepStrictEqual(w.values, { a: 1 });
});
