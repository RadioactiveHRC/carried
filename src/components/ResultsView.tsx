"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { dayIn, lastMinuteFlags, lastMinuteShares, wordsPerDay, type Analysis } from "@/lib/attribution";
import { colorFor } from "@/lib/colors";
import ContributionDonut from "./ContributionDonut";
import PersonCard from "./PersonCard";
import Timeline from "./Timeline";

/** Load the analysis from our API. */
async function loadLive(url: string): Promise<Analysis> {
  const res = await fetch("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  const data = await res.json().catch(() => ({ error: "The server sent back something unexpected." }));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data as Analysis;
}

export default function ResultsView() {
  const url = useSearchParams().get("url") ?? "";
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [error, setError] = useState("");
  const [dueInput, setDueInput] = useState(""); // value of the date-time box

  useEffect(() => {
    if (!url) return;
    loadLive(url)
      .then(setAnalysis)
      .catch((e: Error) => setError(e.message));
  }, [url]);

  // The browser's time zone, e.g. "America/Chicago", for bucketing days.
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  const due = dueInput ? new Date(dueInput) : null; // "2026-12-22T23:59" is read as local time

  const people = useMemo(
    () => (analysis?.people ?? []).map((p, i) => ({ ...p, color: colorFor(i) })),
    [analysis],
  );
  const rows = useMemo(() => wordsPerDay(analysis?.events ?? [], timeZone), [analysis, timeZone]);
  const shares = analysis && due ? lastMinuteShares(analysis.events, due) : null;
  const flagged = analysis && due ? lastMinuteFlags(analysis.events, due) : new Set<string>();

  if (!url) return <Message title="No doc yet">Go back and paste a Google Doc link.</Message>;
  if (error) return <Message title="We couldn't analyze that doc">{error}</Message>;
  if (!analysis) {
    return (
      <Message title="Reading revision history…">
        Downloading every saved version and comparing them. Big docs can take up to a minute.
      </Message>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-5 py-10">
      <header className="flex flex-col gap-2">
        <Link href="/" className="text-sm text-indigo-600 hover:underline">
          ← Analyze another doc
        </Link>
        <h1 className="text-3xl font-bold tracking-tight">{analysis.file.name}</h1>
        <p className="text-sm text-slate-600">
          Based on {analysis.revisionCount} saved versions. Google merges some edits together, so numbers are
          approximate.
          {analysis.truncated && " This doc has a long history, so only the newest versions were analyzed."}
        </p>
      </header>

      <section className="flex flex-col gap-2 rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:flex-row sm:items-center sm:gap-4">
        <label htmlFor="due" className="font-medium">
          Due date
        </label>
        <input
          id="due"
          type="datetime-local"
          value={dueInput}
          onChange={(e) => setDueInput(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2"
        />
        <p className="text-sm text-slate-500">
          We flag anyone who wrote half or more of their words in the 24 hours before it.
        </p>
      </section>

      <div className="grid gap-6 md:grid-cols-[1fr_1.4fr]">
        <Card title="Share of words added">
          <ContributionDonut people={people} />
        </Card>
        <Card title="Everyone at a glance">
          <PeopleTable people={people} flagged={flagged} />
        </Card>
      </div>

      <Card title={`Words added per day (${timeZone})`}>
        <Timeline rows={rows} people={people} dueDay={due ? dayIn(due.toISOString(), timeZone) : undefined} />
      </Card>

      <section className="grid gap-4 sm:grid-cols-2">
        {people.map((p) => (
          <PersonCard
            key={p.key}
            person={p}
            color={p.color}
            lastMinuteShare={shares?.get(p.key)}
            flagged={flagged.has(p.key)}
          />
        ))}
      </section>

      <p className="text-sm text-slate-500">
        This is evidence, not a verdict. It only sees typing in this doc, not research, planning, slides made
        elsewhere, or work done offline. Talk it over as a group.
      </p>
    </main>
  );
}

type Row = Analysis["people"][number] & { color: string };

function PeopleTable({ people, flagged }: { people: Row[]; flagged: Set<string> }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-slate-500">
          <tr>
            <th className="py-2 pr-3 font-medium">Person</th>
            <th className="py-2 pr-3 text-right font-medium">Share</th>
            <th className="py-2 pr-3 text-right font-medium">Added</th>
            <th className="py-2 pr-3 text-right font-medium">Removed</th>
            <th className="py-2 text-right font-medium">Sessions</th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.key} className="border-t border-slate-100">
              <td className="py-2 pr-3">
                <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                {p.name}
                {flagged.has(p.key) && (
                  <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">last-minute</span>
                )}
              </td>
              <td className="py-2 pr-3 text-right font-semibold">{Math.round(p.share * 100)}%</td>
              <td className="py-2 pr-3 text-right">{p.wordsAdded.toLocaleString()}</td>
              <td className="py-2 pr-3 text-right">{p.wordsRemoved.toLocaleString()}</td>
              <td className="py-2 text-right">{p.editSessions}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-3 px-5 py-16">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="text-slate-600">{children}</p>
      <Link href="/" className="text-indigo-600 hover:underline">
        ← Back to start
      </Link>
    </main>
  );
}
