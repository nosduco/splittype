import listJson from './fixtures/qmk-keyboard-list.json';
import usbJson from './fixtures/qmk-usb.json';
import lotusJson from './fixtures/qmk-lotus58.json';
import crkbdJson from './fixtures/qmk-crkbd-rev1.json';
import ergodoxJson from './fixtures/qmk-ergodox-ez-base.json';
import { CatalogError, type Catalog } from '../board/catalog';
import { parseQmkInfo, usbCandidates } from '../board/qmk';

const BOARDS: Record<string, unknown> = {
  'tweetydabird/lotus58': lotusJson,
  'crkbd/rev1': crkbdJson,
  'ergodox_ez/base': ergodoxJson,
};

/** The catalog from frozen fixtures. Boards without a fixture fail like an unreachable catalog. */
export function fixtureCatalog(): Catalog {
  return {
    list: async () => (listJson as { keyboards: string[] }).keyboards,
    usb: async (vendorId, productId) => usbCandidates(usbJson, vendorId, productId),
    board: async (path) => {
      if (!Object.hasOwn(BOARDS, path)) throw new CatalogError();
      return parseQmkInfo(path, BOARDS[path]);
    },
  };
}

/** A catalog that cannot be reached. */
export function deadCatalog(): Catalog {
  const fail = () => Promise.reject(new CatalogError());
  return { list: fail, usb: fail, board: fail };
}
