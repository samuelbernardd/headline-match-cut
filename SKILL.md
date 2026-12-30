---
name: headline-match-cut
description: Make a text match cut video, the effect where one word or short phrase stays locked in the centre of the frame while newspapers, magazines, posters, letters and web articles cut or slide rapidly around it. Use this whenever someone asks for a text match cut, newspaper or headline match cut, word match cut, newspaper clipping effect, rapid headline montage, or a kinetic typography hook, teaser or title built on one word for Reels, TikTok, Shorts, YouTube or an event screen, even if they only describe the look. Works out what the word should mean, finds real published headlines and checks their sources, writes original ones, or mixes both, then delivers an MP4, WebM or PNGs in 9:16, 16:9, 4:5, 1:1 or any custom pixel size such as an LED wall, plus an editable offline app. Also use it to make fresh visual versions of an approved match cut without changing its words.
license: MIT. Bundled typefaces and libraries keep their own licences, see THIRD_PARTY_NOTICES.md.
compatibility: Building needs Python 3.9+. Rendering video without opening the app needs Playwright and Google Chrome or Microsoft Edge. Finding real articles needs web search or internet access.
---

# Headline Match Cut

One word holds still. Everything around it changes. This skill decides what the word means, gathers or writes the headlines, builds a self-contained app holding them, and renders the film.

Paths below are relative to this skill's folder. Write projects, packs, apps and renders to the user's working folder, not in here.

## 1. Settle the word and its meaning

Up to 24 characters: letters, numbers and accents of Western European languages. Between 4 and 12 looks best. Phrases work ("He is risen").

Meaning comes before keywords. HARVEST for a church and HARVEST for a grain co-op are different films. From what they said, write down: the intended meaning in a sentence, the feeling, related ideas, who it is for, and what to keep out. If the meaning is unclear and it matters, say your best guess and ask one question. Pass the result as `context` ("A spiritual harvest: people coming to faith, lives changed. Avoid farming, death").

Defaults: 9:16, 8 seconds, 30 fps, generated headlines.

## 2. Choose where the words come from

| Mode | Use it when |
|---|---|
| Generated | They want original lines, or have not said. Always works |
| Authentic | They ask for real headlines, real articles or real press |
| Hybrid | They want real press with original lines filling the gaps. Default 60% authentic |
| Manual | They give you the lines |

An 8 second film at full speed has about 55 cuts, so 55 lines avoids repeats. Slower films need fewer.

### Generated

Write a text pack: read `references/text-pack.md` for the format and skim `examples/coffee.json` for the standard. Mix news, features, editorials, community and human interest stories, columns, very short lines, long ones, pull quotes and article sentences. Move the word around: first, middle, last. Avoid stock phrases ("unlock", "journey", "more than just"), repeated shapes ("The X of Y" five times) and motivational slogans. Then:

```bash
python3 scripts/build.py --pack my-word.json --check
python3 scripts/build.py --pack my-word.json --out my-word.html
```

For a quick result, skip the pack: `render.py docs/index.html --word "Harvest" --context "…"` uses the built-in writer.

### Authentic

Real means found, opened and checked. Never write a headline, publication, date or link from memory.

1. Search the web with several queries built from the meaning, such as `"harvest" Christian revival` and `"harvest" new believers baptised`, not the word alone. Look across newspapers, magazines, trade and community press, faith publications and archives, and different countries if it suits.
2. Read the results against the meaning. Drop those that only share the word, that use it as a name ("Harvest Bible Chapel"), or that sit in a story about tragedy, scandal or politics unless they asked for that.
3. Save what is left as `found.json` with each `text` copied exactly, its `url`, and your own `score` from 0 to 100 for relevance. The format is at the top of `scripts/articles.py`. Where the word is in the article but not its headline, use the exact sentence and `"format": "sentence"`.
4. Check them:

```bash
python3 scripts/articles.py check found.json --out project.json
```

It opens each page and keeps only headlines and sentences that are really there. Report what it left out. Do not repair a failure by rewording it.

If too few survive, say how many you have and offer to fill the rest with generated headlines. Only do so on a yes, unless they chose Hybrid. Original lines go in the same file without a `url`.

The app can also search by itself: open it and choose Authentic. It asks about 40 publications directly.

On screen, an authentic page shows its true publication and date, and its columns are unreadable print, so no invented sentence ever sits under a real headline. Reworded headlines are labelled Adapted and lose the publication name. Keep it that way.

## 3. Look before rendering

```bash
python3 scripts/render.py APP.html --project project.json --check --sheet sheet.jpg --text film.txt
```

Use `my-word.html` as APP for a pack, or `docs/index.html` for a project. `--check` measures the word's inked edges in every typeface and confirms every page lands exactly in place. Then open `sheet.jpg` and actually look, and read `film.txt`: awkward lines, repeated ideas and anything off-meaning are easy to see there.

## 4. Render and deliver

```bash
python3 scripts/render.py APP.html --project project.json --aspect 9:16,16:9,4:5,1:1 --out renders
```

**Custom sizes.** `--aspect` also takes exact pixels, alone or mixed with the others: `--aspect 3350x1080,9:16`. Use this for LED walls, stage screens, banners and projector blends. Sides must be even, from 240 to 8000 pixels, and no more than 10 to 1; anything else is adjusted and reported. Pages are laid out afresh for the shape, not stretched. Ask for the exact pixel size of the screen if they only say "for our LED wall". On very wide canvases the word is held to a height that leaves room for a page around it, so it fills less of the width. If MP4 fails at a very large size, use `--format webm` or PNGs.

Useful options: `--motion classic|chaos|cinematic|vintage|editorial|stop|all`, `--duration 6`, `--cps 9` (cuts per second at full speed), `--seed 42`, `--fps 24`, `--size 4k`, `--format webm|cuts|png`. Everything else goes in `--set`, listed in `references/text-pack.md`.

Motion needs a few frames per cut to be seen, so use about 6 to 8 cuts per second with anything but Classic.

**Same words, new world.** When the words are approved and they want more versions, do not rewrite anything:

```bash
python3 scripts/render.py APP.html --project project.json --worlds 5 --out renders
```

Each version gets a different art direction, layouts and motion with identical wording.

If Playwright or a suitable browser is missing, do not work around it: give the user the HTML file and tell them to open it in Chrome and press Export.

Give them the video and the HTML file, and mention:

- Which headlines are authentic, with their links, and which you wrote.
- Real headlines belong to their publishers. Whether a use is allowed is the user's call.
- The film cuts quickly. For a public screen suggest a warning or `"reduced": true`, which caps it at 5 cuts per second and calms the motion. It is not a medical safety certification.
- It is silent, and the cut points are fixed for a given seed, so sound can be added in an editor.
- The seed, so they can get the same film again.

If you publish the HTML as a Claude artifact, it needs the `downloads` capability or its Save buttons will not work, and article search may be blocked there.

## Honesty

These pages are convincing, and a frame can be passed around as a photo of a real newspaper. So:

- Invent publication names for generated lines. The pack checker refuses real ones.
- Do not write generated quotes, statistics or news about real people, companies or events.
- If someone wants pages made to deceive, decline that part and offer a clearly fictional version.
- For faith, health, memorial or cultural themes, use the audience's own language, and do not present your wording as scripture.

## If they want a Mac app

On a Mac, `zsh mac/build.sh ~/Applications` makes a double-clickable app. To put their own page inside, add it as the second argument. The Mac app can also open article pages to check them, and read the words on an imported screenshot. It needs Apple's command line tools and will not replace an app that is already there. Ready-made copies are on the releases page: https://github.com/samuelbernardd/headline-match-cut/releases/latest

An app built on their own Mac opens normally. A downloaded copy shows a security warning at first launch because it has no paid Apple signature. The README explains the approval step. Do not remove quarantine flags or change security settings for them.

## Changing things

`references/how-it-works.md` maps the code: meaning, search, writing, layouts, motion, the word lock, history and seeds. After changing layouts, typefaces or motion, run `--check` in all four shapes and one very wide custom size with a short word, a long phrase and one with descenders, since those break first.
