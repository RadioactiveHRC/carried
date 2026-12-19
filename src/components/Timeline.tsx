"use client";

import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DayRow } from "@/lib/attribution";

type Series = { key: string; name: string; color: string };

/** "2026-12-20" -> "Dec 20" (the day string is already in the viewer's time zone). */
function shortDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

/** Stacked bars: words each person added per day. */
export default function Timeline({ rows, people, dueDay }: { rows: DayRow[]; people: Series[]; dueDay?: string }) {
  if (rows.length === 0) return <p className="text-sm text-slate-500">No edits to show.</p>;

  return (
    <div className="h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="day" tickFormatter={shortDay} tick={{ fontSize: 12 }} minTickGap={12} />
          <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
          <Tooltip labelFormatter={(day) => shortDay(String(day))} />
          {dueDay && <ReferenceLine x={dueDay} stroke="#dc2626" strokeDasharray="4 3" label={{ value: "Due", fontSize: 12, fill: "#dc2626", position: "top" }} />}
          {people.map((p) => (
            <Bar
              key={p.key}
              name={p.name}
              // Person keys can be emails with dots, so read the value with a function.
              dataKey={(row: DayRow) => row.byPerson[p.key] ?? 0}
              stackId="words"
              fill={p.color}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
