const pad = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD in local time. */
export function localDate(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isFirstOfDay(lastT: number | null, t: number): boolean {
  return lastT === null || localDate(lastT) !== localDate(t);
}
