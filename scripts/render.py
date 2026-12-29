#!/usr/bin/env python3
"""Render films from a built app without opening it by hand.

  python3 scripts/render.py app.html --word "Momentum" --out renders
  python3 scripts/render.py app.html --aspect 9:16,16:9,4:5 --duration 6 --set '{"palette":"bw"}'
  python3 scripts/render.py app.html --check --sheet sheet.jpg     measure the word lock, make a contact sheet

Needs Playwright (pip install playwright) and Google Chrome or Microsoft Edge, which include the
H.264 encoder that MP4 needs. Playwright's own Chromium works for WebM, PNG, --check and --sheet.
"""
import argparse, base64, json, pathlib, sys

try: from playwright.sync_api import sync_playwright, Error as PWError
except ImportError: sys.exit('Playwright is not installed. Run: pip install playwright\nOr open the HTML file in Chrome and use its Export button.')

SHEET = '''async ([aspect, cols]) => { const {cfg, seq} = MATCHCUT, A = Engine.ASPECTS[aspect], s = 300 / A.w, w = 300, h = Math.round(A.h * s), n = seq.cards.length, pick = Array.from({length: Math.min(n, cols * 3)}, (_, i, t) => Math.round(i * (n - 1) / Math.max(1, Math.min(n, cols * 3) - 1)));
  const o = Engine.mk(cols * (w + 6), Math.ceil(pick.length / cols) * (h + 6)); pick.forEach((k, i) => o.g.drawImage(Engine.bake(seq.cards[k], aspect, s * 2, cfg), (i % cols) * (w + 6), Math.floor(i / cols) * (h + 6), w, h)); return o.toDataURL('image/jpeg', .9); }'''

# For every typeface and capitalisation: scan the word's true inked edges and compare them with the frame's anchor.
CHECK = '''async aspect => { const cfg = {...MATCHCUT.cfg, duration: 30, ramp: false, cps: 12, highlight: 0, locks: {}, removed: []}, A = Engine.ASPECTS[aspect], seen = {}, bad = [], R = [];
  const ax = A.w * (.5 + cfg.heroX / 100), ay = A.h * (.5 + cfg.heroY / 100);
  for (const c of Engine.build(cfg).cards) { const id = c.font + ' ' + c.cs + (c.src === 'p' ? 'p' : ''); if (seen[id]) continue; seen[id] = 1; await new Promise(r => setTimeout(r)); const p = Engine.bake(c, aspect, 1, cfg), h = p.hero, m = Engine.mk(A.w, A.h), g = m.g;
    g.save(); g.translate(h.ox, h.base); g.scale(h.sx, 1); g.font = `${h.size}px "mc-${h.k}"`; g.fontKerning = 'normal'; g.textRendering = 'geometricPrecision'; for (const [ch, x] of h.o.pos) g.fillText(ch, x * h.size, 0); g.restore();
    const q = g.getImageData(0, 0, A.w, A.h).data, d = p.g.getImageData(0, 0, A.w, A.h).data; let l = 1e9, r = -1, t = 1e9, b = -1, n = 0, hit = 0;
    for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) { const i = (y * A.w + x) * 4, a = q[i + 3]; if (a > 127) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; } if (a > 250 && !((x + y) % 3)) { n++; if (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11 < 115) hit++; } }
    const o = {id, dx: (l + r + 1) / 2 - ax, dy: (t + b + 1) / 2 - ay, width: (r + 1 - l) / A.w, height: (b + 1 - t) / A.h, printed: hit / n}; R.push(o); if ((!cfg.heroX && Math.abs(o.dx) > 1) || Math.abs(o.dy) > 1 || l < 4 || t < 4 || r > A.w - 5 || b > A.h - 5 || o.printed < .88) bad.push(o); }
  const mm = k => [Math.min(...R.map(o => o[k])), Math.max(...R.map(o => o[k]))].map(v => +v.toFixed(3)); return {aspect, looks: R.length, offsetX: mm('dx'), offsetY: mm('dy'), width: mm('width'), height: mm('height'), printed: mm('printed'), bad}; }'''


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('app', type=pathlib.Path); p.add_argument('--word'); p.add_argument('--caps', choices=['auto', 'name', 'exact'])
    p.add_argument('--aspect', default='9:16', help='9:16, 16:9, 4:5, or several separated by commas'); p.add_argument('--format', choices=['mp4', 'webm', 'cuts', 'png'], default='mp4', help='cuts: one PNG per cut (ZIP). png: the opening frame')
    p.add_argument('--duration', type=float); p.add_argument('--fps', type=int, choices=[24, 25, 30, 60]); p.add_argument('--cps', type=float, help='cuts per second at full speed'); p.add_argument('--seed', type=int); p.add_argument('--size', choices=['1080p', '4k'], default='1080p')
    p.add_argument('--set', type=json.loads, default={}, help='any other settings, as JSON'); p.add_argument('--out', type=pathlib.Path, default=pathlib.Path('renders'))
    p.add_argument('--check', action='store_true', help='measure the word lock instead of rendering'); p.add_argument('--sheet', type=pathlib.Path, help='save a contact sheet instead of rendering'); p.add_argument('--text', type=pathlib.Path, help='save all the text in the film instead of rendering')
    a = p.parse_args(); aspects = a.aspect.split(',')
    if not a.app.is_file(): p.error(f'{a.app} does not exist. Build it with scripts/build.py.')
    if set(aspects) - {'9:16', '16:9', '4:5'}: p.error('Aspect ratios are 9:16, 16:9 and 4:5.')
    settings = {**a.set, **{k: v for k in ('word', 'caps', 'duration', 'fps', 'cps', 'seed') if (v := getattr(a, k)) is not None}}; failed = False
    with sync_playwright() as pw:
        browser = None
        for ch in ('chrome', 'msedge', None):
            try: browser = pw.chromium.launch(**({'channel': ch} if ch else {})); break
            except PWError: pass
        if not browser: sys.exit('No browser found. Install Google Chrome, or run: playwright install chromium')
        page = browser.new_page(accept_downloads=True, viewport={'width': 1360, 'height': 860}); page.on('pageerror', lambda e: print('Page error:', e, file=sys.stderr))
        page.goto(a.app.resolve().as_uri()); page.wait_for_function('window.MATCHCUT?.ready', timeout=60000)
        cfg = page.evaluate('s => MATCHCUT.set(s)', settings)
        if a.word and cfg['word'].lower() != a.word.replace("'", '’').strip().lower(): sys.exit(f'"{a.word}" cannot be used: up to 24 characters, Western European Latin letters and numbers.')
        if a.text: a.text.write_text(page.evaluate('MATCHCUT.text()'), encoding='utf8'); print('Wrote', a.text)
        if a.check:
            for asp in aspects:
                r = page.evaluate(CHECK, asp); bad = r.pop('bad'); failed |= bool(bad); print('FAIL' if bad else 'PASS', json.dumps(r)); [print('  ', json.dumps(b)) for b in bad]
        if a.sheet:
            for asp in aspects:
                f = a.sheet if len(aspects) == 1 else a.sheet.with_stem(f"{a.sheet.stem}_{asp.replace(':', 'x')}"); f.write_bytes(base64.b64decode(page.evaluate(SHEET, [asp, 8 if asp == '9:16' else 5]).split(',')[1])); print('Wrote', f)
        if not (a.check or a.sheet or a.text):
            a.out.mkdir(parents=True, exist_ok=True); page.click('#export'); page.select_option('#xf', a.format); page.select_option('#xs', '2' if a.size == '4k' else '1')
            for asp in aspects:
                page.click(f'#xa [data-a="{asp}"]') if page.get_attribute(f'#xa [data-a="{asp}"]', 'aria-pressed') != 'true' else None
                for o in {'9:16', '16:9', '4:5'} - {asp}:
                    if page.get_attribute(f'#xa [data-a="{o}"]', 'aria-pressed') == 'true': page.click(f'#xa [data-a="{o}"]')
                page.wait_for_function('!document.getElementById("xgo").disabled'); got = []; grab = lambda d: got.append(d); page.on('download', grab); page.click('#xgo')
                page.wait_for_function('document.getElementById("xcancel").hidden', timeout=3600000); note = page.inner_text('#xpt'); page.wait_for_timeout(300); page.remove_listener('download', grab)
                if not got: print(f'FAIL {asp}: {note}'); failed = True
                for d in got: f = a.out / d.suggested_filename; d.save_as(f); print(f'Wrote {f} ({f.stat().st_size / 1e6:.1f} MB). {note}')
        browser.close()
    sys.exit(1 if failed else 0)


if __name__ == '__main__': main()
