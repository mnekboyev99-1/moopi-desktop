// The assistant: a thin voice bar under Claude Code's own panel (a view in Claude's container), the same voice
// large in the middle of the window when asked for ("Ovozli suhbat", 0.9.19) and a light in the status bar —
// never a second chat. It listens, types what was said into Claude's panel (the clipboard and the system's
// keystrokes, as a dictation program would), and reads Claude's answer aloud from the panel's transcript. The
// conversation itself lives only in Claude's panel. It never calls Anthropic itself: the panel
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
const BIG_ID = 'moopi.voiceChat';
const SHOWN_CHARS = 12000; // of an answer, in the large view
const EXPECT_MS = 5 * 60 * 1000;
const NOTE_MS = 6000;
// A recorder that never says it is ready is taken as ready after this. Four seconds until 0.9.16 — less than one
// person's recorder needed to start (6–9 s, Windows), so the bar said "listening" over words that were lost.
const MIC_STARTING_MS = 10000;
const LAST_SECONDS = 30; // from here the bar counts down what is left of a recording
const TRANSCRIBE_RETRY_MS = 2000;
const state = { view: null, status: null, getCtx: null, listening: null, phase: 'idle', caption: '', speaking: null, queue: Promise.resolve(),
  stopSpeech: false, pendingImage: null, expecting: 0, typing: false, autoStop: null, noteTimer: null, expectTimer: null, micStarting: false, micTimer: null,
  heardSince: 0, clock: null, big: null, heard: '', answer: '' };

/** To the bar and to the large view: both show the one voice. */
function post(msg) {
  if (state.view) state.view.webview.postMessage(msg);
  if (state.big) state.big.webview.postMessage(msg);
}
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
  // The large view left open comes back with the window, as any tab does.
  if (vscode.window.registerWebviewPanelSerializer) {
    context.subscriptions.push(vscode.window.registerWebviewPanelSerializer(BIG_ID, { deserializeWebviewPanel: async (panel) => { wireBig(getCtx(), panel); } }));
  }
  showStatus(getCtx());
}
function page(ctx, webview, name, scripts) {
  const media = vscode.Uri.joinPath(ctx.context.extensionUri, 'media');
  const nonce = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const uri = (file) => webview.asWebviewUri(vscode.Uri.joinPath(media, file));
  return `<!doctype html><html lang="${ctx.lang()}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${uri(name + '.css')}"></head><body><div id="root"></div>${scripts.map((f) => `<script nonce="${nonce}" src="${uri(f)}"></script>`).join('')}</body></html>`;
}
const listen = (webview) => webview.onDidReceiveMessage((m) => onMessage(state.getCtx(), m).catch((e) => { const c = state.getCtx(); c.reportError('assistant:' + m.kind, e); note(c, String((e && e.message) || e)); }));
function resolve(ctx, view) {
  state.view = view;
  const media = vscode.Uri.joinPath(ctx.context.extensionUri, 'media');
  view.webview.options = { enableScripts: true, localResourceRoots: [media, vscode.Uri.file(WORKSPACE_DIR)] };
  view.webview.html = page(ctx, view.webview, 'assistant', ['ribbon.js', 'assistant.js']);
  listen(view.webview);
  view.onDidDispose(() => { if (state.view === view) state.view = null; });
  post(initMessage(ctx));
}
/** "Ovozli suhbat": the voice, large, in the middle of the window — the ribbon, one line that says what is
 *  happening, what was heard and what was answered in large type, one big button (Start, then Stop). One
 *  person, 13.12.2026: "in the MOOPI before Claude the voice chat came up on its own, large — make something
 *  close to that". The same voice as the bar's; the conversation stays in Claude's panel beside it. */
function openBig(ctx) {
  if (state.big) { try { state.big.reveal(undefined, false); return state.big; } catch (e) { state.big = null; } }
  const media = vscode.Uri.joinPath(ctx.context.extensionUri, 'media');
  const panel = vscode.window.createWebviewPanel(BIG_ID, ctx.t('vc_title'), { viewColumn: vscode.ViewColumn.One, preserveFocus: false },
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });
  wireBig(ctx, panel);
  return panel;
}
function wireBig(ctx, panel) {
  const media = vscode.Uri.joinPath(ctx.context.extensionUri, 'media');
  state.big = panel;
  panel.title = ctx.t('vc_title');
  panel.iconPath = vscode.Uri.joinPath(media, 'moopi.svg');
  panel.webview.options = { enableScripts: true, localResourceRoots: [media] };
  panel.webview.html = page(ctx, panel.webview, 'voicechat', ['ribbon.js', 'voicechat.js']);
  listen(panel.webview);
  panel.onDidDispose(() => { if (state.big === panel) state.big = null; });
}
function initMessage(ctx) {
  return { kind: 'init', t: strings(ctx), ...picture(), heard: state.heard, answer: state.answer };
}
/** Where the voice is, for both views. [step] says more than the phase: the microphone still starting or
 *  recording; the words being turned into text or Claude at work. */
function picture() {
  const p = state.phase;
  const step = p === 'listening' ? (state.micStarting ? 'starting' : 'recording') : p === 'thinking' ? (state.hearing ? 'hearing' : 'claude') : p;
  return { state: p, step, caption: state.caption, since: state.heardSince || 0, max: platform.MAX_RECORD_SECONDS, last: LAST_SECONDS, cancel: cancellable() };
}
/** Is there a recording to throw away: one being made, or one whose words are being turned into text? */
function cancellable() { return !!state.listening || !!state.hearing; }
function strings(ctx) {
  const keys = ['as_ready', 'as_listening', 'as_thinking', 'as_claude_thinking', 'as_reading', 'as_speaking', 'as_tap_talk', 'as_tap_stop', 'as_type', 'as_send',
    'as_screen', 'as_clip', 'as_usage', 'as_replay', 'as_stop', 'as_new', 'as_image', 'as_remove', 'as_answered', 'as_time_left', 'as_cancel', 'as_big', 'as_mic_starting',
    'vc_title', 'vc_start', 'vc_stop', 'vc_quiet', 'vc_idle', 'vc_idle_sub', 'vc_starting_sub', 'vc_rec', 'vc_rec_sub', 'vc_hearing', 'vc_hearing_sub', 'vc_claude_sub',
    'vc_speaking', 'vc_speaking_sub', 'vc_you', 'vc_answer', 'vc_keys', 'vc_more', 'vc_less'];
  const out = {}; for (const k of keys) out[k] = ctx.t(k); return out;
}

async function onMessage(ctx, m) {
  if (m.kind === 'ready') post(initMessage(ctx));
  else if (m.kind === 'talk') await talk(ctx);
  else if (m.kind === 'cancel') await cancelListening(ctx);
  else if (m.kind === 'ask') await askText(ctx, String(m.text || '').trim());
  else if (m.kind === 'screen') await askScreen(ctx);
  else if (m.kind === 'clip') await askClipboard(ctx);
  else if (m.kind === 'usage') await usage(ctx);
  else if (m.kind === 'replay') replay(ctx);
  else if (m.kind === 'stop') stop(ctx);
  else if (m.kind === 'new') await newConversation(ctx);
  else if (m.kind === 'big') openBig(ctx);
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
  said('', '');
  try { await vscode.commands.executeCommand('claude-vscode.newConversation'); } catch (e) {}
}

// ---------- the state: the bar's line and the status bar light ----------
function phase(ctx, p, caption) {
  // While a recording runs the bar says so, whatever else happens meanwhile (an answer to the question before
  // arriving): its clock and the countdown to its limit stay in sight.
  if (state.listening && p !== 'listening') return;
  state.phase = p; state.caption = caption || '';
  if (p !== 'listening') { state.heardSince = 0; clearInterval(state.clock); state.clock = null; }
  // While it records, the bar counts the time itself from [since]; [max] is where the recording ends.
  post({ kind: 'state', ...picture() });
  showStatus(ctx);
  vscode.commands.executeCommand('setContext', 'moopi.speaking', p === 'speaking').then(undefined, () => {});
  vscode.commands.executeCommand('setContext', 'moopi.listening', p === 'listening').then(undefined, () => {});
}
function showStatus(ctx, override) {
  const s = state.status; if (!s) return;
  const p = state.phase;
  s.backgroundColor = undefined; s.command = 'moopi.talk';
  if (override) { s.text = '$(warning) ' + override.slice(0, 70); s.tooltip = override; s.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground'); }
  else if (p === 'listening') { s.text = (state.micStarting ? '$(sync~spin) ' : '$(record) ') + ctx.t(state.micStarting ? 'as_mic_starting' : 'as_listening_short') + (state.heardSince ? ' ' + clock(Date.now() - state.heardSince) : ''); s.tooltip = ctx.t('as_tap_stop'); s.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground'); }
  else if (p === 'thinking') { s.text = '$(sync~spin) ' + (state.caption || ctx.t('as_claude_thinking')); s.tooltip = state.caption || ctx.t('as_claude_thinking'); }
  else if (p === 'speaking') { s.text = '$(unmute) ' + (state.caption || ctx.t('as_reading')); s.tooltip = ctx.t('as_stop'); s.command = 'moopi.assistantStop'; }
  else { s.text = '$(mic) MOOPI'; s.tooltip = ctx.t('as_tap_talk'); }
  s.show();
}
/** 75000 → "1:15". */
function clock(ms) { const sec = Math.max(0, Math.floor(ms / 1000)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }
/** A short line in the bar (red for a problem) and, for a problem, in the status bar for a moment. */
function note(ctx, text, level) {
  post({ kind: 'note', text, level: level || 'error' });
  if ((level || 'error') !== 'error') return;
  clearTimeout(state.noteTimer);
  showStatus(ctx, text);
  state.noteTimer = setTimeout(() => showStatus(ctx), NOTE_MS);
}

/** What the large view shows of the conversation: the last thing said and what has been answered to it. */
function said(heard, answer) {
  state.heard = String(heard || '').slice(0, SHOWN_CHARS); state.answer = String(answer || '').slice(0, SHOWN_CHARS);
  post({ kind: 'heard', text: state.heard, answer: state.answer });
}

// ---------- the microphone: Start, speak, Stop ----------
// Nothing ends a recording but the person: no pause in the speech, no clock they would meet (the hour is for
// a microphone left open and forgotten). A recorder that ends by itself is a fault, said and reported.
async function talk(ctx) {
  if (!(state.big && state.big.visible)) open(ctx, false); // the large view, while it is in sight, is where the voice is
  if (state.listening) { await finishListening(ctx); return; }
  if (state.typing) return;
  stopSpeaking();
  if (!ctx.api.token) { note(ctx, ctx.t('signin')); return; }
  try {
    state.heardSince = 0;
    const rec = state.listening = platform.startRecording(ctx.context.extensionPath, platform.MAX_RECORD_SECONDS);
    // "Listening" only once the recorder records: on Windows it needs a moment to start, and words said
    // into that moment were lost while the bar already said it was listening. From that moment the bar and
    // the status bar count the time, and the recording ends itself at the limit — said, not silently.
    // Everything here belongs to this recording alone: a late word from an earlier one changes nothing.
    let heard = false, fallback = null;
    const hears = () => {
      if (heard || state.listening !== rec) return;
      heard = true; clearTimeout(fallback);
      state.micStarting = false; state.heardSince = Date.now();
      phase(ctx, 'listening', ctx.t('as_listening'));
      clearInterval(state.clock); state.clock = setInterval(() => showStatus(ctx), 1000);
      clearTimeout(state.autoStop);
      state.autoStop = setTimeout(() => finishListening(ctx, true).catch(() => {}), platform.MAX_RECORD_SECONDS * 1000);
    };
    state.micStarting = !rec.isReady();
    if (state.micStarting) {
      phase(ctx, 'listening', ctx.t('as_mic_starting'));
      rec.ready.then(hears); fallback = state.micTimer = setTimeout(hears, MIC_STARTING_MS);
    } else hears();
    // A recorder that ended by itself (its own limit a moment before ours, a refusal, its process gone) is
    // finished with at once: the bar does not count over a recorder that records no more.
    if (rec.ended) rec.ended.then((byItself) => {
      if (!byItself || state.listening !== rec) return;
      const atLimit = !!state.heardSince && Date.now() - state.heardSince >= (platform.MAX_RECORD_SECONDS - 2) * 1000;
      finishListening(ctx, atLimit, !atLimit).catch(() => {});
    });
    ctx.sendState();
  } catch (e) { state.listening = null; state.micStarting = false; phase(ctx, 'idle'); ctx.reportError('talk', e); note(ctx, ctx.t('dictate_failed') + ': ' + (e.message || e)); }
}
/** [atLimit]: the microphone was left open for the whole hour and the recording ended itself — what was said
 *  goes to Claude, and the person is told why it stopped. [byItself]: the recorder ended before anybody
 *  asked it to (its process gone): a fault — what it holds is sent all the same, said and reported once. */
async function finishListening(ctx, atLimit, byItself) {
  const rec = state.listening; if (!rec) return;
  state.listening = null; clearTimeout(state.autoStop); clearTimeout(state.micTimer); state.micStarting = false;
  // Until the words are in Claude's field the recording can still be thrown away (cancelListening).
  const hearing = state.hearing = { dropped: false };
  const over = () => { if (state.hearing === hearing) state.hearing = null; };
  phase(ctx, 'thinking', ctx.t('as_thinking'));
  if (atLimit) vscode.window.showInformationMessage(ctx.t('as_limit').replace('{n}', String(Math.round(platform.MAX_RECORD_SECONDS / 60))));
  ctx.sendState();
  let text = '', seconds = 0, lost = 0;
  try {
    const got = await rec.stop(); seconds = got.seconds || 0;
    // How the recorder did, for the next report's log: no words, only times.
    console.log(`[moopi] recorded ${seconds} s (${got.how || '?'} recorder, ready after ${got.readyMs === null || got.readyMs === undefined ? '?' : got.readyMs} ms${atLimit ? ', ended at the limit' : ''}${hearing.dropped ? ', thrown away' : ''})`);
    platform.warmRecorder(); // Windows: the helper for the next recording, if this run has none
    if (byItself) { // with nothing in it, the failure below is the one report
      ctx.reportError('listen', new Error(`the recorder ended by itself ${seconds} s into the recording (${got.how || '?'} recorder)`));
      vscode.window.showWarningMessage(ctx.t('as_ended'));
    }
    if (!hearing.dropped) ({ text, lost } = await hear(ctx.api, got.file));
    try { fs.unlinkSync(got.file); } catch (e) {}
  } catch (e) {
    over();
    if (hearing.dropped) return; // thrown away meanwhile: whatever went wrong with it is nobody's trouble now
    phase(ctx, 'idle');
    // Let go before anything was recorded (a second tap at once): the person's tap, nothing to report.
    if (e && e.code === 'short') { console.warn('[moopi] listen:', e.message); note(ctx, ctx.t('as_too_short')); return; }
    ctx.reportError('listen', e);
    if (e && e.code === 'mic') { note(ctx, ctx.t('as_need_mic')); platform.openPrivacy('mic'); }
    else note(ctx, ctx.t(net.voiceAway(e) ? 'as_voice_away' : 'as_nothing_heard')); // not "nothing heard" when the voice service is away
    return;
  }
  over();
  if (hearing.dropped) return; // the person said "not this one" while it was being turned into text
  if (!text) { phase(ctx, 'idle'); ctx.noteError('listen', 'empty transcript after ' + seconds + ' s'); note(ctx, seconds < 1 ? ctx.t('as_too_short') : ctx.t('as_nothing_heard')); return; }
  if (lost) { ctx.reportError('listen', new Error(`${lost} piece(s) of a ${seconds} s recording could not be turned into text`)); vscode.window.showWarningMessage(ctx.t('as_piece_lost')); }
  said(text, '');
  await askText(ctx, text);
}
/** "Not this one": the recording is thrown away — nobody hears it, nothing of it reaches Claude. One person,
 *  13.12.2026: "you press, it goes; there is no cancel. I wanted to stop and say something else — there is
 *  nowhere to delete it, and pressing again sends it straight into what Claude is thinking about" (his own
 *  words about it, said beside the open microphone, went to Claude as a message too). While it records, and
 *  in the moment after the second tap while the words are being turned into text. */
async function cancelListening(ctx) {
  const rec = state.listening;
  if (!rec) {
    if (!state.hearing) return;
    state.hearing.dropped = true; state.hearing = null;
    phase(ctx, 'idle'); ctx.sendState(); note(ctx, ctx.t('as_cancelled'), 'info');
    return;
  }
  state.listening = null; clearTimeout(state.autoStop); clearTimeout(state.micTimer); state.micStarting = false;
  phase(ctx, 'idle'); ctx.sendState(); note(ctx, ctx.t('as_cancelled'), 'info');
  try {
    const got = await rec.stop(); // the recorder is ended as always, so that the next recording finds it in order
    try { fs.unlinkSync(got.file); } catch (e) {}
    console.log(`[moopi] recorded ${got.seconds || 0} s (${got.how || '?'} recorder), thrown away`);
  } catch (e) { /* nothing was recorded, or the recorder failed: there is nothing to throw away */ }
  platform.warmRecorder();
}
/** One file as text. A connection that dropped or a server fault is tried once more: somebody's words must
 *  not be lost to one bad moment. [api]: {base, token}. */
async function transcribe(api, file, again = true) {
  const form = new FormData();
  const name = path.basename(file);
  form.append('file', new Blob([fs.readFileSync(file)], { type: name.endsWith('.wav') ? 'audio/wav' : 'audio/mp4' }), name);
  let r;
  try { r = await fetch(`${api.base}/voice/transcribe`, { method: 'POST', headers: { Authorization: 'Bearer ' + api.token }, body: form }); }
  catch (e) { if (!again) throw e; await wait(TRANSCRIBE_RETRY_MS); return transcribe(api, file, false); }
  if (r.status >= 500 && r.status !== 502 && again) { await wait(TRANSCRIBE_RETRY_MS); return transcribe(api, file, false); }
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 160));
  return String((((await r.json()) || {}).text) || '').trim();
}
const PIECES_AT_ONCE = 3;
const GAP = '[…]';
/** A recording as text: {text, lost, pieces}. A long one goes up in pieces (platform.wavPieces: cut at quiet
 *  moments), three at a time, and comes back in their order. A piece that could not be heard even at the
 *  second try leaves a mark in its place — an hour of somebody's words is not thrown away for one bad
 *  moment — and [lost] says how many did; only when none was heard is it an error. */
async function hear(api, file) {
  const parts = platform.wavPieces(file);
  if (parts.length === 1) return { text: await transcribe(api, file), lost: 0, pieces: 1 };
  const texts = new Array(parts.length).fill(''); let next = 0, lost = 0, failure = null;
  const worker = async () => {
    for (let i = next++; i < parts.length; i = next++) {
      try { texts[i] = await transcribe(api, parts[i]); } catch (e) { lost++; failure = e; texts[i] = GAP; }
    }
  };
  try { await Promise.all(Array.from({ length: Math.min(PIECES_AT_ONCE, parts.length) }, worker)); }
  finally { for (const f of parts) { try { fs.unlinkSync(f); } catch (e) {} } }
  if (lost === parts.length) throw failure;
  return { text: texts.filter(Boolean).join(' ').trim(), lost, pieces: parts.length };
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
/** A command of Claude's own (/usage: the account's limits; /model: its list of models) typed into the panel;
 *  no answer is awaited — Claude shows it in a window of its own. [sent] is the line the bar says after. */
async function slash(ctx, command, sent) {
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
    note(ctx, ctx.t(sent || 'as_usage_sent'), 'info');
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
  // The large view shows the last exchange, spoken or typed: the question, and all that was answered to it.
  if (turn.role === 'user' && turn.text) said(turn.text, '');
  else if (turn.role === 'assistant' && turn.text) { state.answer = ((state.answer ? state.answer + '\n\n' : '') + turn.text).slice(-SHOWN_CHARS); post({ kind: 'answer', text: state.answer }); }
  if (turn.role === 'assistant' && turn.text) ctx.context.globalState.update('moopi.lastAnswer', String(turn.text).slice(0, 6000));
  // An answer written before this window started is on the screen, never read aloud: a resumed conversation
  // brings its old answers into a new transcript file (0.9.25).
  if (turn.role !== 'assistant' || turn.old || !expecting()) return false;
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

// ---------- the voice: through MOOPI's voice, without waits between the pieces, to the end, cut short on demand ----------
// One person, 13.12.2026: "the voice freezes again and again in the middle, takes a rest; make it go evenly,
// to the end" (1,207 read-aloud requests that week). An answer was read in pieces of 280 characters, each
// asked for only when the one before it had been heard to its end — a wait of seconds every quarter of a
// minute, a new player started each time — and never more than twelve of them: a long answer stopped
// part-way. Now the first piece is short, so the voice starts at once, and the ones after it are long;
// each is asked for while the one before it is being heard, so the only pause left is the moment a player
// needs to start — three times in the first five minutes, not twenty. And the answer is read to its end.
const FIRST_PIECE = 280; // characters: heard within a moment
const NEXT_PIECE = 900; // asked for while the first is heard (a quarter of a minute)
const LATER_PIECE = 2500; // each asked for while the one before it is heard (a minute and more)
const MAX_SPOKEN = 40000; // of one text: what MOOPI's voice takes (the server's own limit)
const AWAY_NOTE_MS = 30 * 60 * 1000; // an answer nobody waited for: "the voice is away" said at most this often
/** The text as it is read: no code, no marks of formatting; cut at sentence ends into pieces. */
function pieces(text) {
  const clean = text.replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>|]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim().slice(0, MAX_SPOKEN);
  const parts = clean.match(/[^.!?…]+[.!?…]+["»)]?|[^.!?…]+$/g) || [clean];
  const out = []; let cur = '';
  const room = () => (out.length === 0 ? FIRST_PIECE : out.length === 1 ? NEXT_PIECE : LATER_PIECE);
  for (const p of parts) { if ((cur + ' ' + p).length > room() && cur) { out.push(cur.trim()); cur = p; } else cur += ' ' + p; }
  if (cur.trim()) out.push(cur.trim());
  return out.filter((s) => s.length > 1);
}
/** One piece as sound: a file to play. */
async function voiced(ctx, piece) {
  const r = await fetch(`${ctx.api.base}/voice/speak`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ctx.api.token }, body: JSON.stringify({ text: piece }) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const file = path.join(os.tmpdir(), `moopi-say-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp3`);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  return file;
}
// One voice (0.9.25). One person, 28.12.2026, in a video: two voices at once, and the bar's Stop stopped
// neither. Answers nobody waited for were read by a player of their own in extension.js, beside this one and
// out of its reach. Now every reading comes here: [plain] is such an answer (the read-aloud switch, checked by
// the caller); it waits for the reading before it, and Stop and "Qayta eshitish" cut it like any other.
function speak(ctx, text, asked, plain) {
  if ((!asked && !plain && !ctx.assistantVoice()) || !ctx.api.token) return;
  state.stopSpeech = false;
  const parts = pieces(text);
  if (!parts.length) return;
  // What is asked for belongs to this reading: once it is cut short (stopSpeaking), nothing of it is played —
  // also not when another reading has begun meanwhile.
  const run = state.speechRun = state.speechRun || 1;
  const live = () => run === state.speechRun && !state.stopSpeech && !state.listening; // never into an open microphone: it is on the screen
  const sounds = [];
  const sound = (i) => sounds[i] || (sounds[i] = voiced(ctx, parts[i]).then((file) => ({ file }), (error) => ({ error })));
  const drop = (got) => { if (got && got.file) { try { fs.unlinkSync(got.file); } catch (e) {} } };
  sound(0); // asked for at once — also while an earlier answer is still being read
  parts.forEach((piece, i) => {
    state.queue = state.queue.then(async () => {
      if (!live()) { if (sounds[i]) drop(await sounds[i]); return; }
      const got = await sound(i);
      if (got.error) {
        ctx.noteError('say', got.error);
        if (net.voiceAway(got.error) && (!plain || Date.now() - (state.awaySaid || 0) > AWAY_NOTE_MS)) { state.awaySaid = Date.now(); note(ctx, ctx.t('as_voice_away')); }
        return;
      }
      if (!live()) { drop(got); return; }
      if (i + 1 < parts.length) sound(i + 1); // the next one comes while this one is heard
      phase(ctx, 'speaking', parts.length > 1 ? `${ctx.t('as_reading')} ${i + 1}/${parts.length}` : ctx.t('as_reading'));
      const player = state.speaking = platform.play(got.file);
      await player.done;
      if (state.speaking === player) state.speaking = null;
      drop(got);
    });
  });
  state.queue = state.queue.then(() => { if (run === state.speechRun && state.phase === 'speaking') phase(ctx, 'idle'); });
}
function stopSpeaking() {
  hush();
  if (state.phase === 'speaking' && state.getCtx) phase(state.getCtx(), 'idle');
}
/** Silence at once, with nothing said on the screen: also when the window is going (extension.js deactivate). */
function hush() {
  state.stopSpeech = true;
  state.speechRun = (state.speechRun || 1) + 1; // what was asked for the reading cut short is not played later
  if (state.speaking) { try { state.speaking.stop(); } catch (e) {} state.speaking = null; }
  state.queue = Promise.resolve();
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
function _view(view) { state.view = view; } // tests only
function _big(panel) { state.big = panel; } // tests only
module.exports = { init, open, openBig, talk, cancelListening, hear, speak, pieces, slash, _view, _big, askText, typeToPanel, putInPanel, focusPanel, onTranscript, askScreen, askClipboard, usage, stop, stopSpeaking, hush, newConversation, listening, current, expecting, report };
