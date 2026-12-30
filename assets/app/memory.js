/* =====================================================================
   MEMORY
   Remembers recent films so new ones avoid their headlines, sources, looks and movement.
   History only influences which seed is chosen. The seed itself decides everything, so the
   same settings and seed always rebuild the same film.
   ===================================================================== */
const Memory = (() => {
const KEY = 'headline-match-cut:history', MAX = 40; let list = null;
const load = () => { if (list) return list; try { list = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { list = []; } if (!Array.isArray(list)) list = []; list = list.filter(h => h && h.sig && h.cfg); return list; };
const save = () => { for (let k = 0; k < 12; k++) { try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (e) { const i = list.map(h => !h.name).lastIndexOf(true); if (i < 0) return false; list.splice(i, 1); } } return false; };
function record(cfg, seq, o = {}) { load(); const sig = Engine.signature(seq), c = seq.cards.filter(x => !x.isTitle), code = seq.code, top = list[0]; const e = {id: Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), at: Date.now(), word: cfg.word, code, world: o.world || '', name: o.name || '', sig, urls: [...new Set(cfg.articles.map(a => a.url).filter(Boolean))], pubs: [...new Set(cfg.articles.filter(a => a.kind === 'authentic').map(a => a.pub))], open: c[0] && c[0].tpl + c[0].font, close: c.length ? c[c.length - 1].tpl + c[c.length - 1].font : '', palette: cfg.palette, motion: cfg.motion, cfg: JSON.stringify(cfg)};
  if (top && !top.name && !o.name && top.cfg === e.cfg) return top; list.unshift(e); let n = 0; list = list.filter(h => h.name || ++n <= MAX); save(); return e; }
const recent = (word, n = 8) => load().filter(h => !word || h.word.toLowerCase() === word.toLowerCase()).slice(0, n);
const overlap = (a, b) => { if (!a.length || !b.length) return 0; const B = new Set(b); return a.filter(x => B.has(x)).length / a.length; };
const inStep = (a, b) => { const n = Math.min(a.length, b.length); let k = 0; for (let i = 0; i < n; i++) if (a[i] === b[i]) k++; return n ? k / n : 0; };
/* 0 is brand new, 1 is a copy of something recent. Newer films count for more. */
const lookLike = (sig, L) => L.reduce((m, h, i) => Math.max(m, (inStep(sig.tpl, h.sig.tpl) * .5 + inStep(sig.font, h.sig.font) * .3 + inStep(sig.paper, h.sig.paper) * .1 + (sig.tpl[0] === h.sig.tpl[0] ? .12 : 0) + (sig.tpl[sig.tpl.length - 1] === h.sig.tpl[h.sig.tpl.length - 1] ? .12 : 0)) * (1 - i * .05)), 0);
const moveLike = (sig, L) => L.reduce((m, h, i) => Math.max(m, inStep(sig.move, h.sig.move) * (1 - i * .05)), 0);
const wordLike = (keys, L) => L.reduce((s, h, i) => s + overlap(keys, h.sig.words) * (1 - i * .09), 0);
const roll = () => 1 + Math.floor(Math.random() * 999982);
/* draw up several seeds and keep the freshest */
function best(tries, make, score) { let b = null, bs = 1e9; for (let i = 0; i < tries; i++) { const v = make(), s = score(v); if (s < bs) { bs = s; b = v; } if (s === 0) break; } return {value: b, score: bs}; }
const words = (cfg, n) => { const L = recent(cfg.word), m = Engine.meaning(cfg); return best(14, () => { const seed = roll(); return {seed, list: Writer.write(m, n, seed, cfg.caps)}; }, v => wordLike(v.list.map(a => Writer.key(a.text)), L)).value; };
const look = cfg => { const L = recent('', 10); return best(12, roll, s => lookLike(Engine.signature(Engine.build({...cfg, look: s, locks: {}})), L)).value; };
const move = cfg => { const L = recent('', 6); return best(8, roll, s => moveLike(Engine.signature(Engine.build({...cfg, move: s})), L)).value; };
const usedUrls = word => new Set(recent(word, 6).flatMap(h => h.urls));
/* art directions for "Keep the words, change the world" */
const WORLDS = [
  {n: 'Evening Edition', styles: ['broadsheet', 'vintage', 'tabloid'], palette: 'grey', accent: '#8e2f25', marker: '#e8cf5a', age: 45, texture: 72, grain: 45, highlight: 18, motion: 'chaos', motionAmt: 60, titleFont: 'playfair'},
  {n: 'Gallery Monthly', styles: ['magazine', 'design'], palette: 'ivory', accent: '#c2452d', marker: '#f0c7a0', age: 22, texture: 30, grain: 18, highlight: 8, motion: 'editorial', motionAmt: 55, titleFont: 'abril'},
  {n: 'The Archive Box', styles: ['vintage', 'clipping', 'letters'], palette: 'cream', accent: '#7c3b22', marker: '#dcb765', age: 88, texture: 88, grain: 55, highlight: 34, motion: 'vintage', motionAmt: 60, titleFont: 'fell'},
  {n: 'Rose Broadsheet', styles: ['broadsheet', 'digital', 'magazine'], palette: 'rose', accent: '#0f5257', marker: '#f3b562', age: 40, texture: 52, grain: 25, highlight: 14, motion: 'cinematic', motionAmt: 55, titleFont: 'dmserif'},
  {n: 'Photocopy Room', styles: ['clipping', 'letters', 'design'], palette: 'bw', accent: '#3a3a3a', marker: '#d9d9d9', age: 40, texture: 92, grain: 62, highlight: 24, motion: 'stop', motionAmt: 65, titleFont: 'archblk'},
  {n: 'Kitchen Table', styles: ['books', 'letters', 'clipping'], palette: 'kraft', accent: '#a13d2d', marker: '#f2d35e', age: 70, texture: 70, grain: 35, highlight: 58, motion: 'stop', motionAmt: 45, titleFont: 'alfa'},
  {n: 'Clean Newsroom', styles: ['digital', 'design', 'broadsheet'], palette: 'archive', accent: '#1f4e8c', marker: '#ffe14a', age: 12, texture: 22, grain: 12, highlight: 10, motion: 'cinematic', motionAmt: 45, titleFont: 'intert'},
  {n: 'Blue Hour', styles: ['magazine', 'books', 'broadsheet'], palette: 'sky', accent: '#b4532a', marker: '#cfe3ea', age: 32, texture: 48, grain: 38, highlight: 16, motion: 'editorial', motionAmt: 65, titleFont: 'cormo'},
  {n: 'Press Night', styles: ['tabloid', 'vintage', 'design'], palette: 'oxblood', accent: '#b3271e', marker: '#f3c84b', age: 58, texture: 78, grain: 42, highlight: 22, motion: 'chaos', motionAmt: 80, titleFont: 'anton'},
  {n: 'Field Notes', styles: ['books', 'letters', 'vintage'], palette: 'sage', accent: '#8a4b1f', marker: '#e5df8a', age: 55, texture: 66, grain: 28, highlight: 48, motion: 'vintage', motionAmt: 45, titleFont: 'zilla'},
  {n: 'Navy Quarterly', styles: ['magazine', 'books', 'design'], palette: 'navy', accent: '#c0392b', marker: '#f4d58d', age: 28, texture: 40, grain: 20, highlight: 12, motion: 'all', motionAmt: 55, titleFont: 'playi'}
];
function world() { const used = load().map(h => h.world).filter(Boolean).slice(0, WORLDS.length - 3), free = WORLDS.filter(w => !used.includes(w.n)); return (free.length ? free : WORLDS)[Math.floor(Math.random() * (free.length || WORLDS.length))]; }
const get = id => load().find(h => h.id === id), drop = id => { load(); list = list.filter(h => h.id !== id); save(); }, clear = () => { load(); list = list.filter(h => h.name); save(); }, name = (id, n) => { const h = get(id); if (h) { h.name = n; save(); } };
return {record, recent, all: load, words, look, move, usedUrls, world, WORLDS, get, drop, clear, name, lookLike, moveLike, wordLike, roll, overlap, inStep};
})();
