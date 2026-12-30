/* =====================================================================
   WORDS
   Meaning:  works out what the word is meant to mean, and scores text against it.
   Writer:   original headlines from the pattern bank, seeded and varied.
   Items:    one article = {id, text, format, kind, ...}. kind is authentic, adapted, generated or manual.
   ===================================================================== */
const WRITER_BANK = `/*WRITER*/`;
const Rand = (() => {
  const hash = (...a) => { let h = 2166136261; for (const c of a.join('|')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return h >>> 0; };
  const rng = seed => { let a = seed >>> 0; const f = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; f.r = (lo, hi) => lo + (hi - lo) * f(); f.i = n => Math.floor(f() * n); f.pick = l => l[Math.floor(f() * l.length)]; return f; };
  return {hash, rng};
})();

const Meaning = (() => {
/* Word stems for each reading. A stem matches the start of a word. */
const D = {
  faith: {n: 'Faith and church', tone: 'hopeful, warm and reverent', cat: ['Faith-based publications', 'Community newspapers', 'Magazines'], people: ['churches', 'new believers', 'families'],
    v: 'church jesus christ god gospel faith believ salvation saved baptis baptiz revival spiritual prayer pray worship pastor minist congregation disciple evangel mission missionar holy bible scripture soul souls testimon crusade outreach convert awaken repent grace redemption kingdom sermon altar heaven lord christian easter resurrect denominat vicar priest parish'},
  farming: {n: 'Farming and food', tone: 'earthy, seasonal and grateful', cat: ['Farming and industry press', 'Local newspapers', 'Food magazines'], people: ['growers', 'farm families', 'communities'],
    v: 'farm farmer farming crop crops grain wheat barley corn maize soy vineyard grape wine orchard fruit apple potato vegetable tractor combine paddock field fields soil yield agricultur grower rural livestock cattle beef dairy bushel hectare acre season planting sowing silage produce horticultur irrigation garden seed pumpkin olive honey fisher fishing rain drought'},
  business: {n: 'Business and innovation', tone: 'confident, energetic and clear', cat: ['Business press', 'Industry publications', 'Technology magazines'], people: ['founders', 'teams', 'customers'],
    v: 'business startup start-up founder company compan market investor invest funding venture revenue growth product customer brand econom innovat technolog tech entrepreneur leader leadership strateg sales team industry capital launch enterprise ipo ai software retail manufactur export hiring workforce ceo career productiv scale'},
  personal: {n: 'Personal change', tone: 'honest, tender and brave', cat: ['Human interest', 'Wellbeing magazines', 'Community newspapers'], people: ['ordinary people', 'families', 'friends'],
    v: 'life lives myself yourself self heal healing recover recovery sober addict courage fear anxiety hope journey overcom adversity resilien transform letting mind mindful growth habit happiness happier joy love forgiv confiden therapy grief trauma strength purpose peace stronger freedom change changed learn learned choose brave feel feeling body rest'},
  sport: {n: 'Sport', tone: 'fast, loud and proud', cat: ['Sports pages', 'Local newspapers'], people: ['players', 'fans', 'clubs'], v: 'sport team match game season coach player goal league cup final score win winning champion football cricket rugby tennis basketball athlete stadium fans tournament'},
  arts: {n: 'Arts and culture', tone: 'curious and expressive', cat: ['Culture magazines', 'Reviews'], people: ['artists', 'audiences'], v: 'art artist music album song film movie theatre festival exhibition gallery novel book author poet dance painting museum concert band director photograph'},
  civic: {n: 'Civic life and rights', tone: 'serious and principled', cat: ['National newspapers', 'Independent journalism'], people: ['citizens', 'campaigners'], v: 'rights religious press medical movement independence liberty civil justice legal liberties law court government president parliament senate congress election vote speech press protest constitution democra activist prison political policy citizen'},
  general: {n: 'General', tone: 'clear and curious', cat: ['Newspapers', 'Magazines', 'Community newspapers'], people: ['neighbours', 'families'], v: 'community people story town city local family friends neighbour neighbor world home work together event school'}
};
const STEMS = Object.fromEntries(Object.entries(D).map(([k, d]) => [k, d.v.split(' ')]));
const BANK = {faith: 'faith', farming: 'farming', business: 'business', personal: 'personal'};
/* the likeliest reading when nobody has said */
const DEFAULT = {farming: 'harvest crop seed soil orchard', faith: 'revival salvation gospel grace jesus god christ worship prayer pentecost easter resurrection risen baptism faith amen hallelujah church kingdom awakening disciple', business: 'momentum innovation growth launch startup scale strategy leadership disrupt profit enterprise', personal: 'freedom courage healing hope brave fearless resilience purpose joy peace forgiven strength renewal breakthrough overcome', sport: 'champions victory goal champion kickoff', arts: 'cinema music theatre encore'};
const STOP = new Set('a about across after all also an and any anything are as at be been before being but by can could do does for from get gets getting give giving had has have he her his how i if in into is it its just like make many me means meaning mean more most my new no not of off on one only or our out over people refers refer that the their them then there these they this those through to up us use using very was we were what when where which who why will with would you your word phrase about context avoid exclude excluding without never anything negatively associated kind sort theme topic video want things etc example'.split(' '));
const SAFE = `abus accus addict allege allegation arrest assault atrocit attack ban bankrupt blockade bomb brothel bulldoz casualt charged child-abuse cocaine conspir controvers convict corrupt court crash crime criminal cult dead death deadly defraud demolish die died dies disaster disgrac divorc drug earthquake embezzl epidemic erotic execut extremis famine fatal fbi felon fentanyl fight fire fired flood fraud funeral genocid ghost gun guilty halloween harass hell hitler holocaust holodomor homicid horror hostage inappropriate indict infanticid invasion jail kidnap kill killed killer lawsuit legal-battle massacre militar misconduct missile molest murder nazi nude obituar opioid organ-harvest organs outrage overdos paedophil pandemic pedophil plague plead police porn prison prosecut protest rape rapist resign riot sacked scam scandal seduc sentenc sex sexual sexy shoot shooting shot slain slaughter slave slavery spooktacular stab steal steals stolen strip sued suicid suing terror theft threat torture tragedy tragic trial troops victim violen war warfare warn weapon witch wounded wreck
abortion antisemit biden clinton coup democrat deport election far-right gaza gop harris hamas idf immigra impeach israel kremlin left-wing maga netanyahu obama palestin partisan president putin republican right-wing russia sanction senat senator supreme-court trump ukrain vote white-house zionis lgbt transgender gender racis racist hate slur bigot homosexual gay lesbian feminis pence vaccin measles outbreak opium regime gaddafi booed mandates refugee asylum segregat juneteenth liberation boycott strike guerrilla rebel dictator censor detain occupation liberties militant extrem conflict
damn shit fuck bitch bastard crap`.split(/\s+/);
/* the word used as an organisation's name says nothing about its meaning */
/* not unsuitable, but it drags the word down */
const GLOOM = 'lose loses losing lost loss fall falls falling fear fears declin slump down struggl poor grim hunger frustrat thwart worst fail wane stall slow drought delay cut shortage threat dismiss foreclos settle bank millions demand governance forced fragile excuse blame debt cost afraid without uncertain havoc reduc cut limit confront problem'.split(' ');
const NAMES = 'christian fellowship|bible|chapel|church|house|homes?|crusades?|ministries|mission|media|books?|publishers?|international|foundation|university|college|school|bank|capital|partners|group|inc|ltd|llc|corp|festival|moon|party|parties|caucus|tower|riders?|day award|award|medal|summer|schools?|riders|fighters|caucus|wireless|headphones?';
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const words = t => (String(t).toLowerCase().normalize('NFC').match(/[\p{L}\p{N}][\p{L}\p{N}’'\-]*/gu) || []).map(w => w.replace(/[’']s$/, ''));
const starts = (w, stem) => w.startsWith(stem) && w.length - stem.length <= (stem.length < 4 ? 1 : 6);
const hits = (ws, stems) => stems.filter(s => ws.some(w => starts(w, s)));
const stem = w => w.length > 6 ? w.replace(/(ations?|ings?|ments?|ness|ed|es|s|ly)$/, '') : w.replace(/s$/, '');

/* "Avoid farming, horror and anything ..." becomes a list */
function exclusions(context, extra) {
  const out = []; for (const m of String(context).matchAll(/\b(?:avoid|exclude|excluding|not about|nothing about|no|without|never)\s+([^.;\n]+)/gi)) out.push(...m[1].split(/,|\band\b|\bor\b/));
  out.push(...String(extra || '').split(/[,;\n]/)); return [...new Set(out.map(s => s.trim().toLowerCase().replace(/^(any|anything|all|the|references? to)\s+/, '')).filter(s => s && s.split(' ').length <= 3 && !/negativ|associated|else/.test(s)))];
}
const isClause = w => /\s/.test(w) && (/\b(is|are|was|were|am|will|has|have|can|shall|must|let|be|lives|reigns|wins|rise|go|we|i|you|he|she|they)\b/i.test(w));
function analyse(o) {
  const word = String(o.word || ''), context = String(o.context || ''), lower = word.toLowerCase(), excluded = exclusions(context, o.excluded), positive = context.replace(/\b(?:avoid|exclude|excluding|not about|nothing about|without|never)\s+[^.;\n]+/gi, ' '), cw = words(positive).filter(w => !STOP.has(w) && !words(word).includes(w)), scores = {};
  for (const k in D) scores[k] = hits(cw, STEMS[k]).length * 3 + (cw.length ? 0 : 0);
  for (const k in DEFAULT) if (words(word).some(w => DEFAULT[k].split(' ').includes(w))) scores[k] = (scores[k] || 0) + 2;
  for (const e of excluded) for (const k in D) if (hits(words(e), STEMS[k]).length) scores[k] -= 6;
  scores.general += .5; const order = Object.keys(D).sort((a, b) => scores[b] - scores[a]), domain = D[o.reading] ? o.reading : order[0];
  const clause = o.use === 'statement' || (o.use !== 'thing' && isClause(word)), easter = domain === 'faith' && clause && /risen|rose|alive|lives|resurrect|tomb/i.test(word + ' ' + context);
  /* short phrases from the context, usable as search terms and inside headlines */
  const phrases = [...new Set(positive.split(/[,.;:\n]|\band\b|\brefers to\b|\bmeans\b/i).map(s => s.trim().replace(/^(a|an|the|of|for|their|with|to)\s+/i, '')).filter(s => { const w = words(s); return w.length && w.length <= 3 && !w.every(x => STOP.has(x)) && !/ing\b/i.test(s.split(' ')[0]) && s.toLowerCase() !== lower && !/^(they|he|she|it|we|i|you|is|are)\b/i.test(s); }).map(s => s.toLowerCase()))].slice(0, 10);
  const concepts = [...new Set([...phrases, ...cw.filter(w => w.length > 3)])].slice(0, 14), seeds = {faith: ['church', 'revival', 'salvation', 'faith', 'gospel outreach', 'new believers', 'prayer'], farming: ['farmers', 'crop', 'season', 'growers', 'grain'], business: ['startup', 'growth', 'innovation', 'founder', 'company'], personal: ['healing', 'overcoming', 'life change', 'hope', 'recovery'], sport: ['team', 'season', 'final'], arts: ['music', 'film', 'exhibition'], civic: ['rights', 'law', 'speech'], general: ['community', 'people', 'story']}[domain];
  const terms = [...new Set([...phrases.filter(p => !seeds.includes(p)).slice(0, 4), ...seeds])].slice(0, 8), rivals = order.filter(k => k !== domain && k !== 'general');
  return {word, context, domain, label: D[domain].n, tone: D[domain].tone, categories: D[domain].cat, people: D[domain].people, clause, easter, concepts: concepts.length ? concepts : seeds.slice(0, 5), phrases, excluded, unwanted: [...new Set([...excluded, ...(DEFAULT.farming.includes(lower) && domain === 'faith' ? ['farming'] : [])])],
    queries: terms.map(t => `"${lower}" ${t}`), alternatives: order.filter(k => k !== domain && (scores[k] > 0 || ['faith', 'farming', 'business', 'personal', 'general'].includes(k))).slice(0, 5).map(k => ({k, n: D[k].n})), guessed: !cw.length && !o.reading, ctx: cw.map(stem), rivals};
}
const contains = (word, text) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(word).replace(/['’]/g, "['’]").replace(/\s+/g, '\\s+')}(?![’'\\-]?[\\p{L}\\p{N}])`, 'iu').test(text);
/* how a real article measures up: {score 0-100, reject reason or ''} */
function judge(m, title, body, o = {}) {
  const tw = words(title), bw = words(body), all = tw.concat(bw), own = new Set(words(m.word)), v = STEMS[m.domain].filter(s => ![...own].some(w => starts(w, s)));
  if (o.safe !== false) { const inT = tw.find(w => SAFE.some(s => s.length < 5 ? w === s || w === s + 's' : w.startsWith(s))), inB = hits(bw.slice(0, 160), SAFE.filter(s => s.length > 4)); if (inT && !own.has(inT)) return {score: 0, why: `Safe Context: “${inT}” in the headline`}; if (inB.length >= (bw.length > 90 ? 3 : 2)) return {score: 0, why: `Safe Context: ${inB.slice(0, 3).join(', ')} in the article`}; }
  for (const e of m.excluded) { const ew = words(e).map(stem), dom = Object.keys(D).find(k => k !== m.domain && ew.some(w => STEMS[k].some(s => s.startsWith(w) || w.startsWith(s)))); if (ew.some(w => w.length > 3 && tw.some(t => t.startsWith(w)))) return {score: 0, why: `Excluded: ${e}`}; if (dom && hits(tw, STEMS[dom]).length && !hits(tw, v).length) return {score: 0, why: `Excluded: ${e}`}; }
  const nm = new RegExp(`\\b${esc(m.word)}\\s+(?:${NAMES})\\b`, 'i'); if (nm.test(title)) return {score: 0, why: 'The word is part of a name here'};
  const T = hits(tw, v).length, B = hits(bw, v).length, C = [...new Set(m.ctx)].filter(s => s.length > 3 && all.some(w => w.startsWith(s))).length, R = Math.max(0, ...m.rivals.map(k => hits(all, STEMS[k].filter(s => !v.includes(s) && ![...own].some(w => starts(w, s)))).length));
  let s = 30 + 11 * Math.min(3, T) + 4 * Math.min(6, B) + 5 * Math.min(4, C) - 6 * Math.max(0, R - B - T) + (o.fit || 0); if (m.domain === 'general') s += 15; s -= 14 * Math.min(2, hits(tw, GLOOM).length);
  /* a rival meaning in the headline itself weighs most */
  const RT = Math.max(0, ...m.rivals.map(k => hits(tw, STEMS[k].filter(x => !v.includes(x) && ![...own].some(w => starts(w, x)))).length)); s -= 9 * Math.max(0, RT - T); if (T === 0 && m.domain !== 'general') s -= 6;
  /* mostly written with a capital in mid sentence: probably somebody's name */
  if (!m.clause && body) { const W1 = m.word[0].toUpperCase() + m.word.slice(1).toLowerCase(), up = (body.match(new RegExp(`(?<=[a-z,] )${esc(W1)}\\b`, 'g')) || []).length, lo = (body.match(new RegExp(`\\b${esc(m.word.toLowerCase())}\\b`, 'g')) || []).length; if (up > 1 && up > lo * 1.5) s -= 18; }
  return {score: Math.max(1, Math.min(99, Math.round(s))), why: s < (o.floor || 60) ? 'Not close enough to your meaning' : ''};
}
return {D, analyse, judge, contains, words, isClause, exclusions, SAFE, STEMS, hits, bank: d => BANK[d]};
})();

const Writer = (() => {
const TYPES = {N: 'News', F: 'Feature', E: 'Editorial', C: 'Community', H: 'Human interest', M: 'Magazine', K: 'Column', S: 'Short', L: 'Long read', Q: 'Pull quote', B: 'Article text'};
let bank; const load = () => { if (bank) return bank; bank = {}; let cur; WRITER_BANK.split('\n').forEach((l, i) => { if (l.startsWith('== ')) cur = bank[l.slice(3).trim()] ||= []; else if (cur && /^[A-Z]: /.test(l)) cur.push({t: l[0], s: l.slice(3).trim(), id: i}); }); return bank; };
/* every wording a pattern allows */
function spin(s) { const m = /\{([^{}]*\|[^{}]*)\}/.exec(s); return m ? m[1].split('|').flatMap(o => spin(s.slice(0, m.index) + o + s.slice(m.index + m[0].length))) : [s.replace(/ {2,}/g, ' ')]; }
const plural = w => /[^siu]s$/i.test(w.split(' ').pop()) && !/(news|series|always)$/i.test(w);
const COUNT = /^(harvest|breakthrough|movement|miracle|dream|journey|homecoming|comeback|celebration|gathering|calling)$/i;
function fill(s, f, many, head) { if (!head && COUNT.test(f.S)) s = s.replace(/\b(for|expectation of|of) \{w\}/g, (m, p) => p === 'of' ? m : p + ' a {w}'); if (/^[aeio]/i.test(f.S)) s = s.replace(/\b([Aa]) \{w\}/g, '$1n {w}'); return s.replace(/\[([^\]|]*)\|([^\]]*)\]/g, (_, a, b) => many ? b : a).replace(/(^|[.?!]\s+|[‘“])?\{w\}/g, (m, at) => at === undefined ? (head ? f.T : f.S) : at + (head ? f.T : f.I)); }
const STOP = new Set('a an and are as at by for from has have in into is it its of on or the their this to was were who with one what when how'.split(' '));
const key = t => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
/* shape of a sentence: where the word falls, its length and its punctuation */
function structure(t, word) { const k = key(t), w = key(word), i = k.indexOf(w), pre = i < 0 ? 0 : k.slice(0, i).split(' ').filter(Boolean).length, n = k.split(' ').length; return [pre === 0 ? 'first' : i + w.length >= k.length ? 'last' : 'middle', n < 5 ? 'short' : n < 10 ? 'mid' : 'long', /[:]/.test(t) ? 'colon' : /[?]/.test(t) ? 'ask' : /[.] /.test(t) ? 'stops' : /[‘“]/.test(t) ? 'quote' : 'plain'].join('-'); }
function bag(t, word) { const w = new Set(Meaning.words(word)); return new Set(Meaning.words(t).filter(x => !STOP.has(x) && !w.has(x)).map(x => x.slice(0, 6))); }
function alike(a, b) { if (!a.size || !b.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / Math.min(a.size, b.size); }

/* All candidates for a meaning. Deterministic: only the word and the meaning decide it. */
function pool(m, caps) {
  const B = load(), f = Library.forms(m.word, caps, m.clause), many = plural(m.word), out = [], seen = new Set(), own = Meaning.bank(m.domain), use = m.clause ? [[m.easter ? 'easter' : 'clause', 1], [m.easter ? 'clause' : null, .35]] : [[own || 'general', 1], [own ? 'general' : null, .45]];
  const bad = m.excluded.flatMap(e => Meaning.words(e)).filter(w => w.length > 3).map(w => w.slice(0, 7));
  const push = (type, text, tid, weight) => { const k = key(text); if (seen.has(k) || Meaning.words(text.replace(new RegExp(m.word, 'ig'), '')).some(w => bad.some(b => w.startsWith(b)))) return; seen.add(k); out.push({type, text, tid, weight, format: type === 'Q' || type === 'B' ? 'sentence' : 'headline', shape: structure(text, m.word), bag: bag(text, m.word)}); };
  for (const [name, weight] of use) if (name) for (const p of B[name]) if (!'DP'.includes(p.t)) for (const s of spin(p.s)) push(p.t, fill(s, f, many, p.t !== 'Q' && p.t !== 'B'), p.id, weight);
  if (!m.clause) { PACKS.base.headlines.flat().forEach((s, i) => push('M', fill(s, f, many, true), 5000 + i, .4)); PACKS.base.passages.flat().forEach((s, i) => push('B', fill(s, f, many, false), 6000 + i, .4)); }
  /* the user's own subjects, where they fit a sentence */
  const T = s => s.split(' ').map((x, i) => i && STOP.has(x) ? x : x[0].toUpperCase() + x.slice(1)).join(' ');
  if (!m.clause) m.phrases.slice(0, 6).forEach((p, i) => { const P = T(p); [['F', `Where ${P} [Meets|Meets] {w}`], ['K', `On ${P} and {w}`], ['E', `You Cannot Tell the Story of {w} Without ${P}`], ['M', `${P}, and the Making of {w}`], ['F', `What ${P} [Has|Has] to Do with {w}`]].forEach(([t, s], j) => { if (/s$/i.test(p) && j !== 1 && j !== 2 && j !== 3) return; push(t, fill(s, f, many, true), 9000 + j, .8); }); });
  return out;
}
/* Small print for a meaning: standfirsts and background paragraphs */
function support(m) { const B = load(), own = m.easter ? 'easter' : Meaning.bank(m.domain), get = t => (own ? B[own] : B.general).filter(p => p.t === t).map(p => p.s), f = Library.forms(m.word, 'auto', m.clause); return {decks: get('D').map(s => fill(s, f, false, false)), body: own ? get('P') : []}; }
/* Choose n: a rotating share of the pool, then strongest and least alike. The same seed always gives the same list. */
function write(m, n, seed, caps, formats) {
  const all = pool(m, caps), r = Rand.rng(Rand.hash('write', seed, m.word, m.domain)), want = formats || Array.from({length: n}, (_, i) => i % 8 === 2 || i % 8 === 5 ? 'sentence' : 'headline'), out = [], uses = {}, types = {}, shapes = {};
  const share = Math.max(1, Math.floor(all.length / (n * 1.25))), turn = seed % share, epoch = Math.floor(seed / share) % 97; for (const c of all) { c.rank = c.weight * (.75 + .5 * r()) + (Rand.hash(epoch, c.text) % share === turn ? 1.2 : 0); }
  const left = new Set(all); for (let i = 0; i < n; i++) { let best = null, bs = -1e9; const act = i / Math.max(1, n - 1);
    for (const c of left) { if (c.format !== want[i]) continue; let s = c.rank - (uses[c.tid] || 0) * 1.6 - (types[c.type] || 0) * .07 - (shapes[c.shape] || 0) * .035; const p1 = out[i - 1], p2 = out[i - 2], p3 = out[i - 3]; if (p1) { if (p1.type === c.type) s -= .5; if (p1.shape === c.shape) s -= .55; s -= alike(p1.bag, c.bag) * 1.4; } if (p2) { if (p2.shape === c.shape) s -= .2; s -= alike(p2.bag, c.bag) * .8; } if (p3) s -= alike(p3.bag, c.bag) * .5;
      if (c.type === 'S') s += act > .72 ? .45 : -.1; if (c.type === 'L') s += act < .4 ? .1 : -.35; if (s > bs) { bs = s; best = c; } }
    if (!best) { const any = [...left]; if (!any.length) break; best = any[0]; }
    left.delete(best); uses[best.tid] = (uses[best.tid] || 0) + 1; types[best.type] = (types[best.type] || 0) + 1; shapes[best.shape] = (shapes[best.shape] || 0) + 1; out.push(best); }
  return Object.assign(out.map(c => ({id: 'g' + Rand.hash(c.text).toString(36), text: c.text, format: c.format, kind: 'generated', type: TYPES[c.type], score: Math.round(Math.min(98, 72 + c.weight * 22 + (c.tid >= 9000 ? 2 : 0)))})), {pool: all.length});
}
return {TYPES, write, pool, support, structure, bag, alike, key};
})();
