import { DEVICE_FILTER } from '../board/webhid';
import { fixtureKeymap as fixture } from './board';

type Listener = (e: { data: DataView }) => void;

/** Answers VIA reads from the frozen fixture, like the real board. */
export class FakeDevice {
  sent: Uint8Array[] = [];
  opened = false;
  vendorId = DEVICE_FILTER.vendorId;
  productId = DEVICE_FILTER.productId;
  /** Like Chromium: open() and close() reject while another state change is in progress. */
  private changing = false;
  /** Sends a keymap reply for the wrong offset before each real one. */
  staleReplies = false;
  collections = [{ usagePage: DEVICE_FILTER.usagePage, usage: DEVICE_FILTER.usage }];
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
    return this.change(true);
  }
  close() {
    return this.change(false);
  }
  async sendReport(_reportId: number, data: BufferSource) {
    const req = new Uint8Array(data as ArrayBuffer);
    this.sent.push(req);
    if (this.silent) return;
    const res = new Uint8Array(32);
    res.set(req.slice(0, 4));
    if (req[0] === 0x02) new DataView(res.buffer).setUint32(2, fixture.layoutOptions);
    if (req[0] === 0x11) res[1] = fixture.layers.length;
    if (req[0] === 0x12) {
      const flat = fixture.layers.flat(2);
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
    setTimeout(() => this.listeners.forEach((fn) => fn({ data: new DataView(res.buffer) })), 0);
  }
}

