/* =====================================================================
   TEXT LIBRARY
   PACKS.base is the built-in text that suits any word. PACKS.pack is an
   optional set written for one word. CONTENT is whichever is in use, with
   every {w} filled in.
   ===================================================================== */
let CONTENT;
const PACKS = {base: /*BASE*/, pack: /*PACK*/};
PACKS.embedded = PACKS.pack;

const Library = (() => {
const norm = w => String(w ?? '').normalize('NFC').replace(/['‘]/g, '’').replace(/\s+/g, ' ').trim().slice(0, 24);
/* the bundled typefaces cover Western European Latin */
const valid = w => /[\p{L}\p{N}]/u.test(w) && /^[A-Za-z0-9À-ÖØ-öø-ÿ&’\- !?%$#+.@]+$/.test(w);
const same = (a, b) => norm(a).toLowerCase() === norm(b).toLowerCase();
const cap = s => s.replace(/\p{L}/u, c => c.toUpperCase());
/* U: capitals, T: headline, I: start of a sentence, S: inside a sentence */
function forms(word, caps, statement) {
  const w = norm(word), low = w.toLowerCase(), title = low.split(' ').map(cap).join(' ');
  if (caps === 'exact') return {U: w, T: w, I: w, S: w}; if (statement && caps !== 'name') return {U: w.toUpperCase(), T: title, I: cap(low), S: cap(low)};
  return {U: w.toUpperCase(), T: title, I: caps === 'name' ? title : cap(low), S: caps === 'name' ? title : low};
}
const guessCaps = w => /\p{Ll}\p{Lu}/u.test(w) ? 'exact' : 'auto';
function matcher(word) { const e = norm(word).replace(/[.*+?^${}()|[\]\\\-]/g, '\\$&').replace(/’/g, "['’]").replace(/ /g, '\\s+'); return new RegExp(`^([\\s\\S]*?)(?<![\\p{L}\\p{N}])(${e})([.,;:!?’”"']*)(?![’'\\-]?[\\p{L}\\p{N}])\\s*([\\s\\S]*)$`, 'iu'); }
/* keep only text of the expected shape, so an opened file can never break a page */
function cleanPack(p) {
  if (!p || typeof p !== 'object' || !valid(norm(p.word))) return null; const o = {name: String(p.name || p.word).slice(0, 80), word: norm(p.word), caps: ['auto', 'name', 'exact'].includes(p.caps) ? p.caps : guessCaps(p.word)}, re = matcher(o.word);
  const strs = (a, n) => Array.isArray(a) ? a.filter(t => typeof t === 'string' && t.trim()).map(t => t.trim().replace(/\s+/g, ' ').slice(0, n)) : [], holds = t => t.includes('{w}') || re.test(t);
  for (const k of ['headlines', 'passages']) if (Array.isArray(p[k])) { const flat = p[k].every(t => typeof t === 'string'), acts = (flat ? [p[k], p[k], p[k]] : [0, 1, 2].map(i => p[k][i])).map(a => strs(a, 240).filter(holds)); if (acts.every(a => a.length)) o[k] = acts; }
  for (const [k, n] of [['decks', 300], ['kickers', 60], ['mastheads', 60], ['folios', 80], ['notes', 40], ['body', 1500], ['proper', 40]]) { const a = strs(p[k], n); if (a.length) o[k] = a; }
  for (const k of ['captions', 'labels']) if (p[k] && typeof p[k] === 'object') { o[k] = {}; for (const q in PACKS.base[k]) { const a = strs(p[k][q], 200); if (a.length) o[k][q] = a; } }
  const sc = strs(p.scenes, 20).filter(s => s in PACKS.base.captions); if (sc.length) o.scenes = sc; if (p.settings && typeof p.settings === 'object') o.settings = p.settings; return o;
}
function expand(v, f, head) { if (typeof v === 'string') return v.replace(/(^|[.?!]\s+)?\{w\}/g, (m, at) => at === undefined ? (head ? f.T : f.S) : at + (head ? f.T : f.I)); if (Array.isArray(v)) return v.map(x => expand(x, f, head)); return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, expand(x, f, head)])) : v; }
function select(word, f, extra) { const b = PACKS.base, p = PACKS.pack && same(PACKS.pack.word, word) ? PACKS.pack : null, o = {}; for (const k in b) { const v = p && p[k] ? (k === 'captions' || k === 'labels' ? {...b[k], ...p[k]} : p[k]) : b[k]; o[k] = ['word', 'name', 'proper', 'scenes'].includes(k) ? v : expand(v, f, ['headlines', 'kickers', 'mastheads'].includes(k)); } if (extra && !p) for (const k of ['decks', 'body']) if (extra[k]?.length >= 5) o[k] = k === 'body' ? [...extra.body, ...o.body.slice(0, 24 - extra.body.length)] : extra[k].concat(o[k].slice(0, 6)); o.own = extra && !p ? extra.body.length : 0; o.themed = !!p; return o; }
return {norm, valid, same, forms, guessCaps, matcher, cleanPack, select};
})();
PACKS.pack = PACKS.embedded = Library.cleanPack(PACKS.pack);
