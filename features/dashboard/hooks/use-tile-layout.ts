"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import type { HomeTileKey } from "@/features/dashboard/constants/home-tiles";
import {
  resetHomeTileLayoutAction,
  saveHomeTileLayoutAction,
} from "@/features/dashboard/services/home-tile-actions";
import type { HomeTileLayout } from "@/features/dashboard/utils/home-tiles";

const MIN_VISIBLE_TOAST_ID = "home-tiles-min-visible";

const sameLayout = (a: HomeTileLayout, b: HomeTileLayout) =>
  a.order.join() === b.order.join() && a.hidden.join() === b.hidden.join();

// Edit state of the admin home tiles. While editing, changes go to a draft;
// Done saves it (the screen updates at once and rolls back if the save
// fails), Cancel drops it.
export const useTileLayout = (
  initialLayout: HomeTileLayout,
  // The tiles of the role in default order: what "reset" goes back to.
  defaultOrder: HomeTileKey[],
) => {
  const t = useTranslations("dashboard.homeTiles.customize");
  const [saved, setSaved] = useState(initialLayout);
  const [draft, setDraft] = useState<HomeTileLayout | null>(null);
  const [isPending, startTransition] = useTransition();
  const isEditing = draft !== null;
  const layout = draft ?? saved;
  const visibleCount = layout.order.length - layout.hidden.length;
  const canHide = visibleCount > 1;

  const start = () => setDraft(saved);

  const cancel = () => setDraft(null);

  // On a failure the screen goes back to the saved layout but stays in edit
  // mode with the draft, so the user can tap Done again.
  const persist = (next: HomeTileLayout, previous: HomeTileLayout) => {
    setSaved(next);
    setDraft(null);
    startTransition(async () => {
      const result = await saveHomeTileLayoutAction(next);

      if (result.status === "error") {
        setSaved(previous);
        setDraft(next);
        toast.error(t("saveError"));
        return;
      }
      toast.success(t("saved"));
    });
  };

  const done = () => {
    if (!draft) {
      return;
    }
    if (sameLayout(draft, saved)) {
      setDraft(null);
      return;
    }
    persist(draft, saved);
  };

  // `visibleKeys` is the new order of the visible tiles; hidden ones keep
  // their place after them.
  const reorder = (visibleKeys: string[]) =>
    setDraft((current) =>
      current
        ? {
            order: [
              ...(visibleKeys as HomeTileKey[]),
              ...current.order.filter((key) => current.hidden.includes(key)),
            ],
            hidden: current.hidden,
          }
        : current,
    );

  const hide = (key: HomeTileKey) => {
    if (!draft) {
      return;
    }
    if (!canHide) {
      toast.message(t("minVisible"), { id: MIN_VISIBLE_TOAST_ID });
      return;
    }
    if (!draft.hidden.includes(key)) {
      setDraft({ order: draft.order, hidden: [...draft.hidden, key] });
    }
  };

  // A tile that comes back goes to the end of the grid.
  const show = (key: HomeTileKey) =>
    setDraft((current) =>
      current
        ? {
            order: [...current.order.filter((k) => k !== key), key],
            hidden: current.hidden.filter((k) => k !== key),
          }
        : current,
    );

  const reset = () => {
    const previous = saved;
    const editing = draft;
    const next = { order: [...defaultOrder], hidden: [] };

    setSaved(next);
    setDraft(null);
    startTransition(async () => {
      const result = await resetHomeTileLayoutAction();

      if (result.status === "error") {
        setSaved(previous);
        setDraft(editing);
        toast.error(t("saveError"));
        return;
      }
      toast.success(t("saved"));
    });
  };

  return {
    layout,
    isEditing,
    isPending,
    canHide,
    start,
    cancel,
    done,
    reorder,
    hide,
    show,
    reset,
  };
};
