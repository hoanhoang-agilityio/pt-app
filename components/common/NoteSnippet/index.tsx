"use client";

import { useId, useRef, useState } from "react";

import { useIsClamped } from "@/components/common/NoteSnippet/use-is-clamped";
import { cn } from "@/utils/cn";

interface NoteSnippetProps {
  text: string;
  // Lines shown before the text is cut.
  lines?: number;
  seeMoreLabel: string;
  seeLessLabel: string;
  className?: string;
}

// Muted, left-bordered text clamped to `lines` lines. The "see more" button
// appears only when the text is really cut, and stays while it is expanded so
// the person can collapse it again.
export const NoteSnippet = ({
  text,
  lines = 2,
  seeMoreLabel,
  seeLessLabel,
  className,
}: NoteSnippetProps) => {
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const isClamped = useIsClamped(ref, !isExpanded, text);

  return (
    <div className={cn("border-l-2 border-line pl-3", className)}>
      <p
        id={id}
        ref={ref}
        style={
          isExpanded
            ? undefined
            : {
                display: "-webkit-box",
                WebkitBoxOrient: "vertical",
                WebkitLineClamp: lines,
                overflow: "hidden",
              }
        }
        className="text-[13px] leading-snug whitespace-pre-line text-muted [overflow-wrap:anywhere]"
      >
        {text}
      </p>
      {(isClamped || isExpanded) && (
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls={id}
          onClick={() => setIsExpanded((expanded) => !expanded)}
          className="mt-0.5 min-h-8 text-[13px] font-semibold text-accent focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none"
        >
          {isExpanded ? seeLessLabel : seeMoreLabel}
        </button>
      )}
    </div>
  );
};
