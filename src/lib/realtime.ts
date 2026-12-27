"use client";

import { useEffect, useRef } from "react";

const FALLBACK_POLL = 60_000;

/**
 * Calls `onChange` when a board changes, and after anything that could have
 * hidden a change: reconnecting, coming back online or returning to the tab.
 * Signals carry only a board id; the data itself is re-read from the server.
 */
export function useBoardSignals(onChange: () => void, boardId?: string) {
  const handler = useRef(onChange);
  useEffect(() => {
    handler.current = onChange;
  });

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cleanup = () => {};
    const notify = () => {
      clearTimeout(timer);
      timer = setTimeout(() => handler.current(), 150);
    };
    const onVisible = () => document.visibilityState === "visible" && notify();

    // The router may have shown a cached copy of the page.
    notify();
    window.addEventListener("online", notify);
    document.addEventListener("visibilitychange", onVisible);
    const poll = setInterval(onVisible, FALLBACK_POLL);

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (url && key) {
      void import("@supabase/supabase-js").then(({ createClient }) => {
        if (stopped) return;
        const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
        client
          .channel("boards")
          .on("broadcast", { event: "changed" }, ({ payload }) => {
            if (!boardId || payload?.board_id === boardId) notify();
          })
          .subscribe((status) => {
            if (status === "SUBSCRIBED") notify();
          });
        cleanup = () => {
          void client.removeAllChannels();
          client.realtime.disconnect();
        };
      });
    }

    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener("online", notify);
      document.removeEventListener("visibilitychange", onVisible);
      cleanup();
    };
  }, [boardId]);
}
