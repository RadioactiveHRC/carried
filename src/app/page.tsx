import { Suspense } from "react";
import { auth, signIn, signOut } from "@/auth";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-5 py-16">
      <header className="flex flex-col gap-4">
        <p className="text-sm font-semibold tracking-wide text-indigo-600 uppercase">Carried</p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          See who actually carried the group project.
        </h1>
        <p className="max-w-xl text-lg text-slate-600">
          Paste a shared Google Doc link. Carried reads the doc&apos;s revision history and shows how
          much each teammate wrote, and when.
        </p>
      </header>

      {/* auth() reads cookies, so it must sit inside <Suspense> with Next 16. */}
      <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-slate-200" />}>
        <AnalyzeBox />
      </Suspense>

      <section className="grid gap-4 text-sm text-slate-600 sm:grid-cols-3">
        <Fact title="Read-only">We only read revision history. We never edit your doc.</Fact>
        <Fact title="Opt-in">Only someone with edit access to the doc can run a report.</Fact>
        <Fact title="Evidence, not a verdict">
          Numbers show typing in the doc, not research, ideas, or offline work.
        </Fact>
      </section>
    </main>
  );
}

/** Shows "Sign in" or the Doc link form, depending on whether you're signed in. */
async function AnalyzeBox() {
  const session = await auth();

  if (!session?.user) {
    return (
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-slate-700">Sign in with the Google account that can edit the doc.</p>
        <form
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/" });
          }}
        >
          <button className="rounded-lg bg-indigo-600 px-5 py-2.5 font-semibold text-white hover:bg-indigo-700">
            Sign in with Google
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
        <span>Signed in as {session.user.email ?? session.user.name}</span>
        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/" });
          }}
        >
          <button className="underline hover:text-slate-900">Sign out</button>
        </form>
      </div>
      {/* A plain GET form: it just opens /results?url=... */}
      <form action="/results" className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="url" className="sr-only">
          Google Doc link
        </label>
        <input
          id="url"
          name="url"
          type="url"
          required
          placeholder="https://docs.google.com/document/d/..."
          className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 focus:border-indigo-500 focus:outline-none"
        />
        <button className="rounded-lg bg-indigo-600 px-5 py-2.5 font-semibold text-white hover:bg-indigo-700">
          Analyze
        </button>
      </form>
    </div>
  );
}

function Fact({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
      <p className="font-semibold text-slate-900">{title}</p>
      <p>{children}</p>
    </div>
  );
}
