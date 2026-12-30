# Text pack format

A pack is a JSON file with the text for one word. Only `word` is required. Anything left out comes from the built-in text in `assets/packs/generic.json`.

Inside any text, write the word itself or `{w}`, which is replaced with the word in the right capitals.

| Key | What it is | Aim for |
|---|---|---|
| `word` | The word or short phrase, up to 24 characters | |
| `caps` | `auto` (HARBOUR, Harbour, harbour), `name` (never lower case), `exact` (always as typed) | |
| `headlines` | Three lists: opening, middle, close. Title Case. Each must contain the word | 20+ in each, under 45 characters |
| `passages` | Three lists of single sentences containing the word. Printed very large in books, letters and journals | 8+ in each, 70 to 120 characters |
| `decks` | Lines beneath a headline. The word is optional | 12+ |
| `kickers` | Section labels, one to three words | 10+ |
| `mastheads` | Invented publication names. Real ones are refused | 7+ |
| `folios` | Small running lines, such as "Morning edition" | 5+ |
| `body` | Background paragraphs, 45 to 75 words each | 16+ |
| `notes` | Handwritten margin notes, two to four words | 8+ |
| `scenes` | Halftone pictures to use: `mountains`, `city`, `sea`, `crowd`, `field`, `sprout`, `wheat` | 3+ |
| `captions` | Object of scene name to a list of captions | 1+ per scene |
| `labels` | Object with lists for `transcript`, `study`, `stories`, `poster` | 2+ each |
| `proper` | Names to keep capitalised when a headline is set in sentence case, such as `["Lisbon", "Ana"]` | |
| `settings` | Starting settings for the app, below | |

`headlines` and `passages` can also be one flat list, used for all three acts, but the film then loses its build.

Each headline must contain the word as a whole word. For "Run", "Running" does not count.

## Settings

Use these in a pack's `settings`, or with `render.py --set`.

| Setting | Range | Default |
|---|---|---|
| `duration` | 1 to 30 seconds | 8 |
| `fps` | 24, 25, 30, 60 | 30 |
| `cps` | 1 to 15 cuts per second at full speed | 12 |
| `ramp` | Speed builds through the film | true |
| `title` | End on a clean title card | true |
| `titleFont` | `anton`, `league`, `archblk`, `worksans`, `intert`, `playfair`, `dmserif`, `alfa`, `krona`, `abril`, `playi`, `cormo`, `fell`, `zilla` | `anton` |
| `reduced` | Slower, more even brightness | false |
| `aspect` | `9:16`, `16:9`, `4:5`, `1:1`, `custom` | `9:16` |
| `size` | Pixels for `custom`, such as `{"w": 3350, "h": 1080}`. Even, 240 to 8000, up to 10 to 1 | 3350 by 1080 |
| `context`, `excludes` | What the word means, and what to keep out | |
| `reading` | Force a meaning: `faith`, `farming`, `business`, `personal`, `sport`, `arts`, `civic`, `general` | worked out |
| `useAs` | `auto`, `thing` (harvest), `statement` (He is risen) | `auto` |
| `mode`, `mix` | `authentic`, `generated`, `hybrid`, `manual`; authentic share 0 to 100 | `generated`, 60 |
| `safe` | Filter tragedy, violence, scandal and politics from searches | true |
| `lang`, `region`, `from`, `to` | Search language (`en`, `es`, `fr`, `de`, `pt`, `it`), region (`AU`, `NZ`, `US`, `UK`, `CA`, `EU`), dates | `en`, any |
| `motion`, `motionAmt` | `classic`, `chaos`, `cinematic`, `vintage`, `editorial`, `stop`, `all`; intensity 0 to 100 | `classic`, 50 |
| `styles` | Publication families: `broadsheet`, `tabloid`, `vintage`, `magazine`, `digital`, `clipping`, `books`, `letters`, `design` | all |
| `random` | 0 to 100, how far pages stray from their standard form | 80 |
| `age` | Paper age, 0 fresh to 100 antique | 50 |
| `anchor` | Line the word up by its visual `centre` or its `baseline` | `centre` |
| `look`, `move` | Separate seeds for visuals and motion. 0 follows `seed` | 0 |
| `heroSize` | 50 to 90, percent of frame width | 76 |
| `heroX`, `heroY` | Position offset, -15 to 15 and -25 to 25 percent | 0 |
| `upper` | Capitals on every cut | false |
| `groups` | Typeface families: `condensed`, `news`, `editorial`, `grotesk`, `typewriter`, `book`, `slab`, `hand`, `letterpress`, `sans`, `extended`, `italic`, `light` | all |
| `variation` | 0 to 100, how often the typeface changes | 100 |
| `texture`, `grain`, `camera`, `highlight` | 0 to 100 | 60, 35, 35, 30 |
| `palette` | `archive`, `ivory`, `cream`, `grey`, `bw`, `rose`, `sky`, `sage`, `kraft`, `navy`, `oxblood` | `archive` |
| `accent`, `marker` | Hex colours for red ink and highlighter | `#a63a2e`, `#ecd159` |
| `seed` | 0 to 999999. The same seed gives the same film | 937 |

Mostly neutral paper with one accent colour looks the most like print.

A pack can also be opened in the app itself with the Open button, no build needed.
