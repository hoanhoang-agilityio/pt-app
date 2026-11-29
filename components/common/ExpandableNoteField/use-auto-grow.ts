import { type RefObject, useLayoutEffect } from "react";

// Sizes a textarea to its content (at least one row) whenever `value` changes
// or the field is shown (`isActive`). Works where CSS `field-sizing` does not.
export const useAutoGrow = (
  ref: RefObject<HTMLTextAreaElement | null>,
  value: string,
  // Hidden elements measure 0, so nothing is sized until shown.
  isActive: boolean,
) => {
  useLayoutEffect(() => {
    const element = ref.current;

    if (!element || !isActive) {
      return;
    }
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [ref, value, isActive]);
};
