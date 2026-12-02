// node --test extension/test/recording.test.js — the microphone (0.9.14). One person, 02.12.2026, Windows:
// "listen: no audio" reported to the owner. The recorder on Windows is a PowerShell script that needs a moment
// before it records, while the bar said "listening" at once; the second tap came inside that moment, the file
// held nothing, and that went out as an error. Now the recorder says when it records, the bar says "listening"
// only then, and a recording let go before it could hold anything is the person's tap, not a report.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const { EventEmitter } = require('events');
const Module = require('module');

const status = { show() {}, text: '' };
const anything = () => new Proxy(function () {}, { get: (_, k) => (k === 'then' ? undefined : anything()), apply: () => anything() });
const vscode = new Proxy({
  version: '1.143.1', env: { appName: 'MOOPI Desktop', language: 'uz' },
  commands: { executeCommand: async () => {} },
  StatusBarAlignment: { Right: 2 }, ThemeColor: class {},
  window: new Proxy({ createStatusBarItem: () => status, registerWebviewViewProvider: () => ({}) }, { get: (o, k) => (k in o ? o[k] : anything()) }),
}, { get: (o, k) => (k in o ? o[k] : anything()) });
const load = Module._load;
Module._load = function (request, ...rest) { return request === 'vscode' ? vscode : load.call(this, request, ...rest); };
const platform = require('../platform');
const assistant = require('../assistant');
Module._load = load;

// ---------- the recorder itself (platform.js), with a stand-in for the system ----------
/** A recorder process that says and does what the test tells it to. */
function fakeSystem(plat) {
  const sys = { plat, clock: 1000, child: null, spawned: null };
  sys.io = {
    plat, now: () => sys.clock,
    spawn: (cmd, args) => {
      const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
      sys.child = child; sys.spawned = [cmd, args];
      return child;
    },
  };
  /** The person taps again [ms] after the first tap; the recorder then exits. */
  sys.stopAfter = (rec, ms) => { sys.clock = 1000 + ms; const done = rec.stop(); sys.child.emit('exit', 0); return done; };
  return sys;
}
const files = [];
test.after(() => { for (const f of files) { try { fs.unlinkSync(f); } catch (e) {} } });

test('Windows: the script says "ready" only after the sound system took "record", and how long it recorded at the end', () => {
  const ps = platform.RECORD_PS;
  const record = ps.indexOf("'record rec'"), failed = ps.indexOf('record failed'), ready = ps.indexOf("WriteLine('ready')"),
    wait = ps.indexOf('Test-Path $Stop'), save = ps.indexOf('save rec'), ok = ps.indexOf("WriteLine('ok '");
  assert.ok(record > 0 && failed > record && ready > failed && wait > ready && save > wait && ok > save, 'record → ready → wait → save → ok');
});

test('Windows: not ready until the recorder says so; the Mac recorder records at once', async () => {
  const win = fakeSystem('win32'), rec = platform.startRecording('/ext', 120, win.io);
  files.push(rec.file);
  assert.strictEqual(win.spawned[0], 'powershell');
  assert.strictEqual(rec.isReady(), false);
  let told = false; rec.ready.then(() => { told = true; });
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(told, false);
  win.child.stdout.emit('data', 'ready\r\n');
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(rec.isReady(), true);
  assert.strictEqual(told, true);
  await assert.rejects(win.stopAfter(rec, 1500)); // let go of this one

  const mac = fakeSystem('darwin'), onMac = platform.startRecording('/ext', 120, mac.io);
  assert.match(mac.spawned[0], /bin[\\/]darwin[\\/]moopi-rec$/);
  assert.strictEqual(onMac.isReady(), true);
  await assert.rejects(mac.stopAfter(onMac, 200), (e) => e.code === 'short');
});

test('Windows: tapped again while the recorder is still starting — "short", with how long it ran, and no file left', async () => {
  const win = fakeSystem('win32'), rec = platform.startRecording('/ext', 120, win.io);
  fs.writeFileSync(rec.file, Buffer.alloc(44)); files.push(rec.file); // what the script saves after nothing: a bare header
  await assert.rejects(win.stopAfter(rec, 900), (e) => {
    assert.strictEqual(e.code, 'short');
    assert.match(e.message, /let go before anything was recorded \(900 ms after the tap, recorder not ready, 44 bytes\)/);
    return true;
  });
  assert.strictEqual(fs.existsSync(rec.file), false);
});

test('Windows: tapped again within a second of "ready" — still "short"', async () => {
  const win = fakeSystem('win32'), rec = platform.startRecording('/ext', 120, win.io);
  win.clock = 1000 + 1800; win.child.stdout.emit('data', 'ready\r\n');
  await assert.rejects(win.stopAfter(rec, 2300), (e) => e.code === 'short' && /ready after 1800 ms/.test(e.message));
});

test('Windows: a real recording comes back with its size and seconds', async () => {
  const win = fakeSystem('win32'), rec = platform.startRecording('/ext', 120, win.io);
  win.clock = 1000 + 1200; win.child.stdout.emit('data', 'ready\r\n');
  fs.writeFileSync(rec.file, Buffer.alloc(96000)); files.push(rec.file);
  win.child.stdout.emit('data', 'ok 3s\r\n');
  assert.deepStrictEqual(await win.stopAfter(rec, 4300), { file: rec.file, size: 96000, seconds: 3 });
});

test('a recorder that ran and gave no sound is a fault: "no audio", no code — it is reported', async () => {
  // Ready for three seconds, nothing in the file.
  let win = fakeSystem('win32'), rec = platform.startRecording('/ext', 120, win.io);
  win.clock = 1000 + 1000; win.child.stdout.emit('data', 'ready\r\n');
  await assert.rejects(win.stopAfter(rec, 4000), (e) => e.code === undefined && /^no audio \(4000 ms after the tap, recorder ready after 1000 ms, 0 bytes\)$/.test(e.message));
  // Never ready, six seconds on.
  win = fakeSystem('win32'); rec = platform.startRecording('/ext', 120, win.io);
  await assert.rejects(win.stopAfter(rec, 6000), (e) => e.code === undefined && /^no audio \(6000 ms after the tap, recorder not ready, 0 bytes\)$/.test(e.message));
  // The sound system refused to record: its words come along, however soon the tap.
  win = fakeSystem('win32'); rec = platform.startRecording('/ext', 120, win.io);
  win.child.stderr.emit('data', 'record failed: 263\r\n');
  await assert.rejects(win.stopAfter(rec, 300), (e) => e.code === undefined && /^no audio: record failed: 263 \(300 ms/.test(e.message));
  // The microphone refused by the system keeps its own code.
  const mac = fakeSystem('darwin'), onMac = platform.startRecording('/ext', 120, mac.io);
  mac.child.stderr.emit('data', 'microphone denied\n');
  await assert.rejects(mac.stopAfter(onMac, 300), (e) => e.code === 'mic');
});

test('the verdict by itself', () => {
  const v = platform.recordingVerdict;
  assert.strictEqual(v({ size: 3000, err: '', startedAt: 0, readyAt: 0, stoppedAt: 100 }), null);
  assert.strictEqual(v({ size: 0, err: '', startedAt: 0, readyAt: 0, stoppedAt: 4999 }), 'short');
  assert.strictEqual(v({ size: 0, err: '', startedAt: 0, readyAt: 0, stoppedAt: 5000 }), 'none');
  assert.strictEqual(v({ size: 2999, err: '', startedAt: 0, readyAt: 2000, stoppedAt: 2999 }), 'short');
  assert.strictEqual(v({ size: 2999, err: '', startedAt: 0, readyAt: 2000, stoppedAt: 3000 }), 'none');
  assert.strictEqual(v({ size: 0, err: 'record failed: 263', startedAt: 0, readyAt: 0, stoppedAt: 10 }), 'none');
  assert.strictEqual(v({ size: 90000, err: 'microphone denied', startedAt: 0, readyAt: 0, stoppedAt: 10 }), 'mic');
});

// ---------- the bar (assistant.js): what it says and what it reports ----------
const realStart = platform.startRecording;
test.after(() => { platform.startRecording = realStart; });
let reported = [];
const ctx = { t: (k) => k, api: { token: 'app-token', base: 'https://moopi.uz/api' }, context: { extensionPath: '/ext', subscriptions: [] },
  lang: () => 'uz', sendState() {}, reportError: (where, e) => { reported.push([where, e.message]); }, noteError() {} };
assistant.init(() => ctx, ctx.context);
/** A recording the test steers: becomes ready when told, ends the way it is told to. */
function fakeRecording(ends) {
  const rec = { is: false, isReady: () => rec.is, stop: ends, cancel() {} };
  rec.ready = new Promise((resolve) => { rec.becomeReady = () => { rec.is = true; resolve(); }; });
  return rec;
}
const turn = () => new Promise((r) => setImmediate(r));

test('the bar says "the microphone is starting" until the recorder records, then "listening"', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  reported = [];
  const rec = fakeRecording(async () => { const e = new Error('let go before anything was recorded (9000 ms…)'); e.code = 'short'; throw e; });
  platform.startRecording = () => rec;
  await assistant.talk(ctx);
  assert.match(status.text, /as_mic_starting/);
  rec.becomeReady(); await turn();
  assert.match(status.text, /as_listening_short/);
  await assistant.talk(ctx); // let go of it
});

test('a recorder that never says "ready" is taken as listening after four seconds — the bar is not stuck', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const rec = fakeRecording(async () => { const e = new Error('short'); e.code = 'short'; throw e; });
  platform.startRecording = () => rec;
  await assistant.talk(ctx);
  assert.match(status.text, /as_mic_starting/);
  t.mock.timers.tick(4000);
  assert.match(status.text, /as_listening_short/);
  await assistant.talk(ctx);
});

test('tapped again before anything was recorded: "too short" in the bar, nothing reported to the owner', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  reported = [];
  const rec = fakeRecording(async () => { const e = new Error('let go before anything was recorded (700 ms after the tap, recorder not ready, 44 bytes)'); e.code = 'short'; throw e; });
  platform.startRecording = () => rec;
  await assistant.talk(ctx);
  await assistant.talk(ctx);
  assert.deepStrictEqual(reported, []);
  assert.match(status.text, /as_too_short/);
  assert.strictEqual(assistant.listening(), false);
});

test('a recorder that ran and gave no sound is still reported', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  reported = [];
  const rec = fakeRecording(async () => { throw new Error('no audio (4000 ms after the tap, recorder ready after 1000 ms, 0 bytes)'); });
  platform.startRecording = () => rec;
  await assistant.talk(ctx);
  rec.becomeReady(); await turn();
  await assistant.talk(ctx);
  assert.deepStrictEqual(reported, [['listen', 'no audio (4000 ms after the tap, recorder ready after 1000 ms, 0 bytes)']]);
  assert.match(status.text, /as_nothing_heard/);
});
