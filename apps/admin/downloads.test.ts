import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadDownloads, readCache, summarize } from "./downloads";

const days = Array.from({ length: 501 }, (_, i) => ({
  day: new Date(Date.UTC(2026, 8, 25 + i)).toISOString().slice(0, 10),
  downloads: i === 0 ? 0 : 2,
}));
const first = { package: "gridcue", start: "2026-09-25", end: "2028-02-06", downloads: days.slice(0, 500) };
const last = { package: "gridcue", start: "2028-02-07", end: "2028-02-07", downloads: days.slice(500) };
const versions = { package: "gridcue", downloads: { "0.1.0": 12, "0.2.0": 2 } };
const routes = new Map<string, unknown>();
let stored: string | null;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2028-02-08T01:00Z") });
  stored = null;
  vi.stubGlobal("localStorage", {
    getItem: () => stored,
    setItem: (_: string, value: string) => {
      stored = value;
    },
  });
  routes.set("/downloads/point/last-day/gridcue", { ...last, downloads: 2 });
  routes.set("/downloads/range/2026-09-25:2028-02-06/gridcue", first);
  routes.set("/downloads/range/2028-02-07:2028-02-07/gridcue", last);
  routes.set("/versions/gridcue/last-week", versions);
  vi.stubGlobal("fetch", async (url: string) => {
    const data = routes.get(new URL(url).pathname);
    if (data instanceof Response) return data;
    return data ? Response.json(data) : new Response(null, { status: 404 });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("includes the first zero and the 501st day exactly once and saves the verified series", async () => {
  const snapshot = await loadDownloads();
  expect(snapshot.days).toEqual(days);
  expect(snapshot.versions).toEqual(versions.downloads);
  expect(readCache()).toEqual(snapshot);
});

it.each([
  { ...first, package: "other" },
  { ...first, end: "2028-02-05" },
  { ...first, downloads: first.downloads.slice(1) },
  { ...first, downloads: [days[1], ...days.slice(1, 500)] },
  { ...first, downloads: [{ ...days[0], downloads: -1 }, ...days.slice(1, 500)] },
])("refuses a malformed or truncated range and retains the last snapshot %#", async (bad) => {
  const valid = await loadDownloads();
  routes.set("/downloads/range/2026-09-25:2028-02-06/gridcue", bad);
  await expect(loadDownloads()).rejects.toThrow();
  expect(readCache()).toEqual(valid);
});

it("ignores corrupt cache data and tolerates a missing version breakdown", async () => {
  stored = "{";
  expect(readCache()).toBeNull();
  routes.delete("/versions/gridcue/last-week");
  const result = await loadDownloads();
  expect(result.days).toEqual(days);
  expect(result.versions).toBeNull();
  stored = JSON.stringify({ ...result, days: days.slice(1) });
  expect(readCache()).toBeNull();
});

it("does not roll back to a complete but older series", async () => {
  const saved = await loadDownloads();
  routes.set("/downloads/point/last-day/gridcue", { ...first, start: first.end, downloads: 2 });
  await expect(loadDownloads()).rejects.toThrow();
  expect(readCache()).toEqual(saved);
});

it("does not hold the history for retries of a failed version breakdown", async () => {
  routes.set("/versions/gridcue/last-week", new Response(null, { status: 503 }));
  const loading = loadDownloads();
  await vi.advanceTimersByTimeAsync(100);
  expect(readCache()).toMatchObject({ versions: null, end: last.end });
  await loading;
});

it("retries rate-limited requests", async () => {
  const key = "/downloads/range/2028-02-07:2028-02-07/gridcue";
  routes.set(key, new Response(null, { status: 429 }));
  const loading = loadDownloads();
  await vi.advanceTimersByTimeAsync(10);
  routes.set(key, last);
  await vi.runAllTimersAsync();
  expect((await loading).days).toEqual(days);
});

it("compares only equal full periods and never divides by zero", () => {
  expect(summarize(days.slice(0, 14), 7)).toMatchObject({ total: 14, previous: 12, change: 2 / 12 });
  expect(summarize(days.slice(0, 13), 7).previous).toBeNull();
  expect(summarize(days.slice(0, 2), 1)).toMatchObject({ previous: 0, change: null });
  expect(summarize(days, 0)).toMatchObject({ total: 1000, previous: null });
});
