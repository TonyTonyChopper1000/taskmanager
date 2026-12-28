export function SetupNotice() {
  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-20">
      <h1 className="text-2xl font-semibold">Connect the database to start</h1>
      <p className="mt-3 text-slate">
        This app stores everything in Supabase, and no connection is set up yet. Copy <code className="font-medium text-ink">.env.example</code> to{" "}
        <code className="font-medium text-ink">.env.local</code>, fill in the three values, then restart. The README has the full steps.
      </p>
    </main>
  );
}
