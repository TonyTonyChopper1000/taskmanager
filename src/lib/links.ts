/** Returns a normalized https URL, or null if the text is not one. */
export function parseHttpsUrl(text: string): string | null {
  try {
    const url = new URL(text.trim());
    if (url.protocol !== "https:" || !url.hostname.includes(".") || url.username || url.password) return null;
    return url.href.length <= 2000 ? url.href : null;
  } catch {
    return null;
  }
}

/** `github.com/acme/app` becomes `acme/app`; other links show their host. */
export function linkLabel(href: string, kind: "source" | "repository"): string {
  const url = new URL(href);
  const host = url.hostname.replace(/^www\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  if (kind === "repository" && parts.length >= 2) return `${parts[0]}/${parts[1].replace(/\.git$/, "")}`;
  return host;
}
