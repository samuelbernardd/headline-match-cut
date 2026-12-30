# Headline Match Cut

Keep one word locked in the centre of the frame while newspapers, magazines, posters, typewritten letters and book pages cut rapidly around it. Type any word, watch it, export a video.

![Twelve frames from a film for the word Coffee, with the word in the same place on every page](docs/preview.jpg)

It works three ways:

- **As an app.** [Open it in your browser](https://samuelbernardd.github.io/headline-match-cut/), or download [`docs/index.html`](docs/index.html) to use it offline. Your word only leaves your computer if you search for real articles.
- **As a Mac app.** [Download it](https://github.com/samuelbernardd/headline-match-cut/releases/latest), with its own icon and window. See [Mac app](#mac-app) for the first launch.
- **As a skill for Claude.** Ask for "a match cut for the word Midnight, for our album launch". Claude writes original headlines and articles about your subject, then renders the video.

## What it does

- Any word or short phrase, up to 24 characters, always on the same spot
- **Understands meaning.** Tell it what your word means and what to avoid. HARVEST the revival and HARVEST the wheat crop make different films
- **Four headline modes.** Authentic finds real published headlines and links every source. Generated writes original ones. Hybrid mixes them. Manual uses yours
- **Keep the words, change the world.** One button gives approved headlines a completely new look
- 28 kinds of publication in 13 typeface families, on simulated paper, folds, halftones and ink
- 14 ways for paper to arrive, in 7 motion styles, or clean hard cuts
- A memory of past films, so new ones do not repeat, and a seed that brings any film back
- 9:16, 16:9, 4:5, 1:1 or any custom size, such as 3350 × 1080 for an LED wall, each laid out separately
- MP4, WebM, PNG stills and PNG sequences at 1080p or 4K, 24 to 60 fps
- No watermark, account or tracking
- Every line of text can be reviewed, edited or removed before export
- A reduced flashing option

## Mac app

Needs macOS 13.3 or later, on Apple silicon or Intel.

1. Download `Headline-Match-Cut-Mac.zip` from the [latest release](https://github.com/samuelbernardd/headline-match-cut/releases/latest) and double-click it to unzip.
2. Drag **Headline Match Cut** into your Applications folder and open it.
3. The first time, macOS will say it cannot check the app, because it is not signed with a paid Apple developer account. If you are happy to trust it, open **System Settings > Privacy & Security**, scroll down and choose **Open Anyway**. You only do this once.

Prefer not to trust a download? Build the same app yourself from the source here. It takes a few seconds and needs Apple's free command line tools:

```bash
git clone https://github.com/samuelbernardd/headline-match-cut
zsh headline-match-cut/mac/build.sh ~/Applications
```

The app works offline, except when searching for real articles, and remembers your last project. It makes MP4 most reliably; its WebM export can skip frames.

## Install the skill

For Claude Code:

```bash
git clone https://github.com/samuelbernardd/headline-match-cut ~/.claude/skills/headline-match-cut
```

For the Claude app, zip this folder and upload it where you manage your skills.

Claude can render videos for you if you also have Google Chrome and Playwright:

```bash
pip install playwright
```

Without them, Claude gives you the app file and you press Export yourself.

## Use it without Claude

```bash
python3 scripts/render.py docs/index.html --word "Momentum" --context "business growth" --aspect 9:16,16:9
python3 scripts/render.py docs/index.html --word "Freedom" --worlds 5
python3 scripts/render.py docs/index.html --word "Welcome" --aspect 3350x1080
python3 scripts/build.py --pack examples/coffee.json --out coffee.html
```

[`references/text-pack.md`](references/text-pack.md) explains how to write text for your own word, and [`references/how-it-works.md`](references/how-it-works.md) explains the code.

To host your own copy, fork this repository and turn on GitHub Pages for the `docs` folder in its settings.

## Good to know

- **Flashing:** these films cut up to 12 times a second. Warn your audience, or turn on Reduced flashing, which caps it at 5 and evens out brightness. It is not a certified photosensitivity test.
- **Browsers:** Chrome gives the best results. In Safari's engine, WebM export can skip frames, so use MP4 there.
- **Real headlines:** they belong to their publishers. Each one is shown with its source so you can check you may use it. The built-in filter matches words, so read the list before you export.
- **Search:** the app asks about 40 publications directly. The Mac app can also open pages from a wider news index to check them. In a browser, run `python3 scripts/articles.py serve docs/index.html` for the same.
- **Languages:** the bundled typefaces cover Western European Latin alphabets only. The built-in text is English.
- **Honest use:** the pages are fiction. Please do not use them to imitate real publications or to pass invented news off as real.

## Licence

The code and built-in text are under the [MIT License](LICENSE). The bundled typefaces and two video libraries keep their own licences, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Videos you make are yours to use.

This is an independent project. The match cut is a long-standing film editing technique, and this project is not affiliated with any other match cut tool.
