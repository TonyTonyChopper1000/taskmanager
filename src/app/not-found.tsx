import Link from "next/link";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-20">
      <h1 className="text-2xl font-semibold">There’s no board here</h1>
      <p className="mt-3 text-slate">The address may have a typo. All boards are reachable from Projects.</p>
      <Link href="/" className="btn btn-primary mt-6">
        Go to Projects
      </Link>
    </main>
  );
}
