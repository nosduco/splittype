import { readFileSync } from 'node:fs';
import type { KeymapData } from '../board/keymap';
import { LOTUS_PRODUCT, LOTUS_VENDOR } from '../board/profile';
import type { VialRead } from '../board/vial';
import { DEVICE_FILTER } from '../board/webhid';
import { fixtureDef, fixtureKeymap as fixture } from './board';

export const LOTUS_XZ = new Uint8Array(readFileSync('src/test/fixtures/lotus58-definition.xz'));
export const LOTUS_UID = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
export const LOTUS_UID_HEX = '0102030405060708';

/** What reading a Lotus over Vial returns. */
export const lotusRead = (keymap: KeymapData = fixture, uid = LOTUS_UID_HEX): VialRead => ({
  vendorId: LOTUS_VENDOR,
  productId: LOTUS_PRODUCT,
  uid,
  definition: fixtureDef,
  keymap,
});

type Listener = (e: { data: DataView }) => void;

/** Answers VIA reads from the frozen fixture, like the real board. */
export class FakeDevice {
  sent: Uint8Array[] = [];
  opened = false;
  vendorId = LOTUS_VENDOR;
  productId = LOTUS_PRODUCT;
  /** Like a board Chrome may not open (Linux without the udev rule). */
  failOpen = false;
  /** Like a board unplugged after it was opened: every send fails. */
  failSend = false;
  /** Like Chromium: open() and close() reject while another state change is in progress. */
  private changing = false;
  /** Sends a keymap reply for the wrong offset before each real one. */
  staleReplies = false;
  /** Answers Vial's 0xFE reads like a Vial board, or like a VIA-only board (0xFF). Unset: VIA-only. */
  vial: { protocol: number; uid: Uint8Array; xz: Uint8Array } | 'via' | undefined;
  /** A definition page that never gets an answer, like a board unplugged mid-read. */
  dropPage: number | null = null;
  /** Vial subcommands (0x00 id, 0x01 size) whose next answer is preceded once by another app's reply. */
  strayBefore: number[] = [];
  /** Overrides the layer count the board reports. */
  layerCount: number | null = null;
  collections = [{ usagePage: DEVICE_FILTER.usagePage, usage: DEVICE_FILTER.usage }];
  productName = 'Lotus 58 Glow';
  /** Serves this keymap instead of the frozen fixture. */
  keymap: KeymapData | null = null;
  private listeners = new Set<Listener>();
  constructor(private silent = false) {}
  addEventListener(_: 'inputreport', fn: Listener) {
    this.listeners.add(fn);
  }
  removeEventListener(_: 'inputreport', fn: Listener) {
    this.listeners.delete(fn);
  }
  private async change(to: boolean) {
    if (this.changing) throw new Error('An operation that changes the device state is in progress.');
    if (this.opened === to) return;
    this.changing = true;
    await new Promise((r) => setTimeout(r, 5));
    this.opened = to;
    this.changing = false;
  }
  open() {
    if (this.failOpen) return Promise.reject(new DOMException('Failed to open the device.', 'NotAllowedError'));
    return this.change(true);
  }
  close() {
    return this.change(false);
  }
  async sendReport(_reportId: number, data: BufferSource) {
    const req = new Uint8Array(data as ArrayBuffer);
    if (this.failSend) throw new DOMException('Failed to write the report.', 'NotAllowedError');
    this.sent.push(req);
    if (this.silent) return;
    if (req[0] === 0xfe) return this.vialReply(req);
    const res = new Uint8Array(32);
    res.set(req.slice(0, 4));
    const km = this.keymap ?? fixture;
    if (req[0] === 0x02) new DataView(res.buffer).setUint32(2, km.layoutOptions);
    if (req[0] === 0x11) res[1] = this.layerCount ?? km.layers.length;
    if (req[0] === 0x12) {
      const flat = km.layers.flat(2);
      const off = (req[1] << 8) | req[2];
      for (let i = 0; i < req[3]; i++) {
        const k = Math.floor((off + i) / 2);
        res[4 + i] = (off + i) % 2 === 0 ? flat[k] >> 8 : flat[k] & 0xff;
      }
    }
    if (this.staleReplies && req[0] === 0x12) {
      const stale = res.slice();
      stale[2] = (stale[2] + 28) & 0xff;
      stale.fill(0xee, 4);
      setTimeout(() => this.listeners.forEach((fn) => fn({ data: new DataView(stale.buffer) })), 0);
    }
    this.reply(res);
  }
  private reply(res: Uint8Array) {
    setTimeout(() => this.listeners.forEach((fn) => fn({ data: new DataView(res.buffer) })), 0);
  }
  /** No command echo, like real Vial firmware. */
  private vialReply(req: Uint8Array) {
    const stray = this.strayBefore.indexOf(req[1]);
    if (stray >= 0) {
      this.strayBefore.splice(stray, 1);
      const junk = new Uint8Array(32).fill(0xee);
      junk.set([0x12, 0x00, 0x1c, 0x1c]);
      this.reply(junk);
    }
    const res = new Uint8Array(32);
    const v = this.vial;
    if (!v || v === 'via') {
      res[0] = 0xff;
      return this.reply(res);
    }
    const view = new DataView(res.buffer);
    if (req[1] === 0x00) {
      view.setUint32(0, v.protocol, true);
      res.set(v.uid, 4);
    }
    if (req[1] === 0x01) view.setUint32(0, v.xz.length, true);
    if (req[1] === 0x02) {
      const page = new DataView(req.buffer, req.byteOffset).getUint32(2, true);
      if (page === this.dropPage) return;
      res.set(v.xz.slice(page * 32, page * 32 + 32));
    }
    this.reply(res);
  }
}

