---
name: headline-match-cut
description: Make a text match cut video, the effect where one word or short phrase stays locked in the centre of the frame while newspapers, magazines, posters, typewritten letters and book pages cut rapidly around it. Use this whenever someone asks for a text match cut, newspaper or headline match cut, word match cut, newspaper clipping effect, rapid headline montage, or a kinetic typography hook, teaser or title built on one word for Reels, TikTok, Shorts, YouTube or an event screen, even if they only describe the look. Writes original headlines and articles for the word, then delivers an MP4, WebM or PNGs in 9:16, 16:9 and 4:5, plus an editable offline app.
license: MIT. Bundled typefaces and libraries keep their own licences, see THIRD_PARTY_NOTICES.md.
compatibility: Building needs Python 3.9+. Rendering video without opening the app needs Playwright and Google Chrome or Microsoft Edge.
---

# Headline Match Cut

One word holds still. Everything around it changes. This skill writes the pages for a word, builds a self-contained app holding them, and renders the film.

Paths below are relative to this skill's folder. Write packs, apps and renders to the user's working folder, not in here.

## Choose the route

- **They want a quick result, or a tool to play with:** use the built-in text, which reads naturally around any word. Skip to step 3 and leave out `--pack`.
- **They want a film about something** (a launch, campaign, event, theme): write a text pack. The pages are readable when paused, and people do pause them, so text about the actual subject is what lifts the result.

Ask only for what you cannot sensibly assume. You need the word. Default to 9:16, 8 seconds, 30 fps. If the subject is unclear and it matters, ask one question about it.

## 1. Settle the word

Up to 24 characters: letters, numbers and accents of Western European languages. Between 4 and 12 characters looks best. Short words are drawn narrower so they do not fill the frame; long phrases come out small.

Set `caps` to `auto` for ordinary words, `name` for proper names (London, Maria), and `exact` for unusual capitals (iPhone, NASA).

## 2. Write the text pack

Read `references/text-pack.md` for the format, and skim `examples/coffee.json` for the standard to aim at. Save the pack as JSON in the user's folder, then check it:

```bash
python3 scripts/build.py --pack my-word.json --check
```

What makes a pack good:

- **Headlines carry it.** Write 20 or more for each of three acts: opening (anticipation), middle (exploring), close (arrival, the biggest lines). An 8 second film has roughly 55 cuts, so fewer means repeats. Vary where the word falls: first, middle and last. Keep most under 45 characters.
- **Use the word properly.** It should mean the same thing throughout and never feel dropped in.
- **Everything is original.** Do not copy or lightly reword real headlines, articles, lyrics or books. Leave out anything you would need a source for.
- **It is fiction dressed as print, so keep it honest.** Invent publication names instead of using real ones. Do not invent quotes, statistics or news about real people, companies or events, because a frame can be screenshotted and passed around as real. If someone wants pages made to deceive, decline that part and offer a clearly fictional version.
- **Respect the subject.** For faith, health, memorial or cultural themes, match the audience's own language, and do not present your wording as scripture or as an official source.

## 3. Build the app

```bash
python3 scripts/build.py --pack my-word.json --out my-word-match-cut.html
```

The result is one offline HTML file with a preview, every control, a text review panel and export.

## 4. Look before rendering

```bash
python3 scripts/render.py my-word-match-cut.html --check --sheet sheet.jpg
```

`--check` measures the word's inked edges in every typeface and fails if it drifts more than a pixel, is cut off or prints faintly. Then open `sheet.jpg` and actually look: awkward headlines, repeated ideas and odd line breaks are easy to see there. Fix the pack and rebuild. `--text film.txt` saves all the wording for proofreading.

## 5. Render and deliver

```bash
python3 scripts/render.py my-word-match-cut.html --aspect 9:16,16:9,4:5 --out renders
```

Useful options: `--duration 6`, `--cps 9` (cuts per second at full speed), `--seed 42` (a different arrangement), `--fps 24`, `--size 4k`, `--format webm|cuts|png`, and `--word "Anything"` to try a word with the built-in text. Other settings go in `--set`, for example `--set '{"palette":"bw","reduced":true}'`; `references/text-pack.md` lists them.

If Playwright or a suitable browser is missing, do not work around it: give the user the HTML file and tell them to open it in Chrome and press Export.

Give them the video and the HTML file. Mention that:

- The film cuts quickly. For a public screen, suggest a warning or the reduced flashing setting (`"reduced": true`), which caps it at 5 cuts per second and evens out brightness. That setting is not a medical safety certification.
- It is silent. Cut points are constant for a given seed, so sound can be added in an editor.

If you publish the HTML as a Claude artifact, it needs the `downloads` capability or its Save buttons will not work.

## If they want a Mac app

On a Mac, `zsh mac/build.sh ~/Applications` makes a double-clickable app with the built-in text. To put their own film's page inside, add it as the second argument: `zsh mac/build.sh ~/Applications my-word-match-cut.html`. It needs Apple's command line tools and will not replace an app that is already there. Someone who does not want to build it can download it from the project's releases page: https://github.com/samuelbernardd/headline-match-cut/releases/latest

An app built on their own Mac opens normally. A downloaded copy, or one sent to someone else, shows a security warning at first launch because it has no paid Apple signature. The README explains the approval step. Do not remove quarantine flags or change security settings for them.

## Changing things

- **Wording:** edit the pack and rebuild. Single lines can also be edited in the app under Review text.
- **Layouts, papers or typefaces:** `assets/app/engine.js`. Re-run `--check` in all three ratios with a short word, a long word and one with descenders, since those break first.
