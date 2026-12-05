// node --test extension/test/model.test.js — which model Claude's panel answers with (0.9.16). One person,
// 28.11–03.12.2026: the panel's model had become Haiku (one click on the model name keeps it for every new
// conversation); for a week their documents and plans came from the lightest model and nothing said so.
// MOOPI Desktop shows the model in the status bar and says once a day when it is the lightest one.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
// Claude Code's settings are read from the home folder: this file's home is a folder of its own.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'moopi-model-home-'));
process.env.HOME = home; process.env.USERPROFILE = home;
test.after(() => fs.rmSync(home, { recursive: true, force: true }));
const model = require('../model');

const line = (o) => JSON.stringify(o);
const answer = (m, extra = {}) => line({ type: 'assistant', uuid: 'u' + Math.random(), message: { model: m, content: [{ type: 'text', text: 'javob' }] }, ...extra });

test('a model\'s name as a person reads it', () => {
  assert.strictEqual(model.friendly('claude-opus-5-5'), 'Opus 5.5');
  assert.strictEqual(model.friendly('claude-haiku-5-5-20261001'), 'Haiku 5.5');
  assert.strictEqual(model.friendly('claude-fable-5-2'), 'Fable 5.2');
  assert.strictEqual(model.friendly('claude-sonnet-5-20260301'), 'Sonnet 5');
  assert.strictEqual(model.friendly('claude-opus-5-5[1m]'), 'Opus 5.5');
  assert.strictEqual(model.friendly('opus[1m]'), 'Opus');
  assert.strictEqual(model.friendly('haiku'), 'Haiku');
  for (const none of ['<synthetic>', '', null, undefined, 'default', 'gpt-9']) assert.strictEqual(model.friendly(none), '', String(none));
  assert.strictEqual(model.isLight('claude-haiku-5-5'), true);
  assert.strictEqual(model.isLight('haiku'), true);
  for (const strong of ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2', '']) assert.strictEqual(model.isLight(strong), false, strong);
});

test('the model of the conversation\'s last answer — not a helper\'s, not a line Claude Code wrote itself', () => {
  const lines = [
    line({ type: 'user', message: { content: 'salom' } }),
    answer('claude-opus-5-5'),
    answer('claude-haiku-5-5'),
    answer('claude-haiku-5-5', { isSidechain: true }),              // a helper's side conversation
    answer('<synthetic>'),                                          // Claude Code's own note
    answer('claude-opus-5-5', { isApiErrorMessage: true }),         // an error line
    '{ not json "assistant" "model"',
  ];
  assert.strictEqual(model.lastModel(lines), 'claude-haiku-5-5');
  assert.strictEqual(model.lastModel(lines.slice(0, 2)), 'claude-opus-5-5');
  assert.strictEqual(model.lastModel([lines[0]]), '');
  assert.strictEqual(model.lastModel([]), '');
});

test('the model chosen for new conversations is read from Claude Code\'s own settings', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moopi-model-'));
  const file = path.join(dir, 'settings.json');
  assert.strictEqual(model.selectedModel(file), '');                 // no file: Claude Code's default
  fs.writeFileSync(file, JSON.stringify({ model: 'haiku', theme: 'dark' }));
  assert.strictEqual(model.selectedModel(file), 'haiku');
  fs.writeFileSync(file, JSON.stringify({ theme: 'dark' }));
  assert.strictEqual(model.selectedModel(file), '');
  fs.writeFileSync(file, '{ broken');
  assert.strictEqual(model.selectedModel(file), '');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('what is shown: the model that answered in this run, else the chosen one, else the one that answered last', () => {
  assert.deepStrictEqual(model.current({ served: 'claude-opus-5-5', selected: 'haiku', last: 'claude-haiku-5-5' }), { model: 'claude-opus-5-5', name: 'Opus 5.5', light: false });
  assert.deepStrictEqual(model.current({ served: '', selected: 'haiku', last: 'claude-opus-5-5' }), { model: 'haiku', name: 'Haiku', light: true });
  assert.deepStrictEqual(model.current({ served: '', selected: '', last: 'claude-haiku-5-5' }), { model: 'claude-haiku-5-5', name: 'Haiku 5.5', light: true });
  assert.deepStrictEqual(model.current({ served: '', selected: '', last: '' }), { model: '', name: '', light: false });
});

test('said once a day while it is the lightest model; never after "I stay on it"', () => {
  const now = 1_800_000_000_000;
  assert.strictEqual(model.shouldWarn({ light: true, warnedAt: undefined, off: false, now }), true);
  assert.strictEqual(model.shouldWarn({ light: true, warnedAt: now - 23 * 3600 * 1000, off: false, now }), false);
  assert.strictEqual(model.shouldWarn({ light: true, warnedAt: now - 24 * 3600 * 1000, off: false, now }), true);
  assert.strictEqual(model.shouldWarn({ light: true, warnedAt: undefined, off: true, now }), false);
  assert.strictEqual(model.shouldWarn({ light: false, warnedAt: undefined, off: false, now }), false);
});

// ---------- in the window (extension.js) ----------
const shown = [];
let answerWith = undefined; // which button the person presses on the notice
const anything = () => new Proxy(function () {}, { get: (_, k) => (k === 'then' ? undefined : anything()), apply: () => anything() });
const vscode = new Proxy({
  version: '1.143.1', env: { appName: 'MOOPI Desktop', language: 'uz' },
  extensions: { getExtension: () => undefined, all: [] },
  ThemeColor: class { constructor(id) { this.id = id; } },
  window: new Proxy({ showWarningMessage: async (m, ...buttons) => { shown.push([m, buttons]); return answerWith; }, showInformationMessage: async () => undefined, setStatusBarMessage: () => {} },
    { get: (o, k) => (k in o ? o[k] : anything()) }),
}, { get: (o, k) => (k in o ? o[k] : anything()) });
const load = Module._load;
Module._load = function (request, ...rest) { return request === 'vscode' ? vscode : load.call(this, request, ...rest); };
const ext = require('../extension')._test;
Module._load = load;

const state = {};
const context = { globalState: { get: (k) => state[k], update: async (k, v) => { state[k] = v; } }, extension: { packageJSON: { version: '0.9.16' } } };
const pings = [];
const api = { base: 'https://moopi.uz/api', token: 'app-token', post: async (p, body) => { pings.push([p, body]); return {}; } };
test.before(() => { global.fetch = async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '' }); });
test.after(() => { global.fetch = async () => { throw new Error('tests never reach the network'); }; });
const settle = () => new Promise((r) => setTimeout(r, 20));

test('the status bar names the model; on the lightest one it warns, says so once a day, and the owner\'s page learns the model', async () => {
  const bar = { text: '', tooltip: '', backgroundColor: undefined };
  Object.assign(ext.modelState, { served: '', selected: '', last: '', bar });
  ext.noteModel(context, api, 'claude-opus-5-5');
  await settle();
  assert.strictEqual(bar.text, '$(comment-discussion) Claude · Opus 5.5');
  assert.strictEqual(bar.backgroundColor, undefined);
  assert.deepStrictEqual(shown, []);
  assert.strictEqual(pings.at(-1)[0], '/desktop/ping');
  assert.strictEqual(pings.at(-1)[1].claude_model, 'claude-opus-5-5');

  // A new conversation answers on Haiku.
  ext.noteModel(context, api, 'claude-haiku-5-5');
  await settle();
  assert.strictEqual(bar.text, '$(warning) Claude · Haiku 5.5');
  assert.strictEqual(bar.backgroundColor.id, 'statusBarItem.warningBackground');
  assert.match(bar.tooltip, /eng yengil modelda: Haiku 5\.5/);
  assert.strictEqual(shown.length, 1);
  assert.match(shown[0][0], /Haiku 5\.5/);
  assert.strictEqual(shown[0][1].length, 2); // "choose a model", "I stay on it"
  assert.strictEqual(pings.at(-1)[1].claude_model, 'claude-haiku-5-5');

  // The same model again, an hour on: nothing more is said.
  ext.noteModel(context, api, 'claude-opus-5-5'); await settle();
  ext.noteModel(context, api, 'claude-haiku-5-5'); await settle();
  assert.strictEqual(shown.length, 1);
  // A day on: once more.
  state['moopi.modelWarnedAt'] = Date.now() - 25 * 3600 * 1000;
  ext.noteModel(context, api, 'claude-opus-5-5'); await settle();
  answerWith = shown[0][1][1]; // "I stay on it"
  ext.noteModel(context, api, 'claude-haiku-5-5'); await settle();
  assert.strictEqual(shown.length, 2);
  assert.strictEqual(state['moopi.modelWarnOff'], true);
  // …and after that never, however long ago — until a stronger model has answered again.
  state['moopi.modelWarnedAt'] = 0;
  ext.modelState.served = '';
  ext.noteModel(context, api, 'claude-haiku-5-5'); await settle();
  assert.strictEqual(shown.length, 2);
  ext.noteModel(context, api, 'claude-opus-5-5'); await settle();
  assert.strictEqual(state['moopi.modelWarnOff'], undefined);
  answerWith = undefined;
});

test('the person picks another model in Claude\'s list: the bar follows the choice without waiting for the next answer', async () => {
  const bar = { text: '', tooltip: '', backgroundColor: undefined };
  Object.assign(ext.modelState, { served: '', selected: '', last: '', bar, looked: false });
  const settings = path.join(home, '.claude', 'settings.json');
  fs.mkdirSync(path.dirname(settings), { recursive: true });
  fs.writeFileSync(settings, JSON.stringify({ model: 'haiku' }));
  ext.lookAtModel(context, api);                    // at start: the model chosen for new conversations
  assert.strictEqual(bar.text, '$(warning) Claude · Haiku');
  ext.noteModel(context, api, 'claude-haiku-5-5'); await settle();
  assert.strictEqual(bar.text, '$(warning) Claude · Haiku 5.5');
  fs.writeFileSync(settings, JSON.stringify({ model: 'opus' })); // they followed the notice
  ext.lookAtModel(context, api);
  assert.strictEqual(bar.text, '$(comment-discussion) Claude · Opus');
  assert.strictEqual(bar.backgroundColor, undefined);
});
