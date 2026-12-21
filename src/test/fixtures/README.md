# Test fixtures

Frozen copies of outside data. Tests read these and never the network or `src/board/data/`.

## QMK catalog (fetched 2026-12-18, catalog `last_updated` 2026-12-15)

| File | Source |
|------|--------|
| `qmk-keyboard-list.json` | https://keyboards.qmk.fm/v1/keyboard_list.json |
| `qmk-usb.json` | https://keyboards.qmk.fm/v1/usb.json, keeping only vendor ids `0xFEED`, `0x4653`, `0x3297`, `0xC2AB` |
| `qmk-lotus58.json` | https://keyboards.qmk.fm/v1/keyboards/tweetydabird/lotus58/info.json |
| `qmk-crkbd-rev1.json` | https://keyboards.qmk.fm/v1/keyboards/crkbd/rev1/info.json |
| `qmk-ergodox-ez-base.json` | https://keyboards.qmk.fm/v1/keyboards/ergodox_ez/base/info.json |
| `qmk-keychron-q11.json` | https://keyboards.qmk.fm/v1/keyboards/keychron/q11/ansi_encoder/info.json (fetched 2026-12-21) |
| `qmk-dygma-raise.json` | https://keyboards.qmk.fm/v1/keyboards/handwired/dygma/raise/ansi/info.json (fetched 2026-12-21) |
| `qmk-rotated.json` | Written by hand: no board among 15 sampled from the catalog has a rotated key |

QMK's keyboard data is GPL-2.0. These copies are test data only; the app fetches the catalog live and ships none of it.
