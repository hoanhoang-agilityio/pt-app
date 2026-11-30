export type JumpStep = "scroll" | "load-older" | "not-found";

export interface JumpState {
  // The target message is in the DOM right now.
  found: boolean;
  // The thread still has older pages on the server.
  hasMore: boolean;
  // Older pages requested so far for this jump.
  pagesLoaded: number;
  maxPages: number;
  // The last older-page request added messages (always true before the first).
  madeProgress: boolean;
}

// The next step of "jump to a replied message that may be older than the
// loaded window". A stall (a request that resolved without adding anything,
// e.g. a failed fetch) is final: no retry, because the older-page hooks swallow
// errors and a retry would only repeat the same request. The user can tap the
// quote again.
export const nextJumpStep = ({
  found,
  hasMore,
  pagesLoaded,
  maxPages,
  madeProgress,
}: JumpState): JumpStep => {
  if (found) {
    return "scroll";
  }
  if (!hasMore || !madeProgress || pagesLoaded >= maxPages) {
    return "not-found";
  }
  return "load-older";
};
