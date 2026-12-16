// MOOPI's own writes to the window's settings file (User/settings.json): one after another, only what differs, and
// with a way out of the state the file can get stuck in. Seen on 16.12.2026 on the owner's Windows, on a fresh install
// from the Store ("Unable to write into user settings because the file has unsaved changes"), and repeated in a probe:
// when anything else writes the file in the very moment the window does (the starter did, on the first start), VS Code
// cannot save its own copy and keeps it as unsaved — through restarts too, as a tab nobody sees — and from then on
// refuses every setting. The way out is to let go of that copy and write again.
const { isDeepStrictEqual } = require('util');

// A copy the person typed in themselves is theirs and is left alone. A tab, or the file being in sight, says nothing
// about that: VS Code opens every unsaved file by itself a second later, beside MOOPI or behind it, where nobody sees
// it. 0.9.20 took that tab for the person's, said nothing and changed nothing (the owner's window, 16.12.2026: the app
// went light, everything around it stayed dark).

function make({ vscode, keepCopy, note = () => {}, pause = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let last = Promise.resolve(), typed = false;
  const ours = (d) => d.uri.scheme === 'vscode-userdata' && /\/settings\.json$/.test(d.uri.path);
  const unsaved = () => vscode.workspace.textDocuments.find((d) => d.isDirty && ours(d));
  vscode.workspace.onDidChangeTextDocument((e) => { // typing changes the file that is in front; the window's own writes do not bring it there
    const front = vscode.window.activeTextEditor;
    if (e.contentChanges.length && ours(e.document) && front && String(front.document.uri) === String(e.document.uri)) typed = true;
  });
  vscode.workspace.onDidSaveTextDocument((d) => { if (ours(d)) typed = false; });
  const tabsOf = (doc) => vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((tab) => tab.input && tab.input.uri && String(tab.input.uri) === String(doc.uri));

  /** Lets go of the unsaved copy (its text is kept aside first). False: the person is writing in the file, leave it. */
  async function free() {
    const doc = unsaved();
    if (!doc) return true;
    if (typed) return false;
    const tab = tabsOf(doc)[0];
    note(`an unsaved copy stood in the way (${tab ? 'tab in column ' + (tab.group && tab.group.viewColumn) : 'no tab'})`);
    keepCopy(doc.getText());
    await vscode.window.showTextDocument(doc, { preview: true, ...(tab && tab.group && { viewColumn: tab.group.viewColumn }) });
    const shown = vscode.window.activeTextEditor;
    if (shown && String(shown.document.uri) === String(doc.uri)) await vscode.commands.executeCommand('workbench.action.files.revert'); // it reverts whatever is in front
    typed = false; // the revert changed the text too
    if (!unsaved()) for (const t of tabsOf(doc)) await vscode.window.tabGroups.close(t);
    return !unsaved();
  }

  async function put(entries) {
    const failed = [];
    for (const [key, value] of entries) {
      const have = vscode.workspace.getConfiguration().inspect(key) || {};
      if (isDeepStrictEqual(have.globalValue, value)) continue;
      const known = have.defaultValue !== undefined; // a setting of an extension that is not here yet cannot be written
      let error = null, busy = false;
      for (let turn = 0; turn < 3; turn++) {
        try { await vscode.workspace.getConfiguration().update(key, value, vscode.ConfigurationTarget.Global); error = null; break; } catch (e) { error = e; }
        if (!known) break;
        await pause(250); // the file's newer content, or word of the unsaved copy, is on its way
        if (!(await free())) { busy = true; break; }
      }
      if (error) failed.push({ key, error, busy, unknown: !known });
    }
    return failed;
  }

  const queued = (work) => { const run = last.then(work); last = run.catch(() => {}); return run; };
  /** [[key, value], …] → what could not be written: [{ key, error, busy, unknown }]; busy: the person is writing in the
   *  file, or the copy would not go; unknown: this window has no such setting (another system's, or an extension's). */
  const write = (entries) => queued(() => put(entries));
  return { write, free: () => queued(free) };
}

module.exports = { make };
