# Security

Report a security problem privately, with the "Report a vulnerability" button on this repository's Security tab, not in a public issue.

Two things count as security problems here even when nothing is stolen:

- Any way to make the app send a keyboard a command outside the read-only list in `src/board/webhid.ts`. The app must never write to a keyboard.
- Any way for practice data to leave the browser.
