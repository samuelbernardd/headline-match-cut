# How it works

Everything runs in one page. `scripts/build.py` joins these files, in this order.

| File in `assets/app` | Job |
|---|---|
| `library.js` | The word's forms (HARVEST, Harvest, harvest), text packs, `{w}` |
| `words.js` | `Meaning`: reads the word and context, scores text, filters. `Writer`: original headlines |
| `sources.js` | `Sources`: searches publications, reads articles, verifies |
| `engine.js` | Layouts, papers, typefaces, printing, the look of each cut, motion |
| `export.js` | MP4, WebM, PNG, ZIP |
| `memory.js` | History, choosing fresh seeds, the worlds |
| `app.js` | Interface |

Data lives in `assets/packs`: `writer.txt` (headline patterns by meaning), `publications.json` (searchable publications), `generic.json` (built-in small print).

## Meaning

`Meaning.analyse` compares the context with word lists for eight readings, applies "avoid …" phrases, and returns the reading, related terms, exclusions and search queries. With no context it falls back to the likeliest reading and says it is a guess. `Meaning.judge` scores a real article from 0 to 100 on its headline and body, and rejects excluded subjects, Safe Context terms and headlines where the word is part of a name. It is word matching, not understanding, so an odd result can slip through. When Claude does the search, Claude's own judgement is better.

## Finding real articles

- Publications in `publications.json` run WordPress, whose public search returns the publisher's own title, link and date, and allows requests from any page. Results read this way are `confirmed`.
- The GDELT news index covers far more outlets but only lists titles, and limits how often it can be asked. Its results are `listed` until the page itself is opened.
- Wikinews and Crossref add open news and journal articles.
- A browser tab cannot open other sites' pages. The Mac app and `scripts/articles.py serve` can, so there listed results are checked and become `confirmed`. Both refuse private network addresses.

To add a publication, check that `https://SITE/wp-json/wp/v2/posts?search=word` returns JSON, then add its name, host, topics and region.

## Writing

Patterns in `writer.txt` are complete, hand-written lines with a few alternatives. For each film the writer draws from a rotating share of the pool, then picks line by line for variety of type, shape and subject. Add lines under a meaning to widen it. A pool of at least three times the cuts keeps generations from repeating.

## Looks

For every cut, nine candidates are drawn up (layout, typeface, paper) and the one least like its neighbours and least used so far wins. `STOCK` lists which papers suit which layouts, so combinations stay believable.

## Canvas sizes

Every page is laid out with a short side of 1080 units, then printed at the size asked for. So a custom canvas keeps the same type sizes and margins as the presets, and wide ones gain columns (`nc()`) instead of stretching. `setSize()` holds the custom shape, and `fitSize()` keeps it within what browsers can encode.

Each page is printed on new canvases. Browsers smooth dots and type slightly differently on a canvas that has been used before, which would make the same page print two ways.

## The word lock

`optical()` rasterises the word once per typeface and scans its true inked edges. `fitHero()` scales it to a common width and puts the inked centre on the anchor, with letter positions kept to fractions of a pixel. The page is then laid out around it. Warps and perspective are zero inside the word's band.

Motion: `pose()` gives the incoming page's offset for each frame. It returns exactly zero from the landing frame to the next cut. Reveals, folds, torn clippings, page turns, zooms and rotations are built around the anchor, so the word never leaves it. Slides, stacks, whips and stop-motion travel and then land on it.

Imported screenshots: the printed word's box comes from Apple's text recognition in the Mac app, or Tesseract in a browser (downloaded when first used), and can be drawn by hand. The box is tightened to the ink, then the whole picture is scaled and moved so the word sits on the anchor.

## Seeds and history

`seed` drives the words, `look` the visuals and `move` the motion. The code in the Seed box joins them, like `937-4821-77`. With the same settings it always rebuilds the same film. History is only used to choose which new seed is freshest, so it never affects reproducibility. Edited or authentic headlines are stored in the project itself: use Save, or Restore previous, to get those back.
