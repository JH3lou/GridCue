export type Day = { day: string; downloads: number };
type Versions = Record<string, number>;
export type Snapshot = { days: Day[]; end: string; versions: Versions | null; checked: number };

const cacheKey = "gridcue.npm.v1";
const publication = "2026-09-25";
const dayMs = 86400000;
export const utcDay = (time: number) => new Date(time).toISOString().slice(0, 10);
const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function validEnd(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value >= publication &&
    value < utcDay(Date.now()) &&
    Number.isFinite(Date.parse(value)) &&
    utcDay(Date.parse(value)) === value
  );
}

function validDays(rows: unknown, start: string, end: string): rows is Day[] {
  const from = Date.parse(start);
  return (
    Array.isArray(rows) &&
    rows.length === (Date.parse(end) - from) / dayMs + 1 &&
    rows.every((row, i) => row?.day === utcDay(from + i * dayMs) && count(row.downloads))
  );
}

function validVersions(value: unknown): value is Versions {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.entries(value).every(([version, n]) => /^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/.test(version) && count(n))
  );
}

export function readCache(): Snapshot | null {
  try {
    const data = JSON.parse(localStorage.getItem(cacheKey) ?? "null");
    if (
      validEnd(data?.end) &&
      validDays(data.days, publication, data.end) &&
      count(data.checked) &&
      data.checked <= Date.now() &&
      (data.versions === null || validVersions(data.versions))
    )
      return data;
  } catch {
    // Browsers may disable storage.
  }
  return null;
}

async function request(path: string, { retries = 2, timeout = 8000 } = {}) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`https://api.npmjs.org/${path}`, { signal: AbortSignal.timeout(timeout) });
    if (response.ok) {
      const data = await response.json();
      if (data?.package !== "gridcue") throw new Error("Unexpected package");
      return data;
    }
    if (attempt === retries || (response.status !== 429 && response.status < 500)) throw new Error("npm unavailable");
    await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
  }
}

async function history() {
  const point = await request("downloads/point/last-day/gridcue");
  const end: unknown = point.end;
  if (!validEnd(end) || point.start !== end || !count(point.downloads)) throw new Error("Invalid latest day");
  const days: Day[] = [];
  // npm includes both bounds and silently truncates requests over roughly 18 months.
  for (let from = Date.parse(publication); from <= Date.parse(end); from += 500 * dayMs) {
    const start = utcDay(from);
    const stop = utcDay(Math.min(from + 499 * dayMs, Date.parse(end)));
    const range = await request(`downloads/range/${start}:${stop}/gridcue`);
    if (range.start !== start || range.end !== stop || !validDays(range.downloads, start, stop)) throw new Error("Incomplete history");
    days.push(...range.downloads);
  }
  if (days.at(-1)?.downloads !== point.downloads) throw new Error("Inconsistent latest count");
  return { end, days };
}

export async function loadDownloads(): Promise<Snapshot> {
  const [series, weekly] = await Promise.all([
    history(),
    request("versions/gridcue/last-week", { retries: 0, timeout: 3000 }).catch(() => null),
  ]);
  const saved = readCache();
  if (saved && saved.end > series.end) throw new Error("Older npm history");
  const versions = validVersions(weekly?.downloads) ? weekly.downloads : null;
  const snapshot = { ...series, versions, checked: Date.now() };
  try {
    localStorage.setItem(cacheKey, JSON.stringify(snapshot));
  } catch {
    // A storage quota must not hide a successful refresh.
  }
  return snapshot;
}

const sum = (days: Day[]) => days.reduce((total, row) => total + row.downloads, 0);
export function summarize(days: Day[], period: number) {
  const selected = days.slice(-period);
  const total = sum(selected);
  const previous = period > 0 && days.length >= 2 * period ? sum(days.slice(-2 * period, -period)) : null;
  return { selected, total, previous, change: previous ? (total - previous) / previous : null };
}
