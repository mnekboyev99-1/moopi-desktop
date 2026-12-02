// The assistant: a thin voice bar under Claude Code's own panel (a view in Claude's container) and a light in
// the status bar — never a second chat. It listens, types what was said into Claude's panel (the clipboard and
// the system's keystrokes, as a dictation program would), and reads Claude's answer aloud from the panel's
// transcript. The conversation itself lives only in Claude's panel. It never calls Anthropic itself: the panel
// makes every request on the person's own sign-in. Behind it: the microphone and the screen (platform.js),
// MOOPI's speech-to-text and voice (the server).
'use strict';
const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const platform = require('./platform');
const net = require('./net');

const WORKSPACE_DIR = path.join(os.homedir(), 'MOOPI');
const VIEW_ID = 'moopi.yordamchi';
const EXPECT_MS = 5 * 60 * 1000;
const NOTE_MS = 6000;
const MIC_STARTING_MS = 4000; // a recorder that never says it is ready is taken as ready after this
const state = { view: null, status: null, getCtx: null, listening: null, phase: 'idle', caption: '', speaking: null, queue: Promise.resolve(),
  stopSpeech: false, pendingImage: null, expecting: 0, typing: false, autoStop: null, noteTimer: null, expectTimer: null, micStarting: false, micTimer: null };

function post(msg) { if (state.view) state.view.webview.postMessage(msg); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Registers the bar (a view in Claude Code's container) and the status bar light. [getCtx] makes the
 *  context the bar works with (extension.js's assistantContext). */
function init(getCtx, context) {
  state.getCtx = getCtx;
  state.status = vscode.window.createStatusBarItem('moopi.assistant', vscode.StatusBarAlignment.Right, 1000);
  state.status.name = 'MOOPI';
  context.subscriptions.push(state.status);
  context.subscriptions.push(vscode.window.registerWebviewViewProvider(VIEW_ID,
    { resolveWebviewView: (view) => resolve(getCtx(), view) }, { webviewOptions: { retainContextWhenHidden: true } }));
  showStatus(getCtx());
}
function resolve(ctx, view) {
  state.view = view;
  const media = vscode.Uri.joinPath(ctx.context.extensionUri, 'media');
  view.webview.options = { enableScripts: true, localResourceRoots: [media, vscode.Uri.file(WORKSPACE_DIR)] };
  const nonce = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const js = view.webview.asWebviewUri(vscode.Uri.joinPath(media, 'assistant.js'));
  const css = view.webview.asWebviewUri(vscode.Uri.joinPath(media, 'assistant.css'));
  view.webview.html = `<!doctype html><html lang="${ctx.lang()}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${view.webview.cspSource} data:; style-src ${view.webview.cspSource}; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${css}"></head><body><div id="root"></div><script nonce="${nonce}" src="${js}"></script></body></html>`;
  view.webview.onDidReceiveMessage((m) => onMessage(state.getCtx(), m).catch((e) => { const c = state.getCtx(); c.reportError('assistant:' + m.kind, e); note(c, String((e && e.message) || e)); }));
  view.onDidDispose(() => { if (state.view === view) state.view = null; });
  post({ kind: 'init', t: strings(ctx), state: state.phase, caption: state.caption });
}
function strings(ctx) {
  const keys = ['as_ready', 'as_listening', 'as_thinking', 'as_claude_thinking', 'as_reading', 'as_speaking', 'as_tap_talk', 'as_tap_stop', 'as_type', 'as_send',
    'as_screen', 'as_clip', 'as_usage', 'as_replay', 'as_stop', 'as_new', 'as_image', 'as_remove', 'as_answered'];
  const out = {}; for (const k of keys) out[k] = ctx.t(k); return out;
}

async function onMessage(ctx, m) {
  if (m.kind === 'ready') post({ kind: 'init', t: strings(ctx), state: state.phase, caption: state.caption });
  else if (m.kind === 'talk') await talk(ctx);
  else if (m.kind === 'ask') await askText(ctx, String(m.text || '').trim());
  else if (m.kind === 'screen') await askScreen(ctx);
  else if (m.kind === 'clip') await askClipboard(ctx);
  else if (m.kind === 'usage') await usage(ctx);
  else if (m.kind === 'replay') replay(ctx);
  else if (m.kind === 'stop') stop(ctx);
  else if (m.kind === 'new') await newConversation(ctx);
  else if (m.kind === 'detach') { state.pendingImage = null; post({ kind: 'detach' }); }
}

/** Brings the bar into sight (without taking the keyboard from Claude's field unless [focus]). */
function open(ctx, focus) {
  if (state.view) { try { state.view.show(!focus); return; } catch (e) {} }
  vscode.commands.executeCommand(VIEW_ID + '.focus').then(undefined, () => {});
}
function stop(ctx) { stopSpeaking(); state.expecting = 0; phase(ctx, 'idle'); }
async function newConversation(ctx) {
  stopSpeaking(); state.pendingImage = null; state.expecting = 0; post({ kind: 'detach' }); phase(ctx, 'idle');
  try { await vscode.commands.executeCommand('claude-vscode.newConversation'); } catch (e) {}
}

// ---------- the state: the bar's line and the status bar light ----------
function phase(ctx, p, caption) {
  state.phase = p; state.caption = caption || '';
  post({ kind: 'state', state: p, caption: state.caption });
  showStatus(ctx);
  vscode.commands.executeCommand('setContext', 'moopi.speaking', p === 'speaking').then(undefined, () => {});
  vscode.commands.executeCommand('setContext', 'moopi.listening', p === 'listening').then(undefined, () => {});
}
function showStatus(ctx, override) {
  const s = state.status; if (!s) return;
  const p = state.phase;
  s.backgroundColor = undefined; s.command = 'moopi.talk';
  if (override) { s.text = '$(warning) ' + override.slice(0, 70); s.tooltip = override; s.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground'); }
  else if (p === 'listening') { s.text = (state.micStarting ? '$(sync~spin) ' : '$(record) ') + ctx.t(state.micStarting ? 'as_mic_starting' : 'as_listening_short'); s.tooltip = ctx.t('as_tap_stop'); s.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground'); }
  else if (p === 'thinking') { s.text = '$(sync~spin) ' + (state.caption || ctx.t('as_claude_thinking')); s.tooltip = state.caption || ctx.t('as_claude_thinking'); }
  else if (p === 'speaking') { s.text = '$(unmute) ' + (state.caption || ctx.t('as_reading')); s.tooltip = ctx.t('as_stop'); s.command = 'moopi.assistantStop'; }
  else { s.text = '$(mic) MOOPI'; s.tooltip = ctx.t('as_tap_talk'); }
  s.show();
}
/** A short line in the bar (red for a problem) and, for a problem, in the status bar for a moment. */
function note(ctx, text, level) {
  post({ kind: 'note', text, level: level || 'error' });
  if ((level || 'error') !== 'error') return;
  clearTimeout(state.noteTimer);
  showStatus(ctx, text);
  state.noteTimer = setTimeout(() => showStatus(ctx), NOTE_MS);
}

// ---------- the microphone: tap, speak, tap ----------
async function talk(ctx) {
  open(ctx, false);
  if (state.listening) { await finishListening(ctx); return; }
  if (state.typing) return;
  stopSpeaking();
  if (!ctx.api.token) { note(ctx, ctx.t('signin')); return; }
  try {
    const rec = state.listening = platform.startRecording(ctx.context.extensionPath, 120);
    // "Listening" only once the recorder records: on Windows it needs a moment to start, and words said
    // into that moment were lost while the bar already said it was listening.
    const hears = () => {
      clearTimeout(state.micTimer);
      if (state.listening !== rec || !state.micStarting) return;
      state.micStarting = false; phase(ctx, 'listening', ctx.t('as_listening'));
    };
    state.micStarting = !rec.isReady();
    phase(ctx, 'listening', ctx.t(state.micStarting ? 'as_mic_starting' : 'as_listening'));
    if (state.micStarting) { rec.ready.then(hears); state.micTimer = setTimeout(hears, MIC_STARTING_MS); }
    ctx.sendState();
    state.autoStop = setTimeout(() => finishListening(ctx).catch(() => {}), 121000);
  } catch (e) { state.listening = null; state.micStarting = false; phase(ctx, 'idle'); ctx.reportError('talk', e); note(ctx, ctx.t('dictate_failed') + ': ' + (e.message || e)); }
}
async function finishListening(ctx) {
  const rec = state.listening; if (!rec) return;
  state.listening = null; clearTimeout(state.autoStop); clearTimeout(state.micTimer); state.micStarting = false;
  phase(ctx, 'thinking', ctx.t('as_thinking'));
  ctx.sendState();
  let text = '', seconds = 0;
  try {
    const got = await rec.stop(); seconds = got.seconds || 0;
    text = await transcribe(ctx, got.file);
    try { fs.unlinkSync(got.file); } catch (e) {}
  } catch (e) {
    phase(ctx, 'idle');
    // Let go before anything was recorded (a second tap at once): the person's tap, nothing to report.
    if (e && e.code === 'short') { console.warn('[moopi] listen:', e.message); note(ctx, ctx.t('as_too_short')); return; }
    ctx.reportError('listen', e);
    if (e && e.code === 'mic') { note(ctx, ctx.t('as_need_mic')); platform.openPrivacy('mic'); }
    else note(ctx, ctx.t(net.voiceAway(e) ? 'as_voice_away' : 'as_nothing_heard')); // not "nothing heard" when the voice service is away
    return;
  }
  if (!text) { phase(ctx, 'idle'); ctx.noteError('listen', 'empty transcript after ' + seconds + ' s'); note(ctx, seconds < 1 ? ctx.t('as_too_short') : ctx.t('as_nothing_heard')); return; }
  await askText(ctx, text);
}
async function transcribe(ctx, file) {
  const form = new FormData();
  const name = path.basename(file);
  form.append('file', new Blob([fs.readFileSync(file)], { type: name.endsWith('.wav') ? 'audio/wav' : 'audio/mp4' }), name);
  const r = await fetch(`${ctx.api.base}/voice/transcribe`, { method: 'POST', headers: { Authorization: 'Bearer ' + ctx.api.token }, body: form });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 160));
  return String((((await r.json()) || {}).text) || '').trim();
}

// ---------- the question goes into Claude's own panel; the answer comes back through its transcript ----------
async function askText(ctx, text) {
  if (!text) { phase(ctx, 'idle'); return; }
  if (!ctx.claudeReady()) {  // never left at "O'ylayapman…": back to rest, said, and in the log
    phase(ctx, 'idle'); ctx.sendState();
    ctx.noteError('ask', 'Claude Code not ready (' + ctx.claudeState() + ')');
    note(ctx, ctx.t('as_no_brain')); return;
  }
  const image = state.pendingImage; state.pendingImage = null;
  post({ kind: 'detach' });
  await typeToPanel(ctx, text, image);
}
/** What the person asked for (their voice, a button) is typed into MOOPI Desktop's own window: when another
 *  window came to the front meanwhile, MOOPI's is brought back first; the keys themselves are sent only
 *  while it is in front (platform.pasteAndEnter). */
/** Cmd/Ctrl+V (+ Enter) into MOOPI Desktop's window. When the system could not be asked which window is in
 *  front (reported), the old way still types — but only while the editor says its own window has the focus. */
async function keys(ctx, submit) {
  try { await platform.pasteAndEnter(submit); }
  catch (e) {
    if (!e || e.code !== 'guard' || !vscode.window.state.focused) throw e;
    ctx.reportError('keys', e);
    await platform.pasteAndEnterPlain(submit);
  }
}
/** The keyboard into Claude's panel. In the side bar its own "focus input" command does not move the keyboard there
 *  (the text went nowhere and the bar stayed at "Claude o'ylayapti", 09.11.2026): the view is focused first. */
async function focusPanel() {
  const commands = await vscode.commands.getCommands(true);
  for (const c of ['claudeVSCodeSidebarSecondary.focus', 'claudeVSCodeSidebar.focus']) {
    if (commands.includes(c)) { try { await vscode.commands.executeCommand(c); break; } catch (e) {} }
  }
  try { await vscode.commands.executeCommand('claude-vscode.focus'); } catch (e) {}
}
/** The text was typed; if Claude starts nothing, the bar does not wait for five minutes: it says so, the text is on the clipboard. */
async function confirmTaken(ctx, since) {
  if (!ctx.claudeStartedSince || await ctx.claudeStartedSince(since, 20000)) return;
  if (state.phase !== 'thinking') return;
  phase(ctx, 'idle'); clearTimeout(state.expectTimer); state.expecting = 0;
  ctx.noteError('type', 'Claude did not take the text');
  note(ctx, ctx.t('as_not_taken'));
}
async function toFront() {
  const st = await platform.frontState().catch(() => null);
  if (st && !st.front) { await platform.bringOwnToFront(); await wait(500); }
}
/** Types [text] (and a picture before it) into Claude's panel and presses Enter.
 *  Every key goes only into MOOPI Desktop's window; another window in front → nothing typed (code 'front'). */
async function typeToPanel(ctx, text, image) {
  if (state.typing) { note(ctx, ctx.t('quick_busy')); return false; }
  state.typing = true;
  stopSpeaking();
  phase(ctx, 'thinking', ctx.t('as_claude_thinking'));
  ctx.sendState();
  try {
    await toFront();
    await ctx.openClaude();
    await focusPanel();
    await wait(700);
    if (image) { await platform.copyImage(image); await keys(ctx, false); await wait(600); }
    await vscode.env.clipboard.writeText(text);
    const since = Date.now();
    await keys(ctx, true);
    expect(ctx);
    confirmTaken(ctx, since).catch((e) => ctx.noteError('confirm', e));
    return true;
  } catch (e) {
    phase(ctx, 'idle');
    if (e && e.code === 'front') { await vscode.env.clipboard.writeText(text).catch(() => {}); note(ctx, ctx.t('as_not_front')); return false; }
    ctx.reportError('type', e);
    if (e && e.code === 'ax') { note(ctx, ctx.t('as_need_ax')); platform.openAccessibility(); }
    else note(ctx, ctx.t('as_failed'));
    return false;
  } finally { state.typing = false; ctx.sendState(); }
}
/** Puts [text] into Claude's input box and leaves it there for the person to go on writing — the mention of
 *  a file dragged over from the app (0.9.11). Nothing is sent. False when it could not be typed (another
 *  window in front, the keys refused, the panel busy with a question): the text is on the clipboard then,
 *  and the caller says so. */
async function putInPanel(ctx, text) {
  if (state.typing) { await vscode.env.clipboard.writeText(text).catch(() => {}); return false; }
  state.typing = true;
  try {
    await toFront();
    await ctx.openClaude();
    await focusPanel();
    await wait(700);
    await vscode.env.clipboard.writeText(text);
    await keys(ctx, false);
    return true;
  } catch (e) {
    await vscode.env.clipboard.writeText(text).catch(() => {});
    if (!e || e.code !== 'front') ctx.reportError('put', e);
    return false;
  } finally { state.typing = false; }
}
/** A command of Claude's own (/usage: the account's limits) typed into the panel; no answer is awaited —
 *  Claude shows it in a window of its own. */
async function slash(ctx, command) {
  if (!ctx.claudeReady()) { ctx.noteError('slash', 'Claude Code not ready (' + ctx.claudeState() + ')'); note(ctx, ctx.t('as_no_brain')); return; }
  if (state.typing) { note(ctx, ctx.t('quick_busy')); return; }
  state.typing = true;
  try {
    await toFront();
    await ctx.openClaude();
    await focusPanel();
    await wait(700);
    await vscode.env.clipboard.writeText(command);
    await keys(ctx, true);
    note(ctx, ctx.t('as_usage_sent'), 'info');
  } catch (e) {
    if (e && e.code === 'front') { note(ctx, ctx.t('as_not_front')); return; }
    ctx.reportError('slash', e);
    if (e && e.code === 'ax') { note(ctx, ctx.t('as_need_ax')); platform.openAccessibility(); } else note(ctx, ctx.t('as_failed'));
  } finally { state.typing = false; }
}
function usage(ctx) { return slash(ctx, '/usage'); }
/** The answer is awaited for a while; when none comes the light goes back to rest. */
function expect(ctx) {
  state.expecting = Date.now();
  clearTimeout(state.expectTimer);
  state.expectTimer = setTimeout(() => { if (state.phase === 'thinking') phase(ctx, 'idle'); }, EXPECT_MS);
}
/** A new turn in the panel's transcript (extension.js watches it): an answer we were waiting for is spoken.
 *  Returns true when it spoke, so the plain read-aloud does not speak it a second time. */
function onTranscript(ctx, turn) {
  if (turn.role === 'assistant' && turn.text) ctx.context.globalState.update('moopi.lastAnswer', String(turn.text).slice(0, 6000));
  if (turn.role !== 'assistant' || !expecting()) return false;
  if (ctx.assistantVoice() && ctx.api.token) { speak(ctx, turn.text); return true; }
  phase(ctx, 'idle', ctx.t('as_answered'));
  return false;
}

// ---------- the screen and the clipboard ----------
function attach(ctx, file) {
  state.pendingImage = file;
  post({ kind: 'image', uri: state.view ? state.view.webview.asWebviewUri(vscode.Uri.file(file)).toString() : '', text: ctx.t('as_image') });
  open(ctx, true);
}
async function askScreen(ctx) {
  try {
    const file = await platform.screenshot(path.join(WORKSPACE_DIR, 'fayllar'));
    if (file) attach(ctx, file);
  } catch (e) {
    ctx.reportError('screen', e);
    if (e && e.code === 'screen') { note(ctx, ctx.t('as_need_screen')); platform.openPrivacy('screen'); }
    else note(ctx, ctx.t('shot_cancelled'));
  }
}
async function askClipboard(ctx) {
  try {
    const file = await platform.clipboardImage(path.join(WORKSPACE_DIR, 'fayllar'));
    if (file) { attach(ctx, file); return; }
    const text = (await vscode.env.clipboard.readText()).trim();
    if (text) { post({ kind: 'prefill', text: text.slice(0, 4000) }); open(ctx, true); }
    else note(ctx, ctx.t('as_clip_empty'));
  } catch (e) { ctx.reportError('clip', e); note(ctx, String((e && e.message) || e)); }
}

// ---------- the voice: sentence by sentence, through MOOPI's voice, cut short on demand ----------
function sentences(text) {
  const clean = text.replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>|]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim();
  const parts = clean.match(/[^.!?…]+[.!?…]+["»)]?|[^.!?…]+$/g) || [clean];
  const out = []; let cur = '';
  for (const p of parts) { if ((cur + ' ' + p).length > 280 && cur) { out.push(cur.trim()); cur = p; } else cur += ' ' + p; }
  if (cur.trim()) out.push(cur.trim());
  return out.filter((s) => s.length > 1);
}
function speak(ctx, text, asked) {
  if ((!asked && !ctx.assistantVoice()) || !ctx.api.token) return;
  state.stopSpeech = false;
  const pieces = sentences(text).slice(0, 12);
  if (!pieces.length) return;
  pieces.forEach((piece, i) => {
    state.queue = state.queue.then(async () => {
      if (state.stopSpeech) return;
      try {
        const r = await fetch(`${ctx.api.base}/voice/speak`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ctx.api.token }, body: JSON.stringify({ text: piece }) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const file = path.join(os.tmpdir(), `moopi-say-${Date.now()}.mp3`);
        fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
        if (state.stopSpeech) { try { fs.unlinkSync(file); } catch (e) {} return; }
        phase(ctx, 'speaking', pieces.length > 1 ? `${ctx.t('as_reading')} ${i + 1}/${pieces.length}` : ctx.t('as_reading'));
        state.speaking = platform.play(file);
        await state.speaking.done;
        state.speaking = null;
        try { fs.unlinkSync(file); } catch (e) {}
      } catch (e) { ctx.noteError('say', e); if (net.voiceAway(e)) note(ctx, ctx.t('as_voice_away')); }
    });
  });
  state.queue = state.queue.then(() => { if (state.phase === 'speaking') phase(ctx, 'idle'); });
}
function stopSpeaking() {
  state.stopSpeech = true;
  if (state.speaking) { state.speaking.stop(); state.speaking = null; }
  state.queue = Promise.resolve();
  if (state.phase === 'speaking' && state.getCtx) phase(state.getCtx(), 'idle');
}

/** Claude's last answer once more, read aloud (owner, 09.11.2026), whatever the read-aloud setting says: they asked. */
function replay(ctx) {
  const text = ctx.context.globalState.get('moopi.lastAnswer');
  if (!text || !ctx.api.token) { note(ctx, ctx.t('as_nothing')); return; }
  stopSpeaking();
  speak(ctx, text, true);
}

/** A line from a background job (a quick action, a watched folder, the briefing): the bar shows it; a final
 *  text is read aloud. */
function report(ctx, kind, text, tool, final, asUser) {
  if (text && asUser) { note(ctx, text, 'info'); return; }
  if (text && final) speak(ctx, text);
}

function listening() { return !!state.listening; }
function current() { return state.phase; }
function expecting() { return !!state.expecting && Date.now() - state.expecting < EXPECT_MS; }
module.exports = { init, open, talk, askText, typeToPanel, putInPanel, focusPanel, onTranscript, askScreen, askClipboard, usage, stop, stopSpeaking, newConversation, listening, current, expecting, report };
