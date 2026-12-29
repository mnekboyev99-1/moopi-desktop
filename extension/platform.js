// What the computer itself does for MOOPI — the microphone, the screen, the clipboard, the sound — each system
// its own way, with its own tools and nothing to install: macOS (moopi-rec, screencapture, osascript, afplay),
// Windows (PowerShell: the system's MCI recorder, Snip, the clipboard, the media player). The two never mix:
// every function switches on process.platform at its top.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const WIN = process.platform === 'win32', MAC = process.platform === 'darwin';
const tmp = () => os.tmpdir();
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');

function ps(script, args) {
  return new Promise((resolve, reject) => {
    cp.execFile('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script, ...(args || [])],
      { windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (e, out, errText) => e ? reject(new Error(String(errText || e.message).slice(0, 300))) : resolve(String(out || '').trim()));
  });
}
function run(file, args) {
  return new Promise((resolve, reject) => {
    cp.execFile(file, args, { maxBuffer: 16 * 1024 * 1024 }, (e, out, errText) => e ? reject(new Error(String(errText || e.message).slice(0, 300))) : resolve(String(out || '').trim()));
  });
}

// ---------- an https address in the person's own browser ----------
/** The command that hands an https address to the system. Not the editor's own env.openExternal: that first
 *  asks, in English, "Do you want MOOPI Desktop to open the external website?" with the whole address under it
 *  (every Telegram sign-in, every Instagram connection, 0.9.12). Only https, no spaces or quotes: the address is
 *  one argument of a program started without a shell. */
function openCommand(url, plat = process.platform) {
  if (typeof url !== 'string' || !/^https:\/\/[^\s"'<>`]+$/i.test(url)) return null;
  if (plat === 'darwin') return ['/usr/bin/open', [url]];
  if (plat === 'win32') return ['rundll32.exe', ['url.dll,FileProtocolHandler', url]];
  return ['xdg-open', [url]];
}
async function openLink(url) {
  const command = openCommand(url);
  if (!command) throw new Error('not an https address');
  await run(command[0], command[1]);
}

// ---------- the microphone: Start records until Stop ----------
// Two minutes until 0.9.16. One person, 02.12.2026, Windows, spoke in long thoughts: 10 of 16 recordings that
// day were cut at the limit without a word, and what came after it never reached Claude ("I said it in my
// last voice message, you did not put it in"). Ten minutes until 0.9.19: in the twelve days after, one of his
// 391 recordings still ran into it (and five into the app's own five minutes), and the owner's word was
// "Start is pressed, and it records until Stop is pressed" (14.12.2026). Nothing ends a recording now but
// the person; the hour is only for a microphone left open and forgotten — the longest recording MOOPI's
// speech-to-text takes in one piece — and what was said until then is sent, not lost.
const MAX_RECORD_SECONDS = 3600;
const RECORD_PS = `param([string]$Out, [string]$Stop, [int]$Max = 120)
$code = @"
using System; using System.Text; using System.Runtime.InteropServices;
public class Mci { [DllImport("winmm.dll", CharSet=CharSet.Unicode)] public static extern int mciSendString(string cmd, StringBuilder ret, int len, IntPtr h); }
"@
Add-Type -TypeDefinition $code
$sb = New-Object System.Text.StringBuilder 256
[Mci]::mciSendString('open new type waveaudio alias rec', $sb, 256, [IntPtr]::Zero) | Out-Null
[Mci]::mciSendString('set rec time format ms bitspersample 16 channels 1 samplespersec 16000 bytespersec 32000 alignment 2', $sb, 256, [IntPtr]::Zero) | Out-Null
$r = [Mci]::mciSendString('record rec', $sb, 256, [IntPtr]::Zero)
if ($r -ne 0) { [Console]::Error.WriteLine("record failed: $r"); exit 1 }
$started = Get-Date
[Console]::Out.WriteLine('ready'); [Console]::Out.Flush()
while (-not (Test-Path $Stop)) { Start-Sleep -Milliseconds 150; if (((Get-Date) - $started).TotalSeconds -gt $Max) { break } }
$secs = [int][math]::Floor(((Get-Date) - $started).TotalSeconds)
[Mci]::mciSendString('stop rec', $sb, 256, [IntPtr]::Zero) | Out-Null
[Mci]::mciSendString("save rec \`"$Out\`"", $sb, 256, [IntPtr]::Zero) | Out-Null
[Mci]::mciSendString('close rec', $sb, 256, [IntPtr]::Zero) | Out-Null
[Console]::Out.WriteLine('ok ' + $secs + 's')
`;
// Windows: the recorder kept ready (0.9.16). Each recording used to start PowerShell and build its bridge to the
// sound system anew — 6 to 9 seconds on that person's computer, and the beginning of every recording fell into
// them. Now one PowerShell is started when the window comes up, builds the bridge once and waits for a line on
// its input: "rec <id> <max>" records into <Dir>\<id>.wav until <Dir>\<id>.stop appears, the same steps as
// RECORD_PS. The microphone is opened only for a recording and closed after it; a closed input (the window
// gone) ends the helper. Only ASCII crosses the pipes: the folder comes as an argument, the lines carry ids.
const WARM_PS = `param([string]$Dir)
$code = @"
using System; using System.Text; using System.Runtime.InteropServices;
public class Mci { [DllImport("winmm.dll", CharSet=CharSet.Unicode)] public static extern int mciSendString(string cmd, StringBuilder ret, int len, IntPtr h); }
"@
Add-Type -TypeDefinition $code
$sb = New-Object System.Text.StringBuilder 256
function Say([string]$t) { [Console]::Out.WriteLine($t); [Console]::Out.Flush() }
Say 'warm'
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  $p = $line.Trim().Split(' ')
  if ($p[0] -eq 'ping') { Say 'pong'; continue }
  if ($p.Length -lt 3 -or $p[0] -ne 'rec' -or $p[1] -notmatch '^[A-Za-z0-9-]+$') { continue }
  $id = $p[1]; $Max = [int]$p[2]
  $Out = Join-Path $Dir ($id + '.wav'); $Stop = Join-Path $Dir ($id + '.stop')
  [Mci]::mciSendString('open new type waveaudio alias rec', $sb, 256, [IntPtr]::Zero) | Out-Null
  [Mci]::mciSendString('set rec time format ms bitspersample 16 channels 1 samplespersec 16000 bytespersec 32000 alignment 2', $sb, 256, [IntPtr]::Zero) | Out-Null
  $r = [Mci]::mciSendString('record rec', $sb, 256, [IntPtr]::Zero)
  if ($r -ne 0) { [Mci]::mciSendString('close rec', $sb, 256, [IntPtr]::Zero) | Out-Null; Say ("failed " + $id + " record failed: " + $r); continue }
  $started = Get-Date
  Say ("ready " + $id)
  while (-not (Test-Path $Stop)) { Start-Sleep -Milliseconds 100; if (((Get-Date) - $started).TotalSeconds -gt $Max) { break } }
  $secs = [int][math]::Floor(((Get-Date) - $started).TotalSeconds)
  [Mci]::mciSendString('stop rec', $sb, 256, [IntPtr]::Zero) | Out-Null
  [Mci]::mciSendString("save rec \`"$Out\`"", $sb, 256, [IntPtr]::Zero) | Out-Null
  [Mci]::mciSendString('close rec', $sb, 256, [IntPtr]::Zero) | Out-Null
  Say ("ok " + $id + " " + $secs + "s")
}
`;
// A helper that has not finished a recording this long after "stop" is not answering; a tenth of the recording's
// own length is added (it saves the whole file then: ten minutes are 19 MB, an hour 115 MB).
const WARM_ANSWER_MS = 8000;
let warm = null, warmFailed = false, onWarmFailed = null;
/** [failedBefore]: the helper once failed on this computer with this version — it is not tried again (the
 *  extension keeps that; [onFailed] tells it). So a helper that does not work here costs one recording, once. */
function configureWarm({ failedBefore, onFailed } = {}) { warmFailed = !!failedBefore; onWarmFailed = onFailed || null; }
/** The helper, started when there is none (Windows only). It is used for a recording only once it has said
 *  "warm" and answered a "ping" — its bridge is built and its input is read; until then, and after it has
 *  once failed ([warmFailed]), a recording goes the old way, RECORD_PS. */
function warmRecorder(io = {}) {
  const plat = io.plat || process.platform;
  if (plat !== 'win32' || warmFailed) return null;
  if (warm && !warm.dead) return warm;
  const spawn = io.spawn || cp.spawn;
  let child;
  try {
    const script = path.join(tmp(), 'moopi-rec-warm.ps1');
    fs.writeFileSync(script, WARM_PS);
    child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Dir', tmp()], { windowsHide: true });
  } catch (e) { return null; }
  const w = warm = { child, usable: false, busy: false, dead: false, listeners: new Set(), buf: '' };
  const gone = () => { if (w.dead) return; w.dead = true; w.usable = false; for (const fn of [...w.listeners]) fn(null); };
  const tell = (text) => { try { child.stdin.write(text + '\n'); return true; } catch (e) { gone(); return false; } };
  w.tell = tell;
  w.stop = () => { gone(); try { child.kill(); } catch (e) {} };
  child.stdout.on('data', (d) => {
    w.buf += d;
    for (let i = w.buf.indexOf('\n'); i >= 0; i = w.buf.indexOf('\n')) {
      const line = w.buf.slice(0, i).trim(); w.buf = w.buf.slice(i + 1);
      if (line === 'warm') tell('ping');
      else if (line === 'pong') w.usable = true;
      else if (line) for (const fn of [...w.listeners]) fn(line);
    }
  });
  if (child.stderr) child.stderr.on('data', () => {});
  if (child.stdin && child.stdin.on) child.stdin.on('error', gone);
  child.on('exit', gone); child.on('error', gone);
  return w;
}
/** The helper is let go (the window closes, or it failed: [failed] keeps this run on the old way). */
function stopWarmRecorder(failed) {
  if (failed && !warmFailed) { warmFailed = true; if (onWarmFailed) { try { onWarmFailed(); } catch (e) {} } }
  if (warm) { warm.stop(); warm = null; }
}
function _resetWarm() { stopWarmRecorder(); warmFailed = false; onWarmFailed = null; } // tests only
const MIN_AUDIO_BYTES = 3000;      // less than this is no sound at all (a tenth of a second on Windows)
const SOON_AFTER_READY_MS = 1000;  // let go within a second of the recorder being ready: nothing could be said
const STARTING_MS = 5000;          // a recorder that has not said "ready" within this is not "still starting"
/** What a finished recording was, from its file and the recorder's own words:
 *   'mic'   — the system refused the microphone;
 *   'short' — let go before anything could be recorded: the second tap came while the recorder was still
 *             starting (on Windows PowerShell needs a moment before it records) or within a second of it.
 *             The person's tap, not a fault (one person, 02.12.2026: "no audio" reported to the owner);
 *   'none'  — the recorder ran and still gave no sound: a fault;
 *   null    — there is sound. */
function recordingVerdict({ size, err, startedAt, readyAt, stoppedAt }) {
  if (/microphone denied/.test(err || '')) return 'mic';
  if (size >= MIN_AUDIO_BYTES) return null;
  if (err) return 'none';
  return (readyAt ? stoppedAt - readyAt < SOON_AFTER_READY_MS : stoppedAt - startedAt < STARTING_MS) ? 'short' : 'none';
}
/** Starts recording. Returns {file, ready, isReady(), how, stop(): Promise<{file, size, seconds, readyMs, how}>,
 *  cancel()}. [ready] resolves when the recorder really records: at once on the Mac; on Windows when the
 *  kept-ready helper says so (a moment), or — without it — when the one-time script does, after it has started
 *  PowerShell and built its bridge to the sound system (seconds). Until then the bar must not say "listening".
 *  stop() waits for the recorder to finish; a recording let go too soon to hold anything is thrown with code
 *  'short'. [how] is 'mac', 'warm' or 'script'. [io] stands in for the system in tests. */
function startRecording(extensionPath, maxSec, io = {}) {
  const spawn = io.spawn || cp.spawn, now = io.now || Date.now, plat = io.plat || process.platform;
  const MAC = plat === 'darwin', WIN = plat === 'win32'; // here: the system this recorder is for
  const max = maxSec || MAX_RECORD_SECONDS;
  const id = `moopi-rec-${Date.now()}`, stopFile = path.join(tmp(), id + '.stop');
  const startedAt = now();
  let file, err = '', out = '', readyAt = 0, tellReady, finished, how, refused = false;
  const ready = new Promise((resolve) => { tellReady = resolve; });
  const nowReady = () => { if (!readyAt) { readyAt = now(); tellReady(); } };
  const helper = WIN && warm && warm.usable && !warm.busy && !warm.dead ? warm : null;
  if (MAC) {
    how = 'mac'; file = path.join(tmp(), id + '.m4a');
    const bin = path.join(extensionPath, 'bin', 'darwin', 'moopi-rec');
    try { fs.chmodSync(bin, 0o755); } catch (e) {}
    const child = spawn(bin, [file, stopFile, String(max)]);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    finished = new Promise((resolve) => { child.on('exit', resolve); child.on('error', (e) => { err += String(e); resolve(1); }); });
    nowReady();
  } else if (helper) {
    how = 'warm'; file = path.join(tmp(), id + '.wav');
    helper.busy = true;
    finished = new Promise((resolve) => {
      const done = () => { helper.listeners.delete(hear); helper.busy = false; resolve(0); };
      const hear = (line) => {
        if (line === null) { if (!err) err = 'the recorder stopped'; done(); return; }
        const [word, of, ...rest] = line.split(' ');
        if (of !== id) return;
        if (word === 'ready') nowReady();
        else if (word === 'failed') { refused = true; err += rest.join(' '); done(); }
        else if (word === 'ok') { out += 'ok ' + rest.join(' '); done(); }
      };
      helper.listeners.add(hear);
      if (!helper.tell(`rec ${id} ${max}`)) { if (!err) err = 'the recorder stopped'; done(); }
    });
  } else if (WIN) {
    how = 'script'; file = path.join(tmp(), id + '.wav');
    const script = path.join(tmp(), id + '.ps1');
    fs.writeFileSync(script, RECORD_PS);
    const child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Out', file, '-Stop', stopFile, '-Max', String(max)], { windowsHide: true });
    child.on('exit', () => { try { fs.unlinkSync(script); } catch (e) {} });
    child.stdout.on('data', (d) => { out += d; if (/\bready\b/.test(out)) nowReady(); });
    child.stderr.on('data', (d) => { err += d; });
    finished = new Promise((resolve) => { child.on('exit', resolve); child.on('error', (e) => { err += String(e); resolve(1); }); });
  } else {
    throw new Error('recording: unsupported platform');
  }
  let stopping = false;
  return {
    file,
    ready,
    how,
    isReady: () => readyAt > 0,
    // The recorder ended by itself — its own limit, a refusal, its process gone — before anybody asked it to:
    // the bar must not go on counting over a recorder that records no more.
    ended: finished.then(() => !stopping),
    stop: async () => {
      const stoppedAt = now();
      stopping = true;
      try { fs.writeFileSync(stopFile, 'stop'); } catch (e) {}
      let answered = true;
      if (how === 'warm') {
        // The helper answers soon after the stop file (it saves the file first); one that does not is let go
        // and not used again, and what it left behind — a file half written, perhaps — is not taken for a recording.
        let timer;
        const patience = (io.answerMs || WARM_ANSWER_MS) + Math.max(0, stoppedAt - startedAt) / 10;
        answered = await Promise.race([finished.then(() => true), new Promise((resolve) => { timer = setTimeout(() => resolve(false), patience); })]);
        clearTimeout(timer);
        if (!answered) { err += 'the recorder did not answer'; stopWarmRecorder(true); }
      } else await finished;
      try { fs.unlinkSync(stopFile); } catch (e) {}
      let size = 0; try { size = fs.statSync(file).size; } catch (e) {}
      const verdict = answered ? recordingVerdict({ size, err, startedAt, readyAt, stoppedAt }) : 'none';
      if (verdict === 'mic') { const e = new Error('microphone denied'); e.code = 'mic'; throw e; }
      if (verdict) {
        // A kept-ready recorder that gave no sound is not trusted again — unless it was the sound system that
        // refused (a microphone unplugged or busy): the one-time script would have been refused the same.
        if (verdict === 'none' && how === 'warm' && !refused) stopWarmRecorder(true);
        // How long it ran goes with it: the server groups reports without their numbers.
        const timing = ` (${stoppedAt - startedAt} ms after the tap, recorder ${readyAt ? 'ready after ' + (readyAt - startedAt) + ' ms' : 'not ready'}, ${size} bytes${how === 'warm' ? ', kept-ready recorder' : ''})`;
        const e = new Error((verdict === 'short' ? 'let go before anything was recorded' : 'no audio' + (err ? ': ' + err.replace(/\s+/g, ' ').trim().slice(0, 200) : '')) + timing);
        if (verdict === 'short') { e.code = 'short'; try { fs.unlinkSync(file); } catch (x) {} }
        throw e;
      }
      const seconds = Number((out.match(/ok (\d+)s/) || [])[1] || 0);
      return { file, size, seconds, readyMs: readyAt ? readyAt - startedAt : null, how };
    },
    cancel: () => { try { fs.writeFileSync(stopFile, 'stop'); } catch (e) {} },
  };
}

// ---------- a long recording goes up in pieces ----------
// Windows records plain sound, 32 KB a second: an hour is 115 MB, and MOOPI takes 50 MB in one upload. A
// recording above PIECE_ABOVE_BYTES (ten minutes on Windows — what went up whole before) is cut into pieces
// of at most PIECE_SECONDS, each cut at the quietest moment of the half-minute before its limit, so that no
// word is cut in two. The Mac's recording is compressed (an hour is 14 MB) and goes up whole.
const PIECE_ABOVE_BYTES = 20 * 1024 * 1024;
const PIECE_SECONDS = 8 * 60;
const QUIET_WINDOW_SECONDS = 30;
const QUIET_FRAME_MS = 100, QUIET_FRAMES = 3; // the cut falls in the middle of the quietest 0.3 s
/** Where the sound lies in a WAV file: {rate, channels, bits, block, start, length}, or null when the file is
 *  not plain 16-bit sound (then it is left whole). */
function wavLayout(fd, size) {
  const head = Buffer.alloc(12);
  if (fs.readSync(fd, head, 0, 12, 0) < 12 || head.toString('ascii', 0, 4) !== 'RIFF' || head.toString('ascii', 8, 12) !== 'WAVE') return null;
  let at = 12, fmt = null;
  const chunk = Buffer.alloc(8);
  while (at + 8 <= size) {
    if (fs.readSync(fd, chunk, 0, 8, at) < 8) return null;
    const id = chunk.toString('ascii', 0, 4), len = chunk.readUInt32LE(4);
    if (id === 'fmt ') {
      const f = Buffer.alloc(16);
      if (len < 16 || fs.readSync(fd, f, 0, 16, at + 8) < 16) return null;
      fmt = { tag: f.readUInt16LE(0), channels: f.readUInt16LE(2), rate: f.readUInt32LE(4), block: f.readUInt16LE(12), bits: f.readUInt16LE(14) };
    } else if (id === 'data') {
      if (!fmt || fmt.tag !== 1 || fmt.bits !== 16 || !fmt.block || !fmt.rate) return null;
      const start = at + 8, length = Math.min(len || size - start, size - start);
      return { rate: fmt.rate, channels: fmt.channels, bits: fmt.bits, block: fmt.block, start, length: length - (length % fmt.block) };
    }
    at += 8 + len + (len % 2);
  }
  return null;
}
function wavHeader(layout, length) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'ascii'); h.writeUInt32LE(36 + length, 4); h.write('WAVE', 8, 'ascii'); h.write('fmt ', 12, 'ascii');
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(layout.channels, 22); h.writeUInt32LE(layout.rate, 24);
  h.writeUInt32LE(layout.rate * layout.block, 28); h.writeUInt16LE(layout.block, 32); h.writeUInt16LE(layout.bits, 34);
  h.write('data', 36, 'ascii'); h.writeUInt32LE(length, 40);
  return h;
}
/** The quietest moment in the sound between [from] and [to] (offsets into the sound, whole frames): where a
 *  recording is cut. */
function quietest(fd, layout, from, to) {
  const frame = Math.max(layout.block, Math.round(layout.rate * QUIET_FRAME_MS / 1000) * layout.block);
  const buf = Buffer.alloc(to - from);
  const got = fs.readSync(fd, buf, 0, buf.length, layout.start + from);
  const loud = [];
  for (let at = 0; at + frame <= got; at += frame) {
    let sum = 0;
    for (let i = at; i < at + frame; i += layout.block) sum += Math.abs(buf.readInt16LE(i));
    loud.push(sum);
  }
  if (loud.length < QUIET_FRAMES) return to;
  let best = 0, least = Infinity;
  for (let i = 0; i + QUIET_FRAMES <= loud.length; i++) {
    let sum = 0; for (let k = 0; k < QUIET_FRAMES; k++) sum += loud[i + k];
    if (sum <= least) { least = sum; best = i; } // the latest of equally quiet moments: the longest piece
  }
  return from + (best * frame) + Math.floor(QUIET_FRAMES / 2) * frame + frame / 2 - ((frame / 2) % layout.block);
}
/** [file] as the files to send: itself when it is small enough (or not plain sound), else pieces written
 *  beside it — the caller deletes them. [limits] stands in for the sizes in tests. */
function wavPieces(file, limits = {}) {
  const above = limits.above || PIECE_ABOVE_BYTES, seconds = limits.seconds || PIECE_SECONDS, window = limits.window || QUIET_WINDOW_SECONDS;
  let size = 0; try { size = fs.statSync(file).size; } catch (e) { return [file]; }
  if (size <= above || !/\.wav$/i.test(file)) return [file];
  const fd = fs.openSync(file, 'r');
  try {
    const layout = wavLayout(fd, size);
    if (!layout) return [file];
    const perSecond = layout.rate * layout.block;
    const most = seconds * perSecond, look = Math.min(window * perSecond, Math.floor(most / 2 / layout.block) * layout.block);
    const cuts = [0];
    while (layout.length - cuts[cuts.length - 1] > most) {
      const from = cuts[cuts.length - 1], limit = from + most;
      cuts.push(Math.min(limit, Math.max(from + layout.block, quietest(fd, layout, limit - look, limit))));
    }
    cuts.push(layout.length);
    if (cuts.length < 3) return [file];
    const out = [], block = Buffer.alloc(1024 * 1024);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const name = file.replace(/\.wav$/i, `-${i + 1}.wav`), to = fs.openSync(name, 'w');
      try {
        fs.writeSync(to, wavHeader(layout, cuts[i + 1] - cuts[i]));
        for (let at = cuts[i]; at < cuts[i + 1];) {
          const n = fs.readSync(fd, block, 0, Math.min(block.length, cuts[i + 1] - at), layout.start + at);
          if (n <= 0) break;
          fs.writeSync(to, block, 0, n); at += n;
        }
      } finally { fs.closeSync(to); }
      out.push(name);
    }
    return out;
  } finally { fs.closeSync(fd); }
}

// ---------- the screen: the person marks a region (macOS: screencapture; Windows: Snip), a PNG comes back ----------
async function screenshot(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `ekran-${stamp()}.png`);
  if (MAC) {
    try { await run('/usr/sbin/screencapture', ['-i', '-x', file]); } // -i: a region by hand, Esc cancels; -x: no sound
    catch (e) { if (/could not create image/i.test(String(e.message))) { const d = new Error('screen recording not allowed'); d.code = 'screen'; throw d; } throw e; }
    return fs.existsSync(file) ? file : null;
  }
  if (WIN) {
    await ps("Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.Clipboard]::Clear(); Start-Process 'ms-screenclip:'");
    const until = Date.now() + 45000;
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, 600));
      const got = await ps("Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; $i = [Windows.Forms.Clipboard]::GetImage(); if ($i) { $i.Save($args[0], [Drawing.Imaging.ImageFormat]::Png); 'ok' } else { 'none' }", [file]).catch(() => 'none');
      if (got === 'ok') return file;
    }
    return null;
  }
  throw new Error('screenshot: unsupported platform');
}

// ---------- the clipboard: a picture copied anywhere, as a file; a file, onto the clipboard as a picture ----------
async function clipboardImage(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `bufer-${stamp()}.png`);
  if (MAC) {
    const ok = await run('/usr/bin/osascript', ['-e', `try
set f to open for access POSIX file "${file}" with write permission
write (the clipboard as «class PNGf») to f
close access f
return "ok"
on error
try
close access POSIX file "${file}"
end try
return "none"
end try`]).catch(() => 'none');
    if (ok !== 'ok') { try { fs.unlinkSync(file); } catch (e) {} return null; }
    return fs.existsSync(file) && fs.statSync(file).size > 100 ? file : null;
  }
  if (WIN) {
    const got = await ps("Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; $i = [Windows.Forms.Clipboard]::GetImage(); if ($i) { $i.Save($args[0], [Drawing.Imaging.ImageFormat]::Png); 'ok' } else { 'none' }", [file]).catch(() => 'none');
    return got === 'ok' ? file : null;
  }
  return null;
}
async function copyImage(file) {
  if (MAC) return run('/usr/bin/osascript', ['-e', `set the clipboard to (read (POSIX file "${file}") as «class PNGf»)`]);
  if (WIN) return ps("Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; $i = [Drawing.Image]::FromFile($args[0]); [Windows.Forms.Clipboard]::SetImage($i)", [file]);
  throw new Error('clipboard: unsupported platform');
}

// ---------- sound: an MP3 through the system's own player; the handle lets a voice be cut short ----------
// The player is a process of its own, and nothing ends it with the window by itself: one person, 28.12.2026,
// heard a reading go on after the window had started afresh, beside the new one and out of every Stop's reach.
// Now it ends when [owner] (the extension's process) is gone, closed or not (0.9.25). On Windows the script
// itself looks every fifth of a second; on the Mac a small watcher beside it, gone with the player.
/** The Windows player: plays [file] to its end, or until [owner] has exited. A file that never opens is let go
 *  after 20 s (until 0.9.24 it waited for ever, and every reading after it with it). */
function playScript(file, owner) {
  return [
    'Add-Type -AssemblyName PresentationCore',
    `try { $o = [Diagnostics.Process]::GetProcessById(${Number(owner)}) } catch { $o = $null }`,
    'function Gone { try { return ($o -ne $null) -and $o.HasExited } catch { return $false } }',
    `$p = New-Object System.Windows.Media.MediaPlayer; $p.Open([Uri]${JSON.stringify(file)}); Start-Sleep -m 300; $p.Play()`,
    '$i = 0; while (-not $p.NaturalDuration.HasTimeSpan) { if ((Gone) -or $i -ge 200) { $p.Close(); exit }; Start-Sleep -m 100; $i++ }',
    '$end = [DateTime]::Now.AddMilliseconds($p.NaturalDuration.TimeSpan.TotalMilliseconds + 300)',
    'while ([DateTime]::Now -lt $end -and -not (Gone)) { Start-Sleep -m 200 }',
    '$p.Close()',
  ].join('; ');
}
function play(file, owner = process.pid) {
  let child;
  if (MAC) child = cp.spawn('/usr/bin/afplay', [file]);
  else if (WIN) child = cp.spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', playScript(file, owner)], { windowsHide: true });
  else child = cp.spawn('sh', ['-c', `mpg123 -q "${file}" || ffplay -nodisp -autoexit -loglevel quiet "${file}"`]);
  let watcher = null;
  if (MAC && child.pid) {
    watcher = cp.spawn('/bin/sh', ['-c', `while kill -0 ${Number(owner)} 2>/dev/null && kill -0 ${child.pid} 2>/dev/null; do sleep 0.3; done; kill ${child.pid} 2>/dev/null`], { stdio: 'ignore' });
    watcher.on('error', () => {});
  }
  const done = new Promise((resolve) => { child.on('exit', resolve); child.on('error', resolve); });
  done.then(() => { if (watcher) { try { watcher.kill(); } catch (e) {} } });
  return { done, pid: child.pid, stop: () => { try { child.kill(); } catch (e) {} } };
}

// ---------- the window to the front (after a hotkey from elsewhere) ----------
function activateWindow(appName) {
  try {
    if (MAC) cp.execFile('/usr/bin/osascript', ['-e', `tell application "System Events" to set frontmost of (first process whose name contains "${appName}") to true`], () => {});
    else if (WIN) cp.execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', `(New-Object -ComObject WScript.Shell).AppActivate('${appName}')`], { windowsHide: true }, () => {});
  } catch (e) {}
}

/** The system's privacy pane for the microphone or the screen (macOS), so the person can allow MOOPI Desktop. */
function openPrivacy(which) {
  if (!MAC) return;
  const pane = which === 'mic' ? 'Privacy_Microphone' : 'Privacy_ScreenCapture';
  cp.execFile('/usr/bin/open', [`x-apple.systempreferences:com.apple.preference.security?${pane}`], () => {});
}
// ---------- Windows: "MOOPI'ga yuborish" in Explorer's right-click menu (the current user's registry, no admin) ----------
async function explorerMenu(enable, label, dest) {
  if (!WIN) return;
  if (!enable) {
    await ps("Remove-Item -Path 'HKCU:\\Software\\Classes\\*\\shell\\MOOPI' -Recurse -ErrorAction SilentlyContinue");
    return;
  }
  const cmd = `powershell -NoProfile -WindowStyle Hidden -Command "Copy-Item -LiteralPath '%1' -Destination '${dest.replace(/'/g, "''")}'"`;
  await ps(`$k = 'HKCU:\\Software\\Classes\\*\\shell\\MOOPI'
New-Item -Path $k -Force | Out-Null
Set-ItemProperty -Path $k -Name '(Default)' -Value $args[0]
Set-ItemProperty -Path $k -Name 'Icon' -Value $args[1]
New-Item -Path "$k\\command" -Force | Out-Null
Set-ItemProperty -Path "$k\\command" -Name '(Default)' -Value $args[2]`, [label, process.execPath + ',0', cmd]);
}

// ---------- Windows: a key that works everywhere (RegisterHotKey in a hidden window), reported through a file ----------
const HOTKEY_PS = `param([int]$Mod, [int]$Key, [string]$Trigger)
Add-Type -AssemblyName System.Windows.Forms
$code = @"
using System; using System.Runtime.InteropServices; using System.Windows.Forms;
public class MoopiHotkey : Form {
  [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);
  [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr hWnd, int id);
  public string Trigger; public int Mod; public int Key;
  protected override void OnLoad(EventArgs e) { base.OnLoad(e); this.ShowInTaskbar = false; this.WindowState = FormWindowState.Minimized; this.Visible = false;
    if (!RegisterHotKey(this.Handle, 1, (uint)Mod, (uint)Key)) { Console.Error.WriteLine("hotkey taken"); Environment.Exit(2); } }
  protected override void WndProc(ref Message m) { if (m.Msg == 0x0312) { try { System.IO.File.WriteAllText(Trigger, DateTime.UtcNow.Ticks.ToString()); } catch {} } base.WndProc(ref m); }
  protected override void OnFormClosed(FormClosedEventArgs e) { UnregisterHotKey(this.Handle, 1); base.OnFormClosed(e); }
}
"@
Add-Type -TypeDefinition $code -ReferencedAssemblies System.Windows.Forms
$f = New-Object MoopiHotkey; $f.Trigger = $Trigger; $f.Mod = $Mod; $f.Key = $Key
[System.Windows.Forms.Application]::Run($f)
`;
const MODS = { ctrl: 2, alt: 1, shift: 4, win: 8 };
/** "Ctrl+Alt+M" → {mod, key}; null when it is not a key we can register. */
function parseHotkey(text) {
  const parts = String(text || '').toLowerCase().split('+').map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const key = parts.pop(); let mod = 0;
  for (const m of parts) { if (!(m in MODS)) return null; mod |= MODS[m]; }
  if (!/^[a-z0-9]$/.test(key) && key !== 'space') return null;
  const vk = key === 'space' ? 0x20 : key.toUpperCase().charCodeAt(0);
  return { mod: mod | 0x4000, key: vk }; // 0x4000: MOD_NOREPEAT
}
/** Starts the helper; onPress() each time the key is pressed anywhere. Returns {stop}. Windows only. */
function startHotkey(text, onPress) {
  if (!WIN) return null;
  const hk = parseHotkey(text); if (!hk) return null;
  const script = path.join(tmp(), 'moopi-hotkey.ps1'), trigger = path.join(tmp(), 'moopi-hotkey.trigger');
  fs.writeFileSync(script, HOTKEY_PS);
  try { fs.unlinkSync(trigger); } catch (e) {}
  const child = cp.spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script, '-Mod', String(hk.mod), '-Key', String(hk.key), '-Trigger', trigger], { windowsHide: true });
  let last = '';
  const poll = setInterval(() => { try { const v = fs.readFileSync(trigger, 'utf8'); if (v && v !== last) { last = v; onPress(); } } catch (e) {} }, 250);
  return { stop: () => { clearInterval(poll); try { child.kill(); } catch (e) {} try { fs.unlinkSync(trigger); } catch (e) {} } };
}
// ---------- keystrokes: paste what is on the clipboard into the focused input, then Enter — the way a
// dictation program types into any app. The request itself is then made by Claude Code's own panel, with the
// person's own sign-in; MOOPI only did the typing. (macOS asks for Accessibility once.)
// Every key goes only into MOOPI Desktop's own window (owner, 08.11.2026: "boshqa dasturga tushib qolishi
// mumkin — yechim topish kerak"): right before each key the system is asked which window is in front, in the
// same call that sends the key, and when it is not MOOPI Desktop's nothing is sent at all (code 'front').

/** MOOPI Desktop's own windows: the extension host is a child of the app's main process, which owns them;
 *  the app's bundle (macOS) or executable (Windows) is the second way to know them. */
let ownOverride = null; // tests only
function ownApp(exe = process.execPath || '', ppid = process.ppid, mac = MAC) {
  if (ownOverride) return ownOverride;
  const i = exe.indexOf('.app/');
  return { pid: ppid, app: mac ? (i > 0 ? exe.slice(0, i + 4) : '') : exe };
}
function _setOwn(own) { ownOverride = own; }
const GUARD_MAC = [
  'on run argv',
  'set wantPid to (item 1 of argv) as integer',
  'set wantApp to item 2 of argv',
  'set steps to item 3 of argv',
  'if steps is "check" then',
  'if my isOurs(wantPid, wantApp) then return "front"',
  'return "back"',
  'end if',
  'repeat with s in (characters of steps)',
  'if not my isOurs(wantPid, wantApp) then error "MOOPI_NOT_FRONT" number 9001',
  'tell application "System Events"',
  'if (s as text) is "v" then',
  'keystroke "v" using command down',
  'delay 0.25',
  'else',
  'key code 36',
  'end if',
  'end tell',
  'end repeat',
  'return "ok"',
  'end run',
  'on isOurs(wantPid, wantApp)',
  'tell application "System Events"',
  'set p to first application process whose frontmost is true',
  'if unix id of p is wantPid then return true',
  'if wantApp is not "" then',
  'try',
  'set f to POSIX path of (application file of p)',
  'if f starts with wantApp then return true',
  'end try',
  'end if',
  'end tell',
  'return false',
  'end isOurs',
];
const GUARD_PS = `param([int]$OwnPid, [string]$Exe, [string]$Steps)
$sig = @'
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
[StructLayout(LayoutKind.Sequential)] public struct LII { public uint cbSize; public uint dwTime; }
[DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LII l);
'@
Add-Type -Namespace MoopiKeys -Name U -MemberDefinition $sig
function Ours {
  $p = [uint32]0
  [void][MoopiKeys.U]::GetWindowThreadProcessId([MoopiKeys.U]::GetForegroundWindow(), [ref]$p)
  if ($p -eq $OwnPid) { return $true }
  try { return ((Get-Process -Id $p -ErrorAction Stop).Path -ieq $Exe) } catch { return $false }
}
if ($Steps -eq 'check') {
  $l = New-Object MoopiKeys.U+LII
  $l.cbSize = 8
  [void][MoopiKeys.U]::GetLastInputInfo([ref]$l)
  $now = ([long][Environment]::TickCount + 4294967296) % 4294967296
  $idle = ($now - [long]$l.dwTime + 4294967296) % 4294967296
  $front = 'back'
  if (Ours) { $front = 'front' }
  Write-Output ($front + ' ' + $idle)
  exit 0
}
Add-Type -AssemblyName System.Windows.Forms
foreach ($s in $Steps.ToCharArray()) {
  if (-not (Ours)) { Write-Output 'MOOPI_NOT_FRONT'; exit 9 }
  if ($s -eq 'v') { [System.Windows.Forms.SendKeys]::SendWait('^v'); Start-Sleep -Milliseconds 250 }
  else { [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') }
}
Write-Output 'ok'
`;
function guardScript() {
  const file = path.join(tmp(), 'moopi-keys.ps1');
  try { if (fs.readFileSync(file, 'utf8') === GUARD_PS) return file; } catch (e) {}
  fs.writeFileSync(file, GUARD_PS);
  return file;
}
function guardWin(steps) {
  const own = ownApp();
  return new Promise((resolve, reject) => {
    cp.execFile('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', guardScript(), '-OwnPid', String(own.pid), '-Exe', own.app, '-Steps', steps],
      { windowsHide: true }, (e, out, errText) => {
        const text = String(out || '').trim();
        if (/MOOPI_NOT_FRONT/.test(text)) { const d = new Error('MOOPI Desktop is not the window in front'); d.code = 'front'; return reject(d); }
        if (e) { const d = new Error('key guard: ' + String(errText || e.message).slice(0, 300)); d.code = 'guard'; return reject(d); }
        resolve(text);
      });
  });
}
async function guardMac(steps) {
  const own = ownApp();
  try {
    return await run('/usr/bin/osascript', [...GUARD_MAC.flatMap((line) => ['-e', line]), String(own.pid), own.app, steps]);
  } catch (e) {
    const m = String(e.message);
    if (/MOOPI_NOT_FRONT|9001/.test(m)) { const d = new Error('MOOPI Desktop is not the window in front'); d.code = 'front'; throw d; }
    if (/assistive access|not allowed|1002|-1743/i.test(m)) { const d = new Error('accessibility not allowed'); d.code = 'ax'; throw d; }
    const d = new Error('key guard: ' + m); d.code = 'guard'; throw d;
  }
}
/** Is MOOPI Desktop's window the one in front, and how long since the person last touched the keyboard or
 *  mouse anywhere (seconds)? {front, idle}; idle is null when the system does not say. */
async function frontState() {
  if (MAC) {
    const front = (await guardMac('check')) === 'front';
    let idle = null;
    try { const m = /"HIDIdleTime"\s*=\s*(\d+)/.exec(await run('/usr/sbin/ioreg', ['-c', 'IOHIDSystem', '-d', '4'])); if (m) idle = Number(m[1]) / 1e9; } catch (e) {}
    return { front, idle };
  }
  if (WIN) {
    const [front, ms] = (await guardWin('check')).split(/\s+/);
    return { front: front === 'front', idle: ms !== undefined && !isNaN(+ms) ? +ms / 1000 : null };
  }
  return { front: false, idle: null };
}
/** MOOPI Desktop's window to the front — only for something the person asked for themselves (their voice,
 *  a button they pressed); never for what MOOPI does by itself. */
async function bringOwnToFront() {
  const own = ownApp();
  try {
    if (MAC) await run('/usr/bin/osascript', ['-e', `tell application "System Events" to set frontmost of (first application process whose unix id is ${Number(own.pid)}) to true`]);
    else if (WIN) await ps(`[void](New-Object -ComObject WScript.Shell).AppActivate(${Number(own.pid)})`);
  } catch (e) {}
}
/** Cmd/Ctrl+V (and Enter when [submit]) into MOOPI Desktop's window; nothing when another window is in front. */
async function pasteAndEnter(submit) {
  const steps = submit ? 've' : 'v';
  if (MAC) { await guardMac(steps); return; }
  if (WIN) { await guardWin(steps); return; }
  throw new Error('typing: unsupported platform');
}
/** The keys without asking the system which window is in front — only when the check itself could not run
 *  (code 'guard', reported) and the editor says its own window has the focus: never worse than before 0.9.6. */
async function pasteAndEnterPlain(submit) {
  if (MAC) {
    try {
      await run('/usr/bin/osascript', ['-e', 'tell application "System Events" to keystroke "v" using command down',
        ...(submit ? ['-e', 'delay 0.25', '-e', 'tell application "System Events" to key code 36'] : [])]);
    } catch (e) {
      if (/assistive access|not allowed|1002/i.test(String(e.message))) { const d = new Error('accessibility not allowed'); d.code = 'ax'; throw d; }
      throw e;
    }
    return;
  }
  if (WIN) {
    await ps(`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^v')${submit ? "; Start-Sleep -m 250; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')" : ''}`);
    return;
  }
  throw new Error('typing: unsupported platform');
}
/** Enter alone, the old way (see pasteAndEnterPlain). */
async function pressEnterPlain() {
  if (MAC) { await run('/usr/bin/osascript', ['-e', 'tell application "System Events" to key code 36']); return; }
  if (WIN) { await ps("Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')"); return; }
  throw new Error('typing: unsupported platform');
}
/** Enter alone, into MOOPI Desktop's window (the text is already in Claude's input). */
async function pressEnter() {
  if (MAC) { await guardMac('e'); return; }
  if (WIN) { await guardWin('e'); return; }
  throw new Error('typing: unsupported platform');
}
function openAccessibility() { if (MAC) cp.execFile('/usr/bin/open', ['x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'], () => {}); }
module.exports = { WIN, MAC, openCommand, openLink, startRecording, recordingVerdict, wavPieces, RECORD_PS, WARM_PS, MAX_RECORD_SECONDS, warmRecorder, stopWarmRecorder, configureWarm, _resetWarm, screenshot, clipboardImage, copyImage, play, playScript, activateWindow, openPrivacy, openAccessibility, explorerMenu, startHotkey, parseHotkey, pasteAndEnter, pasteAndEnterPlain, pressEnter, pressEnterPlain, frontState, bringOwnToFront, ownApp, _setOwn, ps, run };
