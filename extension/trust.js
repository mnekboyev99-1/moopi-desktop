// Claude Code's own question about the work folder, explained beforehand in the person's language.
// Seen 16.12.2026 on a clean Windows: the first time its panel opens, Claude Code asks in English, over the whole
// window, "Trust this folder in Claude Code?" — with "Don't trust" already chosen. The folder is ~/MOOPI, made by MOOPI;
// whoever presses the ready button has no Claude. So MOOPI says first what will be asked, about which folder, and what
// either answer means. The answer itself is the person's: nothing here gives it, or looks like it.
const fs = require('fs');
const path = require('path');
const os = require('os');

const QUESTION = 'Trust this folder in Claude Code?';
const AGAIN_MS = 20 * 3600 * 1000; // told once a day at most, to one who has not trusted the folder yet

/** Has this folder, or one above it, been trusted in Claude Code? Only that mark is read from its file. */
function trusted(dir, home = os.homedir(), read = fs.readFileSync) {
  let projects;
  try { projects = JSON.parse(read(path.join(process.env.CLAUDE_CONFIG_DIR || home, '.claude.json'), 'utf8')).projects || {}; } catch (e) { return false; }
  const plain = (p) => { const s = String(p).replace(/\\/g, '/').replace(/\/+$/, ''); return process.platform === 'win32' ? s.toLowerCase() : s; };
  const yes = new Set(Object.keys(projects).filter((k) => projects[k] && projects[k].hasTrustDialogAccepted === true).map(plain));
  for (let d = plain(dir); d; d = d.slice(0, d.lastIndexOf('/'))) if (yes.has(d)) return true;
  return false;
}

/** Does this version of Claude Code ask? Looked for once per version, in every script beside its package.json: what it
 *  names as its start ("main") is a small start.js that loads extension.js, where the question is (2.1.347, 2.1.348). */
function asks(ext, memory, read = fs.readFileSync, list = fs.readdirSync) {
  const version = String((ext.packageJSON && ext.packageJSON.version) || '');
  const known = memory.get('moopi.claudeAsksTrust') || {};
  if (known.version === version) return known.asks;
  let found = false;
  try { found = list(ext.extensionPath).some((name) => name.endsWith('.js') && read(path.join(ext.extensionPath, name), 'utf8').includes(QUESTION)); } catch (e) { return false; }
  memory.update('moopi.claudeAsksTrust', { version, asks: found });
  return found;
}

/** Before Claude's panel opens: says what it is about to ask, unless it won't. True when it was said. */
async function explain({ vscode, t, dir, ext, memory, now = Date.now, home, read, list }) {
  if (!ext || trusted(dir, home, read) || !asks(ext, memory, read, list)) return false;
  if (now() - (memory.get('moopi.trustToldAt') || 0) < AGAIN_MS) return false;
  await memory.update('moopi.trustToldAt', now());
  await vscode.window.showInformationMessage(t('trust_title'), { modal: true, detail: t('trust_detail').replace('{dir}', dir) }, t('trust_go'));
  return true;
}

module.exports = { explain, trusted, asks, QUESTION };
