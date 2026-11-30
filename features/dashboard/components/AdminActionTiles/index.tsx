"use client";

import clsx from "clsx";
import {
  ChartLine,
  Dumbbell,
  Eye,
  EyeOff,
  Flag,
  GripVertical,
  type LucideIcon,
  MessageCircle,
  Newspaper,
  NotebookPen,
  SlidersHorizontal,
  UserCog,
  UserPlus,
  Utensils,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { EditModeBar } from "@/components/EditModeBar";
import { HiddenItemsTray } from "@/components/HiddenItemsTray";
import { SortableTileGrid } from "@/components/SortableTileGrid";
import { SECTION_TITLE } from "@/constants/styles";
import { AdminUnreadBadge } from "@/features/chat/components/UnreadBadge";
import {
  ADMIN_HOME_TILES,
  getAllowedTileKeys,
  type HomeTileKey,
  type HomeTileRole,
} from "@/features/dashboard/constants/home-tiles";
import { useTileLayout } from "@/features/dashboard/hooks/use-tile-layout";
import type { HomeTileLayout } from "@/features/dashboard/utils/home-tiles";
import { AddMemberButton } from "@/features/members/components/AddMemberButton";

const TILE =
  "flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-surface px-2 py-3 text-center text-sm font-semibold text-fg transition active:bg-line/60";

const TILE_ICONS: Record<HomeTileKey, LucideIcon> = {
  addMember: UserPlus,
  foods: Utensils,
  pts: UserCog,
  reports: Flag,
  notes: NotebookPen,
  trainingStats: ChartLine,
  exercises: Dumbbell,
  social: Newspaper,
  messages: MessageCircle,
};

const CORNER_BUTTON =
  "absolute top-1 flex size-8 items-center justify-center rounded-full text-muted";

interface AdminActionTilesProps {
  initialLayout: HomeTileLayout;
  role: HomeTileRole;
  openReports: number;
  unreadMessages: number;
}

// The "Thao tác" section of the admin home: a grid of shortcut tiles the
// admin can reorder and hide, saved per account.
export const AdminActionTiles = ({
  initialLayout,
  role,
  openReports,
  unreadMessages,
}: AdminActionTilesProps) => {
  const t = useTranslations("dashboard.homeTiles");
  const tc = useTranslations("dashboard.homeTiles.customize");
  const tMember = useTranslations("members.addMember");
  const [isConfirmingReset, setIsConfirmingReset] = useState(false);
  const {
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
  } = useTileLayout(initialLayout, getAllowedTileKeys(role));
  const tiles = ADMIN_HOME_TILES.filter((tile) => tile.roles.includes(role));
  const byKey = new Map(tiles.map((tile) => [tile.key, tile]));
  const toTiles = (keys: HomeTileKey[]) =>
    keys.flatMap((key) => byKey.get(key) ?? []);
  const visible = toTiles(
    layout.order.filter((key) => !layout.hidden.includes(key)),
  );
  const hidden = toTiles(layout.hidden);

  type Tile = (typeof tiles)[number];

  const labelOf = (tile: Tile) =>
    tile.labelKey ? t(tile.labelKey) : tMember("trigger");

  // In edit mode the top-right corner holds the hide button, so the badge
  // moves to the bottom-right and never takes taps.
  const badgeOf = (tile: Tile) => {
    const position = isEditing ? "right-2 bottom-2" : "top-2 right-2";

    if (tile.key === "reports" && openReports > 0) {
      return (
        <span
          className={`pointer-events-none absolute ${position} flex min-w-5 items-center justify-center rounded-full bg-danger px-1 text-xs leading-5 font-bold text-white`}
        >
          {openReports > 99 ? "99+" : openReports}
        </span>
      );
    }
    if (tile.key === "messages") {
      return (
        <AdminUnreadBadge
          initialCount={unreadMessages}
          className={`pointer-events-none absolute ${position}`}
        />
      );
    }
    return null;
  };

  const renderTile = (
    tile: Tile,
    state: Parameters<
      Parameters<typeof SortableTileGrid<Tile>>[0]["renderItem"]
    >[1],
  ) => {
    const Icon = TILE_ICONS[tile.key];
    const content = (
      <>
        <Icon className="size-6 text-accent" aria-hidden />
        <span>{labelOf(tile)}</span>
      </>
    );

    if (!isEditing) {
      if (tile.key === "addMember") {
        return <AddMemberButton className={TILE} />;
      }
      return (
        <Link
          href={tile.href ?? "#"}
          className={clsx(TILE, "relative")}
          prefetch={false}
        >
          {content}
          {badgeOf(tile)}
        </Link>
      );
    }

    // Not a link while editing, so a drag never opens a page by mistake.
    return (
      <div
        className={clsx(
          TILE,
          "relative border-dashed",
          state.isDragging && "border-accent",
        )}
      >
        <button
          type="button"
          {...state.handleProps}
          aria-label={tc("dragHandle", { name: labelOf(tile) })}
          className={`${CORNER_BUTTON} left-1 cursor-grab touch-none`}
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => hide(tile.key)}
          aria-disabled={!canHide}
          aria-label={tc("hide", { name: labelOf(tile) })}
          className={clsx(CORNER_BUTTON, "right-1", !canHide && "opacity-40")}
        >
          <EyeOff className="size-4" aria-hidden />
        </button>
        {content}
        {badgeOf(tile)}
      </div>
    );
  };

  return (
    <section className="space-y-2" aria-labelledby="admin-actions-title">
      {isEditing ? (
        <EditModeBar
          title={tc("title")}
          titleId="admin-actions-title"
          cancelLabel={tc("cancel")}
          doneLabel={tc("done")}
          onCancel={() => {
            setIsConfirmingReset(false);
            cancel();
          }}
          onDone={() => {
            setIsConfirmingReset(false);
            done();
          }}
          isPending={isPending}
        />
      ) : (
        <div className="flex min-h-8 items-center justify-between gap-2">
          <h2 id="admin-actions-title" className={SECTION_TITLE}>
            {t("actions")}
          </h2>
          <button
            type="button"
            onClick={start}
            disabled={isPending}
            className="flex min-h-8 items-center gap-1.5 text-sm font-semibold text-accent disabled:opacity-50"
          >
            <SlidersHorizontal className="size-4" aria-hidden />
            {tc("button")}
          </button>
        </div>
      )}
      <SortableTileGrid
        items={visible}
        getKey={(tile) => tile.key}
        getLabel={labelOf}
        isEditing={isEditing}
        onReorder={reorder}
        className="grid grid-cols-3 gap-2"
        announcements={{
          start: (info) => tc("dragStart", info),
          over: (info) => tc("dragOver", info),
          end: (info) => tc("dragEnd", info),
          cancel: (info) => tc("dragCancel", info),
        }}
        renderItem={renderTile}
      />
      {isEditing && (
        <>
          <HiddenItemsTray
            className="pt-2"
            items={hidden}
            getKey={(tile) => tile.key}
            title={tc("hiddenTray", { count: hidden.length })}
            getRestoreLabel={(tile) => tc("show", { name: labelOf(tile) })}
            onRestore={(key) => show(key as HomeTileKey)}
            renderChip={(tile) => {
              const Icon = TILE_ICONS[tile.key];

              return (
                <>
                  <Eye className="size-4" aria-hidden />
                  <Icon className="size-4" aria-hidden />
                  <span>{labelOf(tile)}</span>
                </>
              );
            }}
          />
          <div className="pt-2">
            {isConfirmingReset ? (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
              >
                <span className="text-fg">{tc("resetConfirm")}</span>
                <button
                  type="button"
                  onClick={() => {
                    setIsConfirmingReset(false);
                    reset();
                  }}
                  className="min-h-8 font-semibold text-danger"
                >
                  {tc("resetYes")}
                </button>
                <button
                  type="button"
                  onClick={() => setIsConfirmingReset(false)}
                  className="min-h-8 font-medium text-muted"
                >
                  {tc("resetNo")}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsConfirmingReset(true)}
                className="min-h-8 text-sm font-medium text-muted"
              >
                {tc("reset")}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
};
