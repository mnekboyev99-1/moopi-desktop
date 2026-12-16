// What Claude Code asks about the work folder is explained first, in the person's language (0.9.20; owner, 16.12.2026).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { explain, trusted, asks, QUESTION } = require('../trust.js');

const DIR = path.join(path.sep, 'home', 'a', 'MOOPI');
const HOME = path.join(path.sep, 'home', 'a');
const memory = () => { const m = new Map(); return { get: (k) => m.get(k), update: async (k, v) => { m.set(k, v); } }; };
const ext = (version = '2.1.347') => ({ extensionPath: '/ext', packageJSON: { version, main: './start.js' } });
const list = () => ['README.md', 'extension.js', 'package.json', 'start.js']; // as Claude Code is on the disk
function files(projects, code = `x="${QUESTION}"`) {
  const read = (f) => { read.calls.push(f); if (f.endsWith('.claude.json')) { if (projects === undefined) throw new Error('ENOENT'); return JSON.stringify({ oauthAccount: { emailAddress: 'a@b' }, projects }); } return f.endsWith('extension.js') ? code : 'require("./extension.js")'; };
  read.calls = []; return read;
}
function vscode() { const said = []; return { said, window: { showInformationMessage: async (title, options, ...buttons) => { said.push({ title, options, buttons }); } } }; }
const t = (k) => (k === 'trust_detail' ? 'papka {dir}' : k);

test('a folder is trusted when it, or one above it, was accepted in Claude Code; nothing else counts', () => {
  const yes = { hasTrustDialogAccepted: true };
  assert.strictEqual(trusted(DIR, HOME, files({ [DIR]: yes })), true);
  assert.strictEqual(trusted(DIR, HOME, files({ [HOME]: yes })), true);
  assert.strictEqual(trusted(DIR, HOME, files({ [DIR]: { hasTrustDialogAccepted: false }, [DIR + '2']: yes, '/home/a/MOO': yes })), false);
  assert.strictEqual(trusted(DIR, HOME, files(undefined)), false);
  assert.strictEqual(trusted(DIR, HOME, () => 'not json'), false);
});

test('it is explained once before the question, with the folder named, and again only the next day while it is not trusted', async () => {
  const v = vscode(), m = memory(), read = files({});
  let now = 1e12;
  const ask = () => explain({ vscode: v, t, dir: DIR, ext: ext(), memory: m, now: () => now, home: HOME, read, list });
  assert.strictEqual(await ask(), true);
  assert.deepStrictEqual(v.said, [{ title: 'trust_title', options: { modal: true, detail: 'papka ' + DIR }, buttons: ['trust_go'] }]);
  assert.strictEqual(await ask(), false);
  now += 21 * 3600 * 1000;
  assert.strictEqual(await ask(), true);
  assert.strictEqual(read.calls.filter((f) => f.endsWith('extension.js')).length, 1); // Claude's file is looked through once
});

test('nothing is said to one who trusts the folder already, or whose Claude Code does not ask', async () => {
  const v = vscode();
  assert.strictEqual(await explain({ vscode: v, t, dir: DIR, ext: ext(), memory: memory(), home: HOME, read: files({ [DIR]: { hasTrustDialogAccepted: true } }), list }), false);
  assert.strictEqual(await explain({ vscode: v, t, dir: DIR, ext: ext('2.1.300'), memory: memory(), home: HOME, read: files({}, 'old'), list }), false);
  assert.strictEqual(await explain({ vscode: v, t, dir: DIR, ext: undefined, memory: memory(), home: HOME, read: files({}), list }), false);
  assert.deepStrictEqual(v.said, []);
  const m = memory();
  assert.deepStrictEqual([asks(ext('1'), m, files({}, 'old'), list), asks(ext('2'), m, files({}), list)], [false, true]); // a new version is looked at anew
});

test('the answer stays the person\'s: MOOPI writes no trust anywhere, and both languages name both of Claude\'s buttons', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'extension.js'), 'utf8');
  const own = fs.readFileSync(path.join(__dirname, '..', 'trust.js'), 'utf8');
  assert.doesNotMatch(own, /writeFile|appendFile/);
  assert.doesNotMatch(src, /hasTrustDialogAccepted/);
  const told = [...src.matchAll(/trust_detail: "((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  assert.strictEqual(told.length, 2);
  for (const text of told) for (const part of ['{dir}', 'Trust folder —', "Don't trust —", QUESTION]) assert.ok(text.includes(part), part);
});
