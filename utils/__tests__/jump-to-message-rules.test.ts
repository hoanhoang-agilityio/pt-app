import { describe, expect, it } from "vitest";

import { type JumpState, nextJumpStep } from "@/utils/jump-to-message-rules";

const BASE: JumpState = {
  found: false,
  hasMore: true,
  pagesLoaded: 0,
  maxPages: 20,
  madeProgress: true,
};

describe("nextJumpStep", () => {
  it("scrolls when the message is already in the DOM", () => {
    expect(nextJumpStep({ ...BASE, found: true })).toBe("scroll");
  });

  it("scrolls to a message that arrived with the last page, even with no more pages", () => {
    expect(
      nextJumpStep({ ...BASE, found: true, hasMore: false, pagesLoaded: 3 }),
    ).toBe("scroll");
  });

  it("loads an older page when the message is missing and more exist", () => {
    expect(nextJumpStep({ ...BASE, pagesLoaded: 2 })).toBe("load-older");
  });

  it("gives up when there is nothing older to load", () => {
    expect(nextJumpStep({ ...BASE, hasMore: false })).toBe("not-found");
  });

  it("gives up after a request that added no messages", () => {
    expect(nextJumpStep({ ...BASE, pagesLoaded: 1, madeProgress: false })).toBe(
      "not-found",
    );
  });

  it("gives up once the page budget is spent", () => {
    expect(nextJumpStep({ ...BASE, pagesLoaded: 20 })).toBe("not-found");
  });

  it("still loads on the last page of the budget", () => {
    expect(nextJumpStep({ ...BASE, pagesLoaded: 19 })).toBe("load-older");
  });
});
