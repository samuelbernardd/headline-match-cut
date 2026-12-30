#!/usr/bin/env python3
"""Build the app as one self-contained HTML file.

  python3 scripts/build.py --out match-cut.html                        any word, built-in text
  python3 scripts/build.py --pack my-word.json --out my-word.html      text written for one word
  python3 scripts/build.py --pack my-word.json --check                 only check the pack
"""
import argparse, html, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = ROOT / 'assets' / 'app'
read = lambda p: (APP / p).read_text(encoding='utf8')
SCENES = ['mountains', 'city', 'sea', 'crowd', 'field', 'sprout', 'wheat']
# A page should never pass itself off as a real publication.
REAL = ['new york times', 'washington post', 'wall street journal', 'usa today', 'the guardian', 'the times', 'daily mail', 'daily telegraph', 'the telegraph',
        'the independent', 'the sun', 'daily mirror', 'financial times', 'the economist', 'time magazine', 'newsweek', 'the atlantic', 'the new yorker', 'vogue',
        'forbes', 'rolling stone', 'national geographic', 'bbc', 'cnn', 'reuters', 'associated press', 'bloomberg', 'le monde', 'el país', 'der spiegel']


def matcher(word):
    e = re.escape(re.sub(r"['‘]", '’', ' '.join(word.split()))).replace('’', "['’]").replace(r'\ ', r'\s+')
    return re.compile(r"(?<![^\W_])" + e + r"(?![’'\-]?[^\W_])", re.I)


def check(p):
    """Return (errors, warnings) for a text pack."""
    E, W = [], []
    word = p.get('word')
    if not isinstance(word, str) or not word.strip():
        return ['"word" is missing.'], W
    if len(word) > 24: E.append(f'"{word}" is {len(word)} characters; the limit is 24.')
    if not re.fullmatch(r"[A-Za-z0-9À-ÖØ-öø-ÿ&’'\- !?%$#+.@]+", word): E.append(f'"{word}" has characters the bundled typefaces do not cover (Western European Latin only).')
    m = matcher(word); has = lambda t: '{w}' in t or m.search(t)
    seen = {}
    for key, goal in (('headlines', 20), ('passages', 8)):
        acts = p.get(key)
        if acts is None: W.append(f'No {key}: the built-in ones will be used.'); continue
        if not (isinstance(acts, list) and len(acts) == 3 and all(isinstance(a, list) and a and all(isinstance(t, str) for t in a) for a in acts)):
            E.append(f'"{key}" must be three non-empty lists of strings (opening, middle, close).'); continue
        for i, a in enumerate(acts, 1):
            if len(a) < goal: W.append(f'{key} act {i} has {len(a)}; {goal} or more avoids repeats in an 8 second film.')
            for t in a:
                if not has(t): E.append(f'{key} act {i}: the word is missing from "{t}"')
                if t.lower() in seen: E.append(f'{key}: "{t}" appears twice.')
                seen[t.lower()] = 1
                if key == 'headlines' and len(t) > 60: W.append(f'Long headline ({len(t)} characters) will print small: "{t}"')
    for key in ('decks', 'kickers', 'mastheads', 'folios', 'notes', 'body', 'scenes'):
        if key in p and not (isinstance(p[key], list) and p[key] and all(isinstance(t, str) and t.strip() for t in p[key])): E.append(f'"{key}" must be a non-empty list of strings.')
    if isinstance(p.get('body'), list) and len(p['body']) < 16: W.append(f'{len(p["body"])} body paragraphs; 16 or more keeps the columns varied.')
    for s in p.get('scenes') or []:
        if s not in SCENES: E.append(f'Unknown scene "{s}". Choose from: {", ".join(SCENES)}.')
    for t in p.get('mastheads') or []:
        if isinstance(t, str) and t.lower().strip() in REAL + ['the ' + r for r in REAL]: E.append(f'"{t}" is a real publication. Invent a name instead.')
    blob = json.dumps(p, ensure_ascii=False)
    for bad in ('lorem ipsum', 'TODO', 'TKTK'):
        if bad.lower() in blob.lower(): E.append(f'Placeholder text found: {bad}')
    odd = sorted(set(re.findall(r"[^\x20-\x7EÀ-ÿ’‘“”–—…]", ' '.join(re.findall(r'"((?:[^"\\]|\\.)*)"', blob)))))
    if odd: W.append('These characters may fall back to another typeface: ' + ' '.join(odd))
    return E, W


def build(pack):
    base = json.loads((ROOT / 'assets/packs/generic.json').read_text(encoding='utf8'))
    base['captions'].setdefault('wheat', base['captions']['field'])
    js = lambda o: json.dumps(o, ensure_ascii=False).replace('</', '<\\/').replace('<!--', '<\\!--')
    lib = read('library.js').replace('/*BASE*/', js(base)).replace('/*PACK*/', js(pack) if pack else 'null')
    title = f'{pack["word"]} match cut' if pack else 'Headline Match Cut'
    script = lambda name, code: '<script data-own>/* %s */\n%s\n</script>' % (name, code.replace('</script', '<\\/script'))
    snapshot = "window.MATCHCUT_BODY = document.getElementById('markup').innerHTML;"
    source = ("window.MATCHCUT_SOURCE = '<!DOCTYPE html>\\n<html lang=\"en\">\\n<head>\\n<meta charset=\"utf-8\">\\n' + [...document.head.querySelectorAll('[data-own]')].map(e => e.outerHTML).join('\\n') + "
              "'\\n</head>\\n<body>\\n<div id=\"markup\" style=\"display:contents\">' + window.MATCHCUT_BODY + '</div>\\n' + [...document.body.querySelectorAll('script[data-own]')].map(e => e.outerHTML).join('\\n') + '\\n</body>\\n</html>\\n';")
    parts = [script('snapshot', snapshot),
             script('mp4-muxer 5.2.2, MIT License, Copyright (c) 2023 Vanilagy', read('lib/mp4-muxer.js')),
             script('webm-muxer 5.1.4, MIT License, Copyright (c) 2022 Vanilagy', read('lib/webm-muxer.js')),
             script('text', lib), script('words', read('words.js').replace('/*WRITER*/', (ROOT / 'assets/packs/writer.txt').read_text(encoding='utf8').replace('\\', '\\\\').replace('`', '\\`').replace('${', '\\${'))),
             script('sources', read('sources.js').replace('/*PUBS*/[]', js(json.loads((ROOT / 'assets/packs/publications.json').read_text(encoding='utf8'))))),
             script('engine', read('engine.js')), script('memory', read('memory.js')), script('export', read('export.js')),
             script('interface', read('app.js').replace('/* ---- wiring ---- */', '/* ---- wiring ---- */\n' + source, 1))]
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title data-own>{html.escape(title)}</title>
<meta data-own name="description" content="Keep one word locked in the centre of the frame while newspapers, magazines, posters and book pages cut rapidly around it. Export MP4, WebM or PNG.">
<meta data-own name="viewport" content="width=device-width,initial-scale=1">
<style data-own>
{(ROOT / 'assets/app/NOTICE.css').read_text(encoding='utf8')}{read('fonts.css')}
</style>
<style data-own>
{read('style.css')}</style>
</head>
<body>
<div id="markup" style="display:contents">{read('body.html')}</div>
''' + '\n'.join(parts) + '\n</body>\n</html>\n'


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('--pack', type=pathlib.Path); a.add_argument('--out', type=pathlib.Path); a.add_argument('--check', action='store_true')
    a = a.parse_args(); pack = None
    if a.pack:
        try: pack = json.loads(a.pack.read_text(encoding='utf8'))
        except (OSError, ValueError) as e: sys.exit(f'Could not read {a.pack}: {e}')
        errors, warnings = check(pack)
        for w in warnings: print('note:', w)
        for e in errors: print('ERROR:', e)
        if errors: sys.exit(1)
        print('Pack is valid.')
    if not a.check:
        if not a.out: sys.exit('Add --out FILE.html')
        a.out.parent.mkdir(parents=True, exist_ok=True); a.out.write_text(build(pack), encoding='utf8'); print(f'Wrote {a.out} ({a.out.stat().st_size / 1e6:.1f} MB)')
