// MOOPI's dated files stay small (0.9.22). kundalik.md (the work diary) and qarorlar.md (decisions) only ever
// grow: one person's reached the 100,000 characters one memory file may have on 16.12.2026 — each had grown by some
// 15,000 a day — and from then on what Claude wrote in them stayed on that computer. A file that long is not read
// whole by Claude either. A rule in CLAUDE.md asked Claude to move the old entries itself; it was not followed (602
// lines where 300 were allowed), so the program does it. Past OVER characters, the oldest entries move into
// arxiv/<file>-<year-month>.md beside it: whole, unchanged, without any AI. The newest KEEP characters stay, with a
// line that says where the rest is.
//
// These files are also written in two places at once (0.9.23): Claude here, MOOPI's own agent on the server. Where
// both did, the entries only the other side has are put in (merge): an entry is a whole thing, and none is dropped.
//
// Pure text in, text out; memory.js reads and writes the folder.
//
// Any dated file (0.9.24). On 19.12.2026 a third file of the same person's stopped going up: a topic file that had
// become the log of several days' work ("## 2026-12-18 — ..." sections), 5,700 characters on the 16th and 100,718
// on the 19th. So the same is done for every memory file whose dated entries are sections. Not for a file of dated
// lines (rules and prices carry their date and are no history), not for a calendar (entries in days to come), and
// never for the files Claude reads whole at every start.
const DIR = 'arxiv';
const LOGS = ['kundalik.md', 'qarorlar.md'];
const WHOLE = ['MEMORY.md', 'README.md', 'saboqlar.md', 'biznes-pasporti.md', 'men-haqimda.md']; // read at every start: never cut
const OVER = 60000;
const KEEP = 40000;
const PART = 60000; // one archive file; a busy month has several
const POINTER = '> Eski yozuvlar arxivda: ';
const NAMES = { kundalik: 'Ish kundaligi', qarorlar: 'Qarorlar' };
// "## 2026-12-16 14:20 — ..." or "- **2026-12-16** — ...": an entry begins with its date, at the line's start.
const ENTRY = /^(#{2,4}|[-*]) (?:\*\*)?\[?(\d{4}-(?:0[1-9]|1[0-2]))-(\d{2})(?!\d)/;

/** The file as its head (title, intro), its dated entries and whatever stands between them under an undated heading.
 *  Every character of the text is in exactly one block. null when there are no dated entries.
 *  [sections]: only a dated heading begins an entry — a dated line under it belongs to its section. */
function parse(text, sections = false) {
  const blocks = [{ kind: 'head', text: '' }];
  let mark = null; // what this file's entries begin with: '-' or '##'
  for (const line of text.split(/(?<=\n)/)) {
    const m = ENTRY.exec(line);
    if (m && (mark === null ? !sections || m[1].startsWith('#') : m[1] === mark)) {
      mark = m[1];
      blocks.push({ kind: 'entry', month: m[2], date: m[2] + '-' + m[3], text: line });
      continue;
    }
    const h = /^(#{1,6}) /.exec(line);
    // A heading of the entries' own rank or above, without a date, is a section of its own: it stays where it is.
    if (h && mark !== null && (!mark.startsWith('#') || h[1].length <= mark.length)) blocks.push({ kind: 'fixed', text: line });
    else blocks[blocks.length - 1].text += line;
  }
  return mark === null ? null : blocks;
}
const entriesOf = (blocks) => blocks.filter((b) => b.kind === 'entry');
/** Are the newest entries at the top? */
function newestFirst(entries) { return entries[0].date >= entries[entries.length - 1].date; }
const closed = (t) => (t.endsWith('\n') ? t : t + '\n');

function partName(base, month, n) { return `${DIR}/${base}-${month}${n > 1 ? '-' + n : ''}.md`; }
/** This file's archives among the folder's names: newest first, each {rel, month, n}. */
function partsOf(base, names) {
  const out = [];
  for (const rel of names) {
    const m = /^arxiv\/(.+)-(\d{4}-\d{2})(?:-(\d+))?\.md$/.exec(rel);
    if (m && m[1] === base) out.push({ rel, month: m[2], n: Number(m[3] || 1) });
  }
  return out.sort((a, b) => (a.month === b.month ? b.n - a.n : a.month < b.month ? 1 : -1));
}
function partHead(base, month, n) {
  return `# ${NAMES[base] || base} arxivi: ${month}${n > 1 ? `, ${n}-qism` : ''}\n\n` +
    `(MOOPI ${base}.md dagi eski yozuvlarni bu yerga o'zi ko'chiradi. Yangi yozuv ${base}.md ga yoziladi.)\n\n`;
}

/** The files to write so that [rel] is small again: {main, parts: rel → text}; null when there is nothing to do.
 *  [files]: the folder, rel → text (the archives already there are added to). */
function split(rel, files, { over = OVER, keep = KEEP, part = PART } = {}) {
  const text = files[rel];
  if (typeof text !== 'string' || text.length <= over) return null;
  const blocks = parse(text, bySections(rel));
  if (!blocks) return null;
  const entries = entriesOf(blocks);
  if (entries.length < 2) return null;
  const base = rel.replace(/\.md$/, '');
  const top = newestFirst(entries);
  // The newest stay: by date, and within one day by the file's own order.
  const byAge = entries.map((e, i) => ({ e, i })).sort((a, b) => (a.e.date === b.e.date ? (top ? a.i - b.i : b.i - a.i) : a.e.date < b.e.date ? 1 : -1));
  let room = keep - blocks.reduce((n, b) => n + (b.kind === 'entry' ? 0 : b.text.length), 0);
  const stay = new Set();
  for (const { e } of byAge) {
    if (stay.size && e.text.length > room) break;
    stay.add(e); room -= e.text.length;
  }
  const leave = byAge.filter(({ e }) => !stay.has(e)).map(({ e }) => e).reverse(); // the oldest first
  if (!leave.length) return null;

  const parts = {};
  const had = partsOf(base, Object.keys(files));
  for (const month of [...new Set(leave.map((e) => e.month))]) {
    const there = had.filter((p) => p.month === month);
    // An entry that is there already (a run cut off between two writes, another computer's run) is not put twice.
    const before = there.map((p) => files[p.rel]).join('\n');
    const todo = leave.filter((e) => e.month === month && !before.includes(e.text.trim()));
    let n = there.length ? there[0].n : 1, size = 0, add = [];
    const flush = () => {
      if (!add.length) return;
      const name = partName(base, month, n);
      const old = files[name] === undefined ? partHead(base, month, n) : files[name];
      const at = parse(old) ? parse(old)[0].text.length : old.length;
      const batch = (top ? add.slice().reverse() : add).map((e) => closed(e.text)).join('');
      parts[name] = top ? closed(old.slice(0, at)) + batch + old.slice(at) : closed(old) + batch;
      add = [];
    };
    size = there.length ? files[there[0].rel].length : 0;
    for (const e of todo) {
      if (size && size + e.text.length > part) { flush(); n += 1; size = 0; }
      add.push(e); size += e.text.length;
    }
    flush();
  }

  const names = partsOf(base, [...new Set([...Object.keys(files), ...Object.keys(parts)])]).map((p) => p.rel);
  const kept = blocks.filter((b) => b.kind !== 'entry' || stay.has(b));
  const head = kept[0].text.split('\n').filter((l) => !l.startsWith(POINTER)).join('\n').replace(/\s*$/, '');
  const main = (head ? head + '\n\n' : '') + POINTER + names.join(', ') + '\n\n' + kept.slice(1).map((b) => closed(b.text)).join('');

  // Nothing is written unless every entry is somewhere, word for word.
  const all = main + '\n' + names.map((r) => parts[r] || files[r]).join('\n');
  for (const b of blocks) if (b.kind !== 'head' && !all.includes(b.text.trim())) throw new Error('archive: an entry of ' + rel + ' would be lost');
  return { main, parts };
}

/** A dated file of ours: one of LOGS or an archive. */
function isLog(rel) { return LOGS.includes(rel) || rel.startsWith(DIR + '/'); }
/** Another file's entries are its dated sections only. */
function bySections(rel) { return !isLog(rel); }
/** May the old entries of [rel] move into the archive? The diary and the decisions: always. Another file: when it
 *  has dated sections and none is of a day after [today] ("2026-12-19", the person's own day). */
function logLike(rel, text, today) {
  if (LOGS.includes(rel)) return true;
  if (rel.startsWith(DIR + '/') || WHOLE.includes(rel)) return false;
  const blocks = parse(text, true);
  return !!blocks && entriesOf(blocks).every((e) => e.date <= today);
}
/** When an entry is from ("2026-12-16 22:00"; no time: the day's beginning) and which one it is: how it begins.
 *  The same beginning with another ending is the same entry, edited — when the beginning says more than a date. */
function when(line) {
  const m = /(\d{4}-\d{2}-\d{2})(?:[ T]+~?(\d{1,2}):(\d{2}))?/.exec(line);
  return m[1] + (m[2] ? ' ' + m[2].padStart(2, '0') + ':' + m[3] : '');
}
function nameOf(entry) { return entry.split('\n')[0].replace(/\s+/g, ' ').trim().slice(0, 60); }

/** [mine] with the entries only [theirs] has, each at its time's place; null when there are none.
 *  [beside]: the other dated files here — an entry that stands in one of them is not missing.
 *  [sections]: a file whose entries are its dated sections (bySections). */
function merge(mine, theirs, beside = [], sections = false) {
  const other = parse(theirs, sections);
  if (!other) return null;
  const blocks = parse(mine, sections) || [{ kind: 'head', text: mine }];
  const have = new Set();
  for (const e of [blocks, ...beside.map((t) => parse(t) || [])].flatMap(entriesOf)) {
    have.add(e.text.trim());
    if (nameOf(e.text).length >= 30) have.add(nameOf(e.text));
  }
  const add = entriesOf(other).filter((e) => !have.has(e.text.trim()) && !have.has(nameOf(e.text)));
  if (!add.length) return null;
  const here = entriesOf(blocks);
  const top = newestFirst(here.length > 1 ? here : entriesOf(other));
  for (const e of add) {
    const at = when(e.text);
    let i;
    if (top) {
      i = blocks.findIndex((b) => b.kind === 'entry' && when(b.text) <= at);
      if (i < 0) i = blocks.length;
    } else {
      i = blocks.length;
      while (i > 1 && blocks[i - 1].kind === 'entry' && when(blocks[i - 1].text) > at) i -= 1;
    }
    blocks.splice(i, 0, { ...e, text: closed(e.text) });
  }
  return blocks.map((b, i) => (i < blocks.length - 1 && b.text ? closed(b.text) : b.text)).join('');
}

module.exports = { DIR, LOGS, WHOLE, OVER, KEEP, PART, POINTER, parse, partsOf, split, merge, isLog, bySections, logLike };
