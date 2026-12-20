# splittype

Personal typing trainer for split keyboards, built on Tony's Lotus 58 Glow (Vial firmware).

- Read `SPEC.md` before any work. It is the source of truth for behavior.
- Design notes, plans and board reference data (keymap dump, `vialdump.py`) live in the private repo `nosduco/splittype-notes`, cloned at `~/projects/splittype-notes` (`superpowers/specs/`, `superpowers/plans/`, `board/`). Write new specs and plans there, never in this repo: it is public (Tony, 2026-12-20).
- Use pnpm for everything (`pnpm dev`, `pnpm test`, `pnpm build`).
- The app must never write to the keyboard. HID commands allowed: `0x02` (value id `0x02` only), `0x11`, `0x12`, and the Vial reads `0xFE 0x00` (keyboard id), `0xFE 0x01` (definition size), `0xFE 0x02` (definition page). Added 2026-12-18 (Tony's OK) for auto-detecting any Vial board. The browser grants the device but does not limit commands, so this list is the only guard.
- Setup takes the fewest steps to an accurate board, with a fallback at every step (Tony, 2026-12-18).
- The app fetches `keyboards.qmk.fm` during setup only, and `api.github.com` for the star count at most once a day (production builds only). Cloudflare adds its Web Analytics beacon to the live site at the edge (automatic setup in the dashboard, no cookies); the repo adds none of its own. Practice data never leaves the browser (Tony, 2026-12-19).
- Keystroke handling stays synchronous. Persistence is batched off the keydown path.
- Tests use the frozen fixtures in `src/test/fixtures/`, never the app snapshot.
- No emojis and no em dashes, in code comments or UI copy.
- Commits are never co-authored. Never push without being asked.
- Commit messages follow Conventional Commits, lowercase: `type(scope): description`, type one of `feat`, `fix`, `docs`, `build`, `refactor`, `test`, `chore`, `perf`, the scope optional, the description starting lowercase (proper nouns keep their case), header at most 72 characters (Tony, 2026-12-20).
