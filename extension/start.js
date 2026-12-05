// What Claude knows at the start of a conversation in MOOPI Desktop (0.9.16). One person, 05.12.2026: "the old
// MOOPI was smart; this one's knowledge is not the same and its memory is weak". MOOPI's own agent starts every
// conversation with its standing rules and a ready picture of the user — the core memory files in full, the
// people, the connected systems, the summaries of the latest conversations; Claude here started with a page of
// rules and a line telling it to open four memory files itself, and used none of MOOPI's tools in 179 calls.
// Now the server gives both for this account (GET /desktop/start: rules, state), the extension keeps the last
// answer in a file of its own and writes it at the end of ~/MOOPI/CLAUDE.md, which Claude Code loads into every
// conversation. No model is called for it. Signed out, or before the first answer, the page stands without
// it and tells Claude to read the files itself, as before.
'use strict';
const fs = require('fs');
const path = require('path');

// The paragraph under "Suhbat boshida": with the ready picture, and without it.
const READY = "Bu faylning oxiridagi ikki bo'limni — «MOOPI maslahatchining ish qoidalari» va «Hozirgi holat» — MOOPI o'zi\n" +
  "qo'yadi va yangilab turadi. «Hozirgi holat»da foydalanuvchi, ulangan tizimlar, xotiraning asosiy fayllari\n" +
  "(`saboqlar.md`, `men-haqimda.md`, `biznes-pasporti.md`) to'liq, odamlar ro'yxati, ochiq savollar, ish\n" +
  "kundaligining boshi va oxirgi suhbatlar xulosasi turibdi. Javob berishdan oldin ularni hisobga ol:\n" +
  "`saboqlar.md` — foydalanuvchining doimiy qoidalari, ularga amal qil. U yerda to'liq turgan faylni qayta\n" +
  "ochma; boshqa mavzu fayllarini vazifaga kerak bo'lganda `xotira/` dan o'qi (ro'yxati o'sha yerda va\n" +
  "`MEMORY.md` da). Suhbat uzoq davom etsa va biror narsaga ishonching komil bo'lmasa, taxmin qilma — faylni\n" +
  "qayta o'qi.";
const FALLBACK = "Har sessiya boshida, javob berishdan oldin `xotira/` dan o'qi: `saboqlar.md` (foydalanuvchining doimiy\n" +
  "qoidalari — ularga amal qil), `biznes-pasporti.md`, `men-haqimda.md` va `kundalik.md` (bor bo'lsa) ning\n" +
  "birinchi 10–15 qatori. Biznes haqida savolga mavzu faylini ochib javob ber (ro'yxati `MEMORY.md` da).";

/** ~/MOOPI/CLAUDE.md: the bundled page in the person's language and, when MOOPI gave them for this account,
 *  its rules and the ready picture after it. Memory text is joined on, never put through a replace: a "$" in
 *  somebody's price list must stay a "$". */
function compose(template, { language, timezone, subscription, start }) {
  const has = !!(start && typeof start.state === 'string' && start.state.trim());
  const page = template.replace(/\{language\}/g, () => language).replace(/\{timezone\}/g, () => timezone)
    .replace(/\{subscription\}/g, () => subscription || '').replace(/\{start\}/g, () => (has ? READY : FALLBACK));
  if (!has) return page;
  const tail = [start.rules, start.state].filter((part) => typeof part === 'string' && part.trim()).map((part) => part.trim());
  return page.replace(/\s*$/, '\n') + '\n' + tail.join('\n\n') + '\n';
}

/** What was kept of MOOPI's last answer, for [userId] only: another account's picture is never shown. */
function load(file, userId) {
  if (userId === null || userId === undefined) return null;
  try {
    const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
    return kept && kept.user === userId && typeof kept.state === 'string' ? kept : null;
  } catch (e) { return null; }
}
function save(file, userId, got) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ user: userId, rules: String(got.rules || ''), state: String(got.state || ''), at: Date.now() }));
}
/** The kept answer is removed (signed out: the next person at this computer starts clean). */
function forget(file) { try { fs.unlinkSync(file); } catch (e) { /* none was kept */ } }

/** Asks MOOPI. {rules, state} | null when this server does not give it yet (404) or the sign-in has ended (401);
 *  throws for anything else. */
async function ask(api, fetcher = fetch) {
  const r = await fetcher(api.base + '/desktop/start', { headers: { Authorization: 'Bearer ' + api.token } });
  if (r.status === 404 || r.status === 401) return null;
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const got = await r.json();
  return got && typeof got.state === 'string' ? got : null;
}

module.exports = { compose, load, save, forget, ask, READY, FALLBACK };
