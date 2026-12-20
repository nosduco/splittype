// Tests run in Node and read binary fixtures; the app itself never imports this.
// A shim instead of @types/node, which would also type the app's browser code as Node.
declare module 'node:fs' {
  export function readFileSync(path: string): Uint8Array;
  export function existsSync(path: string): boolean;
}
