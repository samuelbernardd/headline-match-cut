/* =====================================================================
   SOURCES
   Finds real published headlines. Nothing here is ever invented: every
   result comes from a publisher's own public article search, or from an open
   news index, and carries the link it came from.

   status  confirmed: read from the publisher, and the word was found there
           listed:    a news index lists it; the page itself was not opened
   ===================================================================== */
const Sources = (() => {
const PUBS = (/*PUBS*/[]).map(([name, host, tags, region]) => ({name, host, tags: tags.split(' '), region}));
const REGION = {any: 'Anywhere', AU: 'Australia', NZ: 'New Zealand', US: 'United States', UK: 'United Kingdom', CA: 'Canada', EU: 'Europe'};
const LANG = {en: ['English', 'english'], es: ['Spanish', 'spanish'], fr: ['French', 'french'], de: ['German', 'german'], pt: ['Portuguese', 'portuguese'], it: ['Italian', 'italian']};
/* the Mac app and the local helper can open any public page; a plain browser tab can only use sources that allow it */
const bridge = () => window.webkit?.messageHandlers?.net, helper = () => !!window.MATCHCUT_HELPER, canOpen = () => !!(bridge() || helper());
async function get(url, ms = 15000, direct) {
  if (canOpen() && !direct) { const r = bridge() ? await bridge().postMessage({url}) : await fetch('/fetch?url=' + encodeURIComponent(url)).then(async x => ({status: x.status, text: await x.text(), total: x.headers.get('x-total')})); if (r.status < 200 || r.status > 299) throw new Error('HTTP ' + r.status); return r.text; }
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(url, {signal: c.signal, credentials: 'omit', referrerPolicy: 'no-referrer'}); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.text(); } finally { clearTimeout(t); }
}
const json = async (u, ms) => { try { return JSON.parse(await get(u, ms, true)); } catch (e) { if (!canOpen() || e.name === 'AbortError') throw e; return JSON.parse(await get(u, ms)); } };
/* text only: parsed in an inert document, so nothing from a page can run */
const plain = h => { const d = new DOMParser().parseFromString(String(h || '').replace(/<(br|\/p|\/h\d|\/li|\/div)[^>]*>/gi, '$&\n'), 'text/html'); d.querySelectorAll('script,style,figure,figcaption,iframe,form,nav').forEach(e => e.remove()); return d.body.textContent.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim(); };
const headline = h => plain(String(h || '').split(/<br[^>]*>/i)[0]).replace(/\s+/g, ' ').replace(/_\d{3,}$/, '').replace(/^(watch|video|podcast|listen|gallery)\s*[:|]\s*/i, '').trim();
const curly = s => s.replace(/(^|[\s(\[“‘])"/g, '$1“').replace(/"/g, '”').replace(/(^|[\s(\[“])'/g, '$1‘').replace(/'/g, '’').replace(/\s+-\s+/g, ' – ');
/* the sentence that holds the word, and the text around it */
function around(word, body) { const S = body.split(/\n|(?<=[.!?][”’"]?)\s+(?=[“‘"\p{Lu}])/u).map(s => s.trim()).filter(Boolean), i = S.findIndex(s => Meaning.contains(word, s)); return i < 0 ? {sentence: '', text: body.slice(0, 220)} : {sentence: S.filter(s => Meaning.contains(word, s)).find(s => { const n = s.split(' ').length; return n >= 7 && n <= 34 && /[.!?][”’"]?$/.test(s) && /^[“‘"\p{Lu}]/u.test(s); }) || '', text: [S[i - 1], S[i], S[i + 1]].filter(Boolean).join(' ').slice(0, 320)}; }
const make = (pub, title, url, date, text, j, status) => ({id: 'a' + Rand.hash(url).toString(36), text: curly(title), format: 'headline', kind: 'authentic', pub, url, date: (date || '').slice(0, 10), around: text, score: j.score, status});

async function wordpress(p, m, o, on) {
  const base = `https://${p.host}/wp-json/wp/v2/posts`, q = {search: m.word.toLowerCase().replace(/’/g, "'"), _fields: 'id,title,link,date,excerpt', ...(o.from ? {after: o.from + 'T00:00:00'} : {}), ...(o.to ? {before: o.to + 'T23:59:59'} : {})}, out = [], no = [];
  const ask = x => json(base + '?' + new URLSearchParams({...q, ...x})), seen = new Set(); let rows = [];
  const [a, b] = await Promise.allSettled([ask({per_page: 50, search_columns: 'post_title'}), o.deep ? ask({per_page: 12, orderby: 'relevance'}) : Promise.resolve([])]); if (a.status === 'rejected' && b.status === 'rejected') throw a.reason; rows = [a, b].flatMap(r => r.status === 'fulfilled' && Array.isArray(r.value) ? r.value : []).filter(r => r?.id && !seen.has(r.id) && seen.add(r.id));
  const first = rows.map(r => { const title = headline(r.title?.rendered), ex = plain(r.excerpt?.rendered), inTitle = Meaning.contains(m.word, title); return {r, title, ex, inTitle, j: Meaning.judge(m, title, ex, {safe: o.safe, fit: p.tags.includes(m.domain) ? 14 : 0})}; }).filter(x => { if (!x.inTitle && !o.deep) return false; if (x.j.why && x.j.score === 0) { if (x.inTitle) no.push({title: x.title, pub: p.name, why: x.j.why}); return false; } return true; }).sort((x, y) => y.inTitle - x.inTitle || y.j.score - x.j.score).slice(0, o.each);
  if (!first.length) return {out, no, n: rows.length};
  /* read the articles themselves before trusting the headline */
  const bodies = new Map(); for (let i = 0; i < first.length; i += 20) { const part = first.slice(i, i + 20); try { for (const r of await json(base + '?' + new URLSearchParams({include: part.map(x => x.r.id).join(), per_page: part.length, _fields: 'id,content'}), 25000)) bodies.set(r.id, plain(r.content?.rendered)); } catch (e) {} }
  for (const x of first) { const body = bodies.get(x.r.id) || '', j = Meaning.judge(m, x.title, (body || x.ex).slice(0, 6000), {safe: o.safe, fit: p.tags.includes(m.domain) ? 14 : 0}), w = around(m.word, body || x.ex); if (j.why) { if (x.inTitle) no.push({title: x.title, pub: p.name, why: j.why}); continue; }
    if (x.inTitle && x.title.length <= 130) out.push(make(p.name, x.title, x.r.link, x.r.date, w.text || x.ex.slice(0, 320), j, 'confirmed'));
    else if (body && w.sentence) { /* the sentence is what will be seen, so it is judged on its own */ const k = Meaning.judge(m, w.sentence, w.text, {safe: o.safe, fit: 10}); if (k.score < 60 || m.unwanted.some(e => Meaning.words(w.text).some(t => t.startsWith(e.slice(0, 6))))) continue; out.push({...make(p.name, w.sentence, x.r.link, x.r.date, w.text, {score: Math.min(j.score, k.score)}, 'confirmed'), format: 'sentence', title: x.title}); } }
  return {out, no, n: rows.length};
}
async function gdelt(m, o) {
  const L = LANG[o.lang] || LANG.en, cc = {AU: 'australia', NZ: 'newzealand', US: 'unitedstates', UK: 'unitedkingdom', CA: 'canada'}[o.region], terms = m.queries.map(q => q.split('" ')[1]).filter(t => t && !/\s/.test(t)).slice(0, 5), stamp = d => d.replace(/-/g, ''), q = `"${m.word.toLowerCase()}"${o.lang === 'en' && terms.length > 1 ? ` (${terms.join(' OR ')})` : ''} sourcelang:${L[1]}${cc ? ` sourcecountry:${cc}` : ''}`;
  const u = 'https://api.gdeltproject.org/api/v2/doc/doc?' + new URLSearchParams({query: q, mode: 'artlist', format: 'json', maxrecords: 150, sort: 'hybridrel', ...(o.from || o.to ? {startdatetime: stamp(o.from || '2017-01-01') + '000000', enddatetime: stamp(o.to || new Date().toISOString().slice(0, 10)) + '235959'} : {timespan: '3months'})});
  const d = await json(u, 30000), out = [], no = []; let L2 = (d.articles || []).map(a => ({...a, title: plain(a.title).replace(/\s+([,.:;!?’”)])/g, '$1').replace(/([(‘“$])\s+/g, '$1').replace(/\s+’\s*s\b/g, '’s').replace(/\s+[-|–]\s+[^-|–]{3,40}$/, '').replace(/\s+/g, ' ').trim()})).filter(a => Meaning.contains(m.word, a.title));
  for (const a of L2) { const j = Meaning.judge(m, a.title, '', {safe: o.safe, fit: 6}); if (j.why && !(canOpen() && j.score)) { no.push({title: a.title, pub: a.domain, why: j.why}); continue; } out.push(make(a.domain, a.title, a.url, (a.seendate || '').replace(/^(\d{4})(\d\d)(\d\d).*/, '$1-$2-$3'), '', j, 'listed')); }
  return {out, no, n: (d.articles || []).length};
}
async function wikinews(m, o) {
  const h = `https://${o.lang}.wikinews.org`, d = await json(h + '/w/api.php?' + new URLSearchParams({action: 'query', generator: 'search', gsrsearch: `intitle:"${m.word}"`, gsrlimit: 30, prop: 'extracts|revisions', exintro: 1, explaintext: 1, exlimit: 20, rvprop: 'timestamp', format: 'json', origin: '*'})), out = [], no = [];
  for (const p of Object.values(d.query?.pages || {})) { if (!Meaning.contains(m.word, p.title)) continue; const t = (p.extract || '').slice(0, 1500), j = Meaning.judge(m, p.title, t, {safe: o.safe}); if (j.why) { no.push({title: p.title, pub: 'Wikinews', why: j.why}); continue; } const dt = /\b(\d{1,2} \w+ \d{4}|\w+ \d{1,2}, \d{4})\b/.exec(t); const ms = dt ? Date.parse(dt[0] + ' UTC') : NaN; out.push(make('Wikinews', p.title, `${h}/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`, isNaN(ms) ? '' : new Date(ms).toISOString(), around(m.word, t).text, j, 'confirmed')); }
  return {out, no, n: Object.keys(d.query?.pages || {}).length};
}
async function crossref(m, o) {
  const d = await json('https://api.crossref.org/works?' + new URLSearchParams({'query.title': m.word + ' ' + (m.phrases[0] || ''), filter: 'type:journal-article' + (o.from ? ',from-pub-date:' + o.from : '') + (o.to ? ',until-pub-date:' + o.to : ''), rows: 40, select: 'title,container-title,URL,issued'}), 20000), out = [], no = [];
  for (const w of d.message?.items || []) { const t = headline(w.title?.[0]), pub = plain(w['container-title']?.[0]); if (!pub || !t || t.length > 120 || !Meaning.contains(m.word, t)) continue; const j = Meaning.judge(m, t, pub, {safe: o.safe, fit: 8}); if (j.why) { no.push({title: t, pub, why: j.why}); continue; } const p = w.issued?.['date-parts']?.[0] || []; out.push({...make(pub, t, w.URL, p[0] ? [p[0], ...p.slice(1).map(x => String(x).padStart(2, '0'))].join('-') : '', '', j, 'confirmed'), journal: true}); }
  return {out, no, n: d.message?.items?.length || 0};
}
/* open the page and look for the headline and the word */
async function verify(it, m, safe) {
  const h = await get(it.url, 15000), d = new DOMParser().parseFromString(h, 'text/html'), meta = s => d.querySelector(`meta[property="${s}"],meta[name="${s}"]`)?.content?.trim(), T = [meta('og:title'), d.querySelector('h1')?.textContent, meta('twitter:title'), d.title].filter(Boolean).map(t => curly(t.replace(/\s+/g, ' ').trim())), a = Writer.bag(it.text, ''), real = T.find(t => Meaning.contains(m.word, t) && Writer.alike(a, Writer.bag(t, '')) > .7);
  if (!real) return {...it, status: 'listed', note: 'The page opened, but the headline there reads differently.'};
  const body = plain((d.querySelector('article') || d.body).innerHTML).slice(0, 8000), w = around(m.word, body), j = Meaning.judge(m, real, body, {safe, fit: 6}); if (j.why) return {...it, drop: j.why};
  const site = meta('og:site_name'), trimmed = real.replace(/\s+[|–—-]\s+[^|–—]{2,40}$/, s => Meaning.contains(m.word, s) ? s : ''); return {...it, text: trimmed.length > 12 ? trimmed : real, pub: site && site.length < 40 ? site : it.pub, date: (meta('article:published_time') || it.date).slice(0, 10), around: w.text, score: j.score, status: 'confirmed'};
}
/* Search everything suitable at once. on(done, total, label) reports progress. */
async function find(m, o, on = () => {}) {
  o = {lang: 'en', region: 'any', safe: true, want: 40, ...o}; o.deep = m.clause || o.deep; o.each = o.deep ? 24 : 40; const fits = p => o.region === 'any' || p.region === o.region, own = PUBS.filter(p => p.tags.includes(m.domain) && fits(p)), near = PUBS.filter(p => !own.includes(p) && fits(p) && p.tags.some(t => ({faith: ['personal', 'general'], personal: ['faith', 'general'], business: ['general'], farming: ['general'], civic: ['general'], arts: ['general'], sport: ['general'], general: ['personal', 'civic', 'faith', 'business', 'farming', 'arts']})[m.domain]?.includes(t)));
  const extra = (o.extra || []).map(h => ({name: h.replace(/^www\./, ''), host: h, tags: [m.domain], region: o.region})), jobs = o.lang === 'en' ? [...extra, ...own, ...near].map(p => [p.name, () => wordpress(p, m, o)]) : []; jobs.push(['GDELT news index', () => gdelt(m, o)]); if (['any'].includes(o.region)) jobs.push(['Wikinews', () => wikinews(m, o)]); if (o.lang === 'en' && o.region === 'any' && !m.clause) jobs.push(['Crossref journals', () => crossref(m, o)]);
  const all = [], no = [], log = []; let done = 0, next = 0; const work = async () => { while (next < jobs.length) { const [name, f] = jobs[next++]; try { const r = await f(); all.push(...r.out); no.push(...r.no); log.push({name, seen: r.n, kept: r.out.length}); } catch (e) { log.push({name, error: e.name === 'AbortError' ? 'no answer in time' : /429/.test(e.message) ? 'busy, try again shortly' : 'not reachable from here'}); } on(++done, jobs.length, name); } }; await Promise.all(Array.from({length: 10}, work));
  let list = tidy(all);
  /* few headlines? look inside articles for sentences that use the word */
  if (!o.deep && o.lang === 'en' && list.length < o.want) { const D = {...o, deep: true, each: 14}, Q = [...own, ...near.slice(0, 4)]; let k = 0; await Promise.all(Array.from({length: 10}, async () => { while (k < Q.length) { const p = Q[k++]; try { all.push(...(await wordpress(p, m, D)).out); } catch (e) {} on(done, jobs.length, 'Reading articles'); } })); list = tidy(all); }
  if (canOpen()) { const L = list.filter(i => i.status === 'listed').slice(0, 24); let k = 0; await Promise.all(Array.from({length: 6}, async () => { while (k < L.length) { const it = L[k++]; try { Object.assign(it, await verify(it, m, o.safe)); } catch (e) { it.note = 'The page could not be opened to check.'; } on(done, jobs.length, 'Checking pages'); } })); list = list.filter(i => !i.drop && i.score >= 60); }
  return {list, no, log, queries: m.queries};
}
/* strongest first, one per story, no more than a fair share from any publication */
function tidy(all) { const urls = new Set(), bags = [], out = [], per = {}; for (const i of all.sort((a, b) => (b.status === 'confirmed') - (a.status === 'confirmed') || (b.format === 'headline') - (a.format === 'headline') || b.score - a.score || (a.id < b.id ? -1 : 1))) { const u = i.url.replace(/[?#].*$/, '').replace(/\/$/, ''), g = Writer.bag(i.text, ''); if (urls.has(u) || bags.some(b => Writer.alike(b, g) > .8 && Math.abs(b.size - g.size) < 4)) continue; if ((per[i.pub] = (per[i.pub] || 0) + 1) > 24 || (i.journal && (per.journals = (per.journals || 0) + 1) > 6)) continue; urls.add(u); bags.push(g); out.push(i); } return out; }
/* choose n for a film: relevant, varied in publication and shape, seeded */
function choose(list, n, seed, word) { const r = Rand.rng(Rand.hash('choose', seed)), left = list.map(i => ({i, s: i.score / 100 + r() * .5, b: Writer.bag(i.text, word), f: Writer.structure(i.text, word)})), out = [], per = {}; while (out.length < n && left.length) { let bi = 0, bs = -9; left.forEach((c, k) => { const p = out[out.length - 1]; const s = c.s - (per[c.i.pub] || 0) * .12 - (p ? (p.i.pub === c.i.pub ? .6 : 0) + (p.f === c.f ? .25 : 0) + Writer.alike(p.b, c.b) * .8 : 0); if (s > bs) { bs = s; bi = k; } }); const [c] = left.splice(bi, 1); per[c.i.pub] = (per[c.i.pub] || 0) + 1; out.push(c); } return out.map(c => c.i); }
return {find, choose, verify, PUBS, REGION, LANG, canOpen, plain, curly, get};
})();
