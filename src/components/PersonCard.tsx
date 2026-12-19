import type { PersonStats } from "@/lib/attribution";

type Props = {
  person: PersonStats;
  color: string;
  lastMinuteShare?: number; // 0 to 1, only when a due date is set
  flagged: boolean;
};

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** One teammate's numbers. */
export default function PersonCard({ person, color, lastMinuteShare, flagged }: Props) {
  return (
    <article className="flex flex-col gap-3 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
          <div>
            <h3 className="font-semibold">{person.name}</h3>
            {person.email && <p className="text-xs text-slate-500">{person.email}</p>}
          </div>
        </div>
        <span className="text-2xl font-bold" style={{ color }}>
          {Math.round(person.share * 100)}%
        </span>
      </header>

      {flagged && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">
          Last-minute: {Math.round((lastMinuteShare ?? 0) * 100)}% of their words came in the 24 hours before the due
          date.
        </p>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <Stat label="Words added" value={person.wordsAdded.toLocaleString()} />
        <Stat label="Words removed" value={person.wordsRemoved.toLocaleString()} />
        <Stat label="Edit sessions" value={String(person.editSessions)} />
        <Stat label="Saved versions" value={String(person.revisions)} />
        <Stat label="First edit" value={when(person.firstEdit)} />
        <Stat label="Last edit" value={when(person.lastEdit)} />
        {lastMinuteShare !== undefined && !flagged && (
          <Stat label="In final 24h" value={`${Math.round(lastMinuteShare * 100)}%`} />
        )}
      </dl>
    </article>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
