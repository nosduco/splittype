# splittype

Personal typing trainer for split keyboards, built on Tony's Lotus 58 Glow (Vial firmware).

- Read `SPEC.md` before any work. It is the source of truth for behavior.
- Board reference data and a read-only dump script live in `docs/board/`.
- Use pnpm for everything (`pnpm dev`, `pnpm test`, `pnpm build`).
- The app must never write to the keyboard. HID commands allowed: `0x02` (value id `0x02` only), `0x11`, `0x12`, and the Vial reads `0xFE 0x00` (keyboard id), `0xFE 0x01` (definition size), `0xFE 0x02` (definition page). Added 2026-12-18 (Tony's OK) for auto-detecting any Vial board. The browser grants the device but does not limit commands, so this list is the only guard.
- Setup takes the fewest steps to an accurate board, with a fallback at every step (Tony, 2026-12-18).
- The app fetches `keyboards.qmk.fm` during setup only, and `api.github.com` for the star count at most once a day (production builds only). Production builds load Cloudflare's Web Analytics beacon (no cookies). Practice data never leaves the browser (Tony, 2026-12-19).
- Keystroke handling stays synchronous. Persistence is batched off the keydown path.
- Tests use the frozen fixtures in `src/test/fixtures/`, never the app snapshot.
- No emojis and no em dashes, in code comments or UI copy.
- Commits are never co-authored. Never push without being asked.
