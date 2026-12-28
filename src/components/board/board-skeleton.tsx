export function BoardSkeleton() {
  return (
    <main id="main" className="mx-auto max-w-[1360px] px-4 py-8 md:px-8" aria-busy>
      <p role="status" className="text-slate">
        Loading board…
      </p>
      <div aria-hidden className="mt-24 grid gap-4 md:grid-cols-3">
        {["bg-column-todo", "bg-column-doing max-md:hidden", "bg-column-done max-md:hidden"].map((tint) => (
          <div key={tint} className={`h-96 rounded-card ${tint}`} />
        ))}
      </div>
    </main>
  );
}
