import type { ReactNode } from "react";

import { CARD } from "@/constants/styles";
import { cn } from "@/utils/cn";

interface PrCardProps {
  icon: ReactNode;
  value: string;
  label: string;
  // Date or the set behind the value.
  sub?: string;
  className?: string;
}

// One record: icon, big value, what it is, and when or how.
export const PrCard = ({ icon, value, label, sub, className }: PrCardProps) => (
  <div className={cn(CARD, "grid gap-1 p-3", className)}>
    <span className="flex items-center gap-2 text-accent [&_svg]:size-5">
      {icon}
      <span className="text-xs font-semibold text-muted">{label}</span>
    </span>
    <span className="text-xl leading-tight font-bold text-fg tabular-nums">
      {value}
    </span>
    {sub && <span className="text-xs text-muted tabular-nums">{sub}</span>}
  </div>
);
