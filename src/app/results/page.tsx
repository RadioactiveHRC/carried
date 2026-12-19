import { Suspense } from "react";
import ResultsView from "@/components/ResultsView";

export default function ResultsPage() {
  // ResultsView reads the URL with useSearchParams, so Next 16 needs it inside <Suspense>.
  return (
    <Suspense fallback={<p className="p-8 text-slate-600">Loading…</p>}>
      <ResultsView />
    </Suspense>
  );
}
