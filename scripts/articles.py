#!/usr/bin/env python3
"""Check real articles, and turn them into a project the app can open.

  python3 scripts/articles.py check found.json --out project.json
      Opens every article link and keeps only those whose page really carries the headline
      (or sentence) and the focus word. Nothing is guessed: what fails is listed, not repaired.

  python3 scripts/articles.py serve app.html
      Runs the app at http://127.0.0.1:8737 with permission to open article pages, so results
      from the news index can be checked too. Only this computer can reach it.

found.json looks like this. Leave url out for headlines you wrote yourself:
  {"word": "Harvest", "context": "spiritual harvest, revival", "mode": "hybrid",
   "articles": [{"text": "Church reaps global harvest", "url": "https://…", "score": 92},
                {"text": "The Street That Began Praying for Harvest"}]}
Python standard library only.
"""
import argparse, concurrent.futures as cf, html, http.server, ipaddress, json, pathlib, re, socket, sys, urllib.error, urllib.parse, urllib.request
from html.parser import HTMLParser

LIMIT, AGENT = 4_000_000, 'Mozilla/5.0 (compatible; headline-match-cut/2)'


def public(url):
    """Refuse anything that is not an ordinary public web address."""
    u = urllib.parse.urlsplit(url)
    if u.scheme not in ('http', 'https') or not u.hostname or u.username: raise ValueError('not a public web address')
    if u.port not in (None, 80, 443): raise ValueError('unusual port')
    for a in {i[4][0] for i in socket.getaddrinfo(u.hostname, u.port or 443, type=socket.SOCK_STREAM)}:
        if not ipaddress.ip_address(a.split('%')[0]).is_global: raise ValueError('not a public web address')


class Careful(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, new):
        public(new); return super().redirect_request(req, fp, code, msg, headers, new)


def fetch(url, timeout=15):
    public(url)
    r = urllib.request.build_opener(Careful, urllib.request.ProxyHandler({})).open(urllib.request.Request(url, headers={'User-Agent': AGENT, 'Accept': 'text/html,application/json;q=0.9,*/*;q=0.5', 'Accept-Language': 'en'}), timeout=timeout)
    raw = r.read(LIMIT); m = re.search(r'charset=["\']?([\w-]+)', r.headers.get('Content-Type', '') + raw[:3000].decode('latin1'))
    try: return raw.decode(m[1] if m else 'utf8', 'replace'), r.geturl()
    except LookupError: return raw.decode('utf8', 'replace'), r.geturl()


class Page(HTMLParser):
    """Headline candidates, site name, date and readable text."""
    SKIP = {'script', 'style', 'noscript', 'svg', 'nav', 'footer', 'form', 'template'}
    BLOCK = {'p', 'div', 'br', 'li', 'h1', 'h2', 'h3', 'h4', 'section', 'article', 'blockquote'}
    def __init__(self): super().__init__(convert_charrefs=True); self.meta, self.t, self.text, self.skip, self.on = {}, {'title': [], 'h1': []}, [], 0, None
    def handle_starttag(self, tag, at):
        a = dict(at)
        if tag == 'meta' and a.get('content'): self.meta.setdefault((a.get('property') or a.get('name') or '').lower(), a['content'])
        if tag in self.SKIP: self.skip += 1
        if tag in self.t: self.on = tag; self.t[tag].append('')
        if tag in self.BLOCK: self.text.append('\n')
    def handle_endtag(self, tag):
        if tag in self.SKIP: self.skip = max(0, self.skip - 1)
        if tag == self.on: self.on = None
    def handle_data(self, d):
        if self.on: self.t[self.on][-1] += d
        if not self.skip: self.text.append(d)


plain = lambda s: re.sub(r'\s+', ' ', html.unescape(s or '').replace('\u00a0', ' ')).strip()
key = lambda s: re.sub(r'\s+', ' ', re.sub(r"[^\w ]", ' ', re.sub(r"[’'‘]", '', plain(s).lower()))).strip()
def holds(word, text): return re.search(r"(?<![^\W_])" + r'\s+'.join(re.escape(w).replace("'", "['’]").replace('’', "['’]") for w in word.split()) + r"(?![’'\-]?[^\W_])", text, re.I)


def check_one(it, word):
    """Returns (article, problem)."""
    text = plain(it.get('text'))
    if not holds(word, text): return None, f'"{word}" is not in it'
    if not it.get('url'): return {**it, 'text': text, 'kind': 'manual' if it.get('kind') == 'manual' else 'generated'}, None
    try: body, final = fetch(it['url'])
    except (OSError, ValueError, urllib.error.URLError) as e: return None, f'page could not be opened ({getattr(e, "code", None) or e})'
    p = Page()
    try: p.feed(body)
    except Exception: pass
    article = '\n'.join(filter(None, (plain(x) for x in ''.join(p.text).split('\n')))); heads = [plain(x) for x in (p.meta.get('og:title'), *p.t['h1'], p.meta.get('twitter:title'), *p.t['title']) if x]; want = key(text)
    sentence = it.get('format') == 'sentence'
    if sentence:
        if want not in key(article): return None, 'that sentence is not on the page'
        real = text
    else:
        real = next((h for h in heads if key(h) == want), None) or next((text for h in heads if want in key(h)), None)
        if not real:
            shown = next((h for h in heads if holds(word, h)), None)
            return None, f'the page has a different headline: "{shown or (heads[0] if heads else "none found")}"'
    lines = [s for l in article.split('\n') for s in re.split(r'(?<=[.!?])\s+', l)]; at = next((i for i, s in enumerate(lines) if holds(word, s) and len(s.split()) > 6 and key(s) != want), None)
    date = re.match(r'\d{4}-\d\d-\d\d', p.meta.get('article:published_time') or p.meta.get('date') or it.get('date') or '')
    return {'text': real, 'format': 'sentence' if sentence else 'headline', 'kind': 'authentic', 'pub': plain(p.meta.get('og:site_name'))[:90] or it.get('pub') or urllib.parse.urlsplit(final).hostname.replace('www.', ''), 'url': it['url'], 'date': date[0] if date else '',
            'around': plain(' '.join(lines[max(0, at - 1):at + 2]))[:320] if at is not None else '', 'score': it.get('score'), 'status': 'confirmed', **({'title': heads[0]} if sentence and heads else {})}, None


def check(a):
    try: d = json.loads(a.found.read_text(encoding='utf8'))
    except (OSError, ValueError) as e: sys.exit(f'Could not read {a.found}: {e}')
    word, items = d.get('word', ''), d.get('articles') or []
    if not word or not items: sys.exit('The file needs "word" and "articles".')
    with cf.ThreadPoolExecutor(12) as ex: res = list(ex.map(lambda i: check_one(i, word), items))
    keep, seen = [], set()
    for (r, why), it in zip(res, items):
        k = key(it.get('text', '')); u = (it.get('url') or '').split('?')[0].rstrip('/')
        if r and (k in seen or (u and u in seen)): r, why = None, 'already in the list'
        if not r: print(f'LEFT OUT  {it.get("text", "")[:90]}\n          {why}'); continue
        seen |= {k, u} if u else {k}; keep.append({x: y for x, y in r.items() if y not in (None, '')})
    real = [k for k in keep if k['kind'] == 'authentic']; wrote = len(keep) - len(real); print(f'{len(real)} authentic articles confirmed, {wrote} original headlines, {len(items) - len(keep)} left out.')
    if not keep: sys.exit(1)
    settings = {k: v for k, v in d.items() if k not in ('articles', 'app', 'version')}; settings.setdefault('mode', 'hybrid' if real and wrote else 'authentic' if real else 'generated')
    a.out.write_text(json.dumps({'app': 'headline-match-cut', 'version': 1, 'project': {**settings, 'articles': keep}}, ensure_ascii=False, indent=1), encoding='utf8'); print(f'Wrote {a.out}. Open it in the app, or use render.py --project.')


def serve(a):
    page = a.app.read_text(encoding='utf8').replace('<script data-own>', '<script>window.MATCHCUT_HELPER = true;</script>\n<script data-own>', 1).encode()
    class H(http.server.BaseHTTPRequestHandler):
        def send(self, code, body, kind='text/plain; charset=utf-8'):
            self.send_response(code); self.send_header('Content-Type', kind); self.send_header('Content-Length', str(len(body))); self.send_header('X-Content-Type-Options', 'nosniff'); self.end_headers(); self.wfile.write(body)
        def do_GET(self):
            u = urllib.parse.urlsplit(self.path)
            if self.headers.get('Host') != f'127.0.0.1:{a.port}': return self.send(403, b'Forbidden')
            if u.path == '/': return self.send(200, page, 'text/html; charset=utf-8')
            if u.path != '/fetch': return self.send(404, b'Not found')
            if self.headers.get('Sec-Fetch-Site', 'same-origin') != 'same-origin': return self.send(403, b'Forbidden')
            try: self.send(200, fetch(urllib.parse.parse_qs(u.query).get('url', [''])[0])[0].encode())
            except (OSError, ValueError, urllib.error.URLError) as e: self.send(getattr(e, 'code', None) or 502, str(e).encode())
        def log_message(self, *x): pass
    print(f'Open http://127.0.0.1:{a.port} in Chrome. Press Control-C to stop.', flush=True)
    try: http.server.ThreadingHTTPServer(('127.0.0.1', a.port), H).serve_forever()
    except KeyboardInterrupt: pass


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); s = p.add_subparsers(dest='do', required=True)
    c = s.add_parser('check'); c.add_argument('found', type=pathlib.Path); c.add_argument('--out', type=pathlib.Path, default=pathlib.Path('project.json'))
    v = s.add_parser('serve'); v.add_argument('app', type=pathlib.Path); v.add_argument('--port', type=int, default=8737)
    a = p.parse_args(); check(a) if a.do == 'check' else serve(a)
