"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

type Slice = { key: string; name: string; wordsAdded: number; color: string };

/** A donut chart of who added how many words. */
export default function ContributionDonut({ people }: { people: Slice[] }) {
  const total = people.reduce((sum, p) => sum + p.wordsAdded, 0);
  if (total === 0) return <p className="text-sm text-slate-500">No words were added yet.</p>;

  return (
    <div className="relative h-64">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={people}
            dataKey="wordsAdded"
            nameKey="name"
            innerRadius="58%"
            outerRadius="90%"
            paddingAngle={2}
            stroke="none"
            isAnimationActive={false}
          >
            {people.map((p) => (
              <Cell key={p.key} fill={p.color} />
            ))}
          </Pie>
          <Tooltip formatter={(value) => [`${Number(value).toLocaleString()} words`, "Added"]} />
        </PieChart>
      </ResponsiveContainer>
      {/* Total in the middle of the donut */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold">{total.toLocaleString()}</span>
        <span className="text-xs text-slate-500">words added</span>
      </div>
    </div>
  );
}
