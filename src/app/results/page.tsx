"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

type Revision = { id: string; modifiedTime: string; author: { key: string; name: string } };

export default function ResultsPage() {
  // useSearchParams must sit inside <Suspense> with Next 16.
  return (
    <Suspense fallback={<p className="p-8">Loading…</p>}>
      <RevisionList />
    </Suspense>
  );
}

function RevisionList() {
  const url = useSearchParams().get("url") ?? "";
  const [revisions, setRevisions] = useState<Revision[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setRevisions(data.revisions);
      })
      .catch((e: Error) => setError(e.message));
  }, [url]);

  if (error) return <p className="p-8 text-red-700">{error}</p>;
  if (!revisions) return <p className="p-8">Reading revision history…</p>;
  return (
    <ul className="p-8">
      {revisions.map((r) => (
        <li key={r.id}>
          {new Date(r.modifiedTime).toLocaleString()} — {r.author.name}
        </li>
      ))}
    </ul>
  );
}
