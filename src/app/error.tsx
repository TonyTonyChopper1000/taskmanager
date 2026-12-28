"use client";

export default function ErrorScreen({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-20">
      <h1 className="text-2xl font-semibold">This page couldn’t load</h1>
      <p className="mt-3 text-slate">The server couldn’t read the database. Your tasks haven’t been changed.</p>
      <button type="button" className="btn btn-primary mt-6" onClick={() => (reset(), window.location.reload())}>
        Try again
      </button>
    </main>
  );
}
