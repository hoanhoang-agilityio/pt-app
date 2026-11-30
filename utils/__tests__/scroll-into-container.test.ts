import { describe, expect, it } from "vitest";

import { getRevealScrollTop } from "@/utils/scroll-into-container";

describe("getRevealScrollTop", () => {
  it("scrolls down to an element below the fold", () => {
    expect(
      getRevealScrollTop({
        elementTop: 900,
        containerTop: 100,
        scrollTop: 50,
        offset: 12,
      }),
    ).toBe(838);
  });

  it("scrolls up to an element above the visible area", () => {
    expect(
      getRevealScrollTop({
        elementTop: 40,
        containerTop: 100,
        scrollTop: 500,
        offset: 12,
      }),
    ).toBe(428);
  });

  it("clamps at 0 when the element is near the top", () => {
    expect(
      getRevealScrollTop({
        elementTop: 105,
        containerTop: 100,
        scrollTop: 0,
        offset: 12,
      }),
    ).toBe(0);
  });

  it("applies the offset", () => {
    const base = { elementTop: 400, containerTop: 100, scrollTop: 0 };

    expect(getRevealScrollTop({ ...base, offset: 0 })).toBe(300);
    expect(getRevealScrollTop({ ...base, offset: 40 })).toBe(260);
  });
});
