<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.svg">
    <img src="docs/wordmark-light.svg" alt="splittype" width="290">
  </picture>
</h1>

A typing trainer for split keyboards. It shows your own board on screen and teaches the keys a few at a time.

**[splittype.app](https://splittype.app)** runs in the browser, with no account and nothing to install.

[![A lesson on the home row: the words to type, and a Lotus 58 with its keys colored by finger and the next key lit](docs/screenshot.png)](https://splittype.app)

## Why

When I moved to a split board (a Lotus 58), my typing fell apart. I had never used my pinkies, my hands wandered off the home row, and I kept hitting the key next to the one I wanted. Other typing sites didn't know my keyboard or which finger goes where, so I made this.

## What it does

- Shows your own board, with each key colored by finger.
- Tells you what went wrong: wrong hand, wrong finger, missed reach, or hands out of position.
- Uses your pinkies from the first lesson.
- Accuracy first, then speed.

## How lessons work

You start on the eight home row keys. New keys unlock a pair at a time, once every key so far is learned (35 wpm and 95% accuracy by default). A wrong key stops you and you retype the word. If you already touch type, you can open every key right after the home row. Each line leans on the key that needs work most. The on-screen board fades as you learn, and missed words come back a few lines later. After the letters come capitals, then your slowest letter combinations.

The Typing tab is free practice on every key: endless text, or a timed or word-count test, with caps, punctuation, numbers or code mixed in.

The method and the research behind it are on the [How it works](https://splittype.app/about) page.

## Keyboards and browsers

- **Any split board.** In Chrome or Edge, Vial and VIA boards are read automatically over WebHID. Any other board: find it by name in QMK's keyboard catalog, or pick its shape and press its keys.
- **Firefox and Safari** work too. Only reading the board automatically needs Chrome or Edge. Safari can delete a site's data after you use Safari for seven days without opening the site, so export yours from Settings before a break.
- **Read-only.** The app never writes to your keyboard. It sends only a short list of read commands, enforced in `src/board/webhid.ts`.
- **Layouts.** A layout set in the keyboard (Colemak, Dvorak or your own) works. If the computer itself has letters on other keys than US English, finger coaching and key hints turn off, and accuracy and speed still count. If only punctuation is on other keys, lessons leave those marks out.

## Privacy

Your practice data stays in your browser (IndexedDB). There is no account and nothing you type is uploaded. Settings can export everything to a JSON file and import it into another browser.

The site talks to three places, none of them with your practice data:

- QMK's keyboard catalog (`keyboards.qmk.fm`), only while you set up a board.
- GitHub's API, at most once a day, for the star count in the header.
- Cloudflare Web Analytics, which counts visits and sets no cookies.

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers running it locally, the tests and the few rules the code keeps.

## Credits

- Word list: [first20hours/google-10000-english](https://github.com/first20hours/google-10000-english), derived from the Google Web Trillion Word Corpus. It has its own terms (educational and personal use): see `src/content/data/README.md`.
- [xz-decompress](https://www.npmjs.com/package/xz-decompress) (MIT) unpacks Vial keyboard definitions.
- Board layouts in setup come live from [QMK's keyboard API](https://keyboards.qmk.fm).
- Test fixtures in `src/test/fixtures/` include copies of QMK and Vial keyboard data (GPL-2.0), listed in its README.
- GitHub mark, star and heart icons from [Octicons](https://github.com/primer/octicons) (MIT).
- The logo and the favicon's "s" are traced from [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) (SIL Open Font License 1.1).

## License

MIT, see [LICENSE](LICENSE). Not covered by it, and under their own terms (see Credits): the word list in `src/content/data/words.txt`, and the QMK and Vial copies in `src/test/fixtures/` (GPL-2.0).
