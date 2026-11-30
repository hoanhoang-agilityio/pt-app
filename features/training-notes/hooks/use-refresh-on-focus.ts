"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

const MIN_GAP_MS = 30_000;

// Re-fetches the server data of the page when the tab comes back, so a note
// saved on another device shows up. At most once per 30 seconds.
export const useRefreshOnFocus = (minGapMs = MIN_GAP_MS) => {
  const router = useRouter();
  const lastRun = useRef(0);

  useEffect(() => {
    lastRun.current = Date.now();
    const refresh = () => {
      if (document.visibilityState !== "visible") {
        return;
      }
      if (Date.now() - lastRun.current < minGapMs) {
        return;
      }
      lastRun.current = Date.now();
      router.refresh();
    };

    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [router, minGapMs]);
};
