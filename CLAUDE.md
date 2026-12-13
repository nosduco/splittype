# splittype

Personal typing trainer for a Lotus 58 Glow split keyboard (Vial firmware).

- Read `SPEC.md` before any work. It is the source of truth for behavior.
- Board reference data and a read-only dump script live in `docs/board/`.
- Use pnpm for everything (`pnpm dev`, `pnpm test`, `pnpm build`).
- The app must never write to the keyboard. HID commands allowed: `0x02` (value id `0x02` only), `0x11`, `0x12`.
- Keystroke handling stays synchronous. Persistence is batched off the keydown path.
- Tests use the frozen fixtures in `src/test/fixtures/`, never the app snapshot.
- No emojis and no em dashes, in code comments or UI copy.
- Commits are never co-authored. Never push without being asked.
