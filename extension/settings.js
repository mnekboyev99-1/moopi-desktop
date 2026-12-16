// MOOPI's own writes to the window's settings file (User/settings.json): one after another, only what differs, and
// with a way out of the state the file can get stuck in. Seen on 16.12.2026 on the owner's Windows, on a fresh install
// from the Store ("Unable to write into user settings because the file has unsaved changes"), and repeated in a probe:
// when anything else writes the file in the very moment the window does (the starter did, on the first start), VS Code
// cannot save its own copy and keeps it as unsaved — through restarts too, as a tab nobody sees — and from then on
// refuses every setting. The way out is to let go of that copy and write again.
const { isDeepStrictEqual } = require('util');

const START_MS = 60 * 1000; // a copy that is unsaved this early was left by an earlier run, not typed now

function make({ vscode, keepCopy, pause = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now }) {
  const began = now();
  let last = Promise.resolve();
  const unsaved = () => vscode.workspace.textDocuments.find((d) => d.isDirty && d.uri.scheme === 'vscode-userdata' && /\/settings\.json$/.test(d.uri.path));
  const tabsOf = (doc) => vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((tab) => tab.input && tab.input.uri && String(tab.input.uri) === String(doc.uri));

  /** Lets go of the unsaved copy (its text is kept aside first). False: someone is writing in the file, leave it. */
  async function free() {
    const doc = unsaved();
    if (!doc) return true;
    if (tabsOf(doc).length && now() - began > START_MS) return false;
    keepCopy(doc.getText());
    await vscode.window.showTextDocument(doc, { preview: true });
    const shown = vscode.window.activeTextEditor;
    if (shown && String(shown.document.uri) === String(doc.uri)) await vscode.commands.executeCommand('workbench.action.files.revert'); // it reverts whatever is in front
    if (!unsaved()) for (const tab of tabsOf(doc)) await vscode.window.tabGroups.close(tab);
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
      if (error) failed.push({ key, error, busy });
    }
    return failed;
  }

  /** [[key, value], …] → what could not be written: [{ key, error, busy }]; busy: the person has the file open. */
  function write(entries) {
    const run = last.then(() => put(entries));
    last = run.catch(() => {});
    return run;
  }
  return { write, free };
}

module.exports = { make };
