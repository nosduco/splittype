# AGENTS.md

splittype is a browser typing trainer for split keyboards: it reads the user's board (over WebHID, from the QMK catalog, or by shape) and retrains each finger in its own column. It is a static site with no backend, live at https://splittype.app.

## Commands

Node 22 and pnpm.

```sh
pnpm install
pnpm dev                      # http://localhost:5173
pnpm test                     # Vitest, jsdom, Testing Library, fake-indexeddb
pnpm vitest run <file>        # one test file
pnpm build                    # tsc -b, then vite build to dist/
```

- `?fresh` uses a separate database emptied on every load, so setup runs each time. `?via` treats any board as VIA.
- `tsc -b` rewrites the tracked `tsconfig.tsbuildinfo`. Restore it with `git checkout -- tsconfig.tsbuildinfo` unless you mean to change it.

## Layout

| Folder | What lives there |
| --- | --- |
| `src/board` | Board model, WebHID reads, QMK catalog, keymaps, the on-screen board |
| `src/setup` | First-run setup: connect, search, or set up by shape |
| `src/typing` | Typing engine, key capture, error classification, the text view |
| `src/lessons` | Curriculum, drills and the lesson screen |
| `src/endless` | The Typing tab: endless text and timed tests |
| `src/stats`, `src/settings` | Stats and Settings screens |
| `src/db` | IndexedDB storage (Dexie) and data import |
| `src/content` | Word list, pseudo-words, code snippets |
| `src/app` | Shell, header, routing, the How it works page, the welcome card |
| `src/test` | Test setup and frozen fixtures |
| `public` | Icons, preview card, robots.txt, sitemap.xml and the 404 page, copied to the build as is |

## Rules

- The app never writes to the keyboard. The only HID commands allowed are `0x02` (value id `0x02` only), `0x11`, `0x12`, and the Vial reads `0xFE 0x00` (keyboard id), `0xFE 0x01` (definition size) and `0xFE 0x02` (definition page). `allowed()` in `src/board/webhid.ts` enforces this, and the browser does not, so that list is the only guard. Do not add a command without the maintainer's agreement.
- Network: `keyboards.qmk.fm` during setup only, and `api.github.com` for the star count at most once a day in production builds. Cloudflare adds its analytics beacon at the edge; the repo adds none. Practice data never leaves the browser.
- Setup takes the fewest steps to an accurate board, with a fallback at every step.
- Keystroke handling stays synchronous. Persistence is batched off the keydown path.
- Tests use the frozen fixtures in `src/test/fixtures/`, never live app data, and never the network (`src/test/setup.ts` makes `fetch` reject).
- Behavior changes come with a test that failed first.
- No emojis and no em dashes in code comments, UI copy or docs.
- Commit messages follow Conventional Commits, lowercase: `type(scope): description`. Types: `feat`, `fix`, `docs`, `build`, `refactor`, `test`, `chore`, `perf`. The scope is optional, the description starts lowercase (proper nouns keep their case), and the header is at most 72 characters.
