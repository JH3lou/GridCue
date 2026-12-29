import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, ExternalLink, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import logo from "../site/public/logo.svg";
import logoDark from "../site/public/logo-dark.svg";
import { Area, Chart, fullDate, number } from "./chart";
import { type Day, loadDownloads, readCache, type Snapshot, summarize, utcDay } from "./downloads";
import "./style.css";

// Adapted from dashboardcn Period Tabs and Delta Badge. See NOTICE.md.
function PeriodTabs({ period, select }: { period: number; select: (period: number) => void }) {
  return (
    <fieldset>
      <legend>Chart period</legend>
      {[7, 30, 90, 0].map((n) => (
        <label key={n}>
          <input type="radio" name="period" checked={period === n} onChange={() => select(n)} />
          {n ? `${n}D` : "All"}
        </label>
      ))}
    </fieldset>
  );
}

function DeltaBadge({ change }: { change: number }) {
  const Icon = change > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="delta" data-direction={change > 0 ? "up" : change < 0 ? "down" : "flat"}>
      {change !== 0 && <Icon aria-hidden size={15} />}
      {change.toLocaleString("en-US", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" })}
    </span>
  );
}

function Versions({ versions }: { versions: Snapshot["versions"] }) {
  const rows = Object.entries(versions ?? {}).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((n, [, count]) => n + count, 0);
  return (
    <section className="versions">
      <div className="row">
        <h2>By version</h2>
        <span>Last 7 days</span>
      </div>
      {!versions ? (
        <p>Version data unavailable. Refresh to retry.</p>
      ) : !total ? (
        <p>No downloads this week.</p>
      ) : (
        rows.map(([version, count]) => (
          <div className="version" key={version}>
            <div className="row">
              <code>v{version}</code>
              <span>
                <b>{number(count)}</b> · {Math.round((100 * count) / total)}%
              </span>
            </div>
            <div className="track">
              <div style={{ width: `${(100 * count) / total}%` }} />
            </div>
          </div>
        ))
      )}
    </section>
  );
}

function DailyTable({ days }: { days: Day[] }) {
  const [page, setPage] = useState(0);
  const end = days.length - page * 7;
  const start = Math.max(0, end - 7);
  const peak = Math.max(...days.map((d) => d.downloads), 1);
  return (
    <section className="history">
      <div className="row">
        <h2>Daily breakdown</h2>
        <div className="pager">
          <span aria-live="polite">
            {page * 7 + 1}–{days.length - start} of {days.length}
          </span>
          <button type="button" disabled={!page} aria-label="Newer days" onClick={() => setPage(page - 1)}>
            <ChevronLeft />
          </button>
          <button type="button" disabled={!start} aria-label="Older days" onClick={() => setPage(page + 1)}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th>Date (UTC)</th>
            <th>Downloads</th>
            <th>Daily change</th>
          </tr>
        </thead>
        <tbody>
          {days
            .slice(start, end)
            .reverse()
            .map(({ day, downloads }, i) => {
              const previous = days[end - i - 2];
              return (
                <tr key={day}>
                  <th scope="row">{fullDate(day)}</th>
                  <td>
                    <div className="bar">
                      <div className="track">
                        <div style={{ width: `${(100 * downloads) / peak}%` }} />
                      </div>
                      {number(downloads)}
                    </div>
                  </td>
                  <td>{previous ? (downloads - previous.downloads).toLocaleString("en-US", { signDisplay: "exceptZero" }) : "—"}</td>
                </tr>
              );
            })}
        </tbody>
      </table>
    </section>
  );
}

function Overview({ data }: { data: Snapshot }) {
  const [period, setPeriod] = useState(30);
  const { selected, total, previous, change } = summarize(data.days, period);
  let lifetime = 0;
  const cumulative = data.days.map((d) => {
    lifetime += d.downloads;
    return lifetime;
  });
  const first = selected[0];
  if (!first) return null;
  return (
    <>
      <div className="overview">
        <section className="trend">
          <div className="row">
            <h2>Downloads</h2>
            <PeriodTabs period={period} select={setPeriod} />
          </div>
          <div className="metric" aria-live="polite">
            {number(total)}
            {change !== null && <DeltaBadge change={change} />}
          </div>
          <p>
            {previous !== null ? `vs ${number(previous)} in the previous ${period} days` : `${fullDate(first.day)} – ${fullDate(data.end)}`}
          </p>
          <Chart key={period} days={selected} />
          <div className="summary">
            <span>
              Daily average <b>{(total / selected.length).toLocaleString("en-US", { maximumFractionDigits: 1 })}</b>
            </span>
            <span>
              Peak <b>{number(Math.max(...selected.map((d) => d.downloads)))}</b>
            </span>
          </div>
        </section>
        <aside>
          <section className="lifetime">
            <h2>All-time downloads</h2>
            <div className="metric">{number(lifetime)}</div>
            <p>Since {fullDate(data.days[0]?.day ?? first.day)}</p>
            <Area values={cumulative} ceiling={Math.max(1, lifetime)} />
          </section>
          <Versions versions={data.versions} />
        </aside>
      </div>
      <DailyTable key={period} days={selected} />
    </>
  );
}

function Dashboard() {
  const [data, setData] = useState(readCache);
  const [state, setState] = useState<"loading" | "ready" | "error">("ready");
  const refresh = useCallback(async () => {
    setState("loading");
    try {
      const next = await loadDownloads();
      setData(next);
      setState("ready");
    } catch {
      setState("error");
    }
  }, []);
  useEffect(() => {
    if (!data || utcDay(data.checked) !== utcDay(Date.now())) void refresh();
  }, [data, refresh]);
  return (
    <main>
      <header className="row">
        <div className="brand">
          <picture>
            <source media="(prefers-color-scheme: dark)" srcSet={logoDark} />
            <img alt="GridCue" src={logo} width="108" />
          </picture>
          <span>Admin</span>
        </div>
        <a href="https://www.npmjs.com/package/gridcue" target="_blank" rel="noreferrer">
          View on npm <ExternalLink size={15} aria-hidden />
        </a>
      </header>
      <div className="title row">
        <div>
          <h1>npm downloads</h1>
          <p role="status">
            {data ? `Through ${fullDate(data.end)} UTC` : state === "error" ? "No saved data" : "Checking npm for gridcue…"}
          </p>
        </div>
        <button type="button" disabled={state === "loading"} onClick={refresh}>
          <RefreshCw aria-hidden size={16} />
          {state === "loading" ? "Checking…" : state === "error" ? "Retry" : "Refresh"}
        </button>
      </div>
      {state === "error" && (
        <p className="error" role="alert">
          Couldn’t verify the latest npm counts. {data ? "Showing saved data." : "Check your connection and retry."}
        </p>
      )}
      {data && <Overview data={data} />}
      <footer>npm counts repeat downloads and automated installs. Each day follows UTC.</footer>
    </main>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<Dashboard />);
