// node --test extension/test/voice.test.js — answers read aloud (0.9.25). One person, 28.12.2026, in a video: at
// every start of the window it read answers of days before by itself, two voices at once, and Stop stopped
// neither. Three causes: a resumed conversation's old answers came as new; answers nobody waited for had a
// player of their own, beside the bar's and out of its Stop's reach; a reading outlived the window.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const Module = require('module');

const status = { show() {}, text: '' };
const anything = () => new Proxy(function () {}, { get: (_, k) => (k === 'then' ? undefined : anything()), apply: () => anything() });
const vscode = new Proxy({
  version: '1.143.1', env: { appName: 'MOOPI Desktop', language: 'uz' },
  commands: { executeCommand: async () => {} },
  StatusBarAlignment: { Right: 2, Left: 1 }, ThemeColor: class {},
  window: new Proxy({ state: { focused: false }, createStatusBarItem: () => status, registerWebviewViewProvider: () => ({}) }, { get: (o, k) => (k in o ? o[k] : anything()) }),
}, { get: (o, k) => (k in o ? o[k] : anything()) });
const load = Module._load;
Module._load = function (request, ...rest) { return request === 'vscode' ? vscode : load.call(this, request, ...rest); };
const extension = require('../extension');
const platform = require('../platform');
const assistant = require('../assistant');
Module._load = load;
const ext = extension._test;

const settings = new Map();
const context = { extensionPath: '/ext', subscriptions: [], extension: { packageJSON: { version: '0.9.25' } },
  globalState: { get: (k) => settings.get(k), update: async (k, v) => { settings.set(k, v); } } };
const api = { base: 'https://moopi.uz/api', token: 'app-token', me: { id: 2 }, onChange: () => ({ dispose() {} }) };
const settle = () => new Promise((r) => setTimeout(r, 30));

/** A line of Claude Code's transcript, as the panel writes it. */
let n = 0;
const line = (role, text, at) => JSON.stringify({ type: role, uuid: 'u' + (++n), timestamp: at, message: { role, content: role === 'user' ? text : [{ type: 'text', text }] } });
const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();

/** MOOPI's voice and the system's player, steered by the test: what was asked for and what was played. */
function fakeVoice(t) {
  const realFetch = global.fetch, realPlay = platform.play;
  const events = [], players = [];
  global.fetch = async (url, init) => {
    const text = JSON.parse(init.body).text;
    events.push('ask ' + text.slice(0, 16));
    return { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode(text).buffer };
  };
  platform.play = (file) => {
    events.push('play ' + fs.readFileSync(file, 'utf8').slice(0, 16));
    let end; const done = new Promise((resolve) => { end = resolve; });
    const player = { file, done, heard: () => { player.ended = true; end(); }, stop: () => { player.stopped = true; end(); } };
    players.push(player);
    return player;
  };
  settings.set('moopi.voiceAway', false); // read also while the window is in front
  ext.voice.on = true; ext.voice.started = Date.now();
  t.after(() => { assistant.hush(); global.fetch = realFetch; platform.play = realPlay; settings.clear(); ext.voice.on = false; });
  /** Players sounding now. */
  const sounding = () => players.filter((p) => !p.stopped && !p.ended).length;
  return { events, players, sounding };
}

test('a resumed conversation: its old answers are shown, never read; an answer after the start is', () => {
  const since = Date.now();
  const turns = ext.turnsIn([
    line('user', 'Ertangi ishlarni yozib qo‘y', ago(48)),
    line('assistant', 'Uchta ishni yozib qo‘ydim, ertalab birinchisidan boshlaymiz.', ago(48)),
    line('assistant', 'Hisobot tayyor, fayllar papkasida.', ago(30)),
    line('user', 'Bugungi savdoni ayt', new Date(since + 1000).toISOString()),
    line('assistant', 'Bugungi savdo hali yozilmagan.', new Date(since + 5000).toISOString()),
    JSON.stringify({ type: 'assistant', uuid: 'no-time', message: { content: [{ type: 'text', text: 'Vaqtsiz javob.' }] } }),
  ], since);
  assert.deepStrictEqual(turns.map((t) => [t.role, !!t.old]), [['user', true], ['assistant', true], ['assistant', true], ['user', false], ['assistant', false], ['assistant', false]]);
});

test('the window starts: a resumed conversation reads nothing old, and the next answer is read once', async (t) => {
  const { events, players } = fakeVoice(t);
  // What Claude's panel writes into a new file when it resumes a conversation of two days ago: every turn with its own time.
  ext.heard(context, api, [
    line('user', 'Ertangi ishlarni yozib qo‘y', ago(46)),
    line('assistant', 'Uchta ishni yozib qo‘ydim, ertalab birinchisidan boshlaymiz.', ago(46)),
    line('assistant', 'Hisobot tayyor, fayllar papkasida.', ago(20)),
  ]);
  await settle();
  assert.deepStrictEqual(events, []); // until 0.9.24: both read aloud at every start
  assert.match(settings.get('moopi.lastAnswer'), /^Hisobot tayyor/); // "Qayta eshitish" still has the last answer
  ext.heard(context, api, [line('assistant', 'Yangi javob keldi.', new Date().toISOString())]);
  await settle();
  assert.deepStrictEqual(events, ['ask Yangi javob keld', 'play Yangi javob keld']);
  players[0].heard(); await settle();
  assert.strictEqual(players.length, 1);
});

test('one voice: an answer nobody waited for and the bar\'s reading never sound together, and Stop silences both', async (t) => {
  const { events, players, sounding } = fakeVoice(t);
  ext.heard(context, api, [line('assistant', 'Birinchi javob, hech kim kutmagan.', new Date().toISOString())]);
  await settle();
  assert.strictEqual(sounding(), 1);
  // "Qayta eshitish" while it is being read: the reading before it stops, the last answer is read alone.
  const ctx = { t: (k) => k, api, context, noteError() {}, assistantVoice: () => true };
  assistant.stopSpeaking(); assistant.speak(ctx, 'Oxirgi javob qayta.', true);
  await settle();
  assert.strictEqual(players[0].stopped, true);
  assert.strictEqual(sounding(), 1);
  // Another answer comes meanwhile: it waits for the one being read — never a second voice.
  ext.heard(context, api, [line('assistant', 'Ikkinchi javob ham keldi.', new Date().toISOString())]);
  await settle();
  assert.strictEqual(sounding(), 1);
  assert.strictEqual(players.length, 2);
  // Stop in the bar: silence, and nothing of what was waiting comes later.
  assistant.stop(ctx);
  await settle();
  assert.strictEqual(sounding(), 0);
  await settle();
  assert.strictEqual(players.length, 2);
  assert.strictEqual(events.filter((e) => e.startsWith('play ')).length, 2);
});

test('the read-aloud switched off silences the reading at once', async (t) => {
  const { players, sounding } = fakeVoice(t);
  ext.heard(context, api, [line('assistant', 'Uzun javob o‘qilmoqda.', new Date().toISOString())]);
  await settle();
  assert.strictEqual(sounding(), 1);
  ext.setVoice(context, false);
  await settle();
  assert.strictEqual(players[0].stopped, true);
  assert.strictEqual(sounding(), 0);
});

test('the window closes or reloads: no voice outlives it', async (t) => {
  const { players, sounding } = fakeVoice(t);
  ext.heard(context, api, [line('assistant', 'Birinchi gap. Ikkinchi gap uzunroq.', new Date().toISOString())]);
  await settle();
  assert.strictEqual(sounding(), 1);
  extension.deactivate();
  await settle();
  assert.strictEqual(players[0].stopped, true);
  assert.strictEqual(players.length, 1);
});

test('Windows: the player looks for the extension\'s process while it waits and while it plays, and lets an unopened file go', () => {
  const ps = platform.playScript('C:\\Users\\a\\AppData\\Local\\Temp\\moopi-say-1.mp3', 4242);
  assert.match(ps, /GetProcessById\(4242\)/);
  const gone = ps.indexOf('function Gone'), open = ps.indexOf('HasTimeSpan) { if ((Gone)'), play = ps.indexOf('-not (Gone)) { Start-Sleep');
  assert.ok(gone > 0 && open > gone && play > open, 'Gone is defined, then checked while opening and while playing');
  assert.match(ps, /\$i -ge 200\) \{ \$p\.Close\(\); exit \}/); // 20 s for a file that never opens
  assert.match(ps, /HasExited \} catch \{ return \$false \}/); // a process that cannot be asked is not taken as gone
});

/** A WAV of [seconds] of silence: something the system's player plays without a sound. */
function silence(seconds) {
  const rate = 8000, data = Buffer.alloc(rate * 2 * seconds), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  const file = path.join(os.tmpdir(), `moopi-voice-test-${process.pid}.wav`);
  fs.writeFileSync(file, Buffer.concat([h, data]));
  return file;
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const until = async (ok, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (ok()) return true; await new Promise((r) => setTimeout(r, 100)); } return ok(); };

test('the real player ends when the process that started it is gone, and plays on while it lives', { skip: !platform.MAC && !platform.WIN }, async (t) => {
  const file = silence(15);
  t.after(() => { try { fs.unlinkSync(file); } catch (e) {} });
  // An extension host that starts a reading and is gone a second later, as a window closed mid-sentence.
  const owner = cp.spawn(process.execPath, ['-e', `const p = require(${JSON.stringify(path.join(__dirname, '..', 'platform.js'))}).play(${JSON.stringify(file)}); console.log(p.pid); setTimeout(() => process.exit(0), 1500);`]);
  const pid = await new Promise((resolve) => owner.stdout.once('data', (d) => resolve(Number(String(d).trim()))));
  assert.ok(pid > 0);
  await new Promise((r) => owner.on('exit', r));
  assert.ok(await until(() => !alive(pid), 4000), 'the player ended with its owner');
  // The owner lives: the reading goes on, and stop() ends it.
  const p = platform.play(file);
  await new Promise((r) => setTimeout(r, 2500));
  assert.ok(alive(p.pid), 'still playing');
  p.stop(); await p.done;
  assert.ok(await until(() => !alive(p.pid), 2000));
});
