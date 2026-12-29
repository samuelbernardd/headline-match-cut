/* =====================================================================
   INTERFACE
   ===================================================================== */
{
const $ = i => document.getElementById(i), E = Engine, view = $('view'), vg = view.getContext('2d');
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
const PLAY = '<svg viewBox="0 0 18 18"><path d="M4 2v14l12-7z"/></svg>', PAUSE = '<svg viewBox="0 0 18 18"><path d="M3 2h4v14H3zM11 2h4v14h-4z"/></svg>';
const APP = 'headline-match-cut', KEY = APP + ':' + (PACKS.embedded ? PACKS.embedded.word.toLowerCase() : 'any');
const slug = () => E.word('U').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'WORD';
let D = E.DEFAULTS;
const packDefaults = () => { D = E.DEFAULTS; const p = PACKS.pack; if (p) { D = clean({...p.settings, word: p.word, caps: p.caps}); } };

/* ---- project state ---- */
function clean(c) { /* accept only known settings, in range */
  const o = structuredClone(D); if (!c || typeof c !== 'object') { E.use(o); return o; } if (typeof c.word === 'string' && Library.valid(Library.norm(c.word))) { o.word = Library.norm(c.word); o.caps = Library.guessCaps(o.word); } if (['auto', 'name', 'exact'].includes(c.caps)) o.caps = c.caps; E.use(o); const num = (k, a, b) => { if (Number.isFinite(+c[k]) && c[k] !== null) o[k] = E.clamp(+c[k], a, b); };
  for (const [k, a, b] of [['seed', 0, 999999], ['duration', 1, 30], ['cps', 1, 15], ['heroSize', 50, 90], ['heroX', -15, 15], ['heroY', -25, 25], ['variation', 0, 100], ['texture', 0, 100], ['grain', 0, 100], ['camera', 0, 100], ['highlight', 0, 100]]) num(k, a, b); o.seed = Math.round(o.seed);
  for (const k of ['ramp', 'upper', 'title', 'reduced', 'customOnly']) if (typeof c[k] === 'boolean') o[k] = c[k];
  if ([24, 25, 30, 60].includes(+c.fps)) o.fps = +c.fps; if (E.ASPECTS[c.aspect]) o.aspect = c.aspect; if (E.PALETTES[c.palette]) o.palette = c.palette; if (E.FONTS[c.titleFont]) o.titleFont = c.titleFont;
  for (const k of ['accent', 'marker']) if (/^#[0-9a-f]{6}$/i.test(c[k])) o[k] = c[k];
  const strs = a => Array.isArray(a) ? a.filter(x => typeof x === 'string').slice(0, 2000) : []; o.custom = strs(c.custom); o.removed = strs(c.removed); o.excluded = strs(c.excluded); const g = strs(c.groups).filter(x => E.GROUPS[x]); if (g.length) o.groups = g;
  if (c.edits && typeof c.edits === 'object') for (const k in c.edits) if (typeof c.edits[k] === 'string') o.edits[k] = c.edits[k];
  if (c.locks && typeof c.locks === 'object') for (const k in c.locks) { const L = c.locks[k]; if (/^\d+$/.test(k) && L && E.TPL[L.tpl] && E.FONTS[L.font] && typeof L.text === 'string' && E.split(L.text) && Array.isArray(L.body) && L.body.every(i => CONTENT.body[i])) o.locks[k] = L; }
  return o;
}
const saved = (() => { try { return window.claude?.hot?.data?.cfg ? window.claude.hot.data : JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } })();
if (saved?.pack) PACKS.pack = Library.cleanPack(saved.pack) || PACKS.pack;
packDefaults(); let cfg = clean(saved?.cfg);
let seq, frame = 0, playing = false, past = [], future = [], lastSnap = JSON.stringify(cfg);
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify({cfg, pack: PACKS.pack})); } catch (e) {} };
window.claude?.hot?.snapshot?.(() => ({cfg, pack: PACKS.pack}));
let histT; const history = () => { clearTimeout(histT); histT = setTimeout(commit, 350); };
function commit() { const s = JSON.stringify(cfg); if (s !== lastSnap) { past.push(lastSnap); if (past.length > 80) past.shift(); future = []; lastSnap = s; persist(); } $('undo').disabled = !past.length; $('redo').disabled = !future.length; }
function jump(from, to) { commit(); if (!from.length) return; to.push(lastSnap); lastSnap = from.pop(); cfg = clean(JSON.parse(lastSnap)); persist(); panel(); rebuild(); commit(); }

/* ---- printed pages, cached ---- */
const VIS = ['heroSize', 'heroX', 'heroY', 'upper', 'texture', 'highlight', 'palette', 'accent', 'marker', 'reduced', 'edits', 'word', 'caps'];
let visKey = '', proxies = new Map(), sharp = new Map(), pump = 0;
const pkey = (c, a = cfg.aspect) => a + '|' + c.uid + '|' + c.tpl + c.font + [c.text, c.cs, c.deck, c.kicker, c.mast, c.body].join() + visKey;
const proxyScale = () => { const A = E.ASPECTS[cfg.aspect]; return Math.min(.5, Math.sqrt(3.4e8 / (seq.cards.length * A.w * A.h * 4))); };
function proxy(i) { const k = pkey(seq.cards[i]); let p = proxies.get(k); if (!p) { p = E.bake(seq.cards[i], cfg.aspect, proxyScale(), cfg); proxies.set(k, p); } return p; }
function sharpPage(i) { const k = pkey(seq.cards[i]); let p = sharp.get(k); if (!p) { p = E.bake(seq.cards[i], cfg.aspect, 1, cfg); sharp.set(k, p); while (sharp.size > 6) sharp.delete(sharp.keys().next().value); } return p; }
let sharpT;
function draw(full) {
  const i = E.cardAt(seq, frame), have = sharp.get(pkey(seq.cards[i])), pg = full ? sharpPage(i) : (!playing && have) || proxy(i);
  E.compose(vg, pg, seq, frame, 1, cfg.aspect, cfg); hud(i); clearTimeout(sharpT); if (!playing && !full && !have) sharpT = setTimeout(() => !playing && draw(true), 110);
}
async function preload() { /* print ahead of the playhead, a page at a time, without blocking */
  const me = ++pump; await Exporter.tick(); const n = seq.cards.length, live = new Set(seq.cards.map(c => pkey(c))); for (const k of proxies.keys()) if (!live.has(k)) proxies.delete(k);
  let done = 0; const at = E.cardAt(seq, frame); for (let j = 0; j < n; j++) { const i = (at + j) % n; if (me !== pump) return; const had = proxies.has(pkey(seq.cards[i])); proxy(i); thumb(i); done++; if (!had) { $('prep').textContent = `Printing pages ${done} of ${n}`; await new Promise(r => setTimeout(r, 0)); } } if (me === pump) $('prep').textContent = '';
}
let bT; const soon = () => { clearTimeout(bT); bT = setTimeout(rebuild, 70); };
function rebuild() {
  clearTimeout(bT); const at = seq ? frame / seq.total : 0; visKey = VIS.map(k => JSON.stringify(cfg[k])).join(); const oldS = seq && proxyScale(), oldA = view.dataset.a; seq = E.build(cfg); if (oldA !== cfg.aspect || Math.abs(proxyScale() - oldS) > .02) proxies.clear();
  const A = E.ASPECTS[cfg.aspect]; if (view.width !== A.w || view.height !== A.h) { view.width = A.w; view.height = A.h; } view.dataset.a = cfg.aspect; frame = E.clamp(Math.round(at * seq.total), 0, seq.total - 1); $('seek').max = seq.total - 1;
  for (const b of $('asp').children) b.setAttribute('aria-pressed', b.dataset.a === cfg.aspect); fit(); film(); draw(); timeline(); preload(); history();
}
function fit() { const A = E.ASPECTS[cfg.aspect], s = $('stage'), cs = getComputedStyle(s), w = s.clientWidth - parseFloat(cs.paddingLeft) * 2, h = s.clientHeight - parseFloat(cs.paddingTop) * 2, k = Math.min(w / A.w, h / A.h); view.style.width = A.w * k + 'px'; view.style.height = A.h * k + 'px'; }

/* ---- transport ---- */
let t0 = 0, f0 = 0;
function loop(t) { if (!playing) return; const f = f0 + Math.floor((t - t0) / 1000 * cfg.fps); if (f >= seq.total) { t0 = t; f0 = 0; frame = 0; } else frame = f; draw(); requestAnimationFrame(loop); }
function play(on = !playing) { if (on === playing) return; playing = on; $('play').innerHTML = on ? PAUSE : PLAY; $('play').ariaLabel = on ? 'Pause' : 'Play'; if (on) { if (frame >= seq.total - 1) frame = 0; f0 = frame; t0 = performance.now(); requestAnimationFrame(loop); } else draw(); }
const go = f => { play(false); frame = E.clamp(f, 0, seq.total - 1); draw(); };
const cut = d => { const i = E.cardAt(seq, frame); go(d < 0 ? seq.starts[Math.max(0, frame > seq.starts[i] ? i : i - 1)] : seq.starts[Math.min(seq.starts.length - 1, i + 1)]); };
let hudI = -1;
function hud(i) {
  const s = f => (f / cfg.fps).toFixed(2); $('time').textContent = `${s(frame)} / ${s(seq.total)} s, frame ${frame + 1}`; $('seek').value = frame; timeline();
  const c = seq.cards[i]; if (hudI !== i || !playing) { $('what').textContent = `Cut ${i + 1} of ${seq.cards.length}: ${E.TPL[c.tpl].n}, ${E.FONTS[c.font].n}`; $('lock').textContent = cfg.locks[i] ? 'Unlock cut' : 'Lock cut'; $('lock').disabled = $('remove').disabled = !!c.isTitle; const F = $('film'); F.querySelector('[aria-current]')?.removeAttribute('aria-current'); const b = F.children[i]; if (b) { b.setAttribute('aria-current', true); const x = b.offsetLeft - F.clientWidth / 2 + b.offsetWidth / 2; F.scrollLeft = x; } hudI = i; }
}
function timeline() {
  const c = $('tl'), r = devicePixelRatio || 1, w = c.clientWidth * r | 0, h = c.clientHeight * r | 0; if (!w) return; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext('2d'), cs = getComputedStyle(document.body), ink = cs.color; g.clearRect(0, 0, w, h);
  seq.starts.forEach((s, i) => { const e = seq.starts[i + 1] ?? seq.total, x = s / seq.total * w, x1 = e / seq.total * w; g.globalAlpha = seq.cards[i].isTitle ? .8 : i & 1 ? .16 : .3; g.fillStyle = ink; g.fillRect(x, 0, Math.max(1, x1 - x), h); if (cfg.locks[i]) { g.globalAlpha = 1; g.fillStyle = '#ffe14a'; g.fillRect(x, h - 5 * r, x1 - x, 5 * r); } });
  g.globalAlpha = 1; const x = (frame + .5) / seq.total * w; g.fillStyle = cs.backgroundColor; g.fillRect(x - 3 * r, 0, 6 * r, h); g.fillStyle = '#e0b800'; g.fillRect(x - 1.5 * r, 0, 3 * r, h);
}
function film() { const F = $('film'), A = E.ASPECTS[cfg.aspect], h = 62, w = Math.round(h * A.w / A.h); hudI = -1; F.replaceChildren(...seq.cards.map((c, i) => { const b = el('button', {title: `Cut ${i + 1}: ${c.isTitle ? 'Final title card' : E.TPL[c.tpl].n}`, ariaLabel: `Go to cut ${i + 1}`, className: cfg.locks[i] ? 'lk' : ''}, el('canvas', {width: w * 2, height: h * 2})); b.onclick = () => go(seq.starts[i]); return b; })); }
function thumb(i) { const c = $('film').children[i]?.firstChild; if (!c || c.dataset.k) return; c.dataset.k = 1; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(proxy(i), 0, 0, c.width, c.height); }
function lock(i = E.cardAt(seq, frame)) { if (seq.cards[i].isTitle) return; if (cfg.locks[i]) delete cfg.locks[i]; else cfg.locks[i] = seq.cards[i]; rebuild(); commit(); }
function removeCut(i = E.cardAt(seq, frame)) { const c = seq.cards[i]; if (c.isTitle) return; delete cfg.locks[i]; cfg.removed = [...new Set([...cfg.removed, c.uid])]; const f = frame; rebuild(); commit(); frame = Math.min(f, seq.total - 1); draw(); }
async function full(on) { const s = $('stage'), is = document.fullscreenElement || s.classList.contains('full'); if (on === false || is) { s.classList.remove('full'); if (document.fullscreenElement) await document.exitFullscreen(); } else { try { await s.requestFullscreen(); } catch (e) { s.classList.add('full'); } } fit(); }

/* ---- control panel ---- */
const set = (k, v, slow) => { cfg[k] = v; if (slow) soon(); else { rebuild(); commit(); } };
function range(k, label, a, b, step, fmt = v => v, live) { const o = el('output', {textContent: fmt(cfg[k])}), i = el('input', {type: 'range', id: 'c-' + k, min: a, max: b, step, value: cfg[k]}); i.oninput = () => { o.textContent = fmt(+i.value); if (live) { cfg[k] = +i.value; draw(); history(); } else set(k, +i.value, true); }; i.ondblclick = () => { i.value = D[k]; i.oninput(); }; return el('div', {className: 'row'}, el('label', {htmlFor: i.id, textContent: label}), o, i); }
const toggle = (k, label) => { const i = el('input', {type: 'checkbox', id: 'c-' + k, checked: cfg[k]}); i.onchange = () => set(k, i.checked); return el('label', {className: 'tog'}, label, i); };
const color = (k, label) => { const i = el('input', {type: 'color', id: 'c-' + k, value: cfg[k]}); i.oninput = () => set(k, i.value, true); return el('label', {className: 'tog'}, label, i); };
const note = t => el('p', {className: 'note', textContent: t}), pct = v => Math.round(v) + '%';
const sec = (t, ...k) => el('section', {}, el('h2', {textContent: t}), ...k);
function panel() {
  const y = $('panel').scrollTop, seed = el('input', {type: 'number', id: 'c-seed', min: 0, max: 999999, value: cfg.seed, ariaLabel: 'Random seed'}); seed.onchange = () => set('seed', E.clamp(Math.round(+seed.value) || 0, 0, 999999));
  const regen = el('button', {className: 'solid', id: 'regen', textContent: 'Regenerate'}); regen.onclick = () => { seed.value = 1 + Math.floor(Math.random() * 999998); seed.onchange(); };
  const fps = el('select', {id: 'c-fps'}, ...[24, 25, 30, 60].map(f => el('option', {value: f, textContent: f + ' fps', selected: cfg.fps === f}))); fps.onchange = () => set('fps', +fps.value);
  const fams = el('div', {className: 'chips'}, ...Object.entries(E.GROUPS).map(([k, n]) => { const b = el('button', {textContent: n}); b.dataset.g = k; b.setAttribute('aria-pressed', cfg.groups.includes(k)); b.onclick = () => { const s = new Set(cfg.groups); s.has(k) ? s.delete(k) : s.add(k); if (!s.size) return; cfg.groups = Object.keys(E.GROUPS).filter(g => s.has(g)); b.setAttribute('aria-pressed', s.has(k)); rebuild(); }; return b; }));
  const tf = el('select', {id: 'c-titleFont', ariaLabel: 'Title card typeface'}, ...['anton', 'league', 'archblk', 'worksans', 'intert', 'playfair', 'dmserif', 'alfa'].map(k => el('option', {value: k, textContent: E.FONTS[k].n, selected: cfg.titleFont === k}))); tf.onchange = () => set('titleFont', tf.value);
  const pal = el('div', {className: 'chips'}, ...Object.entries(E.PALETTES).map(([k, p]) => { const b = el('button', {textContent: p.n}); b.dataset.p = k; b.setAttribute('aria-pressed', cfg.palette === k); b.onclick = () => { for (const q of pal.children) q.setAttribute('aria-pressed', q === b); set('palette', k); }; return b; }));
  const ta = el('textarea', {id: 'c-custom', value: cfg.custom.join('\n'), placeholder: `One headline per line, for example:\nA New Chapter for ${E.word('T')}`, ariaLabel: 'Your headlines'}), msg = note(''); const check = () => { const L = ta.value.split('\n').map(s => s.trim()).filter(Boolean), bad = L.filter(t => !E.split(t)); msg.className = bad.length ? 'note warn' : 'note'; msg.textContent = bad.length ? `Add “${cfg.word}” to: ${bad.join(' / ')}` : L.length ? `${L.length} of your headlines in use.` : `Each line needs “${cfg.word}”, because every cut lands on it.`; return L; }; ta.oninput = () => { cfg.custom = check(); soon(); };
  const wi = el('input', {type: 'text', id: 'c-word', value: cfg.word, maxLength: 24, autocomplete: 'off', spellcheck: false, ariaLabel: 'Your word or short phrase'}), wm = note(''), caps = el('select', {id: 'c-caps', ariaLabel: 'Capital letters'}, ...[['auto', 'Mix of capitals and lower case'], ['name', 'It is a name, always capitalised'], ['exact', 'Exactly as I typed it']].map(([v, t]) => el('option', {value: v, textContent: t, selected: cfg.caps === v})));
  const wnote = () => { wm.className = 'note'; wm.textContent = CONTENT.themed ? 'Using the text written for this word.' : 'Using the built-in text, which suits any word.'; }; let wT;
  wi.oninput = () => { clearTimeout(wT); const w = Library.norm(wi.value); if (!Library.valid(w)) { wm.className = 'note warn'; wm.textContent = w ? 'Use letters and numbers from Western European alphabets.' : 'Type a word or short phrase, up to 24 characters.'; return; } wT = setTimeout(() => { if (w === cfg.word) return; cfg.word = w; cfg.caps = Library.guessCaps(w); caps.value = cfg.caps; cfg.locks = {}; rebuild(); commit(); wnote(); check(); }, 250); };
  caps.onchange = () => { cfg.caps = caps.value; cfg.locks = {}; rebuild(); commit(); }; wnote();
  $('panel').replaceChildren(
    sec('Your word', wi, wm, caps),
    sec('Sequence', el('div', {className: 'two'}, seed, regen), note('The same seed always gives the same film. Locked cuts stay.'), range('duration', 'Duration', 1, 30, .5, v => v + ' s'), range('cps', cfg.ramp ? 'Cuts per second at full speed' : 'Cuts per second', 1, 15, .5), toggle('ramp', 'Cinematic speed ramp'), toggle('title', 'Final title card'), tf, el('div', {className: 'row'}, el('label', {htmlFor: 'c-fps', textContent: 'Frame rate'}), fps), toggle('reduced', 'Reduced flashing'), note('Caps the pace at 5 cuts per second and evens out page brightness.')),
    sec('Size and position', range('heroSize', 'Size, share of frame width', 50, 90, 1, pct), range('heroX', 'Horizontal position', -15, 15, .5, pct), range('heroY', 'Vertical position', -25, 25, .5, pct), toggle('upper', 'Lock to uppercase')),
    sec('Typography', fams, range('variation', 'How often the typeface changes', 0, 100, 5, pct)),
    sec('Print and camera', range('texture', 'Paper texture', 0, 100, 1, pct), range('grain', 'Film grain', 0, 100, 1, pct, true), range('camera', 'Camera movement', 0, 100, 1, pct, true), range('highlight', 'Pen and highlighter marks', 0, 100, 1, pct)),
    sec('Colour', pal, color('accent', 'Accent ink'), color('marker', 'Highlighter')),
    sec('Your headlines', ta, msg, toggle('customOnly', 'Use only my headlines')));
  check(); $('panel').querySelector('#c-ramp').addEventListener('change', panel); $('panel').scrollTop = y;
}

/* ---- editorial review ---- */
let tab = 'cuts';
function usage() { const all = {cuts: [], body: new Map(), small: new Map()}; seq.cards.forEach((c, i) => { const u = {small: new Set(), body: new Set(), head: ''}; if (!c.isTitle) for (const a in E.ASPECTS) { const x = E.inspect(c, a, cfg); u.head = x.head; x.small.forEach(t => u.small.add(t)); x.body.forEach(t => u.body.add(t)); } else u.head = E.word('U'); all.cuts.push(u); u.body.forEach(t => all.body.set(t, [...(all.body.get(t) || []), i + 1])); u.small.forEach(t => all.small.set(t, [...(all.small.get(t) || []), i + 1])); }); return all; }
const original = t => Object.keys(cfg.edits).find(k => cfg.edits[k] === t) ?? t;
function editor(text, needs) { const o = original(text), ta = el('textarea', {value: text, rows: 1, ariaLabel: 'Edit text'}), m = el('p', {className: 'note warn'}); ta.onchange = () => { const v = ta.value.trim().replace(/\s+/g, ' '); if (needs && !E.split(v)) { m.textContent = `This needs “${cfg.word}”. Your change was not saved.`; return; } if (!v) { ta.value = text; return; } m.textContent = ''; if (v === o) delete cfg.edits[o]; else cfg.edits[o] = v; rebuild(); }; return [ta, m]; }
function review() {
  for (const b of $('rvt').children) b.setAttribute('aria-pressed', b.dataset.t === tab); const u = usage(), B = $('rvb'), top = B.scrollTop; $('rvh').textContent = `Review text: ${seq.cards.length} cuts, ${u.body.size} passages`;
  if (tab === 'cuts') B.replaceChildren(note('Edits apply everywhere the text appears, in all three aspect ratios.'), ...seq.cards.map((c, i) => { const p = proxy(i), cv = el('canvas', {width: 192, height: Math.round(192 * p.height / p.width)}); cv.getContext('2d').drawImage(p, 0, 0, cv.width, cv.height); const L = el('button', {className: 'edge', textContent: cfg.locks[i] ? 'Unlock' : 'Lock'}), X = el('button', {className: 'edge', textContent: 'Remove'}); L.onclick = () => { lock(i); review(); }; X.onclick = () => { removeCut(i); review(); };
      return el('article', {}, cv, el('div', {}, ...(c.isTitle ? [el('p', {textContent: E.word('U')})] : editor(cfg.edits[c.text] ?? c.text, true)), note(`Cut ${i + 1} at ${(seq.starts[i] / cfg.fps).toFixed(2)} s. ${E.TPL[c.tpl].n}, ${E.FONTS[c.font].n}.`), ...(c.isTitle ? [] : [el('p', {className: 'body', textContent: [...u.cuts[i].small].join(' / ')}), el('details', {}, el('summary', {textContent: `${u.cuts[i].body.size} background passages`}), ...[...u.cuts[i].body].map(t => el('p', {textContent: t})))])), c.isTitle ? '' : el('div', {className: 'acts'}, L, X)); }));
  else { const map = tab === 'text' ? u.body : u.small, src = tab === 'text' ? CONTENT.body : [...CONTENT.decks, ...CONTENT.kickers, ...CONTENT.mastheads];
    B.replaceChildren(note(tab === 'text' ? 'Every background passage printed in this sequence. Removed passages leave the library for this project.' : 'Standfirsts, publication names, captions, labels and margin notes.'), ...[...map].map(([t, where]) => { const x = el('button', {className: 'edge', textContent: 'Remove'}); x.onclick = () => { cfg.excluded = [...new Set([...cfg.excluded, original(t)])]; rebuild(); review(); }; return el('div', {className: 'para'}, el('div', {}, ...editor(t), note(`Cut${where.length > 1 ? 's' : ''} ${where.join(', ')}`)), src.includes(original(t)) ? x : ''); }),
      ...cfg.excluded.map(t => { const x = el('button', {className: 'edge', textContent: 'Restore'}); x.onclick = () => { cfg.excluded = cfg.excluded.filter(q => q !== t); rebuild(); review(); }; return el('div', {className: 'para off'}, el('textarea', {value: t, readOnly: true, ariaLabel: 'Removed text'}), x); })); }
  B.scrollTop = top;
}
const allText = () => { const u = usage(); return ['HEADLINES', ...u.cuts.map((c, i) => `${i + 1}. ${c.head}`), '', 'PASSAGES', ...u.body.keys(), '', 'SMALL PRINT', ...u.small.keys()].join('\n'); };

/* ---- export ---- */
const xa = new Set(); let busy = false, stop = false; const mb = b => b > 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.ceil(b / 1e3) + ' KB';
const base = a => `${slug()}_${E.ASPECTS[a].name}_seed${cfg.seed}`;
async function xinfo() {
  for (const b of $('xa').children) if (b.dataset.a) b.setAttribute('aria-pressed', xa.has(b.dataset.a)); else b.setAttribute('aria-pressed', xa.size === 3);
  const f = $('xf').value, s = +$('xs').value, A = [...xa].map(a => E.ASPECTS[a]), dims = A.map(q => `${q.w * s} × ${q.h * s}`).join(', '), vid = f === 'mp4' || f === 'webm'; $('xq').disabled = !vid; $('xgo').disabled = busy; let t = dims + '. ', bad = false;
  if (vid) { let bytes = 0; for (const q of A) { bytes += E.clamp(Exporter.bitrate(q.w * s, q.h * s, cfg.fps, +$('xq').value), 1, 1e9) / 8 * cfg.duration; if (!await Exporter.codec(f, q.w * s, q.h * s, cfg.fps, +$('xq').value)) bad = true; } t += bad ? (f === 'webm' && window.MediaRecorder ? 'This browser will record WebM in real time, so timing can drift slightly. MP4 is frame-exact where offered.' : `This browser cannot encode ${f.toUpperCase()} at this size. Try 1080p, the other video format, or PNG.`) : `Up to about ${mb(bytes)}.${xa.size > 1 ? ' The videos arrive together in one ZIP.' : ''}`; }
  else if (f === 'seq') t += `${seq.total * xa.size} images, roughly ${mb(seq.total * A.reduce((n, q) => n + q.w * q.h * s * s, 0) * 1.9)}.`; else if (f === 'cuts') t += `${seq.cards.length * xa.size} images.`; else t += `Frame ${frame + 1}.`;
  $('xn').textContent = t; $('xn').className = bad ? 'note warn' : 'note'; $('xs').value = s;
}
async function offer(name, blob) { const m = el('span', {textContent: `${name}, ${mb(blob.size)}`}), b = el('button', {className: 'solid', textContent: 'Save'}); const go = async () => { b.disabled = true; try { await Exporter.save(name, blob); m.textContent = `${name}, ${mb(blob.size)}. Saved.`; b.textContent = 'Save again'; } catch (e) { m.textContent = `${name}, ${mb(blob.size)}. ${e.code === 'declined' ? 'Not saved yet.' : e.code === 'rate_limited' ? 'Another save is open. Try again in a moment.' : e.message || 'Could not save.'}`; } b.disabled = false; }; b.onclick = go; $('xo').prepend(el('div', {className: 'out'}, m, b)); await go(); }
async function runExport() {
  if (busy || !xa.size) return; play(false); busy = true; stop = false; const f = $('xf').value, s = +$('xs').value, q = +$('xq').value, C = structuredClone(cfg), S = E.build(C), list = [...xa], cur = frame; $('xp').hidden = $('xcancel').hidden = false; $('xgo').disabled = true; const t0 = performance.now(); let lost = 0;
  const on = (p, label) => { $('xp').querySelector('i').style.width = p * 100 + '%'; const left = (performance.now() - t0) / 1000 * (1 - p) / Math.max(p, .001); $('xpt').textContent = `${label}. ${p > .04 && p < 1 ? `About ${left > 90 ? Math.ceil(left / 60) + ' min' : Math.ceil(left) + ' s'} left.` : ''}`; };
  try {
    if (f === 'mp4' || f === 'webm') { const files = []; for (const [i, a] of list.entries()) files.push([`${base(a)}_${C.fps}fps${s > 1 ? '_4K' : ''}.${f}`, await Exporter.video(f, C, S, a, s, q, p => on((i + p) / list.length, `Rendering ${a}`), () => stop)]); lost = files.reduce((n, x) => n + (x[1].dropped || 0), 0); if (files.length === 1) await offer(...files[0]); else { const z = new Exporter.Zip(); for (const x of files) await z.add(...x); await offer(`${slug()}_all_ratios_${f}_seed${C.seed}.zip`, z.finish()); } }
    else if (f === 'png') { for (const [i, a] of list.entries()) { const R = Exporter.renderer(C, S, a, s); R.draw(Math.min(cur, S.total - 1)); on((i + 1) / list.length, 'Rendering PNG'); await Exporter.tick(); list.length === 1 ? await offer(`${base(a)}_frame${String(cur + 1).padStart(4, '0')}.png`, await Exporter.toBlob(R.canvas)) : (list.z ||= new Exporter.Zip(), await list.z.add(`${base(a)}_frame${String(cur + 1).padStart(4, '0')}.png`, await Exporter.toBlob(R.canvas))); } if (list.z) await offer(`${slug()}_frame${cur + 1}_all_ratios.zip`, list.z.finish()); }
    else { const fr = f === 'seq' ? Array.from({length: S.total}, (_, i) => i) : S.starts; let z = new Exporter.Zip(), part = 1, n = 0; const nm = p => `${slug()}_${f === 'seq' ? 'sequence' : 'stills'}_${list.length > 1 ? 'all_ratios' : E.ASPECTS[list[0]].name}_seed${C.seed}${p ? '_part' + p : ''}.zip`;
      for (const a of list) { const R = Exporter.renderer(C, S, a, s); for (const [i, k] of fr.entries()) { if (stop) throw new DOMException('Cancelled', 'AbortError'); R.draw(k); await z.add(`${E.ASPECTS[a].name}/${slug()}_${E.ASPECTS[a].name}_${String(f === 'seq' ? k + 1 : i + 1).padStart(4, '0')}.png`, await Exporter.toBlob(R.canvas)); n++; on(n / (fr.length * list.length), `Rendering ${a}, image ${i + 1} of ${fr.length}`); await Exporter.tick(); if (z.size > 3.4e9) { await offer(nm(part++), z.finish()); z = new Exporter.Zip(); } } }
      if (z.count) await offer(nm(part > 1 ? part : 0), z.finish()); }
    on(1, `Finished in ${Math.round((performance.now() - t0) / 1000)} s`); if (lost) $('xpt').textContent += ` This browser skipped ${lost} frame${lost > 1 ? 's' : ''} while encoding. Use MP4 for a frame-exact file.`;
  } catch (e) { $('xpt').textContent = e.name === 'AbortError' ? 'Export cancelled.' : `Export stopped: ${e.message || e}`; if (e.name !== 'AbortError') console.error(e); }
  busy = false; $('xcancel').hidden = true; $('xgo').disabled = false; draw();
}
let sayT; const say = t => { $('toast').textContent = t; clearTimeout(sayT); sayT = setTimeout(() => $('toast').textContent = '', 5000); };
const quick = async (n, d) => { try { await Exporter.save(n, d); } catch (e) { if (e.code !== 'declined') say(e.message || 'Could not save.'); } };

/* ---- wiring ---- */
for (const b of $('asp').children) b.onclick = () => set('aspect', b.dataset.a);
$('undo').onclick = () => jump(past, future); $('redo').onclick = () => jump(future, past);
$('play').innerHTML = PLAY; $('play').onclick = () => play(); view.onclick = () => play(); $('pf').onclick = () => go(frame - 1); $('nf').onclick = () => go(frame + 1); $('pcut').onclick = () => cut(-1); $('ncut').onclick = () => cut(1); $('seek').oninput = () => go(+$('seek').value);
$('lock').onclick = () => lock(); $('remove').onclick = () => removeCut(); $('full').onclick = () => full(); $('exitfs').onclick = () => full(false); document.addEventListener('fullscreenchange', () => { $('stage').classList.remove('full'); fit(); });
$('save').onclick = () => { commit(); quick(`${slug()}_project_seed${cfg.seed}.json`, JSON.stringify({app: APP, version: 1, project: cfg, pack: PACKS.pack}, null, 2)); }; $('open').onclick = () => $('file').click();
$('file').onchange = async () => { const f = $('file').files[0]; $('file').value = ''; if (!f) return; try { const j = JSON.parse(await f.text()); const pack = Library.cleanPack(j.app === APP ? j.pack : j); if (j.app !== APP && !pack) throw 0; commit(); PACKS.pack = pack; packDefaults(); cfg = clean(j.app === APP ? j.project : null); past = []; future = []; frame = 0; panel(); rebuild(); commit(); say(j.app === APP ? 'Project opened.' : `Text pack opened for “${pack.word}”.`); } catch (e) { say('That file is not a project or a text pack.'); } };
$('review').onclick = () => { play(false); review(); $('rv').showModal(); }; $('rvx').onclick = () => $('rv').close(); for (const b of $('rvt').children) b.onclick = () => { tab = b.dataset.t; $('rvb').scrollTop = 0; review(); };
$('rvcopy').onclick = async () => { try { await navigator.clipboard.writeText(allText()); $('rvcopy').textContent = 'Copied'; } catch (e) { $('rvcopy').textContent = 'Copy was blocked'; } setTimeout(() => $('rvcopy').textContent = 'Copy all text', 2000); };
$('export').onclick = () => { play(false); if (!busy) { xa.clear(); xa.add(cfg.aspect); } $('xfps').value = cfg.fps; xinfo(); $('ex').showModal(); }; $('exx').onclick = () => $('ex').close();
for (const b of $('xa').children) b.onclick = () => { if (b.id) { if (xa.size === 3) { xa.clear(); xa.add(cfg.aspect); } else for (const a of ['9:16', '4:5', '16:9']) xa.add(a); } else { xa.has(b.dataset.a) ? xa.delete(b.dataset.a) : xa.add(b.dataset.a); if (!xa.size) xa.add(b.dataset.a); } xinfo(); };
for (const i of ['xf', 'xs', 'xq']) $(i).onchange = xinfo; $('xfps').onchange = () => { set('fps', +$('xfps').value); panel(); xinfo(); }; $('xgo').onclick = runExport; $('xcancel').onclick = () => { stop = true; $('xpt').textContent = 'Stopping.'; };
$('solo').onclick = () => quick('headline-match-cut.html', window.MATCHCUT_SOURCE);
addEventListener('keydown', e => { if (document.querySelector('dialog[open]') || /^(TEXTAREA|SELECT)$/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && e.target.id !== 'seek')) return; const k = e.key; if ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? jump(future, past) : jump(past, future); } if (e.metaKey || e.ctrlKey || e.altKey) return;
  const m = {' ': () => play(), ArrowLeft: () => e.shiftKey ? cut(-1) : go(frame - 1), ArrowRight: () => e.shiftKey ? cut(1) : go(frame + 1), l: () => lock(), Delete: () => removeCut(), Backspace: () => removeCut(), f: () => full(), Escape: () => full(false)}[k]; if (m && !(k === ' ' && e.target.tagName === 'BUTTON')) { e.preventDefault(); m(); } });
const ro = new ResizeObserver(() => { if (seq) { fit(); timeline(); } }); ro.observe($('stage'));

E.loadFonts().then(() => { panel(); seq = E.build(cfg); $('undo').disabled = $('redo').disabled = true; rebuild(); $('boot').remove(); window.MATCHCUT = {get cfg() { return cfg; }, get seq() { return seq; }, get frame() { return frame; }, go, set(o) { cfg = clean({...cfg, ...(o.word && !o.caps ? {caps: Library.guessCaps(o.word)} : {}), ...o}); frame = 0; panel(); rebuild(); commit(); return cfg; }, text: allText, ready: true}; }).catch(e => { $('boot').firstChild.textContent = `The typefaces could not load, so nothing has been drawn. Reload to try again. (${e.message})`; console.error(e); });
}
