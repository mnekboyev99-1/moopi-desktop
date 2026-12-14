// "Ovozli suhbat": the voice, large, in the middle of the window — MOOPI's ribbon, one line that says what is
// happening, what was heard and what was answered in large type, and one big button: Start, then Stop.
// One person, 13.12.2026: "in the MOOPI before Claude the voice chat came up on its own, large — make
// something close to that". The conversation itself stays in Claude's panel; this view is the same voice as
// the bar under that panel (the same messages), only large. Talks to the extension with postMessage.
(function () {
  const vscode = acquireVsCodeApi();
  const root = document.getElementById('root');
  let T = {}, state = 'idle', step = 'idle', caption = '', noteTimer = null, noted = null;
  let since = 0, max = 0, last = 0, clockTimer = null, canCancel = false;
  let you = '', answer = '', shown = '', youOpen = false, byHand = false;
  root.innerHTML = `
    <header><span class="brand">MOOPI</span><span class="title" id="title"></span><button class="ghost" id="new"></button></header>
    <canvas id="orb"></canvas>
    <div class="say">
      <div class="status" id="status" role="status" aria-live="polite"></div>
      <div class="sub" id="sub"></div>
    </div>
    <section class="talk" id="talk">
      <article id="you" hidden><h2 id="youTitle"></h2><p id="youText"></p><button class="more" id="more" hidden></button></article>
      <article id="ans" hidden><h2 id="ansTitle"></h2><div id="ansText"></div></article>
    </section>
    <footer>
      <div class="slot left">
        <button class="side" id="cancel" hidden><i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></i><span></span></button>
        <button class="side" id="replay" hidden><i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6"/><path d="M18.5 6.5a8 8 0 0 1 0 11"/></svg></i><span></span></button>
      </div>
      <button class="main" id="main"><i>
        <svg class="i-mic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" stroke="none"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/></svg>
        <svg class="i-stop" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2.5"/></svg>
      </i><span></span></button>
      <div class="slot right">
        <button class="side" id="quiet" hidden><i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M16 9l5 6M21 9l-5 6"/></svg></i><span></span></button>
      </div>
    </footer>
    <div class="keys" id="keys"></div>`;
  const $ = (id) => document.getElementById(id);
  const status = $('status'), sub = $('sub'), main = $('main');
  const label = (id, text) => { const b = $(id); b.querySelector('span').textContent = text || ''; b.title = text || ''; };
  const clock = (sec) => Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');

  /** The answer as it is read on a screen: no marks of formatting, its paragraphs and lists kept. */
  function plain(text) {
    return String(text || '').replace(/```[\s\S]*?```/g, ' ').replace(/^#{1,6}\s*/gm, '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/^\s*[-*]\s+/gm, '• ').replace(/\n{3,}/g, '\n\n').trim();
  }
  /** One turn of the answer as a person reads it: paragraphs with air between them, a list with its marks
   *  hanging in the margin (a line that wraps stays under its own text). Text only — nothing of it is markup. */
  function block(text) {
    const part = document.createElement('section'); part.className = 'part';
    let para = null;
    for (const raw of plain(text).split('\n')) {
      const line = raw.trim();
      if (!line) { para = null; continue; }
      const item = /^(•|\d{1,3}[.)])\s+(.*)$/.exec(line);
      if (item) {
        const row = document.createElement('div'), mark = document.createElement('span'), body = document.createElement('span');
        row.className = 'li'; mark.className = 'mark'; mark.textContent = item[1]; body.textContent = item[2];
        row.append(mark, body); part.appendChild(row); para = null;
      } else if (para) para.appendChild(document.createTextNode('\n' + line));
      else { para = document.createElement('p'); para.textContent = line; part.appendChild(para); }
    }
    return part;
  }
  /** The answer on the page. What Claude adds comes as a block of its own under what stands there, and that
   *  block is given back — the caller brings it into sight. */
  function answered() {
    const box = $('ansText');
    let added = null;
    if (shown && answer.length > shown.length && answer.startsWith(shown)) { added = block(answer.slice(shown.length)); box.appendChild(added); }
    else if (answer !== shown) { box.textContent = ''; if (answer) { added = block(answer); box.appendChild(added); } }
    shown = answer;
    return added;
  }
  /** A long dictation shows its first lines (the answer is what is read); "show all" only where there is more. */
  function fold() {
    const p = $('youText'), b = $('more');
    p.classList.toggle('open', youOpen);
    b.hidden = !you || (!youOpen && p.scrollHeight <= p.clientHeight + 2);
    b.textContent = (youOpen ? T.vc_less : T.vc_more) || '';
  }
  function texts() {
    $('you').hidden = !you; $('youText').textContent = you;
    $('ans').hidden = !answer;
    const added = answered();
    $('talk').classList.toggle('empty', !you && !answer);
    // Once there are words to read they get the room: the ribbon and the line above them step back.
    document.body.dataset.talk = you || answer ? '1' : '';
    fold();
    return added;
  }
  /** New words of the answer are brought into sight from their first line — never its end with its beginning
   *  cut off (the owner, 15.12.2026: "make this place easier on the eye"). Only when they began out of sight, and not once
   *  the person has moved the text by hand. */
  function reveal(added, first) {
    const box = $('talk');
    if (!added || byHand) return;
    const top = first ? $('ans').offsetTop : added.offsetTop;
    if (top < box.scrollTop + box.clientHeight - 56) return;
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollTo({ top: Math.max(0, top - 14), behavior: calm ? 'auto' : 'smooth' });
  }
  function show() {
    const rec = state === 'listening', recording = rec && step !== 'starting';
    let line, under, warn = false;
    if (rec && step === 'starting') { line = T.as_mic_starting; under = T.vc_starting_sub; }
    else if (rec) {
      // The recording's time in sight; near the hour (a microphone left open) what is left of it.
      const sec = since ? Math.max(0, Math.floor((Date.now() - since) / 1000)) : 0, left = max - sec;
      warn = !!since && max > 0 && left <= last;
      line = warn ? (T.as_time_left || '').replace('{s}', String(Math.max(0, left))) : (T.vc_rec || '') + ' · ' + clock(sec);
      under = T.vc_rec_sub;
    }
    else if (state === 'thinking' && step === 'hearing') { line = T.vc_hearing; under = T.vc_hearing_sub; }
    else if (state === 'thinking') { line = caption || T.as_claude_thinking; under = T.vc_claude_sub; }
    else if (state === 'speaking') { line = T.vc_speaking; under = (caption ? caption + ' · ' : '') + (T.vc_speaking_sub || ''); }
    else { line = T.vc_idle; under = caption || (you || answer ? '' : T.vc_idle_sub); }
    status.textContent = line || '';
    status.className = 'status' + (warn ? ' warn' : rec ? ' rec' : state !== 'idle' ? ' on' : '');
    if (noted) { sub.textContent = noted.text; sub.className = 'sub ' + (noted.level === 'error' ? 'err' : 'info'); }
    else { sub.textContent = under || ''; sub.className = 'sub'; }
    main.classList.toggle('on', rec);
    main.disabled = state === 'thinking' && step === 'hearing';
    label('main', rec ? T.vc_stop : T.vc_start);
    $('cancel').hidden = !canCancel;
    $('quiet').hidden = state !== 'speaking';
    $('replay').hidden = rec || state === 'speaking' || canCancel || !answer;
    document.body.dataset.state = recording ? 'recording' : state;
  }
  function setState(m) {
    state = m.state || 'idle'; step = m.step || state; caption = m.caption || '';
    since = (state === 'listening' && m.since) || 0; max = m.max || 0; last = m.last || 0;
    canCancel = !!m.cancel;
    clearInterval(clockTimer); clockTimer = null;
    if (since) clockTimer = setInterval(show, 500);
    show();
  }
  function note(text, level) {
    clearTimeout(noteTimer);
    noted = { text, level };
    noteTimer = setTimeout(() => { noted = null; show(); }, level === 'error' ? 7000 : 4500);
    show();
  }
  function apply() {
    $('title').textContent = T.vc_title || '';
    $('new').textContent = T.as_new || '';
    $('youTitle').textContent = T.vc_you || ''; $('ansTitle').textContent = T.vc_answer || '';
    label('cancel', T.as_cancel); label('replay', T.as_replay); label('quiet', T.vc_quiet);
    $('keys').textContent = T.vc_keys || '';
  }
  const talk = () => { if (!main.disabled) vscode.postMessage({ kind: 'talk' }); };
  main.addEventListener('click', talk);
  $('orb').addEventListener('click', () => { if (state === 'speaking') vscode.postMessage({ kind: 'stop' }); else if (state !== 'listening') talk(); });
  $('cancel').addEventListener('click', () => vscode.postMessage({ kind: 'cancel' }));
  $('quiet').addEventListener('click', () => vscode.postMessage({ kind: 'stop' }));
  $('replay').addEventListener('click', () => vscode.postMessage({ kind: 'replay' }));
  $('new').addEventListener('click', () => vscode.postMessage({ kind: 'new' }));
  $('more').addEventListener('click', () => { youOpen = !youOpen; fold(); });
  for (const move of ['wheel', 'touchmove']) $('talk').addEventListener(move, () => { byHand = true; }, { passive: true });
  $('talk').addEventListener('pointerdown', (e) => { if (e.target === $('talk') && e.offsetX >= $('talk').clientWidth) byHand = true; }); // its scrollbar
  addEventListener('resize', fold);
  // Space starts and stops (as on any recorder), Esc throws the recording away or cuts the voice short.
  document.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space') { e.preventDefault(); talk(); }
    else if (e.key === 'Escape') { if (canCancel) vscode.postMessage({ kind: 'cancel' }); else if (state === 'speaking') vscode.postMessage({ kind: 'stop' }); }
  });
  // A button that has the keyboard must not be pressed a second time by Space.
  for (const b of document.querySelectorAll('button')) b.addEventListener('keydown', (e) => { if (e.code === 'Space') e.preventDefault(); });

  window.addEventListener('message', (e) => {
    const m = e.data || {};
    if (m.kind === 'init') { T = m.t || T; apply(); you = m.heard || ''; answer = m.answer || ''; youOpen = false; byHand = false; texts(); setState(m); $('talk').scrollTop = 0; }
    else if (m.kind === 'state') setState(m);
    else if (m.kind === 'note') note(m.text, m.level);
    else if (m.kind === 'heard') { you = m.text || ''; answer = m.answer || ''; youOpen = false; byHand = false; texts(); show(); $('talk').scrollTop = 0; }
    else if (m.kind === 'answer') { const first = !answer; answer = m.text || ''; const added = texts(); show(); reveal(added, first); }
  });
  window.moopiRibbon($('orb'), () => state, { lines: 13, reach: 150 });
  vscode.postMessage({ kind: 'ready' });
})();
