"use client";

import { useEffect } from "react";

import { getRevealScrollTop } from "@/utils/scroll-into-container";

// vaul's open transition is about 500ms; wait for it plus a margin.
const SETTLE_MS = 550;
const INTERACTION_EVENTS = ["pointerdown", "wheel", "touchstart", "keydown"];

// The nearest ancestor that scrolls vertically. Content may not overflow yet
// mid-layout, so overflow is not checked: scrollTo just clamps.
export const findScrollParent = (element: HTMLElement): HTMLElement | null => {
  let parent = element.parentElement;

  while (parent) {
    const { overflowY } = window.getComputedStyle(parent);

    if (
      overflowY === "auto" ||
      overflowY === "scroll" ||
      overflowY === "overlay"
    ) {
      return parent;
    }
    parent = parent.parentElement;
  }

  return null;
};

// Scrolls only the element's own scroll container (e.g. a bottom sheet's body),
// never the page behind it, unlike element.scrollIntoView.
export const scrollIntoContainer = (
  element: HTMLElement,
  { offset = 12 }: { offset?: number } = {},
) => {
  const container = findScrollParent(element);

  if (!container) {
    return;
  }
  const isReduced = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  container.scrollTo({
    top: getRevealScrollTop({
      elementTop: element.getBoundingClientRect().top,
      containerTop: container.getBoundingClientRect().top,
      scrollTop: container.scrollTop,
      offset,
    }),
    behavior: isReduced ? "auto" : "smooth",
  });
};

// Once per opening, scrolls the element with `elementId` into view inside its
// scroll container (not the page). Pass a null id to do nothing. Any user
// interaction before it fires cancels the scroll.
export const useRevealOnOpen = (elementId: string | null, isOpen: boolean) => {
  useEffect(() => {
    if (!isOpen || !elementId) {
      return;
    }
    let frame = 0;
    const cancel = () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
    };
    const timer = window.setTimeout(() => {
      frame = window.requestAnimationFrame(() => {
        const element = document.getElementById(elementId);

        if (element) {
          scrollIntoContainer(element);
        }
      });
    }, SETTLE_MS);
    const options = { capture: true, passive: true, once: true };

    for (const type of INTERACTION_EVENTS) {
      document.addEventListener(type, cancel, options);
    }

    return () => {
      cancel();
      for (const type of INTERACTION_EVENTS) {
        document.removeEventListener(type, cancel, options);
      }
    };
  }, [elementId, isOpen]);
};
