import { type RefObject, useLayoutEffect, useState } from "react";

// Whether the element's text is cut by a line clamp. Measured while `isActive`
// (the clamp is on) and again when the element is resized, since a different
// width changes how many lines the text takes.
export const useIsClamped = (
  ref: RefObject<HTMLElement | null>,
  isActive: boolean,
  text: string,
) => {
  const [isClamped, setIsClamped] = useState(false);

  useLayoutEffect(() => {
    const element = ref.current;

    if (!element || !isActive) {
      return;
    }
    const measure = () =>
      setIsClamped(element.scrollHeight > element.clientHeight + 1);

    measure();
    const observer = new ResizeObserver(measure);

    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, isActive, text]);

  return isClamped;
};
