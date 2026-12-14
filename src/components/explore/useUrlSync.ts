"use client";

import { useEffect } from "react";

/**
 * Mirrors view state into the address bar, so any view can be shared as a link.
 * Empty values are removed, which keeps default views at a clean URL.
 * Uses replaceState: filtering doesn't fill the back button with history.
 */
export function useUrlSync(values: Record<string, string | null | undefined>) {
  const key = JSON.stringify(values);
  useEffect(() => {
    const url = new URL(window.location.href);
    for (const [name, value] of Object.entries(JSON.parse(key) as Record<string, string | null>)) {
      if (value) url.searchParams.set(name, value);
      else url.searchParams.delete(name);
    }
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }, [key]);
}
