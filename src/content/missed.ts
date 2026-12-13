/** Words typed with errors come back `delay` units later (lines in Lessons, words in Endless). */
export class MissedQueue {
  private items: { word: string; at: number }[] = [];

  constructor(private readonly delay: number) {}

  push(word: string, at: number): void {
    if (this.items.some((i) => i.word === word)) return;
    this.items.push({ word, at });
  }

  due(at: number, accept: (w: string) => boolean, max: number): string[] {
    const out: string[] = [];
    this.items = this.items.filter((i) => {
      if (out.length < max && at >= i.at + this.delay && accept(i.word)) {
        out.push(i.word);
        return false;
      }
      return true;
    });
    return out;
  }
}
