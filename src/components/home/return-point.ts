/** Remembers which card or row led to a board, so coming back restores focus and scroll. */
const KEY = "projects:return";

export function rememberCard(slug: string) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ slug, y: window.scrollY }));
  } catch {
    // Without storage the page simply opens at the top.
  }
}

export function restoreCard() {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return;
    sessionStorage.removeItem(KEY);
    const { slug, y } = JSON.parse(raw) as { slug: string; y: number };
    const target = document.querySelector<HTMLElement>(`[data-return="${CSS.escape(slug)}"]`);
    if (!target) return;
    target.focus({ preventScroll: true });
    window.scrollTo({ top: y });
  } catch {
    // Nothing to restore.
  }
}
