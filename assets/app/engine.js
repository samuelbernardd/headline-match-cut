/* =====================================================================
   RENDER ENGINE
   Every page is laid out in "design units" (1080 or 1920 wide), then
   printed onto simulated paper at any output scale. All randomness is
   seeded, so preview and export are the same picture.
   ===================================================================== */
const Engine = (() => {
const ASPECTS = {'9:16':{w:1080,h:1920,name:'9x16'}, '16:9':{w:1920,h:1080,name:'16x9'}, '4:5':{w:1080,h:1350,name:'4x5'}};

/* ---------- seeded randomness ---------- */
const hash = (...a) => { let h = 2166136261; for (const c of a.join('|')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return h >>> 0; };
const rng = seed => { let a = seed >>> 0; const f = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.r = (lo, hi) => lo + (hi - lo) * f(); f.i = n => Math.floor(f() * n); f.pick = l => l[Math.floor(f() * l.length)]; return f; };
const shuffle = (list, r) => { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = r.i(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mk = (w, h, read) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); c.g = c.getContext('2d', read ? {willReadFrequently: true} : undefined); return c; };

/* ---------- type ---------- */
/* group = the typography family it belongs to; sq = how far the word may be widened or narrowed */
const FONTS = {
  anton:{g:'condensed',n:'Anton'}, league:{g:'condensed',n:'Oswald'},
  playfair:{g:'news',n:'Playfair Display'}, oldstd:{g:'news',n:'Old Standard'}, dmserif:{g:'news',n:'DM Serif Display'},
  caslon:{g:'editorial',n:'Libre Caslon'}, instr:{g:'editorial',n:'Instrument Serif'}, bodoni:{g:'editorial',n:'Libre Bodoni'},
  archblk:{g:'grotesk',n:'Archivo Black'}, worksans:{g:'grotesk',n:'Work Sans Black'},
  elite:{g:'typewriter',n:'Special Elite',mono:1}, courierb:{g:'typewriter',n:'Courier Prime',mono:1},
  garamond:{g:'book',n:'EB Garamond'}, basker:{g:'book',n:'Libre Baskerville'},
  alfa:{g:'slab',n:'Alfa Slab One'}, zilla:{g:'slab',n:'Zilla Slab'},
  caveat:{g:'hand',n:'Caveat',script:1}, grace:{g:'hand',n:'Covered By Your Grace'}, nothing:{g:'hand',n:'Nothing You Could Do',script:1},
  fell:{g:'letterpress',n:'IM Fell English'}, fellsc:{g:'letterpress',n:'IM Fell Great Primer'}, bevan:{g:'letterpress',n:'Bevan'},
  intert:{g:'sans',n:'Inter Tight'}, schib:{g:'sans',n:'Schibsted Grotesk'}
};
const GROUPS = {condensed:'Condensed sans', news:'Newspaper serif', editorial:'Editorial serif', grotesk:'Heavy grotesk', typewriter:'Typewriter', book:'Book', slab:'Slab serif', hand:'Handwritten', letterpress:'Letterpress', sans:'Contemporary sans'};
const TEXTFONTS = ['oldstdr', 'crimson', 'courier', 'inter'];
const fontCss = (k, size) => `${k === 'inter' ? '450 ' : k === 'interb' ? '600 ' : ''}${size}px "mc-${k === 'interb' ? 'inter' : k}", serif`;
const setFont = (g, k, size) => { g.font = fontCss(k, size); g.textBaseline = 'alphabetic'; g.fontKerning = 'normal'; if ('textRendering' in g) g.textRendering = 'geometricPrecision'; };
const mctx = mk(8, 8).g, wCache = new Map();
const width = (k, size, str) => { const id = k + '\n' + str; let w = wCache.get(id); if (w === undefined) { setFont(mctx, k, 200); w = mctx.measureText(str).width / 200; if (wCache.size > 60000) wCache.clear(); wCache.set(id, w); } return w * size; };
const extent = (k, size, str) => { setFont(mctx, k, 200); const m = mctx.measureText(str); return {a: m.actualBoundingBoxAscent * size / 200, d: m.actualBoundingBoxDescent * size / 200}; };

async function loadFonts() {
  const keys = [...Object.keys(FONTS), ...TEXTFONTS];
  const got = await Promise.all(keys.map(k => document.fonts.load(`${k === 'inter' ? '450 ' : ''}40px "mc-${k}"`, 'Match cut')));
  await document.fonts.load('600 40px "mc-inter"', 'Match cut'); await document.fonts.ready;
  const missing = keys.filter((k, i) => !got[i].length);
  if (missing.length) throw new Error('Fonts did not load: ' + missing.join(', '));
  return keys.length;
}

/* The heart of the match cut. The word is rasterised once per typeface and its true
   inked edges are scanned, because font metrics alone include invisible side bearings.
   Those edges give the scale and origin that put the inked centre on the anchor. */
const opt = new Map();
function optical(k, word, track) {
  const id = k + word + track; if (opt.has(id)) return opt.get(id);
  const S = Math.min(400, 4800 / Math.max(1, word.length)), c = mk(S * (word.length * 1.25 + 2), S * 2.6, true), g = c.g, ox = S, oy = S * 1.5, f = FONTS[k];
  const pos = []; let x = 0;
  if (f.script && !track) pos.push([word, 0]);
  else for (let i = 0; i < word.length; i++) { pos.push([word[i], x]); if (i < word.length - 1) x += (width(k, 1, word.slice(i, i + 2)) - width(k, 1, word[i + 1])) + track; }
  setFont(g, k, S); for (const [ch, px] of pos) g.fillText(ch, ox + px * S, oy);
  const d = g.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height;
  let l = W, r = -1, t = H, b = -1;
  for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) if (d[(y * W + X) * 4 + 3] > 127) { if (X < l) l = X; if (X > r) r = X; if (y < t) t = y; if (y > b) b = y; }
  const o = {pos, l: (l - ox) / S, r: (r + 1 - ox) / S, t: (t - oy) / S, b: (b + 1 - oy) / S};
  opt.set(id, o); return o;
}
/* How tall the word is for its width, typeface by typeface. Short words are tall, so their
   width is held back enough to leave room for a page around them. */
const shapes = new Map();
function shape(word) {
  if (shapes.has(word)) return shapes.get(word); const by = {};
  for (const k in FONTS) { setFont(mctx, k, 200); const m = mctx.measureText(word); by[k] = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / Math.max(1, m.actualBoundingBoxRight + m.actualBoundingBoxLeft); }
  const all = Object.values(by).sort((a, b) => a - b), o = {by, mid: all[all.length >> 1]}; shapes.set(word, o); return o;
}
function widthFor(k, word, W, H, frac) { const room = H * (W > H ? .42 : .36), F = WORD.f, mid = Math.max(...[F.U, F.T, F.S].map(w => shape(w).mid)), s = shape(word), common = Math.min(frac, room / (W * mid)); return Math.min(common, room * 1.2 / (W * s.by[k] / clamp(s.by[k] / (s.mid * 1.2), .88, 1.12))); }
function fitHero(k, word, W, cx, cy, frac) {
  const upper = word === word.toUpperCase(), f = FONTS[k];
  const target = W * frac, mid = shape(word).mid, lo = mid * .84, hi = mid * 1.2, gaps = Math.max(1, word.length - 1);
  let track = 0, o = optical(k, word, 0), ratio = (o.b - o.t) / (o.r - o.l);
  /* tall condensed faces are gently letterspaced, wide ones tightened, so apparent height stays steady */
  if (!f.script && !f.mono) {
    if (ratio > hi) { track = clamp(((o.b - o.t) / hi - (o.r - o.l)) / gaps, 0, .06); }
    else if (ratio < lo) { track = clamp(((o.b - o.t) / lo - (o.r - o.l)) / gaps, -.025, 0); }
    track = Math.round(track * 200) / 200; if (track) { o = optical(k, word, track); ratio = (o.b - o.t) / (o.r - o.l); }
  }
  const sx = clamp(ratio > hi ? ratio / hi : ratio < lo ? ratio / lo : 1, .88, 1.12);
  const size = target / ((o.r - o.l) * sx), h = (o.b - o.t) * size;
  return {k, word, o, size, sx, x: cx - target / 2, y: cy - h / 2, w: target, h, ox: cx - (o.l + o.r) / 2 * size * sx, base: cy - (o.t + o.b) / 2 * size, cx, cy, upper};
}
function drawHero(g, h, color, dx = 0, dy = 0) {
  g.save(); g.translate(h.ox + dx, h.base + dy); g.scale(h.sx, 1); g.fillStyle = color; setFont(g, h.k, h.size);
  for (const [ch, px] of h.o.pos) g.fillText(ch, px * h.size, 0); g.restore();
}

/* ---------- paper and noise ---------- */
const N = 512, NM = N - 1; let TILES = null;
function tiles() {
  if (TILES) return TILES;
  const r = rng(90210);
  const blur = (src, rad) => { let a = src; for (const vert of [0, 1]) { const o = new Float32Array(N * N); for (let y = 0; y < N; y++) { let sum = 0; const at = i => vert ? a[(i & NM) * N + y] : a[y * N + (i & NM)]; for (let i = -rad; i <= rad; i++) sum += at(i); for (let x = 0; x < N; x++) { o[vert ? x * N + y : y * N + x] = sum; sum += at(x + rad + 1) - at(x - rad); } } a = o; } return a; };
  const norm = a => { let m = 0, s = 0; for (const v of a) m += v; m /= a.length; for (const v of a) s += (v - m) ** 2; s = Math.sqrt(s / a.length) || 1; const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = clamp((a[i] - m) / s / 2.5, -1, 1); return o; };
  const white = () => { const a = new Float32Array(N * N); for (let i = 0; i < a.length; i++) a[i] = r(); return a; };
  const fine = norm(white()), mid = norm(blur(blur(white(), 1), 1)), mid2 = norm(blur(blur(white(), 1), 1)), cloud = norm(blur(blur(blur(white(), 28), 28), 20));
  const c = mk(N, N, true), g = c.g; g.lineCap = 'round';
  for (let i = 0; i < 900; i++) { const x = r() * N, y = r() * N, a = r() * 6.28, L = r.r(8, 34), b = r.r(-1, 1); g.strokeStyle = `rgba(0,0,0,${r.r(.1, .5)})`; g.lineWidth = r.r(.5, 1.3);
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { if (x + ox < -40 || x + ox > N + 40 || y + oy < -40 || y + oy > N + 40) continue; g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + Math.cos(a + b) * L / 2, y + oy + Math.sin(a + b) * L / 2, x + ox + Math.cos(a) * L, y + oy + Math.sin(a) * L); g.stroke(); } }
  const fd = g.getImageData(0, 0, N, N).data, fib = new Float32Array(N * N); for (let i = 0; i < fib.length; i++) fib[i] = -fd[i * 4 + 3] / 255;
  const grain = []; for (let k = 0; k < 4; k++) { const q = mk(N, N), im = q.g.createImageData(N, N), w = norm(blur(white(), 1)), z = white(); for (let i = 0; i < N * N; i++) { const v = w[i] * .75 + (z[i] - .5) * .8; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v > 0 ? 255 : 0; im.data[i * 4 + 3] = Math.min(255, Math.abs(v) * 150); } q.g.putImageData(im, 0, 0); grain.push(q); }
  return TILES = {fine, mid, mid2, cloud, fib, grain};
}
/* tex: surface strength, fibre, foxing (age), rough: edge roughness of the ink, wear: missing ink */
const PAPERS = {
  white:{c:'#efede7',tex:.7,fib:.35,fox:.1,rough:.5,wear:.12}, coated:{c:'#f0eee9',tex:.35,fib:.1,fox:0,rough:.3,wear:.04},
  ivory:{c:'#ece5d5',tex:.8,fib:.5,fox:.3,rough:.7,wear:.2}, news:{c:'#dedacd',tex:1.15,fib:1,fox:.45,rough:1.05,wear:.42},
  aged:{c:'#dfd2b4',tex:1.2,fib:.9,fox:1,rough:1.2,wear:.5}, grey:{c:'#d6d4cd',tex:1,fib:.9,fox:.3,rough:1,wear:.4},
  recycled:{c:'#d3cab8',tex:1.5,fib:2.2,fox:.5,rough:1.1,wear:.4}, press:{c:'#e8dec8',tex:1.1,fib:.9,fox:.55,rough:1.5,wear:.7}, copy:{c:'#e9e8e4',tex:.5,fib:.1,fox:0,rough:1.2,wear:.3}
};
const PALETTES = {
  archive:{n:'Archive', ink:'#1c1a18'}, ivory:{n:'Ivory', ink:'#1d1b19', all:'#ebe3d1', mix:.7}, cream:{n:'Aged cream', ink:'#231d17', all:'#dfd0ae', mix:.75},
  grey:{n:'Muted grey', ink:'#1a1b1c', all:'#d8d7d3', mix:.85}, bw:{n:'Black and white', ink:'#0c0c0c', all:'#eeeeee', mix:.6, bw:1}
};

/* ---------- the twenty-two publications ---------- */
const TPL = {
  vintagenews:{n:'Vintage black and white newspaper', f:['oldstd','playfair','anton','fellsc'], p:'news', L:'news', cs:'UT', bodyf:'oldstdr'},
  broadsheet:{n:'Modern broadsheet', f:['dmserif','caslon','playfair','schib'], p:'white', L:'news', cs:'TSU', bodyf:'oldstdr'},
  clipping:{n:'Aged newspaper clipping', f:['playfair','oldstd','league','dmserif'], p:'aged', L:'news', cs:'UTS', torn:1, bodyf:'oldstdr'},
  magazine:{n:'Premium editorial magazine', f:['instr','bodoni','caslon'], p:'coated', L:'mag', cs:'TSU', bodyf:'crimson'},
  literary:{n:'Literary journal', f:['garamond','basker','bodoni'], p:'ivory', L:'mag', cs:'TS', bodyf:'crimson'},
  eventposter:{n:'Vintage event poster', f:['alfa','bevan','anton'], p:'press', L:'poster', cs:'U'},
  newsletter:{n:'Contemporary newsletter', f:['intert','archblk','schib','worksans'], p:'white', L:'swiss', cs:'UTS', bodyf:'inter'},
  transcript:{n:'Printed transcript', f:['courierb','elite'], p:'white', L:'transcript', cs:'UT', bodyf:'courier'},
  studyjournal:{n:'Study journal', f:['basker','garamond','zilla'], p:'ivory', L:'study', cs:'TS', src:'p', bodyf:'crimson'},
  essays:{n:'Essay collection', f:['garamond','instr','caslon'], p:'ivory', L:'study', cs:'S', src:'p', bodyf:'crimson'},
  photocopy:{n:'Photocopied document', f:['league','archblk','courierb','zilla'], p:'copy', L:'news', cs:'UT', copy:.6, bodyf:'oldstdr'},
  letter:{n:'Typewritten letter', f:['elite','courierb'], p:'ivory', L:'macro', cs:'S', src:'p', fold:.6},
  stories:{n:'Printed story collection', f:['zilla','basker','playfair'], p:'ivory', L:'mag', cs:'ST', src:'p', bodyf:'crimson'},
  journal:{n:'Handwritten journal', f:['caveat','grace','nothing'], p:'ivory', L:'journal', cs:'S', src:'p'},
  archive:{n:'Archival pamphlet', f:['fell','fellsc','bevan','oldstd'], p:'aged', L:'news', cs:'UT', bodyf:'oldstdr', fold:.5},
  minimal:{n:'Minimalist typography poster', f:['intert','anton','instr','worksans'], p:'white', L:'minimal', cs:'UT'},
  folded:{n:'Folded paper document', f:['zilla','dmserif','league','courierb'], p:'grey', L:'transcript', cs:'UT', fold:1, bodyf:'courier'},
  bookpage:{n:'Printed book page', f:['garamond','basker','oldstd','fell'], p:'ivory', L:'macro', cs:'S', src:'p'},
  recycled:{n:'Rough recycled paper', f:['alfa','worksans','grace','bevan'], p:'recycled', L:'poster', cs:'UT'},
  hicopy:{n:'High contrast photocopy', f:['archblk','anton','worksans','elite'], p:'copy', L:'macro', cs:'US', copy:1, src:'p'},
  letterpress:{n:'Vintage letterpress broadside', f:['fellsc','bevan','fell','alfa'], p:'press', L:'poster', cs:'U'},
  swiss:{n:'Modern Swiss layout', f:['archblk','intert','worksans','schib'], p:'coated', L:'swiss', cs:'TSU', bodyf:'inter'},
  title:{n:'Final title card', f:['anton'], p:'ivory', L:'title', cs:'U', hidden:1}
};

/* ---------- text helpers ---------- */
/* the word in play, and the text library that goes with it */
let WORD = {id: ''};
function use(cfg) { const id = cfg.word + '|' + cfg.caps; if (WORD.id === id && WORD.pack === PACKS.pack) return; const f = Library.forms(cfg.word, cfg.caps); WORD = {id, pack: PACKS.pack, f, re: Library.matcher(cfg.word)}; CONTENT = Library.select(cfg.word, f); }
const split = t => { const m = WORD.re.exec(t); return m ? {pre: m[1].trim(), punct: m[3], post: m[4].trim()} : null; };
const sentenceCase = t => { const keep = new Set(CONTENT.proper.flatMap(p => p.split(' '))); return t.split(' ').map((w, i) => i === 0 || /^I\b/.test(w) || /\d|\p{Lu}\p{Lu}/u.test(w) || keep.has(w.replace(/[^\p{L}\p{N}]+$/u, '').replace(/[’']s$/, '')) || /[.?!]$/.test(t.split(' ')[i - 1]) ? w : w.toLowerCase()).join(' '); };

function wrap(words, k, size, maxW) { const L = []; let cur = ''; for (const w of words) { const n = cur ? cur + ' ' + w : w; if (cur && width(k, size, n) > maxW) { L.push(cur); cur = w; } else cur = n; } if (cur) L.push(cur); return L; }
/* even out line lengths so headlines never leave a stranded word */
function balance(words, k, size, maxW) { const n = wrap(words, k, size, maxW).length; if (n < 2) return wrap(words, k, size, maxW); let lo = maxW * .3, hi = maxW; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; wrap(words, k, size, m).length <= n && words.every(w => width(k, size, w) <= m) ? hi = m : lo = m; } return wrap(words, k, size, hi); }

/* ---------- halftone pictures, drawn from scratch ---------- */
function scene(kind, w, h, r) {
  const c = mk(w, h, true), g = c.g, H = h, W = w;
  const grad = (a, b, y0 = 0, y1 = H) => { const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, a); q.addColorStop(1, b); return q; };
  const ear = (x, y, L, a, col, back) => { g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = g.fillStyle = col; g.lineCap = 'round'; g.lineWidth = L * .022; g.beginPath(); g.moveTo(-a * L * .5, L * 2.4); g.quadraticCurveTo(L * .05, L * 1.3, 0, 0); g.stroke();
    const grain = (gx, gy, rot, q) => { g.save(); g.translate(gx, gy); g.rotate(rot); g.lineWidth = L * .007; g.beginPath(); g.moveTo(0, -q * .8); g.lineTo(0, -q * 3.4); g.stroke(); g.beginPath(); g.moveTo(0, q); g.bezierCurveTo(q * .62, q * .3, q * .42, -q * .7, 0, -q * 1.15); g.bezierCurveTo(-q * .42, -q * .7, -q * .62, q * .3, 0, q); g.fill(); g.strokeStyle = back; g.lineWidth = L * .011; g.stroke(); g.restore(); };
    for (let i = 8; i >= 0; i--) { const q = L * (.088 - Math.abs(i - 5) * .005); for (const d of [-1, 1]) grain(d * L * .062, i * L * .098, d * .42, q); } grain(0, -L * .06, 0, L * .085); g.restore(); };
  if (kind === 'field') { const hz = H * .46, sx = W * r.r(.35, .65); g.fillStyle = grad('#9a9a9a', '#f4f4f4', 0, hz); g.fillRect(0, 0, W, hz); const q = g.createRadialGradient(sx, hz, 0, sx, hz, W * .5); q.addColorStop(0, '#fff'); q.addColorStop(.18, '#fff'); q.addColorStop(.2, 'rgba(255,255,255,.5)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, W, hz); g.fillStyle = '#5a5a5a'; g.beginPath(); g.moveTo(0, hz); for (let i = 0; i <= 20; i++) g.lineTo(W * i / 20, hz - H * .05 * (1 + Math.sin(i * .9 + r() * .6))); g.lineTo(W, hz); g.fill(); g.fillStyle = grad('#c9c9c9', '#4a4a4a', hz, H); g.fillRect(0, hz, W, H - hz); for (let i = -26; i <= 26; i++) { g.strokeStyle = i & 1 ? 'rgba(30,30,30,.75)' : 'rgba(240,240,240,.55)'; g.lineWidth = W * .006; g.beginPath(); g.moveTo(sx + i * W * .008, hz); g.lineTo(sx + i * W * .11, H); g.stroke(); } }
  else if (kind === 'wheat') { g.fillStyle = grad('#fafafa', '#8c8c8c'); g.fillRect(0, 0, W, H); for (let layer = 0; layer < 3; layer++) { const n = Math.ceil([9, 5, 2.6][layer] * Math.max(.8, W / H)), L = H * [.34, .52, .78][layer]; for (let i = 0; i < n; i++) ear(W * (i + .5 + r.r(-.3, .3)) / n, H * [.4, .32, .2][layer] + r.r(-.07, .1) * H, L, r.r(-.2, .3), ['#b4b4b4', '#707070', '#1a1a1a'][layer], ['#d8d8d8', '#b0b0b0', '#a8a8a8'][layer]); } }
  else if (kind === 'crowd') { g.fillStyle = '#6f6f6f'; g.fillRect(0, 0, W, H); const q = g.createRadialGradient(W / 2, H * .25, 0, W / 2, H * .3, Math.max(W, H) * .6); q.addColorStop(0, '#fff'); q.addColorStop(.35, '#e2e2e2'); q.addColorStop(1, 'rgba(110,110,110,0)'); g.fillStyle = q; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(255,255,255,.28)'; for (let i = 0; i < 6; i++) { const a = W * (.1 + i * .16); g.beginPath(); g.moveTo(W / 2, -H * .1); g.lineTo(a - W * .03, H); g.lineTo(a + W * .05, H); g.fill(); } for (let row = 0; row < 3; row++) { const u = H * [.075, .1, .14][row], y = H * [.66, .78, .95][row]; g.fillStyle = g.strokeStyle = ['#626262', '#3a3a3a', '#101010'][row]; g.lineCap = 'round'; for (let x = -u; x < W + u; x += u * r.r(1.9, 2.6)) { const Y = y + r.r(-.4, .4) * u; g.beginPath(); g.ellipse(x, Y, u * .52, u * .66, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(x, Y + u * 1.9, u * 1.1, u * 1.3, 0, 0, 7); g.fill(); g.fillRect(x - u * 1.1, Y + u * 1.8, u * 2.2, H); } } }
  else if (kind === 'mountains') { g.fillStyle = grad('#b4b4b4', '#fbfbfb', 0, H * .7); g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.beginPath(); g.arc(W * r.r(.25, .75), H * .24, Math.min(W, H) * .09, 0, 7); g.fill(); for (let L = 0; L < 4; L++) { const y0 = H * (.42 + L * .15), amp = H * (.2 - L * .025), a = r() * 6, b = r() * 6; g.fillStyle = ['#c2c2c2', '#8f8f8f', '#545454', '#1c1c1c'][L]; g.beginPath(); g.moveTo(0, H); let j = 0; for (let x = 0; x <= W; x += 2) { j = j * .8 + r.r(-1, 1) * H * .005; const t = x / W; g.lineTo(x, y0 - amp * (.55 * Math.abs(Math.sin(t * 5.2 + a)) + .45 * Math.abs(Math.sin(t * 11.7 + b))) + j); } g.lineTo(W, H); g.fill(); } }
  else if (kind === 'city') { g.fillStyle = grad('#a4a4a4', '#fafafa', 0, H * .8); g.fillRect(0, 0, W, H); for (let L = 0; L < 3; L++) { let x = -W * .03; while (x < W) { const bw = Math.max(5, H * r.r(.07, .17)), bh = H * r.r(.22, .5) * (1.15 - L * .2), y = H * (.86 + L * .06) - bh; g.fillStyle = ['#bdbdbd', '#7d7d7d', '#1f1f1f'][L]; g.fillRect(x, y, bw, H); if (r() < .3) g.fillRect(x + bw * .45, y - H * .07, Math.max(1, bw * .08), H * .07); if (L) { g.fillStyle = L === 2 ? '#e6e6e6' : '#b8b8b8'; const u = Math.max(3, bw / 5); for (let yy = y + u; yy < H; yy += u * 1.6) for (let xx = x + u * .8; xx < x + bw - u; xx += u * 1.3) if (r() < .42) g.fillRect(xx, yy, u * .6, u * .8); } x += bw + r.r(-1, 3); } } }
  else if (kind === 'sea') { const hz = H * .44, sx = W * r.r(.35, .65), R = Math.min(W, H) * .13; g.fillStyle = grad('#8f8f8f', '#f2f2f2', 0, hz); g.fillRect(0, 0, W, hz); g.fillStyle = '#fff'; g.beginPath(); g.arc(sx, hz - R * .9, R, 0, 7); g.fill(); g.fillStyle = grad('#9b9b9b', '#2e2e2e', hz, H); g.fillRect(0, hz, W, H - hz); for (let i = 0; i < 220; i++) { const t = r() ** 1.6, y = hz + 1 + t * (H - hz), near = Math.exp(-(((i % 11) - 5) ** 2) / 9), x = sx + r.r(-1, 1) * W * (.04 + t * .5), w = W * r.r(.01, .035) * (.4 + t * 2); g.fillStyle = Math.abs(x - sx) < W * (.05 + t * .1) ? `rgba(255,255,255,${.55 + near * .3})` : r() < .5 ? 'rgba(255,255,255,.2)' : 'rgba(0,0,0,.28)'; g.fillRect(x - w / 2, y, w, Math.max(1, H * .006 * (.5 + t * 2))); } }
  else { g.fillStyle = grad('#d9d9d9', '#f6f6f6'); g.fillRect(0, 0, W, H); g.fillStyle = grad('#6b6b6b', '#262626', H * .72, H); g.beginPath(); g.moveTo(0, H * .76); g.quadraticCurveTo(W / 2, H * .68, W, H * .76); g.lineTo(W, H); g.lineTo(0, H); g.fill(); const n = clamp(Math.round(W / H * 3), 3, 6); for (let i = 0; i < n; i++) { const x = W * (i + .5) / n, L = H * lerp(.18, .5, i / (n - 1)), y = H * .74; g.strokeStyle = g.fillStyle = '#2b2b2b'; g.lineWidth = H * .014; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + L * .07, y - L * .5, x, y - L); g.stroke(); const pairs = 1 + Math.min(i, 3); for (let j = 0; j < pairs; j++) for (const s of [-1, 1]) { const yy = y - L * (1 - j / pairs * .75), q = L * .34; g.save(); g.translate(x, yy); g.rotate(s * (.75 + j * .16)); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-q * .3, -q * .6, 0, -q * 1.15); g.quadraticCurveTo(q * .3, -q * .6, 0, 0); g.fill(); g.restore(); } } }
  return c;
}

/* =====================================================================
   PAGE LAYOUT
   ===================================================================== */
function makePage(card, asp, cfg, ink, pap) {
  use(cfg); const {w: W, h: H} = ASPECTS[asp], T = TPL[card.tpl], pal = PALETTES[cfg.palette] || PALETTES.archive;
  const used = {head: '', small: new Set(), body: []};
  const say = t => cfg.edits[t] ?? t, R = tag => rng(hash(card.seed, tag));
  const cx = W * (.5 + cfg.heroX / 100), cy = H * (.5 + cfg.heroY / 100);
  let text = say(card.text); const cs = cfg.upper ? 'U' : card.cs; let sp = split(text);
  if (!sp) { text = card.text; sp = split(text) || {pre: '', punct: '', post: ''}; }
  if (card.src === 'h' && cs === 'S') sp = split(sentenceCase(text)) || sp;
  if (cs === 'U') { sp.pre = sp.pre.toUpperCase(); sp.post = sp.post.toUpperCase(); }
  const F = WORD.f, word = cs === 'U' ? F.U : cs === 'T' ? F.T : !sp.pre || /[.?!][”’"]?$/.test(sp.pre) ? F.I : F.S;
  used.head = [sp.pre, word + sp.punct, sp.post].filter(Boolean).join(' ');
  /* a drifting position must never push the word out of frame */
  const maxFrac = Math.min(1 - Math.abs(cfg.heroX) / 50 - .03, .94), frac = widthFor(card.font, word, W, H, Math.min(cfg.heroSize / 100, maxFrac));
  const hero = fitHero(card.font, word, W, clamp(cx, W * frac / 2 + W * .015, W - W * frac / 2 - W * .015), cy, frac);
  const wide = W > H, bodyS = wide ? 23 : asp === '9:16' ? 25 : 23, M = W * (wide ? .05 : .065);
  const inkC = pal.ink, soft = '#3a3633', red = cfg.accent, r = R('layout');
  const box = {l: M, r: W - M, t: M * .9, b: H - M * .9};
  let bi = 0; const para = () => { const t = say(CONTENT.body[card.body[bi++ % card.body.length]]); if (!used.body.includes(t)) used.body.push(t); return t; };
  const small = t => { t = say(t); used.small.add(t); return t; };
  const g = ink;
  const txt = (str, x, y, k, size, o = {}) => { g.save(); setFont(g, k, size); g.fillStyle = o.c || inkC; g.globalAlpha = o.a ?? 1; let tw = width(k, size, str) + (o.tr || 0) * size * (str.length - 1); let X = o.al === 'c' ? x - tw / 2 : o.al === 'r' ? x - tw : x; if (o.max && tw > o.max) { const q = o.max / tw; g.translate(o.al === 'c' ? x - o.max / 2 : o.al === 'r' ? x - o.max : x, y); g.scale(q, q); X = 0; y = 0; } if (o.tr) for (const ch of str) { g.fillText(ch, X, y); X += width(k, size, ch) + o.tr * size; } else g.fillText(str, X, y); g.restore(); return tw; };
  const rule = (x0, x1, y, w = 2, c = inkC) => { g.fillStyle = c; g.fillRect(x0, y - w / 2, x1 - x0, w); };
  const vrule = (x, y0, y1, w = 1.2) => { g.fillStyle = inkC; g.globalAlpha = .7; g.fillRect(x - w / 2, y0, w, y1 - y0); g.globalAlpha = 1; };

  /* columns of justified text; "up" ends exactly on a paragraph, "down" bleeds out of frame like a photographed page */
  function columns(o) {
    const {x, w, top, bot, k = T.bodyf || 'crimson', size = bodyS, cols, gap = size * 1.3, up, skip = {}, rules = true, justify = true, drop} = o, lead = size * (o.lead || 1.24), cw = (w - gap * (cols - 1)) / cols;
    if (bot - top < lead * 2) return;
    const per = Array.from({length: cols}, (_, c) => Math.max(0, Math.floor((bot - top - (skip[c] || 0)) / lead))), need = per.reduce((a, b) => a + b, 0), lines = [];
    let first = true, guard = 0; while (lines.length < need && guard++ < 90) { const ws = para().split(' '); let cur = [], cwid = first ? 0 : size * 1.2, ind = cwid; const sw = width(k, size, ' ');
      if (first && drop) { ind = cwid = 0; }
      for (const word of ws) { const ww = width(k, size, word), dropW = drop && lines.length < 3 && !up ? size * 2.9 : 0; if (cur.length && cwid + sw + ww > cw - dropW) { lines.push({ws: cur, ind, x: dropW}); cur = [word]; cwid = ww; ind = 0; } else { cwid += (cur.length ? sw : 0) + ww; cur.push(word); } }
      lines.push({ws: cur, ind, last: 1, x: 0}); first = false; }
    let Ls = up ? lines.slice(lines.length - need) : lines, n = 0;
    if (drop && !up && Ls[0]) { const ch = Ls[0].ws[0][0]; Ls[0] = {...Ls[0], ws: [Ls[0].ws[0].slice(1), ...Ls[0].ws.slice(1)].filter(Boolean)}; txt(ch, x, top + (skip[0] || 0) + lead * 2.78, card.font === 'nothing' ? 'garamond' : card.font, size * 3.9, {max: size * 2.7}); }
    setFont(g, k, size); g.fillStyle = inkC; g.globalAlpha = .94;
    for (let c = 0; c < cols; c++) { const X = x + c * (cw + gap); let y = top + (skip[c] || 0) + size * .85;
      for (let i = 0; i < per[c] && n < Ls.length; i++, n++, y += lead) { const L = Ls[n], sw = width(k, size, ' '), tw = L.ws.reduce((a, b) => a + width(k, size, b), 0), room = cw - L.ind - L.x - tw, gaps = L.ws.length - 1; let s = L.last || !justify || !gaps ? sw : room / gaps; if (s > sw * 4) s = sw; let px = X + L.ind + L.x; for (const q of L.ws) { g.fillText(q, px, y); px += width(k, size, q) + s; } }
      if (rules && c) { vrule(X - gap / 2, top + Math.min(skip[c] || 0, skip[c - 1] || 0), bot); setFont(g, k, size); g.fillStyle = inkC; g.globalAlpha = .94; } }
    g.globalAlpha = 1;
  }
  function picture(x, y, w, h, kind = card.scene, cap) {
    if (w < 60 || h < 60) return; const q = 5, sc = scene(kind, w / q, h / q, R('scene')), d = sc.g.getImageData(0, 0, sc.width, sc.height).data, pitch = T.copy ? 9 : 6.4, a = .7854, ca = Math.cos(a), sa = Math.sin(a), ext = Math.hypot(w, h) / 2 + pitch;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = inkC; g.beginPath();
    for (let v = -ext; v < ext; v += pitch) for (let u = -ext; u < ext; u += pitch) { const px = w / 2 + u * ca - v * sa, py = h / 2 + u * sa + v * ca; if (px < -pitch || py < -pitch || px > w + pitch || py > h + pitch) continue; const i = (clamp(py / q | 0, 0, sc.height - 1) * sc.width + clamp(px / q | 0, 0, sc.width - 1)) * 4, dark = 1 - d[i] / 255, rad = pitch * .74 * Math.sqrt(dark * .92 + .03); g.moveTo(x + px + rad, y + py); g.arc(x + px, y + py, rad, 0, 6.2832); }
    g.fill(); g.restore(); g.strokeStyle = inkC; g.lineWidth = 1.4; g.strokeRect(x, y, w, h);
    if (cap) { const s = bodyS * .78, L = wrap(small(cap).split(' '), 'inter', s, w); L.slice(0, 3).forEach((t, i) => txt(t, x, y + h + s * (1.35 + i * 1.25), 'inter', s, {c: soft})); return h + s * (1.1 + Math.min(3, L.length) * 1.25) + 10; }
    return h + 14;
  }

  /* The headline grows outward from the locked word: lines before it stack upward, lines after it stack downward. */
  function headline(o = {}) {
    const ref = clamp(hero.size, W * .1, W * .26), k = card.font, U = hero.upper, capR = -(optical(k, 'H', 0).t), k0 = o.k || 1, maxW = o.maxW || (box.r - box.l), al = o.al || 'c', budA = o.above ?? (hero.y - box.t), budB = o.below ?? (box.b - hero.y - hero.h);
    const ulGap = !T.hidden && card.mark === 'ul' && card.markRoll < cfg.highlight / 100 ? W * .022 : 0; const gapOf = s => ulGap + Math.max(wide ? 16 : 20, (U ? .22 * capR : .2) * s * (o.gap || 1)), pitch = s => U ? s * capR * 1.2 : s * 1.03;
    const xOf = al === 'c' ? hero.cx : al === 'l' ? hero.x : hero.x + hero.w;
    const place = (str, bud, dir) => {
      if (!str) return dir < 0 ? hero.y : hero.y + hero.h; const ws = str.split(' '); let L, s;
      if (o.justify) { /* poster setting: each line is scaled to the width of the word */
        let best = null; const tot = str.length; for (let n = 1; n <= Math.min(4, ws.length); n++) { const target = tot / n, G = []; let cur = []; for (const w of ws) { if (cur.length && (cur.join(' ').length + w.length / 2) > target && G.length < n - 1) { G.push(cur.join(' ')); cur = [w]; } else cur.push(w); } G.push(cur.join(' ')); const sz = G.map(t => Math.min(hero.w / width(k, 1, t), ref * k0, hero.size * 1.1)), hh = sz.reduce((a, z) => a + pitch(z) + 6, 0); if (hh <= bud || !best) { if (!best || hh > best.hh || best.hh > bud) best = {G, sz, hh}; } }
        const q = best.hh > bud ? bud / best.hh : 1; let edge = dir < 0 ? hero.y : hero.y + hero.h; const order = dir < 0 ? best.G.map((t, i) => i).reverse() : best.G.map((t, i) => i);
        for (const i of order) { const z = best.sz[i] * q, e = extent(k, z, best.G[i]), gp = Math.max(12, gapOf(z) * .75); if (dir < 0) { txt(best.G[i], hero.cx, edge - gp - e.d, k, z, {al: 'c'}); edge -= gp + e.d + e.a; } else { txt(best.G[i], hero.cx, edge + gp + e.a, k, z, {al: 'c'}); edge += gp + e.a + e.d; } }
        return edge; }
      for (const q of [1, .82, .66, .54, .44, .36, .29, .24, .2, .16, .13, .1]) { if (q > k0) continue; s = Math.min(ref * q, hero.size); L = balance(ws, k, s, maxW); if (ws.every(w => width(k, s, w) <= maxW) && (L.length - 1) * pitch(s) + (U ? capR : 1) * s + gapOf(s) <= bud) break; }
      if (dir < 0) { const e = extent(k, s, L[L.length - 1]); let y = hero.y - gapOf(s) - e.d; for (let i = L.length - 1; i >= 0; i--, y -= pitch(s)) txt(L[i], xOf, y, k, s, {al}); return y + pitch(s) - extent(k, s, L[0]).a; }
      const e = extent(k, s, L[0]); const lw = width(k, s, L[0]), past = (al === 'c' ? hero.cx + lw / 2 : xOf + lw) > hero.x + hero.w, tail = past && /[,;]/.test(sp.punct) ? hero.base + extent(k, hero.size, ',').d + 10 - hero.y - hero.h : 0; let y = hero.y + hero.h + Math.max(gapOf(s), tail) + e.a; for (const t of L) { txt(t, xOf, y, k, s, {al}); y += pitch(s); } return y - pitch(s) + extent(k, s, L[L.length - 1]).d;
    };
    const top = place(sp.pre, budA, -1), bottom = place(sp.post, budB, 1);
    if (sp.punct && !o.justify) txt(sp.punct, hero.x + hero.w + hero.size * .04, hero.base, k, hero.size);
    return {top, bottom};
  }
  const deck = (y, o = {}) => { const s = o.s || (wide ? 34 : 38), k = o.k || T.bodyf || 'crimson', L = balance(small(card.deck).split(' '), k, s, o.w || Math.min(box.r - box.l, W * .8)); L.forEach((t, i) => txt(t, o.al === 'l' ? o.x ?? box.l : hero.cx, y + s * (.9 + i * 1.18), k, s, {al: o.al === 'l' ? 'l' : 'c', c: soft})); return y + s * (L.length * 1.18 + .25); };
  const kicker = (y, o = {}) => { const s = o.s || 24, t = small(o.t || card.kicker); txt(t, o.al === 'l' ? o.x ?? box.l : o.al === 'r' ? box.r : hero.cx, y, o.k || 'interb', s, {al: o.al || 'c', c: o.c || inkC}); };
  const folio = (y, t2) => { const s = 19; txt(small(card.folio), box.l, y, 'inter', s, {c: soft}); if (W - 2 * M > 700) txt(small(t2 || card.mast), box.r, y, 'interb', s, {al: 'r', c: soft}); };
  function masthead(y) { const k = R('mast').pick(['oldstd', 'playfair', 'fell', 'caslon']), t = small(card.mast), s = Math.min(wide ? 92 : 118, (box.r - box.l) * .86 / width(k, 1, t)); rule(box.l, box.r, y, 5); const base = y + s * .98; txt(t, W / 2, base, k, s, {al: 'c'}); const y2 = base + s * .34; rule(box.l, box.r, y2, 1.5); txt(small(card.folio), box.l, y2 + 27, 'oldstdr', 21); txt(small(card.kicker), box.r, y2 + 27, 'oldstdr', 21, {al: 'r'}); rule(box.l, box.r, y2 + 40, 3); return y2 + 58; }

  /* ---- sheets, torn edges, desk ---- */
  const base = hex((PAPERS[T.p]).c), mixTo = pal.all ? hex(pal.all) : base, col = base.map((v, i) => Math.round(lerp(v, mixTo[i], pal.mix || 0))), rgb = (c, m = 1) => `rgb(${c.map(v => clamp(Math.round(v * m), 0, 255)).join()})`;
  pap.fillStyle = rgb(col); pap.fillRect(0, 0, W, H);
  const jag = (x0, y0, x1, y1, amp, rr) => { const L = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(L / 9), nx = (y1 - y0) / L, ny = -(x1 - x0) / L, P = []; let v = 0, w = 0; for (let i = 0; i < n; i++) { v = v * .86 + rr.r(-1, 1) * amp * .5; w = Math.sin(i * .09 + rr.a) * amp * .8; const o = v + w + rr.r(-1, 1) * amp * .16; P.push([lerp(x0, x1, i / n) + nx * o, lerp(y0, y1, i / n) + ny * o]); } return P; };
  const poly = (c, P) => { c.beginPath(); P.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); };
  let clipPoly = null;
  function sheet(P, tone, rim) { pap.save(); pap.shadowColor = 'rgba(20,16,10,.5)'; pap.shadowBlur = 34 * (pap.K || 1); pap.shadowOffsetY = 12 * (pap.K || 1); pap.shadowOffsetX = 5 * (pap.K || 1); pap.fillStyle = rim ? rgb(col, 1.07) : rgb(col, tone); poly(pap, P); pap.fill(); pap.restore();
    if (rim) { pap.save(); pap.fillStyle = rgb(col, tone); const mx = P.reduce((a, p) => a + p[0], 0) / P.length, my = P.reduce((a, p) => a + p[1], 0) / P.length, rr = R('rim'); let e = 6; poly(pap, P.map(p => { e = clamp(e + rr.r(-2, 2), 2, 13); const L = Math.hypot(p[0] - mx, p[1] - my); return [p[0] - (p[0] - mx) / L * e, p[1] - (p[1] - my) / L * e]; })); pap.fill(); pap.restore(); }
    ink.save(); ink.globalCompositeOperation = 'destination-out'; poly(ink, P); ink.fill(); ink.restore(); }
  function under(tone, rot) { /* another article lying beneath */
    pap.fillStyle = rgb(col, tone); pap.fillRect(0, 0, W, H); ink.save(); ink.globalAlpha = .7; ink.translate(W / 2, H / 2); ink.rotate(rot); ink.translate(-W / 2, -H / 2); columns({x: -W * .08, w: W * 1.16, top: -H * .06, bot: H * 1.06, cols: wide ? 6 : 4, k: 'oldstdr', size: bodyS}); ink.restore(); }
  if (T.torn) { const rr = R('torn'); rr.a = rr() * 6; under(.86, rr.r(.02, .06) * (rr() < .5 ? -1 : 1)); const x0 = W * .035, x1 = W * .965, y0 = wide ? H * .06 : asp === '9:16' ? H * .17 : H * .1, y1 = H - y0 * rr.r(.8, 1.1), k = () => rr.r(-10, 10), c = [[x0 + k(), y0 + k()], [x1 + k(), y0 + k()], [x1 + k(), y1 + k()], [x0 + k(), y1 + k()]];
    clipPoly = [0, 1, 2, 3].flatMap(i => jag(...c[i], ...c[(i + 1) % 4], 7, rr)); sheet(clipPoly, 1, true); box.l = x0 + 44; box.r = x1 - 44; box.t = y0 + 40; box.b = y1 - 10; ink.save(); poly(ink, clipPoly); ink.clip(); }
  else if (card.edge && !T.hidden) { const rr = R('edge'), topE = card.edge === 'top', a = rr.r(-.006, .006), yE = topE ? H * .045 : H * .955; pap.fillStyle = rgb(col, .8); pap.fillRect(0, 0, W, H); const s = (W / 2) * a, P = topE ? [[-60, yE - s], [W + 60, yE + s], [W + 60, H + 60], [-60, H + 60]] : [[-60, -60], [W + 60, -60], [W + 60, yE + s], [-60, yE - s]]; sheet(P, 1, false); if (topE) box.t = yE + M * .6; else box.b = yE - M * .5; clipPoly = P; ink.save(); poly(ink, P); ink.clip(); }

  const isClipped = !!clipPoly, roomTop = () => hero.y - box.t, bleedB = isClipped ? box.b : H + 30, bleedT = isClipped ? box.t : -10;

  /* ---- layouts ---- */
  const LAY = {
    news() {
      const macro = card.v < .3 && !T.torn, bl = macro ? W * .09 : 0, k = wide ? (roomTop() > 300 ? .5 : .44) : card.v > .6 ? 1 : .66;
      const hd = headline({k, above: roomTop() * (wide ? .72 : .55), below: (box.b - hero.y - hero.h) * (wide ? .55 : .42), maxW: box.r - box.l, al: card.v > .75 && !wide ? 'l' : 'c'});
      let y = hd.top - 34; const x = box.l - bl, w = box.r - box.l + bl * 2;
      if (y - box.t > 70) { kicker(y - 4, {k: 'oldstd', s: 30}); y -= 46; rule(x, x + w, y, 4); rule(x, x + w, y - 8, 1.4); y -= 26;
        let t = bleedT; if (!macro && y - box.t > 300) t = masthead(box.t + 4); if (y - t > 80) columns({x, w, top: t, bot: y, cols: wide ? 6 : 4, up: true}); }
      y = hd.bottom + 34; const free = box.b - y; if (free > 150) { y = deck(y, {s: wide ? 32 : 38}) + 14; } rule(x, x + w, y, 1.6); y += 22;
      const cols = wide ? 6 : 4, gap = bodyS * 1.3, cw = (w - gap * (cols - 1)) / cols, skip = {}; if (bleedB - y > (wide ? 200 : 330) && card.pic) { const span = 2, at = card.v > .5 ? cols - 2 : wide ? 2 : 0, ph = Math.min((bleedB - y) * .56, cw * 2 * .72), hh = picture(x + at * (cw + gap), y, cw * span + gap, ph, card.scene, card.cap); for (let i = 0; i < span; i++) skip[at + i] = hh; }
      columns({x, w, top: y, bot: bleedB, cols, skip});
    },
    mag() {
      const left = card.v > .5, p = card.src === 'p', k = p ? .36 : wide ? .46 : .82, al = left ? 'l' : 'c';
      const hd = headline({k, al, above: roomTop() * (wide ? .74 : .6), below: (box.b - hero.y - hero.h) * (wide ? .56 : .44), maxW: left ? box.r - hero.x : box.r - box.l});
      let y = hd.top - 40; const lab = T === TPL.stories ? R('lab').pick(CONTENT.labels.stories) : card.kicker;
      if (y > box.t + 20) { if (left) { rule(hero.x, hero.x + 90, y - 34, 6, red); kicker(y, {t: lab, al: 'l', x: hero.x, s: 25}); } else kicker(y, {t: lab, s: 25, c: red}); y -= 74; }
      if (!wide && y - box.t > 220) { if (card.pic) { picture(-10, -10, W + 20, y - (isClipped ? box.t : 0), card.scene); if (isClipped) { } } else columns({x: box.l, w: box.r - box.l, top: bleedT, bot: y, cols: 2, up: true, rules: false}); }
      else if (y - box.t > 26) folio(box.t + 14);
      y = deck(hd.bottom + 36, {al: 'l', x: left ? hero.x : undefined, s: wide ? 33 : 40, w: left ? hero.w : undefined, ...(left ? {} : {al: 'c'})}) + 26;
      const x = left ? hero.x : box.l, w = left ? Math.min(hero.w, box.r - hero.x) : box.r - box.l; if (box.b - y > 90) columns({x, w, top: y, bot: bleedB, cols: wide ? 4 : 2, rules: false, drop: bleedB - y > 160, gap: bodyS * 1.7, size: bodyS * 1.06, lead: 1.3});
    },
    poster() {
      const pad = M * .55, thick = card.v > .5, fr = !isClipped; if (fr) { g.strokeStyle = inkC; g.lineWidth = thick ? 9 : 4; g.strokeRect(pad, pad, W - 2 * pad, H - 2 * pad); g.lineWidth = 1.8; const q = pad + (thick ? 16 : 12); g.strokeRect(q, q, W - 2 * q, H - 2 * q); }
      const lab = R('lab').pick(CONTENT.labels.poster), tall = !wide, top = (fr ? pad + 40 : box.t), bot = (fr ? H - pad - 40 : box.b);
      const hd = headline({justify: 1, k: tall ? .95 : .72, above: (hero.y - top) * (tall ? .56 : .66), below: (bot - hero.y - hero.h) * (tall ? .5 : .62)});
      const line = (y, w) => { rule(hero.cx - w / 2, hero.cx - 40, y, 3); rule(hero.cx + 40, hero.cx + w / 2, y, 3); g.fillStyle = card.v > .3 ? red : inkC; g.beginPath(); for (let i = 0; i < 4; i++) { g.save(); g.translate(hero.cx, y); g.rotate(i * Math.PI / 4); g.rect(-13, -1.8, 26, 3.6); g.restore(); } g.fill(); };
      const a = hd.top - top, b = bot - hd.bottom;
      if (tall && a > 330 && card.pic) { picture(pad + 26, pad + 26, W - 2 * pad - 52, a - 96 - (pad + 26 - top) , card.scene); line(hd.top - 44, hero.w); }
      else if (a > 120) { txt(small(lab), hero.cx, top + (wide ? 34 : 62), 'fellsc', wide ? 40 : 56, {al: 'c', max: hero.w}); line(top + (wide ? 64 : 104), hero.w); if (a > 420) { const z = 34, L = balance(small(card.deck).split(' '), 'fell', z, hero.w * .8); L.forEach((t, i) => txt(t, hero.cx, top + 170 + i * z * 1.25, 'fell', z, {al: 'c'})); } if (a > 470) columns({x: hero.x, w: hero.w, top: top + 290, bot: hd.top - 60, cols: 2, k: 'fell', size: bodyS * 1.02, up: true}); }
      if (b > 90) { line(hd.bottom + 46, hero.w); let y = hd.bottom + 76; if (b > 170) { const z = wide ? 30 : 38, L = balance(say(CONTENT.decks[(CONTENT.decks.indexOf(card.deck) + 7) % CONTENT.decks.length]).split(' '), 'fell', z, hero.w * .86); used.small.add(L.join(' ')); L.forEach((t, i) => txt(t, hero.cx, y + z * (1 + i * 1.22), 'fell', z, {al: 'c'})); y += z * (1.5 + L.length * 1.22); } if (bot - y > 170) columns({x: hero.x, w: hero.w, top: y + 10, bot: bot - 64, cols: tall ? 2 : 4, k: 'fell', size: bodyS * 1.02}); if (bot - y > 40) txt(small(card.folio), hero.cx, bot - 8, 'fell', 25, {al: 'c'}); }
    },
    swiss() {
      const hd = headline({k: wide ? .46 : .82, al: 'l', above: roomTop() * (wide ? .74 : .62), below: (box.b - hero.y - hero.h) * (wide ? .46 : .4), maxW: box.r - hero.x, gap: .8});
      const s = wide ? 21 : 23, x = hero.x, w = hero.w, a = hd.top - box.t; rule(x, x + w, box.t, 3); [card.mast, card.kicker, card.folio].slice(0, wide ? 3 : 2).forEach((t, i, A) => txt(small(t), x + w * i / A.length, box.t + 34, i ? 'inter' : 'interb', s));
      const shape = R('shape'); if (a > 230) { const d = Math.min(a - 110, w * .5); g.fillStyle = red; if (card.v < .4) { g.beginPath(); g.arc(x + w - d / 2, box.t + 70 + d / 2, d / 2, 0, 7); g.fill(); } else if (card.v < .7 && card.pic) picture(x + w * .5, box.t + 66, w * .5, Math.min(a - 100, 560), card.scene); else { const u = d / 4; for (let i = 0; i < 4; i++) for (let j = 0; j <= i; j++) { g.fillStyle = i === 3 && j === 0 ? red : inkC; g.fillRect(x + w - d + i * u + 4, box.t + 70 + d - (j + 1) * u + 4, u - 8, u - 8); } } if (a > 420) columns({x, w: w * .42, top: box.t + 80, bot: hd.top - 60, cols: 1, k: 'inter', size: s, up: true, rules: false, justify: false, lead: 1.36}); }
      let y = hd.bottom + 34; if (box.b - y > 60) { rule(x, x + w, y, 1.6); y += 30; const c = wide ? 4 : 3, cw = (w - s * 1.6 * (c - 1)) / c, L = wrap(small(card.deck).split(' '), 'interb', s * 1.12, cw); L.forEach((t, i) => txt(t, x, y + s * (1 + i * 1.4), 'interb', s * 1.12)); columns({x: x + cw + s * 1.6, w: w - cw - s * 1.6, top: y, bot: bleedB, cols: c - 1, gap: s * 1.6, k: 'inter', size: s, rules: false, justify: false, lead: 1.38}); }
    },
    transcript() {
      const lab = R('lab').pick(CONTENT.labels.transcript), hd = headline({k: wide ? .4 : .5, al: 'l', above: roomTop() * .6, below: (box.b - hero.y - hero.h) * .42, maxW: box.r - hero.x}), x = hero.x, w = Math.min(hero.w, box.r - x), s = bodyS * 1.04;
      let y = hd.top - 44; if (y - box.t > 60) { const t = box.t + 20; txt(small(lab), x, t, 'courierb', 28); txt(small(card.folio), x + w, t, 'courier', 21, {al: 'r', max: w * .55}); rule(x, x + w, t + 20, 1.6); if (y - t > 110) columns({x, w, top: t + 46, bot: y, cols: wide ? 2 : 1, k: 'courier', size: s, up: true, rules: false, justify: false, lead: 1.42, gap: 60}); }
      y = hd.bottom + 40; rule(x, x + w, y, 1.6); columns({x, w, top: y + 26, bot: bleedB, cols: wide ? 2 : 1, k: 'courier', size: s, rules: false, justify: false, lead: 1.42, gap: 60});
    },
    study() {
      const lab = R('lab').pick(CONTENT.labels.study), hd = headline({k: wide ? .36 : .4, al: card.v > .5 ? 'c' : 'l', above: roomTop() * .78, below: (box.b - hero.y - hero.h) * .5, maxW: card.v > .5 ? box.r - box.l : box.r - hero.x}), x = hero.x, w = Math.min(hero.w, box.r - x);
      let y = hd.top - 40; if (y - box.t > 40) { txt(small(lab), hero.cx, box.t + 18, 'garamond', 30, {al: 'c'}); rule(hero.cx - 60, hero.cx + 60, box.t + 40, 1.6); if (y - box.t > 180) columns({x, w, top: box.t + 70, bot: y, cols: wide ? 2 : 1, k: 'crimson', size: bodyS * 1.22, up: true, rules: false, lead: 1.32, gap: 60}); }
      y = hd.bottom + 40; txt(small(card.folio), x, y + 24, 'garamond', 27, {c: red}); if (card.noteOn) txt(small(card.note), x + w, y + 28, 'grace', 46, {al: 'r', c: '#33415c', a: .9}); columns({x, w, top: y + 52, bot: bleedB, cols: wide ? 2 : 1, k: 'crimson', size: bodyS * 1.22, rules: false, lead: 1.32, gap: 60});
    },
    minimal() {
      const hd = headline({k: .2, al: card.v > .5 ? 'c' : 'l', above: roomTop() * .5, below: (box.b - hero.y - hero.h) * .5, gap: 1.6}), s = wide ? 24 : 28, y0 = box.t + 14, y1 = box.b - 6;
      txt(small(card.mast), hero.x, y0, 'interb', s); txt(small(card.kicker), hero.x + hero.w, y0, 'inter', s, {al: 'r'}); txt(small(card.folio), hero.x, y1, 'inter', s, {max: hero.w * .72}); g.fillStyle = red; g.beginPath(); g.arc(hero.x + hero.w - 13, y1 - 9, 13, 0, 7); g.fill();
      if (!wide) { const z = 34, L = balance(small(card.deck).split(' '), 'inter', z, hero.w * .7); L.forEach((t, i) => txt(t, hero.x, y1 - 90 - (L.length - 1 - i) * z * 1.3, 'inter', z)); }
    },
    macro(o = {}) { /* the lens is close enough to read a single sentence, set in type the size of the word itself */
      const k = card.font, s = hero.size, sw = width(k, s, ' ') * hero.sx, lead = s * (o.lead || (FONTS[k].mono ? 1.42 : 1.2)), W1 = t => width(k, s, t) * hero.sx, tr = t => cs === 'U' ? t.toUpperCase() : t;
      const more = n => Array.from({length: n}, () => tr(para()).split(' ')).flat(), fill = s < W * .085 ? 3 : 1, before = [...more(fill), ...sp.pre.split(' ').filter(Boolean)], after = [...sp.post.split(' ').filter(Boolean), ...more(fill + 1)];
      const draw = (words, x, y) => { g.save(); g.translate(x, y); g.scale(hero.sx, 1); setFont(g, k, s); g.fillStyle = inkC; g.fillText(words.join(' '), 0, 0); g.restore(); };
      const mL = card.v > .5 ? hero.x : W * .045, mR = W * .965, cw = mR - mL;
      if (before.length) { const q = before.pop(); draw([q], hero.x - sw - W1(q), hero.base); if (hero.x - sw - W1(q) > W * .1 && before.length) { const q2 = before.pop(); draw([q2], hero.x - sw * 2 - W1(q) - W1(q2), hero.base); } }
      const pw = sp.punct ? W1(sp.punct) : 0; if (pw) draw([sp.punct], hero.x + hero.w + s * .035, hero.base);
      let x = hero.x + hero.w + pw + sw; while (after.length && x < W * .985) { const q = after.shift(); draw([q], x, hero.base); x += W1(q) + sw; }
      for (let y = hero.base - lead; y > -s * .4 && before.length; y -= lead) { const l = []; while (before.length && W1([before[before.length - 1], ...l].join(' ')) <= cw) l.unshift(before.pop()); if (!l.length) l.push(before.pop()); draw(l, mL, y); }
      for (let y = hero.base + lead; y < H + s && after.length; y += lead) { const l = []; while (after.length && W1([...l, after[0]].join(' ')) <= cw) l.push(after.shift()); if (!l.length) l.push(after.shift()); draw(l, mL, y); }
    },
    journal() {
      const lead = wide ? 104 : 118, off = (hero.base + 8) % lead; pap.fillStyle = 'rgba(70,95,125,.30)'; for (let y = off - lead; y < H; y += lead) pap.fillRect(0, y, W, 2.4); pap.fillStyle = 'rgba(170,60,55,.4)'; pap.fillRect(W * .055, 0, 2.6, H);
      const k = card.font, s0 = lead * (k === 'nothing' ? .66 : .9), words = sp.pre.split(' ').filter(Boolean), wA = balance(words, k, s0, W * .82), post = balance(sp.post.split(' ').filter(Boolean), k, s0, W * .82), x = hero.x, jit = R('jit'); const rowY = i => off + lead * i - 8, h0 = Math.round((hero.base + 8 - off) / lead);
      const up = Math.max(1, Math.ceil((hero.base - hero.y + s0 * .25) / lead)), dn = Math.max(1, Math.ceil((hero.y + hero.h - hero.base + s0 * .72) / lead));
      const wr = (t, row) => { if (rowY(row) > -20 && rowY(row) < H + 60) txt(t, x + jit.r(-6, 10), rowY(row) + jit.r(-3, 3), k, s0, {max: W * .955 - x}); };
      wA.forEach((t, i) => wr(t, h0 - up - (wA.length - 1 - i))); if (sp.punct) txt(sp.punct, hero.x + hero.w + 10, hero.base, k, hero.size * .8); post.forEach((t, i) => wr(t, h0 + dn + i));
      let row = h0 + dn + post.length + 1; const more = balance(para().split(' '), k, s0 * .92, W * .82); for (const t of more) { if (rowY(row) > H + lead) break; wr(t, row++); } row = h0 - up - wA.length - 1; if (rowY(row) > 0) { const e = balance(para().split(' '), k, s0 * .92, W * .82); for (const t of e.reverse()) { if (rowY(row) < -20) break; wr(t, row--); } }
    },
    title() {}
  };
  LAY[T.L]();

  /* ---- the word itself, always printed last and always clear ---- */
  if (card.misreg && !T.copy && T.L !== 'journal') { g.globalAlpha = .4; drawHero(g, hero, red, card.misreg * 3.2, card.misreg * 1.7); g.globalAlpha = 1; }
  drawHero(g, hero, inkC);
  if (isClipped) ink.restore();

  /* ---- reader's marks ---- */
  const on = !T.hidden && card.markRoll < cfg.highlight / 100, mr = R('mark'), hl = cfg.marker;
  const pen = (pts, w, c, a = .85) => { g.save(); g.strokeStyle = c; g.globalAlpha = a; g.lineCap = g.lineJoin = 'round'; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); g.restore(); };
  if (on && card.mark === 'hl') { const x0 = hero.x - W * .02, x1 = hero.x + hero.w + W * .02, n = 2; pap.save(); pap.globalCompositeOperation = 'multiply'; for (let i = 0; i < n; i++) { const y0 = hero.y - hero.h * .08 + i * hero.h * .56 + mr.r(-5, 5), hh = hero.h * .62, sk = mr.r(-8, 8), P = []; for (let j = 0; j <= 30; j++) P.push([lerp(x0, x1, j / 30) + (j ? 0 : mr.r(-10, 10)), y0 + sk * j / 30 + mr.r(-1.6, 1.6)]); for (let j = 30; j >= 0; j--) P.push([lerp(x0, x1, j / 30) + (j < 30 ? 0 : mr.r(-10, 14)), y0 + hh + sk * j / 30 + mr.r(-1.6, 1.6)]); pap.globalAlpha = .62; pap.fillStyle = hl; poly(pap, P); pap.fill(); } pap.restore(); }
  if (on && card.mark === 'ul') for (let q = 0; q < (card.v > .5 ? 2 : 1); q++) { const y = hero.y + hero.h + W * .013 + q * W * .011, P = [], a = mr.r(-5, 5), b = mr() * 6; for (let j = 0; j <= 40; j++) P.push([lerp(hero.x - 8, hero.x + hero.w + 14, j / 40), y + a * j / 40 + Math.sin(j * .24 + b) * 2.4]); pen(P, W * .0052, red); }
  if (on && card.mark === 'circ') { const P = [], a0 = mr.r(3.4, 4.2), rx = Math.min(hero.w * .55, W * .488), ry = hero.h * .5 + H * (wide ? .055 : .035); for (let j = 0; j <= 110; j++) { const t = j / 110 * 6.9, q = 1 + t * .008; P.push([hero.cx + Math.cos(a0 + t) * rx * q + Math.sin(t * 2.3) * 5, hero.cy + Math.sin(a0 + t) * ry * (q + .015 * t) + Math.cos(t * 1.7) * 4]); } pen(P, W * .0048, red); }

  return {W, H, hero, used, T, col, clipPoly, box};
}

/* =====================================================================
   PRINTING: ink + paper + light + lens
   ===================================================================== */
const scratch = {};
const getScratch = (id, w, h, read) => { let c = scratch[id]; if (!c || c.width !== w || c.height !== h) c = scratch[id] = mk(w, h, read); const g = c.g; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, w, h); return c; };
function blurred(src, rad, id) { /* repeated halving, identical in every browser (no canvas filter needed) */
  let w = src.width, h = src.height, cur = src, f = 1, i = 0; const to = Math.max(1, rad); while (f * 2 <= to + .01) { w = Math.max(1, Math.round(w / 2)); h = Math.max(1, Math.round(h / 2)); const c = getScratch(id + i++, w, h); c.g.imageSmoothingEnabled = true; c.g.drawImage(cur, 0, 0, w, h); cur = c; f *= 2; }
  if (to / f > 1.05) { w = Math.max(1, Math.round(src.width / to)); h = Math.max(1, Math.round(src.height / to)); const c = getScratch(id + i, w, h); c.g.drawImage(cur, 0, 0, w, h); cur = c; } return cur; }

function bake(card, asp, s, cfg) {
  const A = ASPECTS[asp], w = Math.round(A.w * s), h = Math.round(A.h * s), t = tiles();
  const ink = getScratch('ink', w, h, true), pap = getScratch('pap', w, h, true); ink.g.setTransform(s, 0, 0, s, 0, 0); pap.g.setTransform(s, 0, 0, s, 0, 0); pap.g.K = s;
  const pg = makePage(card, asp, cfg, ink.g, pap.g), {hero, T, W, H} = pg, P = PAPERS[T.p], pal = PALETTES[cfg.palette] || PALETTES.archive, r = rng(hash(card.seed, 'print'));
  ink.g.setTransform(1, 0, 0, 1, 0, 0); pap.g.setTransform(1, 0, 0, 1, 0, 0);
  /* ink spreading into the sheet: a faint halo around every letter */
  const halo = getScratch('halo', w, h); halo.g.drawImage(blurred(ink, 3 * s, 'hb'), 0, 0, w, h); ink.g.globalCompositeOperation = 'destination-over'; ink.g.globalAlpha = .2 * Math.min(1.4, P.rough) * Math.min(1.3, cfg.texture / 60); ink.g.drawImage(halo, 0, 0); ink.g.globalAlpha = 1; ink.g.globalCompositeOperation = 'source-over';
  const I = ink.g.getImageData(0, 0, w, h).data, B = pap.g.getImageData(0, 0, w, h).data, out = mk(w, h), OI = out.g.createImageData(w, h), O = OI.data;
  /* even exposure from page to page, so fast cuts never strobe */
  let sum = 0, n = 0; for (let y = 4; y < h; y += 9) for (let x = 4; x < w; x += 9) { const i = (y * w + x) * 4, a = I[i + 3] / 255; sum += (B[i] * .3 + B[i + 1] * .59 + B[i + 2] * .11) * (1 - a) + 28 * a; n++; }
  const mean = sum / n, goal = cfg.reduced ? 184 : 197, gain = cfg.reduced ? clamp(goal / mean, .7, 1.32) : T.hidden ? 1 : clamp(Math.pow(goal / mean, .85), .92, 1.18);
  const tex = cfg.texture / 60, rough = P.rough * (.45 + .55 * tex), wear = P.wear * tex, copy = T.copy || 0, bw = !!pal.bw, inv = 1 / s;
  const key = card.keystone * .16, bend = card.bend * .05, hh = hero.h * .5 + H * .035, ox = r.i(512), oy = r.i(512), ph = r.r(0, 6);
  /* folds */
  const cS = new Float32Array(w).fill(1), rS = new Float32Array(h).fill(1), cW = new Float32Array(w), rW = new Float32Array(h), fold = T.fold && r() < T.fold + .2 || card.foldRoll < .1;
  if (fold && !T.hidden) { const line = (arr, wr, len, at, span) => { const d = r() < .5 ? 1 : -1; for (let i = 0; i < len; i++) { const q = (i * inv - at); arr[i] *= 1 + tex * (d * Math.sign(q) * -.05 * Math.exp(-Math.abs(q) / span) + .06 * Math.exp(-q * q / 7) - .1 * Math.exp(-((q - 3 * d) ** 2) / 9)); wr[i] += .8 * Math.exp(-q * q / 5); } }; line(rS, rW, h, hero.cy - hero.h / 2 - H * r.r(.07, .2), 90); line(rS, rW, h, hero.cy + hero.h / 2 + H * r.r(.07, .2), 90); line(cS, cW, w, W * r.pick([.333, .5, .667]), 110); }
  const streak = new Float32Array(w); if (copy) for (let i = 0; i < 7; i++) { const x = r.i(w), a = r.r(.05, .28) * copy; for (let q = 0; q < Math.max(1, 1.6 * s); q++) if (x + q < w) streak[x + q] = a; }
  const edgeSide = r() < .5, F = t.fine, M1 = t.mid, M2 = t.mid2, C = t.cloud, Fb = t.fib;
  for (let y = 0, o = 0; y < h; y++) {
    const v = y * inv, dv = v - hero.cy, far = Math.max(0, Math.abs(dv) - hh) / H, sg = dv < 0 ? -1 : 1, kx = 1 - far * far * (key * sg + Math.abs(key)) * 1.7, by = -far * Math.abs(bend) * 1.6, vi = (v + oy) | 0;
    const r1 = (vi & NM) << 9, r2 = ((v * 1.7 + ox) & NM) << 9, rc = ((v * .33 + oy) & NM) << 9;
    for (let x = 0; x < w; x++, o += 4) {
      const u = x * inv, du = u - hero.cx, ui = (u + ox) | 0, i1 = r1 | (ui & NM), i2 = r2 | ((u * 1.7 + oy) & NM), ic = rc | ((u * .33 + ox) & NM);
      const nf = F[i1], nm = M1[i1], fib = Fb[i2], cl = C[ic], q = du / W;
      const px = hero.cx + du * kx, py = v + q * q * by * H * sg;
      let X = (px + M1[i2] * rough) * s, Y = (py + M2[i2] * rough) * s; X = X < 0 ? 0 : X > w - 1.001 ? w - 1.001 : X; Y = Y < 0 ? 0 : Y > h - 1.001 ? h - 1.001 : Y;
      const x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, p0 = (y0 * w + x0) * 4, p2 = p0 + (y0 < h - 1 ? w * 4 : 0), p1 = p0 + (x0 < w - 1 ? 4 : 0), p3 = p2 + (x0 < w - 1 ? 4 : 0);
      const a0 = I[p0 + 3], a1 = I[p1 + 3], a2 = I[p2 + 3], a3 = I[p3 + 3]; let a = ((a0 * (1 - fx) + a1 * fx) * (1 - fy) + (a2 * (1 - fx) + a3 * fx) * fy) / 255, pc = p0, am = a0; if (a1 > am) { am = a1; pc = p1; } if (a2 > am) { am = a2; pc = p2; } if (a3 > am) pc = p3;
      if (a > 0) { const wr = nm * .8 + nf * .14 + cl * .75 - .62; if (wr > 0) a *= 1 - Math.min(.85, wr * wear * 1.9); a *= .965 + cl * .03 - Math.max(cW[x], rW[y]) * .5 * tex; if (a < 0) a = 0; }
      let sh = 1 + tex * (P.tex * (nf * .026 + nm * .022) + P.fib * fib * .1 + cl * .035 * P.tex); sh *= cS[x] * rS[y];
      const ed = Math.max(Math.abs(q) * 2, Math.abs(dv) / H * 2), age = P.fox * tex * Math.max(0, ed - .62 + cl * .3) * .22;
      let R = B[p0] * sh * (1 - age * .55), G = B[p0 + 1] * sh * (1 - age * .8), Bl = B[p0 + 2] * sh * (1 - age * 1.25);
      if (P.fox && nm > .86 && cl > .25) { const f = .12 * P.fox * tex; R *= 1 - f * .6; G *= 1 - f; Bl *= 1 - f * 1.4; }
      const lift = 6 + nf * 5; R = R * (1 - a) + (I[pc] + lift) * a; G = G * (1 - a) + (I[pc + 1] + lift) * a; Bl = Bl * (1 - a) + (I[pc + 2] + lift) * a;
      if (copy) { let L = R * .3 + G * .59 + Bl * .11; const c = copy; L = L + ((L < 128 ? L * L / 128 : 255 - (255 - L) * (255 - L) / 127) - L) * .75 * c; if (nf * .5 + nm + cl * .35 > 1.62 - .1 * c) L *= .35; L *= 1 - streak[x] * (.6 + nm * .5); const e = (edgeSide ? u : W - u) / W + cl * .012; if (e < .03) L *= .25 + e / .03 * .75; const k = .5 + .5 * c; R += (L - R) * k; G += (L - G) * k; Bl += (L - Bl) * k; }
      if (bw) R = G = Bl = R * .3 + G * .59 + Bl * .11;
      O[o] = R * gain; O[o + 1] = G * gain; O[o + 2] = Bl * gain; O[o + 3] = 255;
    } }
  out.g.putImageData(OI, 0, 0);
  /* light falling across the page: a soft direction, a lens falloff, sometimes a window shadow */
  const lm = mk(96, 96 * H / W), lg = lm.g, lw = lm.width, lh = lm.height, li = lg.createImageData(lw, lh), an = card.light * 6.283, ca = Math.cos(an), sa = Math.sin(an), amt = T.hidden ? .05 : .075, win = card.window;
  for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) { const u = x / lw - .5, v = y / lh - .5, d = u * ca + v * sa; let L = 1 - amt * (.5 + d) - (u * u + v * v) * .17; if (win) { const e = u * Math.cos(an + 1) + v * Math.sin(an + 1) + .12 * Math.sin(ph); const b = clamp((Math.abs(((e * 2.2 + 4) % 1) - .5) - .3) * 7, 0, 1); L *= 1 - .085 * b * (.6 + .4 * d); } const i = (y * lw + x) * 4; li.data[i] = 255 * L; li.data[i + 1] = 255 * L * (bw ? 1 : .996); li.data[i + 2] = 255 * L * (bw ? 1 : .985); li.data[i + 3] = 255; }
  lg.putImageData(li, 0, 0); out.g.globalCompositeOperation = 'multiply'; out.g.imageSmoothingEnabled = true; out.g.imageSmoothingQuality = 'high'; out.g.drawImage(lm, 0, 0, w, h); out.g.globalCompositeOperation = 'source-over';
  /* lens softness builds away from the word */
  if (!T.hidden && T.L !== 'minimal') { const q = getScratch('soft', w, h), b = blurred(out, 3.4 * s * (.7 + card.v * .7), 'sb'); q.g.imageSmoothingEnabled = true; q.g.imageSmoothingQuality = 'high'; q.g.drawImage(b, 0, 0, w, h); const c0 = clamp((hero.cy - hero.h * .5) / H - .16, .02, .48), c1 = clamp((hero.cy + hero.h * .5) / H + .16, .52, .98), gr = q.g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(0,0,0,.95)'); gr.addColorStop(c0, 'rgba(0,0,0,0)'); gr.addColorStop(c1, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.95)'); q.g.globalCompositeOperation = 'destination-in'; q.g.fillStyle = gr; q.g.fillRect(0, 0, w, h); out.g.drawImage(q, 0, 0); }
  /* final exposure check on the finished page: normal mode keeps pages in a narrow band, reduced flashing makes them equal */
  { const q = getScratch('meter', 48, 48, true); q.g.drawImage(blurred(out, 16 * s, 'mb'), 0, 0, 48, 48); const d = q.g.getImageData(0, 0, 48, 48).data; let m = 0; for (let i = 0; i < d.length; i += 4) m += d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; m /= d.length / 4; const top = cfg.reduced ? 164 : T.hidden ? 206 : 188; if (m > top) { const k = Math.round(255 * top / m); out.g.globalCompositeOperation = 'multiply'; out.g.fillStyle = `rgb(${k},${k},${k})`; out.g.fillRect(0, 0, w, h); out.g.globalCompositeOperation = 'source-over'; } }
  out.hero = hero; out.used = pg.used; return out;
}
/* Text actually visible on a page in a given format, without printing it */
const auditInk = () => mk(4, 4).g; let aInk, aPap;
function inspect(card, asp, cfg) { aInk = aInk || auditInk(); aPap = aPap || auditInk(); aInk.save(); aPap.save(); try { return makePage(card, asp, cfg, aInk, aPap).used; } finally { while (aInk.globalAlpha !== 1) aInk.globalAlpha = 1; aInk.restore(); aPap.restore(); } }

/* =====================================================================
   SEQUENCE
   ===================================================================== */
const DEFAULTS = {v: 1, word: 'Momentum', caps: 'auto', seed: 937, aspect: '9:16', duration: 8, fps: 30, cps: 12, ramp: true, heroSize: 76, heroX: 0, heroY: 0, upper: false, groups: Object.keys(GROUPS), variation: 100, texture: 60, grain: 35, camera: 35, highlight: 30, palette: 'archive', accent: '#a63a2e', marker: '#ecd159', title: true, titleFont: 'anton', reduced: false, custom: [], customOnly: false, locks: {}, removed: [], excluded: [], edits: {}};
function timing(cfg) {
  const total = Math.max(1, Math.round(cfg.duration * cfg.fps)), tl = cfg.title ? Math.round(clamp(cfg.duration / 8, .35, 2) * cfg.fps) : 0, end = Math.max(1, total - tl), starts = []; let ph = 1, rate = 1;
  const cap = cfg.reduced ? 5 : 99;
  for (let f = 0; f < end; f++) { if (ph >= 1 - 1e-9) { starts.push(f); ph -= 1; }
    const p = f / end * .875; let r = 12; if (cfg.ramp) r = p < .1875 ? lerp(3, 4, p / .1875) : p < .5 ? lerp(5, 8, (p - .1875) / .3125) : p < .8125 ? lerp(10, 12, (p - .5) / .3125) : 13; rate = Math.min(r * cfg.cps / 12, cap); ph += rate / cfg.fps; }
  /* never leave a sliver of a page before the title card */
  if (starts.length > 1 && end - starts[starts.length - 1] < .75 * Math.floor(cfg.fps / rate)) starts.pop();
  return {total, end, starts, titleAt: tl ? end : -1};
}
function build(cfg) {
  use(cfg);
  const tm = timing(cfg), n = tm.starts.length, ex = new Set(cfg.excluded), ok = t => !ex.has(t) && split(cfg.edits[t] ?? t);
  const groups = new Set(cfg.groups.length ? cfg.groups : Object.keys(GROUPS)), tpls = Object.keys(TPL).filter(k => !TPL[k].hidden && TPL[k].f.some(f => groups.has(FONTS[f].g)));
  const custom = cfg.custom.filter(t => split(t)), bags = {};
  const bag = (id, list, keep) => { const b = bags[id] || (bags[id] = {i: 0, l: [], r: rng(hash(cfg.seed, 'bag', id))}); if (b.i >= b.l.length) { const last = b.l[b.l.length - 1], all = shuffle(list(), b.r), some = keep ? all.filter(keep) : all; b.l = some.length ? some : all; if (b.l.length > 1 && b.l[0] === last) b.l.push(b.l.shift()); b.i = 0; } return b.l[b.i++]; };
  const H = CONTENT.headlines, Ps = CONTENT.passages;
  /* your own headlines lead; the library fills the rest, or steps aside completely */
  const mine = () => cfg.customOnly && custom.length;
  const headPool = a => () => mine() ? custom : [...custom, ...H[a]], passPool = a => () => mine() ? custom : Ps[a];
  const bodyAll = CONTENT.body.map((t, i) => i), notEx = t => !ex.has(t);
  const locked = new Set(Object.values(cfg.locks).map(c => c.uid)), removed = new Set(cfg.removed), cards = []; let lastFont = '', heldFont = '';
  let k = 0; const make = slot => { for (;;) {
      const uid = cfg.seed + '.' + k, act = clamp(Math.floor(slot / Math.max(1, n) * 3), 0, 2), seed = hash(cfg.seed, 'card', k); k++;
      const q = rng(seed), tpl = bag('tpl', () => Object.keys(TPL).filter(k => !TPL[k].hidden), k => tpls.includes(k)), T = TPL[tpl], src = T.src || (q() < .12 && T.L === 'mag' ? 'p' : 'h'); let fs = T.f.filter(f => groups.has(FONTS[f].g)), font = q.pick(fs); if (font === lastFont && fs.length > 1) font = fs[(fs.indexOf(font) + 1) % fs.length];
      if (heldFont && q() * 100 > cfg.variation) font = heldFont; heldFont = lastFont = font;
      const text = src === 'p' ? bag('p' + act, passPool(act), ok) : bag('h' + act, headPool(act), ok);
      const c = {uid, seed, tpl, font, src, text, cs: src === 'p' && custom.indexOf(text) < 0 ? (tpl === 'hicopy' && q() < .5 ? 'U' : 'S') : q.pick([...T.cs]), deck: bag('deck', () => CONTENT.decks, notEx), kicker: bag('kick', () => CONTENT.kickers, notEx), mast: bag('mast', () => CONTENT.mastheads, notEx), folio: bag('fol', () => CONTENT.folios), cap: '', note: bag('note', () => CONTENT.notes), scene: q.pick(CONTENT.scenes), body: Array.from({length: 14}, () => bag('body', () => bodyAll, i => notEx(CONTENT.body[i]))), v: q(), pic: q() < .62, markRoll: q(), mark: q.pick(['hl', 'hl', 'ul', 'circ']), noteOn: q() < .4, misreg: q() < .16 ? (q() < .5 ? -1 : 1) : 0, keystone: q.r(-1, 1), bend: q.r(-1, 1), light: q(), window: q() < .28, foldRoll: q(), edge: q() < .16 ? 'top' : q() < .12 ? 'bottom' : ''};
      c.cap = q.pick(CONTENT.captions[c.scene]);
      if (!removed.has(uid) && !locked.has(uid)) return c; } };
  for (let i = 0; i < n; i++) { const L = cfg.locks[i]; cards.push(L ? L : make(i)); }
  if (tm.titleAt >= 0) { cards.push({uid: 'title', seed: hash(cfg.seed, 'title'), tpl: 'title', font: cfg.titleFont, src: 'h', text: WORD.f.T, cs: 'U', deck: '', kicker: '', mast: '', folio: '', body: [0], v: .5, markRoll: 1, keystone: 0, bend: 0, light: .15, window: false, foldRoll: 1, edge: '', isTitle: true}); tm.starts.push(tm.titleAt); }
  return {cards, starts: tm.starts, total: tm.total, titleAt: tm.titleAt};
}
const cardAt = (seq, f) => { let lo = 0, hi = seq.starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; seq.starts[m] <= f ? lo = m : hi = m - 1; } return lo; };

/* One video frame: the printed page, a camera move pinned to the word, then film grain. */
function compose(g, page, seq, f, s, asp, cfg) {
  const {w: W, h: H} = ASPECTS[asp], cam = cfg.camera / 100, t = f / cfg.fps, p = seq.total > 1 ? f / (seq.total - 1) : 0, e = p * p * (3 - 2 * p), rot = cam * .0045 * Math.sin(t * .9 + .4), z = 1 + cam * .055 * e + Math.abs(rot) * 2, cx = page.hero.cx * s, cy = page.hero.cy * s;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  if (cam > 0) { g.translate(cx, cy); g.rotate(rot); g.scale(z, z); g.translate(-cx, -cy); }
  g.drawImage(page, 0, 0, W * s, H * s); g.restore();
  if (cfg.grain > 0) { const tk = Math.floor(t * 24 + 1e-6), r = rng(hash(cfg.seed, 'grain', tk)), tile = tiles().grain[tk & 3], D = N * s * 1.15, ox = -Math.floor(r() * D), oy = -Math.floor(r() * D); g.save(); g.globalAlpha = Math.min(1, cfg.grain / 100 * .42 * (s < .7 ? 1.35 : 1)); for (let y = oy; y < H * s; y += D) for (let x = ox; x < W * s; x += D) g.drawImage(tile, x, y, D, D); g.restore(); }
}
return {ASPECTS, FONTS, GROUPS, TPL, PALETTES, DEFAULTS, loadFonts, build, bake, compose, cardAt, inspect, split, use, word: k => WORD.f[k], clamp, mk, hash, fitHero, optical, TEXTFONTS};
})();
