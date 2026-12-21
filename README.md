# splittype

A typing trainer for split keyboards. It shows your own board on screen and teaches the keys a few at a time.

**Try it: [splittype.app](https://splittype.app)**. It runs in the browser, with no account and nothing to install.

![splittype: a lesson on the home row, with the board drawn by finger and the next key lit](docs/screenshot.png)

## Why

When I moved to a split board (a Lotus 58), my typing fell apart. I had never used my pinkies, my hands wandered off the home row, and I kept hitting the key next to the one I wanted. Other typing sites didn't know my keyboard or which finger goes where, so I made this.

## What's different

- Shows your own board, with each key colored by finger.
- Tells you what went wrong: wrong hand, wrong finger, missed reach, or hands out of position.
- Uses your pinkies from the first lesson.
- Accuracy first, then speed.

## How lessons work

You start on the eight home row keys. New keys unlock a pair at a time, once every key so far is learned (35 wpm and 95% accuracy by default). A wrong key stops you and you retype the word. Each line uses your weakest key more than the others, the on-screen board fades as you learn, and missed words come back a few lines later. After the letters come capitals, then your slowest letter combinations.

The Typing tab is free practice on every key: endless text, or a timed or word-count test, with caps, punctuation, numbers or code mixed in.

The method and the research behind it are on the [How it works](https://splittype.app/about) page.

## Keyboards and browsers

- **Any split board.** In Chrome or Edge, Vial and VIA boards are read automatically over WebHID. Any other board: find it by name in QMK's keyboard catalog, or pick its shape and press its keys.
- **Firefox and Safari** work too. Only reading the board automatically needs Chrome or Edge.
- **Read-only.** The app never writes to your keyboard. It sends only a short list of read commands, enforced in `src/board/webhid.ts`.
- Technique coaching assumes a US QWERTY layout in the operating system. On other layouts, accuracy and speed still count.

## Privacy

Your practice data stays in your browser (IndexedDB). There is no account and nothing you type is uploaded. Settings can export everything to a JSON file and import it into another browser.

The site talks to three places, none of them with your practice data:

- QMK's keyboard catalog (`keyboards.qmk.fm`), only while you set up a board.
- GitHub's API, at most once a day, for the star count in the header.
- Cloudflare Web Analytics, which counts visits and sets no cookies.

## Development

Needs Node 22 and pnpm.

```sh
pnpm install
pnpm dev        # http://localhost:5173
pnpm test       # Vitest
pnpm build      # type-check and build to dist/
```

- `http://localhost:5173/?fresh` uses a separate database that is emptied on every load, so you see first-run setup each time.
- `?via` treats any board as VIA (no Vial reads), to test the VIA path on a Vial board.
- WebHID works on `localhost` because it counts as a secure context.

Stack: Vite, React, TypeScript, Tailwind CSS, Dexie (IndexedDB), Vitest with Testing Library.

| Folder | What lives there |
| --- | --- |
| `src/board` | Board model, WebHID reads, QMK catalog, keymaps, the on-screen board |
| `src/setup` | First-run setup: connect, search, or set up by shape |
| `src/typing` | Typing engine, error classification, the text view |
| `src/lessons` | Lesson curriculum, drills and the lesson screen |
| `src/endless` | The Typing tab: endless text and timed tests |
| `src/stats`, `src/settings` | Stats and Settings screens (Settings exports data) |
| `src/db` | IndexedDB storage and data import |
| `src/content` | Word list, pseudo-words, code snippets, and the text for lessons and the Typing tab |
| `src/app` | Shell, header, routing, the How it works page |

## Deploying

The site is static files on Cloudflare Workers (`wrangler.jsonc`). Cloudflare builds and deploys every push to `main`. The How it works page at `/about` is `about.html`, which the build writes from `index.html`; any other unknown path gets `404.html`.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first: it covers setup, tests and the few rules the code keeps.

## Credits

- Word list: [first20hours/google-10000-english](https://github.com/first20hours/google-10000-english), derived from the Google Web Trillion Word Corpus. It has its own terms (educational and personal use): see `src/content/data/README.md`.
- [xz-decompress](https://www.npmjs.com/package/xz-decompress) (MIT) unpacks Vial keyboard definitions.
- Board layouts in setup come live from [QMK's keyboard API](https://keyboards.qmk.fm). The one layout bundled with the app is the Lotus 58's Vial definition (`src/board/data/lotus58-definition.json`), from [vial-kb/vial-qmk](https://github.com/vial-kb/vial-qmk) (GPL-2.0).
- Test fixtures in `src/test/fixtures/` include copies of QMK and Vial keyboard data (GPL-2.0), listed in its README.
- GitHub mark and star icons from [Octicons](https://github.com/primer/octicons) (MIT).
- The favicon's "s" is traced from [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) (SIL Open Font License 1.1).

## License

MIT, see [LICENSE](LICENSE). Not covered by it, and under their own terms (see Credits): the word list in `src/content/data/words.txt`, the Lotus 58 definition in `src/board/data/lotus58-definition.json` (GPL-2.0), and the QMK and Vial copies in `src/test/fixtures/` (GPL-2.0).
