# Test fixtures

Frozen copies of outside data. Tests read these and never the network.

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
| `qmk-quefrency-rev6.json` | https://keyboards.qmk.fm/v1/keyboards/keebio/quefrency/rev6/info.json (fetched 2026-12-21) |
| `qmk-sinc-rev4.json` | https://keyboards.qmk.fm/v1/keyboards/keebio/sinc/rev4/info.json (fetched 2026-12-21) |
| `qmk-kinesis-kint41.json` | https://keyboards.qmk.fm/v1/keyboards/kinesis/kint41/info.json (fetched 2026-12-21) |
| `qmk-klor.json` | https://keyboards.qmk.fm/v1/keyboards/geigeigeist/klor/info.json (fetched 2026-12-21) |
| `qmk-rotated.json` | Written by hand: no board among 15 sampled from the catalog has a rotated key |

QMK's keyboard data is GPL-2.0. These copies are test data only; the app fetches the catalog live and ships none of it.

## Vial definitions (GPL-2.0, from [vial-kb/vial-qmk](https://github.com/vial-kb/vial-qmk))

| File | Source |
|------|--------|
| `vial-crkbd.json`, `vial-lily58.json`, `vial-sofle.json`, `vial-sweep.json` | `keyboards/<board>/keymaps/vial/vial.json`, branch `vial`, commit `dd43959ae5c08d8a28d38a1acf7b04e86b14a344` |
| `lotus58-definition.json`, `lotus58-definition.xz` | The Lotus 58 Glow's definition as its Vial firmware serves it, the same as `keyboards/tweetydabird/lotus58/keymaps/vial/vial.json`; the `.xz` is the packed form the board sends |

These copies are test data under vial-qmk's GPL-2.0, like the QMK data above.

