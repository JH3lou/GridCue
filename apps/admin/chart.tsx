import { useId, useState } from "react";
import type { Day } from "./downloads";

const axisDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const dateLabel = (day: string) => axisDate.format(new Date(day));
export const fullDate = (day: string) =>
  new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
export const number = (value: number) => value.toLocaleString("en-US");
const x = (index: number, length: number) => (100 * index) / Math.max(length - 1, 1);

// Adapted from the LiveDocs chart primitives. See NOTICE.md.
function GradientFill({ id }: { id: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor="currentColor" stopOpacity={0.26} />
      <stop offset="100%" stopColor="currentColor" stopOpacity={0.015} />
    </linearGradient>
  );
}

export function Area({ values, ceiling }: { values: number[]; ceiling: number }) {
  const id = useId();
  const points = values.map((value, i) => `${x(i, values.length)},${100 - (100 * value) / ceiling}`).join(" ");
  return (
    <svg className="area" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
      <defs>
        <GradientFill id={id} />
      </defs>
      <polygon points={`0,100 ${points} 100,100`} fill={`url(#${id})`} />
      <polyline
        points={points}
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        fill="none"
      />
    </svg>
  );
}

export function Chart({ days }: { days: Day[] }) {
  const [index, setIndex] = useState<number | null>(null);
  const values = days.map((d) => d.downloads);
  const ceiling = Math.max(4, Math.ceil(Math.max(...values) / 4) * 4);
  const active = index === null ? undefined : days[index];
  const left = x(index ?? 0, days.length);
  const tickCount = days.length === 7 ? 7 : Math.min(days.length, 5);
  return (
    <div className="chart">
      {[4, 3, 2, 1, 0].map((i) => (
        <div aria-hidden="true" className="gridline" key={i} style={{ bottom: `${i * 25}%` }}>
          <span>{(i * ceiling) / 4}</span>
        </div>
      ))}
      <Area values={values} ceiling={ceiling} />
      {active && (
        <div className="cursor" aria-hidden="true" style={{ left: `${left}%` }}>
          <i style={{ bottom: `${(100 * active.downloads) / ceiling}%` }} />
          <div className="tooltip" style={{ transform: `translateX(-${left}%)` }}>
            {fullDate(active.day)} <strong>{number(active.downloads)}</strong>
          </div>
        </div>
      )}
      <input
        type="range"
        min="0"
        max={days.length - 1}
        value={index ?? days.length - 1}
        aria-label="Daily downloads"
        aria-valuetext={active ? `${active.day}, ${active.downloads} downloads` : undefined}
        onChange={(e) => setIndex(e.currentTarget.valueAsNumber)}
        onFocus={() => setIndex((i) => i ?? days.length - 1)}
        onBlur={() => setIndex(null)}
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse") return;
          const box = e.currentTarget.getBoundingClientRect();
          setIndex(Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (days.length - 1)));
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse" && !e.currentTarget.matches(":focus-visible")) setIndex(null);
        }}
      />
      <div className="dates" aria-hidden="true">
        {Array.from({ length: tickCount }, (_, i) => {
          const position = Math.round(((days.length - 1) * i) / Math.max(1, tickCount - 1));
          const tick = days[position];
          return (
            tick && (
              <span key={tick.day} style={{ left: `${x(position, days.length)}%` }}>
                {dateLabel(tick.day)}
              </span>
            )
          );
        })}
      </div>
    </div>
  );
}
