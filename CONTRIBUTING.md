# Contributing

Issues and pull requests are welcome. splittype is a small project, so a few habits keep it easy to review.

## Before you start

- For anything bigger than a bug fix or a small copy change, open an issue first so we can agree on the approach.
- Keep each pull request to one change.

## Setup

Node 22 and pnpm.

```sh
pnpm install
pnpm dev     # http://localhost:5173
pnpm test
pnpm build
```

Open `http://localhost:5173/?fresh` to get a clean database and first-run setup on every load. WebHID works on `localhost`, in Chrome or Edge.

## What a pull request needs

- A test for any behavior change, written to fail before the fix. `pnpm test` and `pnpm build` pass.
- Commit messages in Conventional Commits, lowercase, for example `fix(lessons): keep the cursor on the first word`.
- No emojis or em dashes in code comments, UI copy or docs.

## Rules the code keeps

[AGENTS.md](AGENTS.md) has the full list. The ones that matter most:

- The app never writes to a keyboard. New HID commands need an issue first.
- No new network calls, accounts or tracking. Practice data stays in the browser.
- Keystroke handling stays synchronous.

## License

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).
