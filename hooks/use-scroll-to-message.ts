"use client";

import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { nextJumpStep } from "@/utils/jump-to-message-rules";

const DEFAULT_MAX_PAGES = 20;
const DEFAULT_HIGHLIGHT_MS = 1500;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

interface UseScrollToMessageArgs {
  // The scroll container (or a list inside it) that holds the messages.
  containerRef: RefObject<HTMLElement | null>;
  // The element that scrolls, when it is not the container itself. Its place
  // is kept while older pages are prepended.
  scrollerRef?: RefObject<HTMLElement | null>;
  // Attribute on each message element that carries its numeric id.
  idAttribute?: string;
  hasMore: boolean;
  loadOlder: () => Promise<void>;
  // An older-page request (e.g. from the scroll sentinel) is already in
  // flight; a jump waits for it before asking for the next page.
  isLoadingOlder?: boolean;
  // Most older pages one jump may load before giving up.
  maxPages?: number;
  highlightMs?: number;
  // Runs right before the scroll (e.g. leave "stay at the bottom" mode).
  onBeforeScroll?: () => void;
  // The message is not loaded and could not be loaded.
  onNotFound?: () => void;
}

interface ScrollOptions {
  smooth?: boolean;
  highlightMs?: number;
}

// Two frames let React commit and paint what a resolved request set.
// Longest wait (in frames, ~3 s) for a request already in flight.
const MAX_WAIT_FRAMES = 180;

const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

// Scrolls to a message by id and flashes it (highlightId). A message older
// than the loaded window is fetched page by page until it shows up, the
// pages run out, or a page adds nothing. A newer call cancels the one in
// flight; unmounting cancels it too.
export const useScrollToMessage = ({
  containerRef,
  scrollerRef,
  idAttribute = "data-message-id",
  hasMore,
  loadOlder,
  isLoadingOlder = false,
  maxPages = DEFAULT_MAX_PAGES,
  highlightMs = DEFAULT_HIGHLIGHT_MS,
  onBeforeScroll,
  onNotFound,
}: UseScrollToMessageArgs) => {
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const [isJumping, setIsJumping] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const generation = useRef(0);
  // Props change between renders while a jump is awaiting a request.
  const latest = useRef({
    hasMore,
    loadOlder,
    isLoadingOlder,
    maxPages,
    highlightMs,
    onBeforeScroll,
    onNotFound,
  });

  useEffect(() => {
    latest.current = {
      hasMore,
      loadOlder,
      isLoadingOlder,
      maxPages,
      highlightMs,
      onBeforeScroll,
      onNotFound,
    };
  });

  useEffect(
    () => () => {
      generation.current += 1;
      if (timer.current !== null) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    },
    [],
  );

  const scrollToMessage = useCallback(
    async (id: number, options: ScrollOptions = {}) => {
      generation.current += 1;
      const current = generation.current;
      const isStale = () => generation.current !== current;
      const container = () => containerRef.current;
      const findNode = () =>
        container()?.querySelector(`[${idAttribute}="${id}"]`) ?? null;
      // New messages arrive at the bottom; only a changed oldest id is progress.
      const oldestId = () =>
        container()
          ?.querySelector(`[${idAttribute}]`)
          ?.getAttribute(idAttribute) ?? null;
      const scroller = () => (scrollerRef ?? containerRef).current;
      let pagesLoaded = 0;
      let madeProgress = true;

      try {
        for (;;) {
          const node = findNode();
          const step = nextJumpStep({
            found: node !== null,
            hasMore: latest.current.hasMore,
            pagesLoaded,
            maxPages: latest.current.maxPages,
            madeProgress,
          });

          if (step === "scroll" && node) {
            const smooth =
              (options.smooth ?? true) &&
              !window.matchMedia(REDUCED_MOTION_QUERY).matches;

            latest.current.onBeforeScroll?.();
            node.scrollIntoView({
              block: "center",
              behavior: smooth ? "smooth" : "auto",
            });
            setHighlightId(id);
            if (timer.current !== null) {
              clearTimeout(timer.current);
            }
            timer.current = setTimeout(() => {
              timer.current = null;
              setHighlightId(null);
            }, options.highlightMs ?? latest.current.highlightMs);
            return;
          }
          if (step === "not-found") {
            latest.current.onNotFound?.();
            return;
          }
          setIsJumping(true);
          for (
            let waited = 0;
            latest.current.isLoadingOlder && waited < MAX_WAIT_FRAMES;
            waited += 1
          ) {
            await nextFrame();
          }
          if (isStale()) {
            return;
          }
          const before = oldestId();
          const box = scroller();
          // Distance from the bottom stays put when older pages are prepended.
          const fromBottom = box ? box.scrollHeight - box.scrollTop : 0;

          try {
            await latest.current.loadOlder();
          } catch {
            if (!isStale()) {
              latest.current.onNotFound?.();
            }
            return;
          }
          await nextFrame();
          await nextFrame();
          if (isStale()) {
            return;
          }
          if (box) {
            box.scrollTop = box.scrollHeight - fromBottom;
          }
          pagesLoaded += 1;
          madeProgress = oldestId() !== before;
        }
      } finally {
        if (!isStale()) {
          setIsJumping(false);
        }
      }
    },
    [containerRef, scrollerRef, idAttribute],
  );

  return { scrollToMessage, highlightId, isJumping };
};
