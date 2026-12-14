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
  assert.deepStrictEqual(await win.stopAfter(rec, 4300), { file: rec.file, size: 96000, seconds: 3, readyMs: 1200, how: 'script' });
});

// ---------- Windows: the recorder kept ready (0.9.16) ----------
// One person, 02.12.2026: each recording needed 6–9 s to start (PowerShell and its bridge to the sound system,
// built anew every time), and the beginning of every recording fell into them.
/** The kept-ready helper as the test steers it: what it was told on its input, and its own lines. */
function fakeHelper() {
  const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
  child.told = []; child.killed = false;
  child.stdin = new EventEmitter(); child.stdin.write = (text) => { child.told.push(text.trim()); return true; };
  child.kill = () => { child.killed = true; child.emit('exit', 0); };
  child.says = (line) => child.stdout.emit('data', line + '\r\n');
  return child;
}
test('Windows: the helper builds its bridge once, answers a ping, and records on "rec <id> <max>" the way the one-time script does', () => {
  const ps = platform.WARM_PS;
  const addType = ps.indexOf('Add-Type'), warm = ps.indexOf("Say 'warm'"), loop = ps.indexOf('while ($true)'), read = ps.indexOf('[Console]::In.ReadLine()'),
    end = ps.indexOf('if ($line -eq $null) { break }'), pong = ps.indexOf("Say 'pong'"), record = ps.indexOf("'record rec'"), ready = ps.indexOf('Say ("ready "'),
    wait = ps.indexOf('Test-Path $Stop'), save = ps.indexOf('save rec'), close = ps.lastIndexOf("'close rec'"), ok = ps.indexOf('Say ("ok "');
  assert.ok(addType > 0 && warm > addType && loop > warm && read > loop && end > read && pong > end, 'the bridge once, then the lines');
  assert.ok(record > pong && ready > record && wait > ready && save > wait && close > save && ok > close, 'record → ready → wait → save → close → ok');
  assert.match(ps, /-notmatch '\^\[A-Za-z0-9-\]\+\$'/); // an id is a file name: letters, digits and dashes only
  // The same recording as the one-time script: 16 kHz, 16 bit, one channel.
  const format = /set rec time format ms bitspersample 16 channels 1 samplespersec 16000 bytespersec 32000 alignment 2/;
  assert.match(ps, format); assert.match(platform.RECORD_PS, format);
});

test('Windows: a helper is used only once it said "warm" and answered the ping; until then a recording goes the old way', async () => {
  platform.stopWarmRecorder();
  const sys = fakeSystem('win32'), helper = fakeHelper();
  const w = platform.warmRecorder({ plat: 'win32', spawn: (cmd, args) => { helper.spawned = [cmd, args]; return helper; } });
  assert.strictEqual(helper.spawned[0], 'powershell');
  assert.ok(helper.spawned[1].includes('-Dir'));
  assert.strictEqual(platform.warmRecorder({ plat: 'win32', spawn: () => { throw new Error('a second helper'); } }), w); // one helper
  assert.strictEqual(platform.warmRecorder({ plat: 'darwin' }), null); // the Mac recorder starts at once: no helper

  let rec = platform.startRecording('/ext', 600, sys.io); // not warm yet: the one-time script
  assert.strictEqual(rec.how, 'script');
  assert.match(sys.spawned[1].join(' '), /-Max 600/);
  sys.child.stdout.emit('data', 'ready\r\n');
  await assert.rejects(sys.stopAfter(rec, 900), (e) => e.code === 'short'); // let go of this one

  helper.says('warm');
  assert.deepStrictEqual(helper.told, ['ping']);
  rec = platform.startRecording('/ext', 600, sys.io); // said "warm", has not answered yet: still the old way
  assert.strictEqual(rec.how, 'script');
  sys.child.stdout.emit('data', 'ready\r\n');
  await assert.rejects(sys.stopAfter(rec, 900), (e) => e.code === 'short'); // let go of this one

  helper.says('pong');
  sys.spawned = null; sys.clock = 1000;
  rec = platform.startRecording('/ext', 600, sys.io);
  files.push(rec.file);
  assert.strictEqual(rec.how, 'warm');
  assert.strictEqual(sys.spawned, null); // no new PowerShell for this recording
  const id = require('path').basename(rec.file, '.wav');
  assert.deepStrictEqual(helper.told, ['ping', `rec ${id} 600`]);
  assert.strictEqual(rec.isReady(), false);
  sys.clock = 1000 + 180; helper.says('ready some-other-recording'); // a line about another recording is not this one's
  assert.strictEqual(rec.isReady(), false);
  helper.says('ready ' + id);
  assert.strictEqual(rec.isReady(), true);
  fs.writeFileSync(rec.file, Buffer.alloc(320000));
  sys.clock = 1000 + 10180;
  const done = rec.stop();
  helper.says(`ok ${id} 10s`);
  assert.deepStrictEqual(await done, { file: rec.file, size: 320000, seconds: 10, readyMs: 180, how: 'warm' });
  // The bar deletes a recording once its words are text. (Left in place, the next one — begun in the same
  // millisecond here, and named by the time — found this one's sound under its own name: the test failed
  // one run in four, on a recording that could not have been made.)
  fs.unlinkSync(rec.file);
  // Free again: the next recording is the helper's too.
  const next = platform.startRecording('/ext', 600, sys.io);
  assert.strictEqual(next.how, 'warm');
  const nextId = require('path').basename(next.file, '.wav');
  const ended = next.stop(); helper.says(`ok ${nextId} 0s`);
  await assert.rejects(ended, (e) => e.code === 'short');
  platform.stopWarmRecorder();
  assert.strictEqual(helper.killed, true);
});

test('Windows: a helper that gives no sound, does not answer or is gone is let go — this run records the old way again', async () => {
  // No sound from it: reported with "kept-ready recorder", and the next recording is the one-time script's.
  platform.stopWarmRecorder();
  let sys = fakeSystem('win32'), helper = fakeHelper();
  platform.warmRecorder({ plat: 'win32', spawn: () => helper });
  helper.says('warm'); helper.says('pong');
  let rec = platform.startRecording('/ext', 600, sys.io);
  let id = require('path').basename(rec.file, '.wav');
  sys.clock = 1000 + 200; helper.says('ready ' + id);
  sys.clock = 1000 + 5000;
  let done = rec.stop(); helper.says(`ok ${id} 4s`);
  let told = 0; platform.configureWarm({ onFailed: () => { told += 1; } }); // the extension keeps it: not tried again with this version
  await assert.rejects(done, (e) => e.code === undefined && /^no audio \(5000 ms after the tap, recorder ready after 200 ms, 0 bytes, kept-ready recorder\)$/.test(e.message));
  assert.strictEqual(helper.killed, true);
  assert.strictEqual(told, 1);
  assert.strictEqual(platform.warmRecorder({ plat: 'win32', spawn: () => { throw new Error('not again in this run'); } }), null);
  assert.strictEqual(platform.startRecording('/ext', 600, sys.io).how, 'script');
  platform._resetWarm();

  // The sound system refused: its words come along, as with the script.
  sys = fakeSystem('win32'); helper = fakeHelper();
  platform.warmRecorder({ plat: 'win32', spawn: () => helper });
  helper.says('warm'); helper.says('pong');
  rec = platform.startRecording('/ext', 600, sys.io);
  id = require('path').basename(rec.file, '.wav');
  helper.says(`failed ${id} record failed: 263`);
  sys.clock = 1000 + 6000;
  await assert.rejects(rec.stop(), (e) => /^no audio: record failed: 263 \(6000 ms after the tap, recorder not ready, 0 bytes, kept-ready recorder\)$/.test(e.message));
  // …and the helper stays: a microphone unplugged once must not send every later recording the slow way.
  assert.strictEqual(helper.killed, false);
  assert.strictEqual(platform.startRecording('/ext', 600, sys.io).how, 'warm');
  platform._resetWarm();

  // It never answers the stop: not waited for for ever.
  sys = fakeSystem('win32'); helper = fakeHelper();
  platform.warmRecorder({ plat: 'win32', spawn: () => helper });
  helper.says('warm'); helper.says('pong');
  rec = platform.startRecording('/ext', 600, { ...sys.io, answerMs: 20 });
  id = require('path').basename(rec.file, '.wav');
  helper.says('ready ' + id);
  fs.writeFileSync(rec.file, Buffer.alloc(64000)); files.push(rec.file); // half written: not taken for a recording
  sys.clock = 1000 + 2000;
  await assert.rejects(rec.stop(), (e) => /^no audio: the recorder did not answer \(2000 ms after the tap, recorder ready after 0 ms, 64000 bytes, kept-ready recorder\)$/.test(e.message));
  assert.strictEqual(helper.killed, true);
  platform._resetWarm();

  // It is gone while recording (its window closed, the process ended).
  sys = fakeSystem('win32'); helper = fakeHelper();
  platform.warmRecorder({ plat: 'win32', spawn: () => helper });
  helper.says('warm'); helper.says('pong');
  rec = platform.startRecording('/ext', 600, sys.io);
  helper.emit('exit', 1);
  sys.clock = 1000 + 6000;
  await assert.rejects(rec.stop(), (e) => /^no audio: the recorder stopped /.test(e.message));
  platform._resetWarm();

  // Failed here before with this version: no helper at all.
  platform.configureWarm({ failedBefore: true });
  assert.strictEqual(platform.warmRecorder({ plat: 'win32', spawn: () => { throw new Error('not tried again'); } }), null);
  platform._resetWarm();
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

test('a recorder that never says "ready" is taken as listening after ten seconds — the bar is not stuck, and does not say it too soon', async (t) => {
  // Four seconds until 0.9.16: less than one person's recorder needed (6–9 s), so "listening" came over lost words.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const rec = fakeRecording(async () => { const e = new Error('short'); e.code = 'short'; throw e; });
  platform.startRecording = () => rec;
  await assistant.talk(ctx);
  assert.match(status.text, /as_mic_starting/);
  t.mock.timers.tick(9000);
  assert.match(status.text, /as_mic_starting/);
  t.mock.timers.tick(1000);
  assert.match(status.text, /as_listening_short/);
  await assistant.talk(ctx);
});

test('ten minutes, counted in sight: the clock starts when the recorder records, and at the limit the recording is ended with a word why', async (t) => {
  // One person, 02.12.2026: 10 of 16 recordings were cut at two minutes without a word, and what was said
  // after it never reached Claude.
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  assert.strictEqual(platform.MAX_RECORD_SECONDS, 600);
  const said = [], posted = [];
  const realInfo = vscode.window.showInformationMessage;
  vscode.window.showInformationMessage = (text) => { said.push(text); };
  t.after(() => { vscode.window.showInformationMessage = realInfo; });
  let stopped = 0, asked = null;
  const rec = fakeRecording(async () => { stopped += 1; const e = new Error('short'); e.code = 'short'; throw e; });
  platform.startRecording = (dir, max) => { asked = max; return rec; };
  assistant._view({ webview: { postMessage: (m) => posted.push(m) }, show() {} });
  t.after(() => assistant._view(null));
  await assistant.talk(ctx);
  assert.strictEqual(asked, 600);
  assert.strictEqual(posted.at(-1).since, 0); // still starting: no clock
  t.mock.timers.tick(3000);
  rec.becomeReady(); await turn();
  const began = posted.at(-1);
  assert.strictEqual(began.state, 'listening');
  assert.strictEqual(began.since, Date.now()); // from the moment it records, not from the tap
  assert.deepStrictEqual([began.max, began.last], [600, 30]);
  t.mock.timers.tick(75000);
  assert.match(status.text, /as_listening_short 1:15$/);
  t.mock.timers.tick(524000);
  assert.strictEqual(stopped, 0); // 9:59
  t.mock.timers.tick(1000); await turn();
  assert.strictEqual(stopped, 1);
  assert.deepStrictEqual(said, ['as_limit']);
  assert.strictEqual(assistant.listening(), false);
  // A recording ended by the person's own tap says nothing about a limit.
  said.length = 0;
  await assistant.talk(ctx); rec.becomeReady(); await turn();
  await assistant.talk(ctx);
  assert.deepStrictEqual(said, []);
});

test('while a recording runs the bar stays on it — an answer arriving meanwhile takes neither its clock nor its place', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const rec = fakeRecording(async () => { const e = new Error('short'); e.code = 'short'; throw e; });
  platform.startRecording = () => rec;
  await assistant.talk(ctx); t.mock.timers.tick(1000); rec.becomeReady(); await turn();
  t.mock.timers.tick(20000);
  assistant.stop(ctx); // another state is asked for (an answer to the question before has come, "stop" is pressed)
  t.mock.timers.tick(5000);
  assert.strictEqual(assistant.current(), 'listening');
  assert.match(status.text, /as_listening_short 0:25$/);
  await assistant.talk(ctx);
  assert.strictEqual(assistant.listening(), false);
});

test('a recorder that ended by itself is finished with at once — the bar does not count over one that records no more', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  reported = [];
  let stopped = 0, itEnded;
  const rec = fakeRecording(async () => { stopped += 1; throw new Error('no audio: the recorder stopped (9000 ms after the tap, recorder ready after 200 ms, 0 bytes, kept-ready recorder)'); });
  rec.ended = new Promise((resolve) => { itEnded = resolve; });
  platform.startRecording = () => rec;
  await assistant.talk(ctx); t.mock.timers.tick(1000); rec.becomeReady(); await turn();
  t.mock.timers.tick(9000);
  itEnded(true); await turn(); await turn();
  assert.strictEqual(stopped, 1);
  assert.strictEqual(assistant.listening(), false);
  assert.strictEqual(reported.length, 1);
  // Ended by the person's own tap: nothing more happens when the recorder then ends.
  const next = fakeRecording(async () => { stopped += 1; const e = new Error('short'); e.code = 'short'; throw e; });
  let nextEnded; next.ended = new Promise((resolve) => { nextEnded = resolve; });
  platform.startRecording = () => next;
  await assistant.talk(ctx); next.becomeReady(); await turn();
  await assistant.talk(ctx);
  nextEnded(false); await turn();
  assert.strictEqual(stopped, 2);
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

// ---------- "not this one": a recording thrown away (0.9.18) ----------
// One person, 13.12.2026, on video: "you press, it goes; there is no cancel. I wanted to stop and say something
// else — there is nowhere to delete it; pressing again sends it straight into what Claude is thinking about."
const os = require('os');
const path = require('path');
const settle = async () => { for (let i = 0; i < 8; i++) await turn(); };
const recorded = (name) => { const file = path.join(os.tmpdir(), `moopi-test-${process.pid}-${name}.wav`); fs.writeFileSync(file, 'sound'); return file; };

test('a recording thrown away reaches nobody: while it records, and while its words are being turned into text', async (t) => {
  const realFetch = global.fetch;
  let heard = 0, reachedClaude = 0, answer = null;
  global.fetch = (url) => { heard += 1; return new Promise((resolve) => { answer = () => resolve({ ok: true, status: 200, json: async () => ({ text: 'bu gap hech kimga bormasin' }) }); }); };
  ctx.claudeReady = () => { reachedClaude += 1; return false; }; ctx.claudeState = () => 'test';
  const posted = [];
  assistant._view({ webview: { postMessage: (m) => posted.push(m) }, show() {} });
  t.after(() => { global.fetch = realFetch; delete ctx.claudeReady; delete ctx.claudeState; assistant._view(null); });

  // While it records: the bar offers it, and taking it ends the recorder, deletes the sound, asks nobody.
  let stopped = 0;
  const first = recorded('first');
  const rec = fakeRecording(async () => { stopped += 1; return { file: first, seconds: 7, how: 'warm', readyMs: 100 }; });
  platform.startRecording = () => rec;
  await assistant.talk(ctx); rec.becomeReady(); await turn();
  assert.strictEqual(posted.at(-1).state, 'listening');
  assert.strictEqual(posted.at(-1).cancel, true);
  await assistant.cancelListening(ctx);
  assert.strictEqual(stopped, 1); // the recorder is ended as always: the next recording finds it in order
  assert.strictEqual(fs.existsSync(first), false);
  assert.deepStrictEqual([heard, reachedClaude], [0, 0]);
  assert.strictEqual(assistant.listening(), false);
  assert.strictEqual(assistant.current(), 'idle');
  assert.deepStrictEqual(posted.filter((m) => m.kind === 'note').map((m) => [m.text, m.level]), [['as_cancelled', 'info']]);
  assert.strictEqual(posted.filter((m) => m.kind === 'state').at(-1).cancel, false);

  // After the second tap, while the words are being turned into text: what comes back is dropped.
  const second = recorded('second');
  const again = fakeRecording(async () => ({ file: second, seconds: 9, how: 'warm', readyMs: 100 }));
  platform.startRecording = () => again;
  await assistant.talk(ctx); again.becomeReady(); await turn();
  const sending = assistant.talk(ctx); await settle();
  assert.strictEqual(heard, 1); // on its way to become text
  assert.strictEqual(posted.filter((m) => m.kind === 'state').at(-1).cancel, true);
  await assistant.cancelListening(ctx);
  assert.strictEqual(assistant.current(), 'idle');
  answer(); await sending; await settle();
  assert.strictEqual(reachedClaude, 0);
  assert.strictEqual(fs.existsSync(second), false);
  assert.strictEqual(assistant.current(), 'idle');

  // Nothing to throw away: nothing happens. And a recording that is not thrown away goes on to Claude as before.
  const notes = posted.filter((m) => m.kind === 'note').length;
  await assistant.cancelListening(ctx);
  assert.strictEqual(posted.filter((m) => m.kind === 'note').length, notes);
  const third = recorded('third');
  const kept = fakeRecording(async () => ({ file: third, seconds: 5, how: 'warm', readyMs: 100 }));
  platform.startRecording = () => kept;
  await assistant.talk(ctx); kept.becomeReady(); await turn();
  const sent = assistant.talk(ctx); await settle();
  answer(); await sent; await settle();
  assert.strictEqual(reachedClaude, 1);
});

// ---------- reading aloud: no waits between the pieces, to the end (0.9.18) ----------
// The same person, the same day: "the voice freezes again and again in the middle, takes a rest; make it go
// evenly, to the end." Pieces of 280 characters, each asked for only when the one before it had been heard,
// and never more than twelve of them.
const answerOf = (sentences) => Array.from({ length: sentences }, (_, i) => `Bu ${i + 1}-gap: unda filiallar va xodimlar haqida so'z boradi.`).join(' ');

test('what is read aloud: a short first piece, long ones after it, and all of the answer', () => {
  const text = answerOf(130); // about 7,500 characters: until 0.9.17 the first 3,360 were read
  const got = assistant.pieces(text);
  assert.ok(got[0].length <= 280 && got[1].length <= 900 && got.slice(2).every((p) => p.length <= 2500), got.map((p) => p.length).join(' '));
  assert.strictEqual(got.join(' ').replace(/\s+/g, ' '), text); // to its last sentence
  assert.strictEqual(got.length, 5); // four joins where there were twenty-six pieces to wait for
  assert.deepStrictEqual(assistant.pieces('**Salom.** Mana `kod`:\n```js\nlet a = 1;\n```\nXayr.').join(' ').replace(/\s+/g, ' '), 'Salom. Mana kod: Xayr.');
  assert.deepStrictEqual(assistant.pieces('Qisqa javob.'), ['Qisqa javob.']);
});

/** MOOPI's voice and the system's player, steered by the test: what was asked for and what was played, in order. */
function fakeVoice(t) {
  const realFetch = global.fetch, realPlay = platform.play;
  const events = [], players = [];
  global.fetch = async (url, init) => {
    const text = JSON.parse(init.body).text;
    events.push('ask ' + text.slice(0, 12));
    return { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode(text).buffer };
  };
  platform.play = (file) => {
    events.push('play ' + fs.readFileSync(file, 'utf8').slice(0, 12));
    let end; const done = new Promise((resolve) => { end = resolve; });
    const player = { file, done, heard: end, stop: () => { player.stopped = true; end(); } };
    players.push(player);
    return player;
  };
  ctx.assistantVoice = () => true;
  t.after(() => { assistant.stopSpeaking(); global.fetch = realFetch; platform.play = realPlay; delete ctx.assistantVoice; });
  return { events, players };
}

test('an answer is read to its end, and each piece is asked for while the one before it is being heard', async (t) => {
  const { events, players } = fakeVoice(t);
  const text = answerOf(130), parts = assistant.pieces(text), head = (i) => parts[i].slice(0, 12);
  assistant.speak(ctx, text, false);
  await settle();
  // The first piece is heard, and the second is already on its way — not asked for only when the first has ended.
  assert.deepStrictEqual([...events].sort(), ['ask ' + head(0), 'ask ' + head(1), 'play ' + head(0)].sort());
  assert.match(status.text, /as_reading 1\/5/);
  for (let i = 0; i < parts.length; i++) {
    assert.strictEqual(events.filter((e) => e.startsWith('play ')).length, i + 1);
    assert.strictEqual(events.filter((e) => e.startsWith('ask ')).length, Math.min(i + 2, parts.length)); // one ahead, never all at once
    players[i].heard(); await settle();
    assert.strictEqual(fs.existsSync(players[i].file), false); // what was heard is not kept
  }
  assert.deepStrictEqual(events.filter((e) => e.startsWith('play ')), parts.map((_, i) => 'play ' + head(i))); // all of it, in order
  assert.strictEqual(assistant.current(), 'idle');
});

test('a reading cut short stays cut short: what was already asked for is not played later, nor under the next answer', async (t) => {
  const { events, players } = fakeVoice(t);
  const text = answerOf(130), parts = assistant.pieces(text);
  assistant.speak(ctx, text, false);
  await settle();
  assert.strictEqual(events.length, 3); // the first is heard, the second has come
  assistant.stopSpeaking();
  await settle();
  assert.strictEqual(players[0].stopped, true);
  assert.strictEqual(players.length, 1); // nothing more of it
  assert.strictEqual(fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('moopi-say-') && fs.readFileSync(path.join(os.tmpdir(), f), 'utf8').startsWith(parts[1].slice(0, 12))).length, 0);
  assistant.speak(ctx, 'Yangi javob.', false);
  await settle();
  assert.deepStrictEqual(events.slice(3), ['ask Yangi javob.', 'play Yangi javob.']); // only its own words
  players[1].heard(); await settle();
  assert.strictEqual(players.length, 2);
  // An open microphone is never read into: the answer is on the screen.
  const rec = fakeRecording(async () => { const e = new Error('short'); e.code = 'short'; throw e; });
  platform.startRecording = () => rec;
  await assistant.talk(ctx);
  assistant.speak(ctx, 'Mikrofon ochiq.', false);
  await settle();
  assert.strictEqual(players.length, 2);
  await assistant.talk(ctx);
});
