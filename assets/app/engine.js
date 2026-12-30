/* =====================================================================
   RENDER ENGINE
   Every page is laid out in "design units" (1080 or 1920 wide), then
   printed onto simulated paper at any output scale. All randomness is
   seeded, so preview and export are the same picture.
   ===================================================================== */
const Engine = (() => {
const ASPECTS = {'9:16':{w:1080,h:1920,name:'9x16'}, '16:9':{w:1920,h:1080,name:'16x9'}, '4:5':{w:1080,h:1350,name:'4x5'}, '1:1':{w:1080,h:1080,name:'1x1'}, custom:{w:3350,h:1080,name:'3350x1080',k:1,px:[3350, 1080]}};
/* Any size. Pages are always laid out with a short side of 1080, then printed at k times that, so type
   and margins keep their proportions whether the canvas is a small banner or a video wall. */
const LIMIT = {min: 240, max: 8000, ratio: 10};
function fitSize(z) { const even = v => Math.round(clamp(Math.round(+v) || 1080, LIMIT.min, LIMIT.max) / 2) * 2; let w = even(z?.w), h = even(z?.h); if (w > h * LIMIT.ratio) h = even(Math.ceil(w / LIMIT.ratio)); if (h > w * LIMIT.ratio) w = even(Math.ceil(h / LIMIT.ratio)); return {w, h}; }
function setSize(z) { const {w, h} = fitSize(z), k = Math.min(w, h) / 1080; if (ASPECTS.custom.px[0] !== w || ASPECTS.custom.px[1] !== h) ASPECTS.custom = {w: w / k, h: h / k, name: w + 'x' + h, k, px: [w, h]}; }

/* ---------- seeded randomness ---------- */
const {hash, rng} = Rand;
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
  intert:{g:'sans',n:'Inter Tight'}, schib:{g:'sans',n:'Schibsted Grotesk'},
  abril:{g:'news',n:'Abril Fatface'}, krona:{g:'extended',n:'Krona One'}, instri:{g:'italic',n:'Instrument Serif Italic',script:1}, playi:{g:'italic',n:'Playfair Display Italic',script:1}, cormo:{g:'light',n:'Cormorant Light'}, newsl:{g:'light',n:'Newsreader Light'}
};
const GROUPS = {condensed:'Condensed sans', news:'Newspaper serif', editorial:'Editorial serif', grotesk:'Heavy grotesk', typewriter:'Typewriter', book:'Book', slab:'Slab serif', hand:'Handwritten', letterpress:'Letterpress', sans:'Contemporary sans', extended:'Extended sans', italic:'Editorial italic', light:'Light serif'};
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
  screen:{c:'#f1f1ef',tex:.06,fib:0,fox:0,rough:.1,wear:0}, gloss:{c:'#f3f1ec',tex:.22,fib:0,fox:0,rough:.2,wear:.02,gloss:1}, scan:{c:'#e2ded2',tex:.8,fib:.4,fox:.35,rough:.9,wear:.35},
  recycled:{c:'#d3cab8',tex:1.5,fib:2.2,fox:.5,rough:1.1,wear:.4}, press:{c:'#e8dec8',tex:1.1,fib:.9,fox:.55,rough:1.5,wear:.7}, copy:{c:'#e9e8e4',tex:.5,fib:.1,fox:0,rough:1.2,wear:.3}
};
const PALETTES = {
  archive:{n:'Archive', ink:'#1c1a18'}, ivory:{n:'Ivory', ink:'#1d1b19', all:'#ebe3d1', mix:.7}, cream:{n:'Aged cream', ink:'#231d17', all:'#dfd0ae', mix:.75},
  grey:{n:'Muted grey', ink:'#1a1b1c', all:'#d8d7d3', mix:.85}, bw:{n:'Black and white', ink:'#0c0c0c', all:'#eeeeee', mix:.6, bw:1},
  rose:{n:'Rose newsprint', ink:'#231815', all:'#ecd2bf', mix:.8}, sky:{n:'Cool blue', ink:'#141c2b', all:'#d3dde4', mix:.8}, sage:{n:'Sage', ink:'#17211a', all:'#d6dccb', mix:.8}, kraft:{n:'Kraft', ink:'#20160d', all:'#d2b98f', mix:.72}, navy:{n:'Navy ink', ink:'#16224a', all:'#ebe6d9', mix:.6}, oxblood:{n:'Oxblood ink', ink:'#4a1414', all:'#ecdfcb', mix:.6}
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
  tabloid:{n:'Tabloid front page', f:['anton','league','archblk','krona','worksans'], p:'news', L:'tabloid', cs:'U', bodyf:'oldstdr'},
  digital:{n:'Digital article', f:['intert','schib','newsl','dmserif','archblk'], p:'screen', L:'digital', cs:'TS', bodyf:'inter'},
  academic:{n:'Printed journal article', f:['basker','garamond','newsl','cormo'], p:'white', L:'academic', cs:'TS', bodyf:'crimson'},
  pullquote:{n:'Magazine pull quote', f:['instri','playi','cormo','abril','bodoni'], p:'coated', L:'quote', cs:'S', src:'p', bodyf:'crimson'},
  spread:{n:'Glossy magazine spread', f:['abril','cormo','playi','krona','bodoni','instri'], p:'gloss', L:'spread', cs:'TSU', bodyf:'crimson'},
  sidebar:{n:'Interior page with side column', f:['newsl','abril','caslon','schib','league'], p:'news', L:'sidebar', cs:'TS', bodyf:'oldstdr'},
  image:{n:'Imported article', f:['oldstd'], p:'scan', L:'image', cs:'A', hidden:1},
  title:{n:'Final title card', f:['anton'], p:'ivory', L:'title', cs:'U', hidden:1}
};

/* publication families the user can switch on and off */
const STYLES = {broadsheet:['Broadsheet', 'broadsheet sidebar'], tabloid:['Tabloid', 'tabloid'], vintage:['Vintage and archive', 'vintagenews archive letterpress eventposter'], magazine:['Magazine', 'magazine spread pullquote stories'], digital:['Digital article', 'digital'], clipping:['Clippings and photocopies', 'clipping photocopy hicopy recycled'], books:['Books and journals', 'bookpage studyjournal essays literary academic'], letters:['Letters and documents', 'letter transcript folded journal'], design:['Posters and Swiss', 'minimal swiss newsletter']};
for (const k in STYLES) STYLES[k][1] = STYLES[k][1].split(' ');
/* papers each kind of page could believably be printed on */
const STOCK = {news:['news','aged','grey','white','ivory'], tabloid:['news','grey','white'], mag:['coated','ivory','white','gloss'], spread:['gloss','coated'], quote:['coated','ivory','gloss'], swiss:['coated','white','grey'], digital:['screen'], poster:['press','recycled','ivory','aged'], transcript:['white','grey','ivory','scan'], study:['ivory','white','aged'], academic:['white','ivory','scan'], minimal:['white','coated','ivory','grey'], macro:['ivory','white','aged','scan'], journal:['ivory','white','recycled'], sidebar:['news','white','grey','ivory']};

/* ---------- text helpers ---------- */
/* the word in play, and the text library that goes with it */
let WORD = {id: ''};
const meaning = cfg => Meaning.analyse({word: cfg.word, context: cfg.context, excluded: cfg.excludes, reading: cfg.reading, use: cfg.useAs});
function use(cfg) { setSize(cfg.size); const id = [cfg.word, cfg.caps, cfg.context, cfg.excludes, cfg.reading, cfg.useAs].join('|'); if (WORD.id === id && WORD.pack === PACKS.pack) return; const m = meaning(cfg), f = Library.forms(cfg.word, cfg.caps, m.clause); WORD = {id, pack: PACKS.pack, f, m, re: Library.matcher(cfg.word)}; CONTENT = Library.select(cfg.word, f, Writer.support(m)); }
const split = t => { const m = WORD.re.exec(t); return m ? {pre: m[1].trim(), hit: m[2], punct: m[3], post: m[4].trim()} : null; };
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
  const real = card.real, P0 = PAPERS[card.paper || T.p] || PAPERS[T.p], age = P0 === PAPERS.screen ? 0 : (cfg.age - 50) / 50;
  let text = say(card.text); const cs = cfg.upper ? 'U' : card.cs; let sp = split(text);
  if (!sp) { text = card.text; sp = split(text) || {pre: '', punct: '', post: ''}; }
  if (card.src === 'h' && cs === 'S') sp = split(sentenceCase(text)) || sp;
  if (cs === 'U') { sp.pre = sp.pre.toUpperCase(); sp.post = sp.post.toUpperCase(); }
  const F = WORD.f, word = cs === 'U' ? F.U : cs === 'T' ? F.T : cs === 'A' ? sp.hit || F.T : !sp.pre || /[.?!][”’"]?$/.test(sp.pre) ? F.I : F.S;
  used.head = [sp.pre, word + sp.punct, sp.post].filter(Boolean).join(' ');
  /* a drifting position must never push the word out of frame */
  const maxFrac = Math.min(1 - Math.abs(cfg.heroX) / 50 - .03, .94), frac = widthFor(card.font, word, W, H, Math.min(cfg.heroSize / 100, maxFrac));
  const hero = fitHero(card.font, word, W, clamp(cx, W * frac / 2 + W * .015, W - W * frac / 2 - W * .015), cy, frac);
  /* optional: every word sits on the same baseline instead of the same optical centre */
  if (cfg.anchor === 'baseline' && T.L !== 'image') { const d = hero.cy + W * widthFor(cfg.titleFont, F.U, W, H, Math.min(cfg.heroSize / 100, maxFrac)) * shape(F.U).mid / 2 - hero.base; hero.base += d; hero.y += d; }
  const wide = W > H, slim = H / W > 1.6, nc = (a, b) => wide ? Math.max(2, Math.round(a * W / 1920)) : b, bodyS = (wide ? 23 : slim ? 25 : 23) * (card.bs || 1), M = wide ? Math.min(W * .05, H * .09) : W * .065;
  const inkC = pal.ink, soft = '#3a3633', red = cfg.accent, r = R('layout');
  const box = {l: M, r: W - M, t: M * .9, b: H - M * .9};
  let bi = 0; const para = () => { const t = say(CONTENT.body[card.body[bi++ % card.body.length]] || CONTENT.body[0]); if (!real && !used.body.includes(t)) used.body.push(t); return t; };
  const small = t => { t = say(t); used.small.add(t); return t; };
  const g = ink;
  const txt = (str, x, y, k, size, o = {}) => { g.save(); setFont(g, k, size); g.fillStyle = o.c || inkC; g.globalAlpha = o.a ?? 1; let tw = width(k, size, str) + (o.tr || 0) * size * (str.length - 1); let X = o.al === 'c' ? x - tw / 2 : o.al === 'r' ? x - tw : x; if (o.max && tw > o.max) { const q = o.max / tw; g.translate(o.al === 'c' ? x - o.max / 2 : o.al === 'r' ? x - o.max : x, y); g.scale(q, q); X = 0; y = 0; } if (o.tr) for (const ch of str) { g.fillText(ch, X, y); X += width(k, size, ch) + o.tr * size; } else g.fillText(str, X, y); g.restore(); return tw; };
  const rule = (x0, x1, y, w = 2, c = inkC) => { g.fillStyle = c; g.fillRect(x0, y - w / 2, x1 - x0, w); };
  const vrule = (x, y0, y1, w = 1.2) => { g.fillStyle = inkC; g.globalAlpha = .7; g.fillRect(x - w / 2, y0, w, y1 - y0); g.globalAlpha = 1; };

  /* columns of justified text; "up" ends exactly on a paragraph, "down" bleeds out of frame like a photographed page */
  function greek(x, y, w, size, q) { /* print too small and soft to read: letter shapes only, no words */
    const n = q.length, step = w / n, a = g.globalAlpha; g.globalAlpha = a * .62; for (let i = 0; i < n; i++) { const c = q[i], up = /[bdfhklt0-9A-Z‘’“”']/.test(c) ? .7 : .46, dn = /[gjpqy,]/.test(c) ? .16 : 0, thin = /[il.,;:'’‘!1fjt]/.test(c); if (/[.,]/.test(c)) { g.fillRect(x + i * step, y - size * .1, size * .1, size * .12); continue; } const lw = step * (thin ? .34 : .4); g.fillRect(x + i * step + step * .08, y - size * up, lw, size * (up + dn)); if (!thin) { g.fillRect(x + i * step + step * .56, y - size * .46, step * .3, size * .46); g.globalAlpha = a * .34; g.fillRect(x + i * step + step * .1, y - size * (i % 3 ? .46 : .26), step * .75, size * .13); g.globalAlpha = a * .62; } } g.globalAlpha = a; }
  function columns(o) {
    if (real) o = {...o, drop: false};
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
      for (let i = 0; i < per[c] && n < Ls.length; i++, n++, y += lead) { const L = Ls[n], sw = width(k, size, ' '), tw = L.ws.reduce((a, b) => a + width(k, size, b), 0), room = cw - L.ind - L.x - tw, gaps = L.ws.length - 1; let s = L.last || !justify || !gaps ? sw : room / gaps; if (s > sw * 4) s = sw; let px = X + L.ind + L.x; for (const q of L.ws) { const ww = width(k, size, q); if (real) greek(px, y, ww, size, q); else g.fillText(q, px, y); px += ww + s; } }
      if (rules && c) { vrule(X - gap / 2, top + Math.min(skip[c] || 0, skip[c - 1] || 0), bot); setFont(g, k, size); g.fillStyle = inkC; g.globalAlpha = .94; } }
    g.globalAlpha = 1;
  }
  function picture(x, y, w, h, kind = card.scene, cap) {
    if (w < 60 || h < 60) return; const q = 5, sc = scene(kind, w / q, h / q, R('scene')), d = sc.g.getImageData(0, 0, sc.width, sc.height).data, pitch = T.copy ? 9 : 6.4, a = .7854, ca = Math.cos(a), sa = Math.sin(a), ext = Math.hypot(w, h) / 2 + pitch;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = inkC; g.beginPath();
    for (let v = -ext; v < ext; v += pitch) for (let u = -ext; u < ext; u += pitch) { const px = w / 2 + u * ca - v * sa, py = h / 2 + u * sa + v * ca; if (px < -pitch || py < -pitch || px > w + pitch || py > h + pitch) continue; const i = (clamp(py / q | 0, 0, sc.height - 1) * sc.width + clamp(px / q | 0, 0, sc.width - 1)) * 4, dark = 1 - d[i] / 255, rad = pitch * .74 * Math.sqrt(dark * .92 + .03); g.moveTo(x + px + rad, y + py); g.arc(x + px, y + py, rad, 0, 6.2832); }
    g.fill(); g.restore(); g.strokeStyle = inkC; g.lineWidth = 1.4; g.strokeRect(x, y, w, h);
    if (cap && !real) { const s = bodyS * .78, L = wrap(small(cap).split(' '), 'inter', s, w); L.slice(0, 3).forEach((t, i) => txt(t, x, y + h + s * (1.35 + i * 1.25), 'inter', s, {c: soft})); return h + s * (1.1 + Math.min(3, L.length) * 1.25) + 10; }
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
  const deck = (y, o = {}) => { if (!card.deck) return y; const s = o.s || (wide ? 34 : 38), k = o.k || T.bodyf || 'crimson', L = balance(small(card.deck).split(' '), k, s, o.w || Math.min(box.r - box.l, W * .8)); L.forEach((t, i) => txt(t, o.al === 'l' ? o.x ?? box.l : hero.cx, y + s * (.9 + i * 1.18), k, s, {al: o.al === 'l' ? 'l' : 'c', c: soft})); return y + s * (L.length * 1.18 + .25); };
  const kicker = (y, o = {}) => { const s = o.s || 24, t = small(o.t || card.kicker); txt(t, o.al === 'l' ? o.x ?? box.l : o.al === 'r' ? box.r : hero.cx, y, o.k || 'interb', s, {al: o.al || 'c', c: o.c || inkC}); };
  const folio = (y, t2) => { const s = 19; txt(small(card.folio), box.l, y, 'inter', s, {c: soft}); if (W - 2 * M > 700) txt(small(real ? card.mast : t2 || card.mast), box.r, y, 'interb', s, {al: 'r', c: soft}); };
  function masthead(y) { const k = R('mast').pick(['oldstd', 'playfair', 'fell', 'caslon']), t = small(card.mast), s = Math.min(wide ? 92 : 118, (box.r - box.l) * .86 / width(k, 1, t)); rule(box.l, box.r, y, 5); const base = y + s * .98; txt(t, W / 2, base, k, s, {al: 'c'}); const y2 = base + s * .34; rule(box.l, box.r, y2, 1.5); txt(small(card.folio), box.l, y2 + 27, 'oldstdr', 21); txt(small(card.kicker), box.r, y2 + 27, 'oldstdr', 21, {al: 'r'}); rule(box.l, box.r, y2 + 40, 3); return y2 + 58; }

  /* ---- sheets, torn edges, desk ---- */
  const base = hex(P0.c), mixTo = pal.all ? hex(pal.all) : base, aim = hex(age > 0 ? '#d9c391' : '#f6f5f2'), col = base.map((v, i) => Math.round(clamp(lerp(lerp(v, mixTo[i], (P0 === PAPERS.screen ? .25 : 1) * (pal.mix || 0)), aim[i], Math.abs(age) * .55) * (1 + (card.tone || 0) * [.03, .032, .045][i]), 0, 255))), rgb = (c, m = 1) => `rgb(${c.map(v => clamp(Math.round(v * m), 0, 255)).join()})`;
  pap.fillStyle = rgb(col); pap.fillRect(0, 0, W, H);
  const jag = (x0, y0, x1, y1, amp, rr) => { const L = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(L / 9), nx = (y1 - y0) / L, ny = -(x1 - x0) / L, P = []; let v = 0, w = 0; for (let i = 0; i < n; i++) { v = v * .86 + rr.r(-1, 1) * amp * .5; w = Math.sin(i * .09 + rr.a) * amp * .8; const o = v + w + rr.r(-1, 1) * amp * .16; P.push([lerp(x0, x1, i / n) + nx * o, lerp(y0, y1, i / n) + ny * o]); } return P; };
  const poly = (c, P) => { c.beginPath(); P.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); };
  let clipPoly = null;
  function sheet(P, tone, rim) { pap.save(); pap.shadowColor = 'rgba(20,16,10,.5)'; pap.shadowBlur = 34 * (pap.K || 1); pap.shadowOffsetY = 12 * (pap.K || 1); pap.shadowOffsetX = 5 * (pap.K || 1); pap.fillStyle = rim ? rgb(col, 1.07) : rgb(col, tone); poly(pap, P); pap.fill(); pap.restore();
    if (rim) { pap.save(); pap.fillStyle = rgb(col, tone); const mx = P.reduce((a, p) => a + p[0], 0) / P.length, my = P.reduce((a, p) => a + p[1], 0) / P.length, rr = R('rim'); let e = 6; poly(pap, P.map(p => { e = clamp(e + rr.r(-2, 2), 2, 13); const L = Math.hypot(p[0] - mx, p[1] - my); return [p[0] - (p[0] - mx) / L * e, p[1] - (p[1] - my) / L * e]; })); pap.fill(); pap.restore(); }
    ink.save(); ink.globalCompositeOperation = 'destination-out'; poly(ink, P); ink.fill(); ink.restore(); }
  function under(tone, rot) { /* another article lying beneath */
    pap.fillStyle = rgb(col, tone); pap.fillRect(0, 0, W, H); ink.save(); ink.globalAlpha = .7; ink.translate(W / 2, H / 2); ink.rotate(rot); ink.translate(-W / 2, -H / 2); columns({x: -W * .08, w: W * 1.16, top: -H * .06, bot: H * 1.06, cols: nc(6, 4), k: 'oldstdr', size: bodyS}); ink.restore(); }
  if (T.torn) { const rr = R('torn'); rr.a = rr() * 6; under(.86, rr.r(.02, .06) * (rr() < .5 ? -1 : 1)); const x0 = W * .035, x1 = W * .965, y0 = wide ? H * .06 : slim ? H * .17 : H * .1, y1 = H - y0 * rr.r(.8, 1.1), k = () => rr.r(-10, 10), c = [[x0 + k(), y0 + k()], [x1 + k(), y0 + k()], [x1 + k(), y1 + k()], [x0 + k(), y1 + k()]];
    clipPoly = [0, 1, 2, 3].flatMap(i => jag(...c[i], ...c[(i + 1) % 4], 7, rr)); sheet(clipPoly, 1, true); box.l = x0 + 44; box.r = x1 - 44; box.t = y0 + 40; box.b = y1 - 10; ink.save(); poly(ink, clipPoly); ink.clip(); }
  else if (card.edge && !T.hidden) { const rr = R('edge'), topE = card.edge === 'top', a = rr.r(-.006, .006), yE = topE ? H * .045 : H * .955; pap.fillStyle = rgb(col, .8); pap.fillRect(0, 0, W, H); const s = (W / 2) * a, P = topE ? [[-60, yE - s], [W + 60, yE + s], [W + 60, H + 60], [-60, H + 60]] : [[-60, -60], [W + 60, -60], [W + 60, yE + s], [-60, yE - s]]; sheet(P, 1, false); if (topE) box.t = yE + M * .6; else box.b = yE - M * .5; clipPoly = P; ink.save(); poly(ink, P); ink.clip(); }

  const isClipped = !!clipPoly, roomTop = () => hero.y - box.t, bleedB = isClipped ? box.b : H + 30, bleedT = isClipped ? box.t : -10;

  /* ---- layouts ---- */
  /* an authentic sentence, enlarged: only the publisher's own words around it */
  function clip() { const hd = headline({k: wide ? .5 : .62, al: card.v > .5 ? 'c' : 'l', above: roomTop() * .8, below: (box.b - hero.y - hero.h) * .72, maxW: card.v > .5 ? box.r - box.l : box.r - hero.x}); if (hd.top - box.t > 110) columns({x: box.l, w: box.r - box.l, top: bleedT, bot: hd.top - 70, cols: nc(3, 2), up: true, size: bodyS * 1.3, rules: false}); txt(small(card.mast), hero.x, hd.bottom + 58, 'interb', 25, {c: red}); txt(small(card.folio), hero.x + hero.w, hd.bottom + 58, 'inter', 22, {al: 'r', c: soft}); columns({x: box.l, w: box.r - box.l, top: hd.bottom + 92, bot: bleedB, cols: nc(3, 2), size: bodyS * 1.3, rules: false}); }
  const LAY = {
    news() {
      const cv = card.cv || 0, macro = card.v < .3 && !T.torn, bl = macro ? W * .09 : 0, k = wide ? (roomTop() > 300 ? .5 : .44) : card.v > .6 ? 1 : .66;
      const hd = headline({k, above: roomTop() * (wide ? .72 : .55), below: (box.b - hero.y - hero.h) * (wide ? .55 : .42), maxW: box.r - box.l, al: card.v > .75 && !wide ? 'l' : 'c'});
      let y = hd.top - 34; const x = box.l - bl, w = box.r - box.l + bl * 2;
      if (y - box.t > 70) { kicker(y - 4, {k: 'oldstd', s: 30}); y -= 46; rule(x, x + w, y, 4); rule(x, x + w, y - 8, 1.4); y -= 26;
        let t = bleedT; if (!macro && y - box.t > 300) t = masthead(box.t + 4); if (y - t > 80) columns({x, w, top: t, bot: y, cols: nc(6, 4) + cv, up: true}); }
      y = hd.bottom + 34; const free = box.b - y; if (free > 150) { y = deck(y, {s: wide ? 32 : 38}) + 14; } rule(x, x + w, y, 1.6); y += 22;
      const cols = nc(6, 4) + cv, gap = bodyS * 1.3, cw = (w - gap * (cols - 1)) / cols, skip = {}; if (bleedB - y > (wide ? 200 : 330) && card.pic) { const span = 2, at = card.v > .5 ? cols - 2 : wide ? 2 : 0, ph = Math.min((bleedB - y) * .56, cw * 2 * .72), hh = picture(x + at * (cw + gap), y, cw * span + gap, ph, card.scene, card.cap); for (let i = 0; i < span; i++) skip[at + i] = hh; }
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
      const x = left ? hero.x : box.l, w = left ? Math.min(hero.w, box.r - hero.x) : box.r - box.l; if (box.b - y > 90) columns({x, w, top: y, bot: bleedB, cols: nc(4, 2), rules: false, drop: bleedB - y > 160, gap: bodyS * 1.7, size: bodyS * 1.06, lead: 1.3});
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
      let y = hd.bottom + 34; if (box.b - y > 60) { rule(x, x + w, y, 1.6); y += 30; const c = nc(4, 3), cw = (w - s * 1.6 * (c - 1)) / c, L = wrap(small(card.deck).split(' '), 'interb', s * 1.12, cw); L.forEach((t, i) => txt(t, x, y + s * (1 + i * 1.4), 'interb', s * 1.12)); columns({x: x + cw + s * 1.6, w: w - cw - s * 1.6, top: y, bot: bleedB, cols: c - 1, gap: s * 1.6, k: 'inter', size: s, rules: false, justify: false, lead: 1.38}); }
    },
    transcript() {
      const lab = R('lab').pick(CONTENT.labels.transcript), hd = headline({k: wide ? .4 : .5, al: 'l', above: roomTop() * .6, below: (box.b - hero.y - hero.h) * .42, maxW: box.r - hero.x}), x = hero.x, w = Math.min(hero.w, box.r - x), s = bodyS * 1.04;
      let y = hd.top - 44; if (y - box.t > 60) { const t = box.t + 20; txt(small(lab), x, t, 'courierb', 28); txt(small(card.folio), x + w, t, 'courier', 21, {al: 'r', max: w * .55}); rule(x, x + w, t + 20, 1.6); if (y - t > 110) columns({x, w, top: t + 46, bot: y, cols: nc(2, 1), k: 'courier', size: s, up: true, rules: false, justify: false, lead: 1.42, gap: 60}); }
      y = hd.bottom + 40; rule(x, x + w, y, 1.6); columns({x, w, top: y + 26, bot: bleedB, cols: nc(2, 1), k: 'courier', size: s, rules: false, justify: false, lead: 1.42, gap: 60});
    },
    study() {
      const lab = R('lab').pick(CONTENT.labels.study), hd = headline({k: wide ? .36 : .4, al: card.v > .5 ? 'c' : 'l', above: roomTop() * .78, below: (box.b - hero.y - hero.h) * .5, maxW: card.v > .5 ? box.r - box.l : box.r - hero.x}), x = hero.x, w = Math.min(hero.w, box.r - x);
      let y = hd.top - 40; if (y - box.t > 40) { txt(small(lab), hero.cx, box.t + 18, 'garamond', 30, {al: 'c'}); rule(hero.cx - 60, hero.cx + 60, box.t + 40, 1.6); if (y - box.t > 180) columns({x, w, top: box.t + 70, bot: y, cols: nc(2, 1), k: 'crimson', size: bodyS * 1.22, up: true, rules: false, lead: 1.32, gap: 60}); }
      y = hd.bottom + 40; txt(small(card.folio), x, y + 24, 'garamond', 27, {c: red}); if (card.noteOn) txt(small(card.note), x + w, y + 28, 'grace', 46, {al: 'r', c: '#33415c', a: .9}); columns({x, w, top: y + 52, bot: bleedB, cols: nc(2, 1), k: 'crimson', size: bodyS * 1.22, rules: false, lead: 1.32, gap: 60});
    },
    minimal() {
      const hd = headline({k: .2, al: card.v > .5 ? 'c' : 'l', above: roomTop() * .5, below: (box.b - hero.y - hero.h) * .5, gap: 1.6}), s = wide ? 24 : 28, y0 = box.t + 14, y1 = box.b - 6;
      txt(small(card.mast), hero.x, y0, 'interb', s); txt(small(card.kicker), hero.x + hero.w, y0, 'inter', s, {al: 'r'}); txt(small(card.folio), hero.x, y1, 'inter', s, {max: hero.w * .72}); g.fillStyle = red; g.beginPath(); g.arc(hero.x + hero.w - 13, y1 - 9, 13, 0, 7); g.fill();
      if (!wide) { const z = 34, L = balance(small(card.deck).split(' '), 'inter', z, hero.w * .7); L.forEach((t, i) => txt(t, hero.x, y1 - 90 - (L.length - 1 - i) * z * 1.3, 'inter', z)); }
    },
    macro(o = {}) {
      if (real) return clip(); /* the lens is close enough to read a single sentence, set in type the size of the word itself */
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
    title() {},
    tabloid() {
      const top = isClipped ? box.t : 0, bh = wide ? 92 : 128, red2 = card.v > .35 ? red : inkC; g.fillStyle = red2; g.fillRect(0, top, W, bh); txt(small(card.mast), box.l, top + bh * .7, 'anton', bh * .58, {c: '#f6f1e4', max: W * .62}); txt(small(card.folio), box.r, top + bh * .62, 'interb', wide ? 22 : 24, {c: '#f6f1e4', al: 'r', max: W * .3}); box.t = top + bh + 22;
      const hd = headline({justify: 1, k: wide ? .8 : 1, above: roomTop() * (wide ? .78 : .6), below: (box.b - hero.y - hero.h) * (wide ? .5 : .36)}); const a = hd.top - 30 - box.t; if (a > 170) { if (card.pic || a < 300) picture(box.l, box.t, box.r - box.l, a - 12); else { kicker(box.t + 34, {s: 38, c: red, k: 'anton'}); columns({x: box.l, w: box.r - box.l, top: box.t + 62, bot: hd.top - 34, cols: nc(6, 3), up: true}); } }
      let y = hd.bottom + 30; if (box.b - y > 70) { rule(box.l, box.r, y, 7); y += 24; if (card.deck && box.b - y > 130) { const s = wide ? 32 : 40, L = balance(small(card.deck).split(' '), 'interb', s, box.r - box.l); L.slice(0, 3).forEach((t, i) => txt(t, box.l, y + s * (.95 + i * 1.2), 'interb', s)); y += s * (Math.min(3, L.length) * 1.2 + .5); } columns({x: box.l, w: box.r - box.l, top: y, bot: bleedB, cols: nc(5, 3)}); }
    },
    digital() {
      const x = wide ? hero.x : box.l, w = wide ? hero.w : box.r - box.l, top = isClipped ? box.t : 0, nav = wide ? 74 : 104; txt(small(card.mast), x, top + nav * .66, card.v > .5 ? 'interb' : 'dmserif', wide ? 32 : 38, {max: w * .6}); g.fillStyle = '#c9c8c4'; for (let i = 0; i < 3; i++) g.fillRect(x + w - 44, top + nav * .4 + i * 11, 44, 4); rule(0, W, top + nav, 1.6, '#cfcec9'); box.t = top + nav + 34;
      const hd = headline({k: wide ? .46 : .8, al: 'l', above: roomTop() * (wide ? .72 : .5), below: (box.b - hero.y - hero.h) * (wide ? .5 : .36), maxW: box.r - hero.x, gap: .8}), a = hd.top - box.t; let ky = hd.top - 44; if (a > 70) { const t = small(card.kicker), s = wide ? 21 : 25, tw = width('interb', s, t); g.fillStyle = red; g.beginPath(); g.roundRect(hero.x, ky - s * 1.15, tw + s * 1.4, s * 1.75, s * .9); g.fill(); txt(t, hero.x + s * .7, ky, 'interb', s, {c: '#fbfaf7'}); ky -= s * 2.6; } if (ky - box.t > 190) picture(card.v > .4 ? -10 : x, box.t - 8, card.v > .4 ? W + 20 : w, ky - box.t, card.scene);
      let y = hd.bottom + 36; if (box.b - y > 90) { y = deck(y, {al: 'l', x: hero.x, k: 'inter', s: wide ? 29 : 35, w: hero.w}) + 22; g.fillStyle = '#bdbcb7'; g.beginPath(); g.arc(hero.x + 22, y + 22, 22, 0, 7); g.fill(); txt(small(card.folio), hero.x + 60, y + 30, 'inter', wide ? 20 : 23, {c: soft}); y += 74; if (!wide && card.pic && box.b - y > 420 && a < 330) y += picture(x, y, w, w * .52, card.scene) + 18; columns({x: hero.x, w: Math.min(hero.w, box.r - hero.x), top: y, bot: bleedB, cols: nc(2, 1), rules: false, justify: false, size: bodyS * 1.14, lead: 1.55, gap: 60}); }
    },
    academic() {
      const s = 20; txt(small(card.mast), box.l, box.t + 12, 'crimson', s * 1.15); txt(small(card.folio), box.r, box.t + 12, 'crimson', s * 1.15, {al: 'r'}); rule(box.l, box.r, box.t + 28, 1.4); const hd = headline({k: wide ? .4 : .5, above: roomTop() * .62, below: (box.b - hero.y - hero.h) * .4}); if (hd.top - box.t > 170) columns({x: box.l, w: box.r - box.l, top: box.t + 52, bot: hd.top - 46, cols: nc(3, 2), up: true, rules: false, gap: 44});
      let y = hd.bottom + 38; if (card.deck && box.b - y > 170) { const q = wide ? .7 : .8, w = (box.r - box.l) * q, x = W / 2 - w / 2, z = wide ? 26 : 30, L = wrap(small(card.deck).split(' '), 'crimson', z, w - 50); rule(x, x + w, y, 1.4); L.forEach((t, i) => txt(t, W / 2, y + 16 + z * (1 + i * 1.25), 'crimson', z, {al: 'c', c: soft})); y += z * (L.length * 1.25 + .7) + 24; rule(x, x + w, y, 1.4); y += 30; } columns({x: box.l, w: box.r - box.l, top: y, bot: bleedB, cols: nc(3, 2), rules: false, gap: 44});
    },
    quote() {
      const hd = headline({k: wide ? .4 : .46, above: roomTop() * .72, below: (box.b - hero.y - hero.h) * .56, al: card.v > .45 ? 'c' : 'l', maxW: card.v > .45 ? box.r - box.l : box.r - hero.x}), a = hd.top - box.t, qx = card.v > .45 ? hero.cx : hero.x; if (a > 90) { const z = Math.min(a * 1.1, W * .26); txt('“', qx, hd.top + z * .28 - 20, 'abril', z, {c: red, al: card.v > .45 ? 'c' : 'l'}); } rule(qx - (card.v > .45 ? 70 : 0), qx + (card.v > .45 ? 70 : 140), hd.bottom + 44, 5, red);
      const y = hd.bottom + 86; if (box.b - y > 130) { if (card.pic && !wide && box.b - y > 420) picture(-10, y + 20, W + 20, H - y, card.scene); else columns({x: box.l, w: box.r - box.l, top: y, bot: bleedB, cols: nc(4, 2), rules: false, gap: 44, size: bodyS * 1.05, lead: 1.32}); }
    },
    spread() {
      const below = card.v > .5, hd = headline({k: wide ? .42 : .7, al: card.v > .75 ? 'l' : 'c', above: roomTop() * (wide ? .7 : below ? .7 : .42), below: (box.b - hero.y - hero.h) * (wide ? .5 : below ? .3 : .42), maxW: card.v > .75 ? box.r - hero.x : box.r - box.l}); let y = hd.bottom + 34;
      if (below) { y = deck(y, {s: wide ? 32 : 40, k: 'instri'}) + 24; if (box.b - y > 120) picture(-10, y, W + 20, H - y + 10, card.scene); if (hd.top - box.t > 60) { kicker(box.t + 20, {s: 25, c: red}); if (hd.top - box.t > 260) columns({x: box.l, w: box.r - box.l, top: box.t + 60, bot: hd.top - 44, cols: nc(4, 2), rules: false, up: true, gap: 44}); } }
      else { if (hd.top - box.t > 90) picture(-10, -10, W + 20, hd.top - 34, card.scene); y = deck(y, {s: wide ? 32 : 40, k: 'instri'}) + 26; columns({x: box.l, w: box.r - box.l, top: y, bot: bleedB, cols: nc(4, 2), rules: false, drop: bleedB - y > 160, gap: 44, size: bodyS * 1.05, lead: 1.32}); }
    },
    sidebar() {
      const right = card.v > .5, sw = (box.r - box.l) * (wide ? .2 : .27), sx = right ? box.r - sw : box.l, mx = right ? box.l : box.l + sw + 34, mw = box.r - box.l - sw - 34, hd = headline({k: wide ? .46 : .7, al: 'l', above: roomTop() * (wide ? .7 : .5), below: (box.b - hero.y - hero.h) * (wide ? .5 : .4), maxW: box.r - hero.x}); if (hd.top - box.t > 70) { rule(box.l, box.r, box.t, 4); folio(box.t + 32); if (hd.top - box.t > 220) { if (card.pic) picture(box.l, box.t + 54, box.r - box.l, hd.top - box.t - 96, card.scene); else columns({x: box.l, w: box.r - box.l, top: box.t + 56, bot: hd.top - 40, cols: nc(6, 4), up: true}); } }
      const y = hd.bottom + 38; if (box.b - y > 110) { rule(box.l, box.r, y - 6, 1.6); pap.fillStyle = 'rgba(40,34,24,.07)'; pap.fillRect(sx - 10, y + 8, sw + 20, H - y); txt(small(card.kicker), sx, y + 44, 'interb', 24, {c: red, max: sw}); if (card.deck) { const L = wrap(small(card.deck).split(' '), 'newsl', 30, sw); L.forEach((t, i) => txt(t, sx, y + 86 + i * 35, 'newsl', 30)); columns({x: sx, w: sw, top: y + 104 + L.length * 35, bot: bleedB, cols: 1, k: 'inter', size: bodyS * .82, justify: false, rules: false, lead: 1.4}); } columns({x: mx, w: mw, top: y + 14, bot: bleedB, cols: nc(4, 2)}); }
    },
    image() { /* a real article the user brought in: the printed word itself is scaled and moved onto the anchor */
      const im = IMAGES.get(card.img), b = card.box; pap.fillStyle = '#b9b2a4'; pap.fillRect(0, 0, W, H); if (!im || !b) return; const z = Math.min(W * frac / b.w, H * .42 / b.h), x = hero.cx - (b.x + b.w / 2) * z, y = hero.cy - (b.y + b.h / 2) * z; pap.save(); pap.shadowColor = 'rgba(20,16,10,.5)'; pap.shadowBlur = 40 * (pap.K || 1); pap.imageSmoothingQuality = 'high'; pap.drawImage(im, x, y, im.naturalWidth * z, im.naturalHeight * z); pap.restore(); Object.assign(hero, {x: hero.cx - b.w * z / 2, y: hero.cy - b.h * z / 2, w: b.w * z, h: b.h * z, printed: true}); used.head = card.text;
    }
  };
  LAY[T.L]();

  /* ---- the word itself, always printed last and always clear ---- */
  if (card.misreg && !hero.printed && !T.copy && T.L !== 'journal') { g.globalAlpha = .4; drawHero(g, hero, red, card.misreg * 3.2, card.misreg * 1.7); g.globalAlpha = 1; }
  if (!hero.printed) drawHero(g, hero, inkC);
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
const scratch = {}, IMAGES = new Map();
const getScratch = (id, w, h, read) => { let c = scratch[id]; if (!c || c.width !== w || c.height !== h) c = scratch[id] = mk(w, h, read); const g = c.g; if (g.reset) g.reset(); else c.width = w; return c; };
/* The sheet and its ink get a new canvas for every page. Browsers smooth dots and type slightly differently on a
   canvas that has been used before, and the same page must print the same way in the preview and in every export. */
const newSheet = (w, h) => mk(w, h, true);
function blurred(src, rad, id) { /* repeated halving, identical in every browser (no canvas filter needed) */
  let w = src.width, h = src.height, cur = src, f = 1, i = 0; const to = Math.max(1, rad); while (f * 2 <= to + .01) { w = Math.max(1, Math.round(w / 2)); h = Math.max(1, Math.round(h / 2)); const c = getScratch(id + i++, w, h); c.g.imageSmoothingEnabled = true; c.g.drawImage(cur, 0, 0, w, h); cur = c; f *= 2; }
  if (to / f > 1.05) { w = Math.max(1, Math.round(src.width / to)); h = Math.max(1, Math.round(src.height / to)); const c = getScratch(id + i, w, h); c.g.drawImage(cur, 0, 0, w, h); cur = c; } return cur; }

function bake(card, asp, s, cfg) {
  const A = ASPECTS[asp], w = Math.round(A.w * s), h = Math.round(A.h * s), t = tiles();
  const ink = newSheet(w, h), pap = newSheet(w, h); ink.g.setTransform(s, 0, 0, s, 0, 0); pap.g.setTransform(s, 0, 0, s, 0, 0); pap.g.K = s;
  const pg = makePage(card, asp, cfg, ink.g, pap.g), {hero, T, W, H} = pg, P1 = PAPERS[card.paper || T.p] || PAPERS[T.p], P = P1 === PAPERS.screen ? P1 : {...P1, fox: P1.fox * (1 + (cfg.age - 50) / 40 * (cfg.age > 50 ? 1.2 : 1)) + Math.max(0, cfg.age - 60) / 90, wear: P1.wear * (.6 + cfg.age / 125)}, pal = PALETTES[cfg.palette] || PALETTES.archive, r = rng(hash(card.seed, 'print'));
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
const DEFAULTS = {v: 2, word: 'Momentum', caps: 'auto', context: '', excludes: '', reading: '', useAs: 'auto', mode: 'generated', count: 0, mix: 60, lang: 'en', region: 'any', from: '', to: '', safe: true, articles: [], sites: [], approved: false, seed: 937, look: 0, move: 0, styles: Object.keys(STYLES), random: 80, age: 50, motion: 'classic', motionAmt: 50, anchor: 'centre', aspect: '9:16', size: {w: 3350, h: 1080}, duration: 8, fps: 30, cps: 12, ramp: true, heroSize: 76, heroX: 0, heroY: 0, upper: false, groups: Object.keys(GROUPS), variation: 100, texture: 60, grain: 35, camera: 35, highlight: 30, palette: 'archive', accent: '#a63a2e', marker: '#ecd159', title: true, titleFont: 'anton', reduced: false, custom: [], customOnly: false, locks: {}, removed: [], excluded: [], edits: {}};
function timing(cfg) {
  const total = Math.max(1, Math.round(cfg.duration * cfg.fps)), tl = cfg.title ? Math.round(clamp(cfg.duration / 8, .35, 2) * cfg.fps) : 0, end = Math.max(1, total - tl), starts = []; let ph = 1, rate = 1;
  const cap = cfg.reduced ? 5 : 99;
  for (let f = 0; f < end; f++) { if (ph >= 1 - 1e-9) { starts.push(f); ph -= 1; }
    const p = f / end * .875; let r = 12; if (cfg.ramp) r = p < .1875 ? lerp(3, 4, p / .1875) : p < .5 ? lerp(5, 8, (p - .1875) / .3125) : p < .8125 ? lerp(10, 12, (p - .5) / .3125) : 13; rate = Math.min(r * cfg.cps / 12, cap); ph += rate / cfg.fps; }
  /* never leave a sliver of a page before the title card */
  if (starts.length > 1 && end - starts[starts.length - 1] < .75 * Math.floor(cfg.fps / rate)) starts.pop();
  return {total, end, starts, titleAt: tl ? end : -1};
}
/* What each cut says. Articles come first, in the user's order; the writer or the text pack
   fills any gap, except when the user asked for authentic material only. */
function items(cfg, n) {
  use(cfg); const ok = t => split(cfg.edits[t] ?? t), out = cfg.articles.filter(a => a.format === 'image' ? IMAGES.has(a.img) : ok(a.text)), mine = !out.length ? cfg.custom.filter(ok) : [];
  out.push(...mine.map(t => ({id: 'm' + hash(t).toString(36), text: t, format: 'headline', kind: 'manual'}))); const strict = cfg.articles.length ? cfg.mode === 'authentic' || cfg.mode === 'hybrid' || cfg.count > 0 : cfg.customOnly && mine.length;
  if (out.length >= n || (out.length && strict)) return out; const have = new Set(out.map(a => Writer.key(a.text))), pats = Array.from({length: n}, (_, i) => i % 8 === 2 || i % 8 === 5 ? 'sentence' : 'headline'); let more;
  if (CONTENT.themed) { const r = rng(hash(cfg.seed, 'pack')), bags = {}, bag = (id, l) => { const b = bags[id] ||= {i: 0, l: []}; if (b.i >= b.l.length) { b.l = shuffle(l, r); b.i = 0; } return b.l[b.i++]; }; more = pats.map((f, i) => { const act = clamp(Math.floor(i / n * 3), 0, 2), t = bag(f + act, (f === 'sentence' ? CONTENT.passages : CONTENT.headlines)[act].filter(ok)); return {id: 'p' + hash(t).toString(36), text: t, format: f, kind: 'generated', type: f === 'sentence' ? 'Article text' : 'Feature'}; }); }
  else more = Writer.write(WORD.m, Math.min(n + out.length, 400), cfg.seed, cfg.caps, pats.concat(pats).slice(0, n + out.length));
  for (const a of more) { if (out.length >= n) break; if (!have.has(Writer.key(a.text))) { have.add(Writer.key(a.text)); out.push(a); } } return out;
}
const lookSeed = cfg => cfg.look || hash(cfg.seed, 'look') % 999983, moveSeed = cfg => cfg.move || hash(cfg.seed, 'move') % 999983;
const niceDate = d => { const m = /^(\d{4})(?:-(\d\d))?(?:-(\d\d))?/.exec(d || ''); return m ? [m[3] && +m[3], m[2] && 'January February March April May June July August September October November December'.split(' ')[m[2] - 1], m[1]].filter(Boolean).join(' ') : ''; };
const clipWords = (t, n) => { const w = t.split(' '); return w.length <= n ? t : w.slice(0, n).join(' ').replace(/[,;:–-]$/, '') + '…'; };
const REAL = new Set('vintagenews broadsheet clipping magazine literary photocopy archive newsletter swiss minimal tabloid digital academic spread sidebar'.split(' ')), REALP = new Set('pullquote bookpage letter hicopy magazine digital literary'.split(' '));
/* How each cut looks. Several candidates are drawn up for every cut and the one least like its neighbours wins. */
function build(cfg) {
  use(cfg); const tm = timing(cfg), n = tm.starts.length, list = items(cfg, n), L0 = lookSeed(cfg), groups = new Set(cfg.groups.length ? cfg.groups : Object.keys(GROUPS)), on = new Set(cfg.styles.flatMap(s => STYLES[s]?.[1] || [])), ex = new Set(cfg.excluded), notEx = t => !ex.has(t), jit = cfg.random / 100;
  const all = Object.keys(TPL).filter(k => !TPL[k].hidden), usable = k => TPL[k].f.some(f => groups.has(FONTS[f].g)), pick = f => { const [a, b, c] = [k => on.has(k) && usable(k) && f(k), k => usable(k) && f(k), f]; for (const t of [a, b, c]) { const l = all.filter(t); if (l.length) return l; } return all; };
  const pools = {h: pick(k => !TPL[k].src), p: pick(k => TPL[k].src || TPL[k].L === 'mag'), rh: pick(k => REAL.has(k)), rp: pick(k => REALP.has(k))};
  const bags = {}, bag = (id, l) => { const b = bags[id] ||= {i: 0, l: [], r: rng(hash(L0, 'bag', id))}; if (b.i >= b.l.length) { const last = b.l[b.l.length - 1]; b.l = shuffle(l.filter(notEx).length ? l.filter(notEx) : l, b.r); if (b.l.length > 1 && b.l[0] === last) b.l.push(b.l.shift()); b.i = 0; } return b.l[b.i++]; };
  /* small print follows the words, not the look, so new visuals never change what is said */
  const says = {}, say = (id, l, i) => { const k = id + l.length; says[k] ||= shuffle(l, rng(hash(cfg.seed, 'say', id))); let q = i % says[k].length, t = 0; while (ex.has(says[k][q]) && t++ < l.length) q = (q + 1) % l.length; return says[k][q]; }, own = CONTENT.own || 0, bodyIdx = CONTENT.body.map((t, i) => i).filter(i => notEx(CONTENT.body[i])), ownIdx = bodyIdx.filter(i => i < own), restIdx = bodyIdx.filter(i => i >= own);
  const cards = [], used = {tpl: {}, font: {}, paper: {}}; let held = '';
  for (let i = 0; i < n; i++) { const it = list[i % list.length]; if (!it) break; const L = cfg.locks[i]; if (L && (L.aid === it.id || !cfg.articles.length)) { cards.push(L); continue; }
    const real = it.kind === 'authentic' && it.format !== 'image', p1 = cards[i - 1], p2 = cards[i - 2], p3 = cards[i - 3]; let best = null, bs = -1e9;
    if (it.format === 'image') { const q = rng(hash(L0, 'img', i)); best = {tpl: 'image', font: 'oldstd', paper: 'scan', q: hash(L0, 'img', i), cs: 'A', v: q()}; }
    else for (let c = 0; c < 9; c++) { const seed = hash(L0, 'look', i, c), q = rng(seed), P = pools[(real ? 'r' : '') + (it.format === 'sentence' ? 'p' : 'h')], tpl = q.pick(it.journal ? ['academic', 'literary', 'photocopy', 'minimal', 'newsletter', 'broadsheet'] : P), T = TPL[tpl], fs = T.f.filter(f => groups.has(FONTS[f].g)), F = fs.length ? fs : T.f; let font = q.pick(F); if (held && F.includes(held) && q() * 100 > cfg.variation) font = held;
      const st = STOCK[T.L] || [T.p], paper = T.p === 'copy' || q() > jit ? T.p : q.pick(st), v = q(); let s = q() * .5; const same = (p, k) => p && !p.isTitle && p[k];
      if (p1) { if (p1.tpl === tpl) s -= 6; if (TPL[p1.tpl].L === T.L) s -= 2.6; if (p1.font === font && cfg.variation > 20) s -= 4; if (FONTS[p1.font].g === FONTS[font].g) s -= 1; if (p1.paper === paper) s -= .7; } if (p2) { if (p2.tpl === tpl) s -= 2.5; if (p2.font === font) s -= 1; if (p2.paper === paper && p1.paper !== paper) s -= .8; } if (p3) { if (p3.tpl === tpl) s -= 1.4; if (p3.font === font) s -= .5; }
      s -= (used.tpl[tpl] || 0) * .55 + (used.font[font] || 0) * .35 + (used.paper[paper] || 0) * .06; if (s > bs) { bs = s; best = {tpl, font, paper, v, q: seed, cs: real ? (T.cs === 'U' || (T.cs.includes('U') && q() < .3) ? 'U' : 'A') : it.format === 'sentence' ? (tpl === 'hicopy' && q() < .5 ? 'U' : 'S') : it.kind === 'generated' ? q.pick([...T.cs]) : q.pick([...T.cs])}; } }
    const q = rng(hash(best.q, 'more')), k = i, T = TPL[best.tpl]; used.tpl[best.tpl] = (used.tpl[best.tpl] || 0) + 1; used.font[best.font] = (used.font[best.font] || 0) + 1; used.paper[best.paper] = (used.paper[best.paper] || 0) + 1; held = best.font;
    const body = [ownIdx.length ? ownIdx[(i * 3 + hash(cfg.seed, 'own') % ownIdx.length) % ownIdx.length] : null, ownIdx.length > 1 ? ownIdx[(i * 3 + 1 + hash(cfg.seed, 'own') % ownIdx.length) % ownIdx.length] : null].filter(x => x !== null); for (let j = 0; body.length < 14 && j < 40; j++) { const src = restIdx.length ? restIdx : bodyIdx; if (!src.length) { body.push(0); break; } const x = src[(hash(cfg.seed, 'body') + i * 5 + j) % src.length]; if (!body.includes(x) || j > 24) body.push(x); }
    const c = {uid: L0 + '.' + i, aid: it.id, seed: best.q, tpl: best.tpl, font: best.font, paper: best.paper, src: it.format === 'sentence' ? 'p' : 'h', text: it.text, cs: best.cs, deck: say('deck', CONTENT.decks, k), kicker: say('kick', CONTENT.kickers, k), mast: say('mast', CONTENT.mastheads, k), folio: say('fol', CONTENT.folios, k), note: say('note', CONTENT.notes, k), scene: bag('scene', CONTENT.scenes), body, v: best.v, pic: q() < .62, markRoll: q(), mark: q.pick(['hl', 'hl', 'ul', 'circ']), noteOn: q() < .4, misreg: q() < .16 * (.4 + jit) ? (q() < .5 ? -1 : 1) : 0, keystone: q.r(-1, 1) * (.4 + .75 * jit), bend: q.r(-1, 1) * (.4 + .75 * jit), light: q(), window: q() < .28, foldRoll: T.L === 'digital' ? 1 + q() : q(), edge: T.L === 'digital' ? '' : q() < .16 * (.4 + jit * .8) ? 'top' : q() < .12 * (.4 + jit * .8) ? 'bottom' : '', tone: q.r(-1, 1) * jit, bs: 1 + q.r(-.09, .13) * jit, cv: q() < .5 * jit ? q.pick([-1, 1]) : 0};
    c.cap = CONTENT.captions[c.scene]?.length ? say('cap' + c.scene, CONTENT.captions[c.scene], k) : '';
    if (it.format === 'image') Object.assign(c, {img: it.img, box: it.box, real: 1, mast: it.pub || '', folio: '', deck: '', kicker: ''});
    /* an authentic page shows its real source and nothing invented */
    if (real) Object.assign(c, {real: 1, mast: it.pub, folio: niceDate(it.date) || it.pub, kicker: it.journal ? 'Journal article' : 'As published', deck: it.format === 'headline' && it.around ? clipWords(it.around.split(/(?<=[.!?])\s/)[0], 22) : '', cap: '', noteOn: false});
    cards.push(c); }
  if (tm.titleAt >= 0) { cards.push({uid: 'title', seed: hash(L0, 'title'), tpl: 'title', font: cfg.titleFont, src: 'h', text: WORD.f.T, cs: 'U', deck: '', kicker: '', mast: '', folio: '', body: [0], v: .5, markRoll: 1, keystone: 0, bend: 0, light: .15, window: false, foldRoll: 1, edge: '', isTitle: true}); tm.starts.push(tm.titleAt); }
  const seq = {cards, starts: tm.starts, total: tm.total, titleAt: tm.titleAt, items: list, look: L0, move: moveSeed(cfg), code: cfg.look || cfg.move ? [cfg.seed, lookSeed(cfg), moveSeed(cfg)].join('-') : String(cfg.seed)}; seq.moves = choreograph(cfg, seq); return seq;
}
/* A short description of a film, used to compare it with earlier ones */
const signature = seq => { const c = seq.cards.filter(x => !x.isTitle); return {tpl: c.map(x => x.tpl), font: c.map(x => x.font), paper: c.map(x => x.paper), move: seq.moves.map(m => m.k), words: [...new Set(c.map(x => Writer.key(x.text)))], shapes: c.map(x => Writer.structure(x.text, WORD.m.word))}; };
const cardAt = (seq, f) => { let lo = 0, hi = seq.starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; seq.starts[m] <= f ? lo = m : hi = m - 1; } return lo; };

/* =====================================================================
   MOTION
   How each page arrives. An entrance only uses the first part of a cut. From the frame it lands
   until the next cut the page is untransformed, so the word is back on its anchor to the subpixel.
   Most entrances are built around the word itself, so it never leaves the anchor at all.
   ===================================================================== */
const MOVES = {cut:{n:'Hard cut', d:0}, slide:{n:'Paper slides in', d:.2, off:1}, drop:{n:'Paper drops', d:.2}, flip:{n:'Page flips', d:.24}, torn:{n:'Torn clipping appears', d:.2}, stack:{n:'Paper stacks', d:.2, off:1}, push:{n:'Camera push-in', d:.22}, pull:{n:'Camera pull-out', d:.26}, copier:{n:'Photocopier reveal', d:.26}, stop:{n:'Stop-motion paper', d:.25, off:1}, rotate:{n:'Turns into place', d:.2}, whip:{n:'Whip pan', d:.17, off:1}, scan:{n:'Scanner reveal', d:.26}, unfold:{n:'Paper unfolds', d:.26}, turn:{n:'Magazine page turn', d:.28}};
const MOTIONS = {classic:{n:'Classic Match Cut', t:'Clean, instant cuts', w:{cut:1}}, chaos:{n:'Organised Chaos', t:'Energetic, varied paper', w:{slide:3, drop:2, torn:2, stack:3, rotate:2, whip:2, flip:1, unfold:1, stop:1, cut:2}, amp:1.25}, cinematic:{n:'Cinematic', t:'Controlled depth', w:{push:3, pull:3, drop:1.5, turn:1, scan:.6, rotate:.8, cut:3}, amp:.7, slow:1.5}, vintage:{n:'Vintage Archive', t:'Aged, analogue movement', w:{scan:2, copier:2, unfold:2, torn:2, flip:1, stop:1, stack:1, cut:3}, amp:.85}, editorial:{n:'Editorial', t:'Magazine transitions', w:{turn:3, slide:2, push:2, pull:1.4, scan:1, cut:3}, amp:.8, slow:1.15}, stop:{n:'Stop Motion', t:'Tactile, frame by frame', w:{stop:5, stack:2, torn:2, rotate:1.5, unfold:1, cut:2}, amp:1, step:12}, all:{n:'Randomise All', t:'A curated mix of everything', w:Object.fromEntries(Object.keys(MOVES).map(k => [k, 1]))}};
function choreograph(cfg, seq) {
  const M = MOTIONS[cfg.motion] || MOTIONS.classic, r = rng(hash(seq.move, 'motion', cfg.motion)), amt = cfg.motionAmt / 100, out = [], count = {};
  for (let i = 0; i < seq.cards.length; i++) { const len = (seq.starts[i + 1] ?? seq.total) - seq.starts[i], calm = cfg.reduced; let k = 'cut', bs = -9; const roll = r();
    if (i && !(cfg.motion === 'classic') && amt > 0) for (const m in M.w) { if (calm && !['cut', 'push', 'pull', 'scan', 'copier'].includes(m)) continue; const w = m === 'cut' ? M.w.cut * (1.7 - amt * 1.4) : M.w[m]; let s = Math.log(Math.max(.05, w)) * .9 - Math.log(-Math.log(r() * .999 + .0005)); const a = out[i - 1]?.k, b = out[i - 2]?.k, c = out[i - 3]?.k; if (a === m) s -= m === 'cut' ? 1 : 9; if (b === m) s -= m === 'cut' ? .4 : 2.2; if (c === m && m !== 'cut') s -= 1; s -= (count[m] || 0) * .12 / w; if (s > bs) { bs = s; k = m; } }
    if (seq.cards[i].isTitle && k !== 'cut') k = ['push', 'pull', 'drop', 'unfold', 'scan'].filter(x => M.w[x])[0] || 'cut';
    const want = MOVES[k].d * (M.slow || 1) * (.7 + .6 * amt) * cfg.fps * (r.r(.85, 1.15)), land = k === 'cut' ? 0 : Math.max(0, Math.min(Math.round(want), Math.floor(len * .55), len - 2)); if (land < 1) k = 'cut'; count[k] = (count[k] || 0) + 1;
    out.push({k, land: k === 'cut' ? 0 : land, dir: r.i(4), side: roll < .5 ? -1 : 1, amp: (.45 + 1.1 * amt) * (M.amp || 1) * (calm ? .5 : 1), step: M.step || (k === 'stop' ? 12 : 0), seed: hash(seq.move, i)}); }
  /* avoid the same direction twice running */
  for (let i = 1; i < out.length; i++) if (MOVES[out[i].k].off && MOVES[out[i - 1].k].off && out[i].dir === out[i - 1].dir) out[i].dir = (out[i].dir + 1 + (out[i].seed & 1)) % 4; return out;
}
/* Where the incoming word is, k frames into a cut, relative to its anchor. All zero once landed. */
function pose(mv, k, fps, W, H) {
  const Z = {x: 0, y: 0, rot: 0, sx: 1, sy: 1, t: 1}; if (!mv || k >= mv.land) return Z; let t = (k + 1) / (mv.land + 1); if (mv.step) { const q = Math.max(1, Math.round(fps / mv.step)); t = (Math.floor(k / q) * q + 1) / (mv.land + 1); } const e = 1 - (1 - t) ** 3, o = 1 - e, a = mv.amp, D = [[-1, 0], [1, 0], [0, -1], [0, 1]][mv.dir];
  switch (mv.k) {
    case 'slide': return {...Z, t, x: D[0] * W * 1.04 * o, y: D[1] * H * 1.04 * o, rot: mv.side * .03 * a * o};
    case 'stack': return {...Z, t, x: D[0] * W * .5 * o * a, y: (D[1] || .5) * H * .42 * o * a, rot: mv.side * .1 * a * o, sx: 1 + .03 * o, sy: 1 + .03 * o};
    case 'whip': return {...Z, t, x: mv.side * W * 1.15 * o, y: 0};
    case 'drop': return {...Z, t, rot: mv.side * .05 * a * o, sx: 1 + .34 * a * o, sy: 1 + .34 * a * o};
    case 'push': return {...Z, t, sx: 1 - .2 * a * o, sy: 1 - .2 * a * o};
    case 'pull': return {...Z, t, sx: 1 + .28 * a * o, sy: 1 + .28 * a * o};
    case 'rotate': return {...Z, t, rot: mv.side * .17 * a * o, sx: 1 + .08 * o, sy: 1 + .08 * o};
    case 'stop': { const r = rng(hash(mv.seed, Math.round(t * 1000))); return {...Z, t, x: r.r(-1, 1) * W * .06 * a * (1 - t), y: r.r(-1, 1) * H * .05 * a * (1 - t), rot: r.r(-1, 1) * .07 * a * (1 - t), sx: 1 + .02 * (1 - t), sy: 1 + .02 * (1 - t)}; }
    case 'flip': return {...Z, t, sx: t < .5 ? 0 : Math.sin((t - .5) * Math.PI)};
    default: return {...Z, t}; }
}
/* One video frame: the outgoing page, the incoming page, a camera move pinned to the word, then film grain. */
function compose(g, page, seq, f, s, asp, cfg, prev) {
  const {w: W, h: H} = ASPECTS[asp], w = W * s, h = H * s, cam = cfg.camera / 100, tm = f / cfg.fps, p = seq.total > 1 ? f / (seq.total - 1) : 0, e = p * p * (3 - 2 * p), rot = cam * .0045 * Math.sin(tm * .9 + .4), z = 1 + cam * .055 * e + Math.abs(rot) * 2, cx = page.hero.cx * s, cy = page.hero.cy * s, i = cardAt(seq, f), k = f - seq.starts[i], mv = seq.moves?.[i], P = prev && mv && k < mv.land ? pose(mv, k, cfg.fps, W, H) : null;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.beginPath(); g.rect(0, 0, w, h); g.clip();
  if (cam > 0) { g.translate(cx, cy); g.rotate(rot); g.scale(z, z); g.translate(-cx, -cy); }
  const put = (pg, q = {}, shade) => { g.save(); g.translate(cx + (q.x || 0) * s, cy + (q.y || 0) * s); if (q.rot) g.rotate(q.rot); g.scale(q.sx ?? 1, q.sy ?? 1); g.translate(-cx, -cy); if (shade) { g.shadowColor = `rgba(12,9,5,${shade})`; g.shadowBlur = 60 * s; g.shadowOffsetY = 22 * s; } g.drawImage(pg, 0, 0, w, h); g.restore(); };
  if (!P) put(page);
  else { const o = 1 - (1 - (1 - P.t) ** 3), r = rng(mv.seed), dark = a => { g.fillStyle = `rgba(14,11,7,${a})`; g.fillRect(-w, -h, w * 3, h * 3); };
    switch (mv.k) {
      case 'slide': case 'stack': case 'stop': case 'rotate': case 'push': put(prev, mv.k === 'push' ? {sx: 1.02, sy: 1.02} : {}); dark(.16 * P.t); put(page, P, .55); break;
      case 'whip': { const n = 5, d = -mv.side * W * 1.15 * (1 - Math.abs(P.x) / (W * 1.15)); for (let j = 0; j < n; j++) { g.globalAlpha = 1 / (j + 1); const sm = (j - 2) * Math.min(W * .02, Math.abs(P.x) * .1); put(prev, {x: d + sm}); put(page, {x: P.x + sm}); } g.globalAlpha = 1; break; }
      case 'drop': case 'pull': put(prev); put(page, P, .5); break;
      case 'flip': g.fillStyle = '#b3aa98'; g.fillRect(-w, -h, w * 3, h * 3); P.t < .5 ? put(prev, {sx: Math.max(.02, Math.cos(P.t * Math.PI))}) : put(page, {sx: Math.max(.02, P.sx)}); dark(.14 * Math.sin(P.t * Math.PI)); break;
      case 'scan': case 'copier': { const c = mv.k === 'copier', v = c || mv.dir > 1, back = mv.side < 0, q = (back ? 1 - P.t : P.t); put(prev); g.save(); g.beginPath(); v ? g.rect(-w, back ? q * h : -h, w * 3, back ? h * 2 : h + q * h) : g.rect(back ? q * w : -w, -h, back ? w * 2 : w + q * w, h * 3); g.clip(); put(page); g.restore(); const bw = (c ? .16 : .05) * (v ? h : w), at = q * (v ? h : w), G = v ? g.createLinearGradient(0, at - bw, 0, at + bw) : g.createLinearGradient(at - bw, 0, at + bw, 0), lum = c ? '255,253,240' : '225,240,235'; G.addColorStop(0, `rgba(${lum},0)`); G.addColorStop(.5, `rgba(${lum},${cfg.reduced ? .2 : c ? .5 : .55})`); G.addColorStop(1, `rgba(${lum},0)`); g.fillStyle = G; v ? g.fillRect(-w, at - bw, w * 3, bw * 2) : g.fillRect(at - bw, -h, bw * 2, h * 3); break; }
      case 'torn': { put(prev); dark(.14); const b = page.hero, q = P.t * P.t, X = (b.w * .56 + (W * .8 - b.w * .56) * q) * s, Y = (b.h * .8 + H * .03 + (H * .8 - b.h * .8) * q) * s, N = 46, pt = grow => { g.beginPath(); const rr = rng(mv.seed); for (let j = 0; j < N; j++) { const a = j / N * Math.PI * 2, sq = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), jag = 1 + rr.r(-.035, .035); const x = cx + Math.cos(a) / sq * X * jag * grow, y = cy + Math.sin(a) / sq * Y * jag * grow; j ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); }; g.save(); g.shadowColor = 'rgba(12,9,5,.55)'; g.shadowBlur = 40 * s; g.shadowOffsetY = 14 * s; g.fillStyle = '#f4f0e6'; pt(1.02); g.fill(); g.restore(); g.save(); pt(1); g.clip(); put(page); g.restore(); break; }
      case 'unfold': { put(prev); dark(.18 * P.t); const b = page.hero, y0 = Math.max(0, (b.cy - b.h / 2 - H * .07)) * s, y1 = Math.min(H, b.cy + b.h / 2 + H * .07) * s, a = Math.min(1, P.t * 1.7), c = Math.max(0, (P.t - .3) / .7), sw = page.width / w, sh = page.height / h, strip = (sy, ey, k2, up) => { const d = (ey - sy) * Math.sin(k2 * Math.PI / 2); if (d < 1) return; g.drawImage(page, 0, sy * sh, page.width, (ey - sy) * sh, 0, up ? ey - d : sy, w, d); g.fillStyle = `rgba(14,11,7,${.38 * (1 - k2)})`; g.fillRect(0, up ? ey - d : sy, w, d); }; g.save(); g.shadowColor = 'rgba(12,9,5,.5)'; g.shadowBlur = 50 * s; g.drawImage(page, 0, y0 * sh, page.width, (y1 - y0) * sh, 0, y0, w, y1 - y0); g.restore(); strip(0, y0, a, true); strip(y1, h, c, false); break; }
      case 'turn': { put(page); const back = mv.side < 0, q = 1 - (1 - P.t) ** 2, x = (back ? q : 1 - q) * w, cw = w * .2 * Math.sin(Math.min(1, q + .12) * Math.PI) + 2; g.save(); g.beginPath(); back ? g.rect(x, -h, w * 2, h * 3) : g.rect(-w, -h, w + x, h * 3); g.clip(); put(prev); g.restore(); const a0 = back ? x - cw : x, G = g.createLinearGradient(back ? x : x, 0, back ? x - cw : x + cw, 0); G.addColorStop(0, '#8d8678'); G.addColorStop(.28, '#e9e3d5'); G.addColorStop(.7, '#d5cdbc'); G.addColorStop(1, '#a39b8b'); g.save(); g.shadowColor = 'rgba(12,9,5,.5)'; g.shadowBlur = 50 * s; g.fillStyle = G; g.fillRect(a0, -h * .05, cw, h * 1.1); g.restore(); break; }
      default: put(page); } }
  g.restore();
  if (cfg.grain > 0) { const tk = Math.floor(tm * 24 + 1e-6), r = rng(hash(seq.look ?? cfg.seed, 'grain', tk)), tile = tiles().grain[tk & 3], D = N * s * 1.15, ox = -Math.floor(r() * D), oy = -Math.floor(r() * D); g.save(); g.globalAlpha = Math.min(1, cfg.grain / 100 * .42 * (s < .7 ? 1.35 : 1)); for (let y = oy; y < h; y += D) for (let x = ox; x < w; x += D) g.drawImage(tile, x, y, D, D); g.restore(); }
}
return {ASPECTS, LIMIT, fitSize, FONTS, GROUPS, TPL, PALETTES, STYLES, MOTIONS, MOVES, IMAGES, meaning, items, signature, pose, widthFor, get content() { return CONTENT; }, DEFAULTS, loadFonts, build, bake, compose, cardAt, inspect, split, use, word: k => WORD.f[k], clamp, mk, hash, fitHero, optical, TEXTFONTS};
})();
