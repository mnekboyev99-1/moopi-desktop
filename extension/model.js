// Which model Claude's panel answers with (0.9.16). One person, 28.11–03.12.2026: the panel's model had become
// Haiku — one click on the model name under Claude's input box keeps it for every new conversation — and for a
// week their documents and plans were written by the lightest model while they took it for MOOPI having grown
// dull. MOOPI Desktop does not choose the model and still does not: it shows which one answers (the status
// bar) and says so once a day while it is the lightest one, with a button to Claude's own model list.
// Read from what Claude Code writes itself: each answer's model in the session's transcript, and the model
// chosen for new conversations in its settings file. Nothing is asked of Anthropic.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const WARN_EVERY_MS = 24 * 3600 * 1000;
const FAMILIES = { fable: 'Fable', opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' };

/** 'claude-opus-5-5' → 'Opus 5.5'; 'claude-haiku-5-5-20261001' → 'Haiku 5.5'; 'opus[1m]' → 'Opus'; '' for
 *  what is not a Claude model's name (Claude Code's own "<synthetic>" lines, nothing at all). */
function friendly(model) {
  const m = String(model || '').toLowerCase();
  const full = /^claude-(fable|opus|sonnet|haiku)-(\d{1,2})(?:-(\d{1,2}))?(?=$|[-\[])/.exec(m);
  if (full) return FAMILIES[full[1]] + ' ' + full[2] + (full[3] ? '.' + full[3] : '');
  const alias = /^(fable|opus|sonnet|haiku)(?=$|\[)/.exec(m);
  return alias ? FAMILIES[alias[1]] : '';
}
/** The lightest family: fine for a quick question, weak for documents, plans and analysis. */
function isLight(model) { return /haiku/i.test(String(model || '')); }

/** The model of the last answer of the conversation itself in these transcript lines (not a helper's side
 *  conversation, not a line Claude Code wrote itself); '' when there is none. */
function lastModel(lines) {
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line || !line.includes('"assistant"') || !line.includes('"model"')) continue;
    let d; try { d = JSON.parse(line); } catch (e) { continue; }
    if (d.type !== 'assistant' || d.isSidechain || d.isApiErrorMessage) continue;
    const model = d.message && d.message.model;
    if (typeof model === 'string' && friendly(model)) return model;
  }
  return '';
}

/** The model chosen for new conversations: "model" in Claude Code's own settings (~/.claude/settings.json —
 *  where its panel writes the person's choice); '' when it is left to Claude Code's default. */
function selectedModel(file = path.join(os.homedir(), '.claude', 'settings.json')) {
  try {
    const model = JSON.parse(fs.readFileSync(file, 'utf8')).model;
    return typeof model === 'string' ? model : '';
  } catch (e) { return ''; }
}

/** What the status bar shows and whether it is the lightest model: the model that answered in this run when
 *  one did, else the one chosen for new conversations, else the one that answered last time. */
function current({ served, selected, last }) {
  const model = served || selected || last || '';
  return { model, name: friendly(model), light: isLight(model) && !!friendly(model) };
}

/** Is it time to say so? Once a day at most, and never after the person said they stay on it. */
function shouldWarn({ light, warnedAt, off, now = Date.now() }) {
  return !!light && !off && now - (warnedAt || 0) >= WARN_EVERY_MS;
}

module.exports = { friendly, isLight, lastModel, selectedModel, current, shouldWarn, WARN_EVERY_MS };
