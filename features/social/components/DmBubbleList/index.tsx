"use client";

import clsx from "clsx";
import { Pin, PinOff, RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import {
  type Ref,
  type RefObject,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

import { ChatPhotoGrid } from "@/features/chat/components/ChatPhotoGrid";
import { ChatPhotoImage } from "@/features/chat/components/ChatPhotoImage";
import { ChatPhotoViewer } from "@/features/chat/components/ChatPhotoViewer";
import { ReplyHoverButton } from "@/features/chat/components/ReplyHoverButton";
import { SwipeReplyRow } from "@/features/chat/components/SwipeReplyRow";
import { useBubbleGesture } from "@/features/chat/hooks/use-bubble-gesture";
import { quoteText, unsentText } from "@/features/chat/utils/chat-thread-rules";
import { PHOTO_ALT } from "@/features/chat/utils/photo-rules";
import { PinBadge } from "@/features/chat-pins/components/PinBadge";
import { DmPostQuote } from "@/features/social/components/DmPostQuote";
import type { DmReplyToView } from "@/features/social/types/dm";
import type { DmThreadItem } from "@/features/social/utils/dm-thread-rules";
import { useScrollToMessage } from "@/hooks/use-scroll-to-message";
import { getFormatTranslator } from "@/i18n/format-translator";
import { type Locale, toIntlLocale } from "@/utils/locale";

// Loaded only for the super admin, so nobody else downloads the reveal code.
const RevealableUnsent = dynamic(() =>
  import("@/features/chat/components/RevealableUnsent").then(
    (module) => module.RevealableUnsent,
  ),
);

// The photos of one message: a single image, or a grid with a viewer.
const DmPhotos = ({
  photos,
  isDimmed,
}: {
  photos: { url: string; width: number; height: number }[];
  isDimmed: boolean;
}) => {
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const shown = photos.map((photo) => ({ ...photo, alt: PHOTO_ALT }));

  if (shown.length === 1) {
    return <ChatPhotoImage photo={shown[0]} isDimmed={isDimmed} />;
  }
  return (
    <>
      <ChatPhotoGrid
        photos={shown}
        isDimmed={isDimmed}
        onOpen={setViewerIndex}
      />
      <ChatPhotoViewer
        photos={shown}
        index={viewerIndex}
        onIndexChange={setViewerIndex}
        onClose={() => setViewerIndex(null)}
      />
    </>
  );
};

const noopLoadOlder = async () => {};

// What the thread screen can ask of the list: scroll to a message (the pinned
// bar and the pin list jump through it).
export interface DmListHandle {
  jumpTo: (messageId: number) => void;
}

interface DmBubbleListProps {
  items: DmThreadItem[];
  // The signed-in trainee; null for the read-only admin view.
  meId: number | null;
  // Admin view: sender names by id.
  names?: Map<number, string>;
  // The other member's name, for the quote of their message.
  otherName?: string;
  // The own message the other member has read last.
  seenId?: number | null;
  // Super admin view (decided on the server): unsent lines reveal on click.
  canRevealUnsent?: boolean;
  onUnsend?: (messageId: number) => void;
  onRetry?: (clientId: string) => void;
  // Quick reply (swipe right, hover button, R key); left out when nobody can
  // write (the admin view, a read-only chat).
  onReply?: (item: DmThreadItem) => void;
  // Older pages, so a tap on a quote can reach an original that is not loaded
  // yet. Left out (the admin view pages by link), only loaded originals jump.
  hasMore?: boolean;
  loadOlder?: () => Promise<void>;
  // An older-page request is in flight (a jump waits for it).
  isLoadingOlder?: boolean;
  // The element that scrolls the list; its place is kept while a jump loads.
  scrollerRef?: RefObject<HTMLElement | null>;
  // Reports a jump that is loading older pages (for a spinner).
  onJumpingChange?: (isJumping: boolean) => void;
  // Pinned messages: ids that wear the badge, and the toggle in each own and
  // other row (left out when this viewer may not pin).
  pinnedIds?: ReadonlySet<number>;
  onTogglePin?: (item: DmThreadItem) => void;
  jumpRef?: Ref<DmListHandle>;
}

interface DmBubbleRowProps {
  item: DmThreadItem;
  isMine: boolean;
  canRevealUnsent: boolean;
  isHighlighted: boolean;
  isPinned: boolean;
  onReply?: () => void;
  onJumpToReply: (messageId: number) => void;
  // Who wrote the quoted message.
  authorOf: (senderId: number) => string;
}

// One bubble with its swipe / hover / R key reply. Only a stored, not unsent
// message can be replied to.
const DmBubbleRow = ({
  item,
  isMine,
  canRevealUnsent,
  isHighlighted,
  isPinned,
  onReply,
  onJumpToReply,
  authorOf,
}: DmBubbleRowProps) => {
  const locale = useLocale();
  const t = useTranslations("chat.messageBubble");
  const tPin = useTranslations("chatPins");
  const unsentLabel = unsentText(locale);
  const canReply = onReply !== undefined && !item.pending && !item.deleted;
  const gesture = useBubbleGesture(canReply, {
    onReply: canReply ? onReply : undefined,
  });
  const { replyTo } = item;

  return (
    <SwipeReplyRow
      isSwipeable={canReply}
      className={clsx(
        "flex w-full items-end gap-1.5",
        isMine ? "justify-end" : "justify-start",
      )}
    >
      {isMine && canReply && (
        <ReplyHoverButton label={t("replyToMessage")} onClick={onReply} />
      )}
      <div
        {...gesture}
        tabIndex={canReply ? 0 : undefined}
        className={clsx(
          "relative max-w-[80%] space-y-1.5 rounded-2xl px-3 py-2 text-base break-words focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none",
          // pan-y alone: iOS Safari rejects the pinch-zoom keyword, which voids the
          // whole value (back to auto) and lets Safari steal the swipe. Sideways
          // moves reach the swipe, up and down still scroll.
          canReply && "touch-pan-y",
          isMine
            ? "bg-accent text-accent-fg"
            : "border border-line bg-surface text-fg",
          item.pending === "sending" && "opacity-70",
          isHighlighted && "ring-2 ring-accent",
        )}
      >
        {item.deleted ? (
          canRevealUnsent ? (
            <RevealableUnsent
              kind="dm"
              messageId={item.id}
              label={unsentLabel}
            />
          ) : (
            <p className="text-muted italic">{unsentLabel}</p>
          )
        ) : (
          <>
            {replyTo && (
              <button
                type="button"
                onClick={() => onJumpToReply(replyTo.id)}
                aria-label={t("viewReply")}
                className={clsx(
                  "block max-w-full border-l-2 py-0.5 pl-2 text-left text-xs",
                  isMine
                    ? "border-accent-fg/60 text-accent-fg/80"
                    : "border-accent text-muted",
                )}
              >
                <span className="block truncate font-semibold">
                  {authorOf(replyTo.senderId)}
                </span>
                <span
                  className={clsx(
                    "line-clamp-2 break-words",
                    replyTo.deleted && "italic",
                  )}
                >
                  {replyPreview(replyTo, locale)}
                </span>
              </button>
            )}
            {item.post && <DmPostQuote post={item.post} />}
            {item.photo && (
              <DmPhotos
                photos={
                  item.photos && item.photos.length > 0
                    ? item.photos
                    : [item.photo]
                }
                isDimmed={item.pending === "sending"}
              />
            )}
            {item.body && (
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                {item.body}
              </p>
            )}
          </>
        )}
        {isPinned && !item.deleted && (
          <PinBadge isMine={isMine} label={tPin("badge")} />
        )}
      </div>
      {!isMine && canReply && (
        <ReplyHoverButton label={t("replyToMessage")} onClick={onReply} />
      )}
    </SwipeReplyRow>
  );
};

const replyPreview = (replyTo: DmReplyToView, locale: Locale) =>
  quoteText(
    {
      deleted: replyTo.deleted,
      isPhoto: replyTo.photoCount > 0,
      photoCount: replyTo.photoCount,
      body: replyTo.body ?? "",
    },
    locale,
  );

const formatTime = (iso: string, locale: Locale) =>
  new Date(iso).toLocaleTimeString(toIntlLocale(locale), {
    hour: "2-digit",
    minute: "2-digit",
  });

// Plain bubbles in the chat colours: mine on the right in the accent colour,
// theirs on the left. An own message has a "Thu hồi" button (confirm-free: the
// message is only taken back, nothing else is lost).
export const DmBubbleList = ({
  items,
  meId,
  names,
  otherName,
  seenId = null,
  canRevealUnsent = false,
  onUnsend,
  onRetry,
  onReply,
  hasMore = false,
  loadOlder,
  isLoadingOlder,
  scrollerRef,
  onJumpingChange,
  pinnedIds,
  onTogglePin,
  jumpRef,
}: DmBubbleListProps) => {
  const locale = useLocale();
  const t = useTranslations("social.dmBubbleList");
  const tPin = useTranslations("chatPins");
  const tChat = useTranslations("chat.chatThread");
  const listRef = useRef<HTMLUListElement>(null);
  // A tap on a quote: scroll to the original and flash it, loading older
  // pages first when it is not in the list yet.
  const { scrollToMessage, highlightId, isJumping } = useScrollToMessage({
    containerRef: listRef,
    idAttribute: "data-dm-message-id",
    hasMore,
    loadOlder: loadOlder ?? noopLoadOlder,
    isLoadingOlder,
    scrollerRef,
    // Without loadOlder (the admin view) a missing original stays silent.
    onNotFound: loadOlder
      ? () => toast.error(tChat("jumpNotFound"))
      : undefined,
  });

  useImperativeHandle(
    jumpRef,
    () => ({ jumpTo: (messageId) => void scrollToMessage(messageId) }),
    [scrollToMessage],
  );

  useEffect(() => {
    onJumpingChange?.(isJumping);
  }, [isJumping, onJumpingChange]);

  // A spinner owned by the parent must not outlive the list.
  useEffect(() => () => onJumpingChange?.(false), [onJumpingChange]);
  const authorOf = (senderId: number) =>
    meId !== null && senderId === meId
      ? getFormatTranslator(locale)("thread.you")
      : (names?.get(senderId) ?? otherName ?? t("deleted"));

  return (
    <ul ref={listRef} className="flex flex-col gap-2">
      {items.map((item) => {
        const isMine = meId !== null && item.senderId === meId;

        return (
          <li
            key={item.clientId}
            data-dm-message-id={item.pending ? undefined : item.id}
            className={clsx(
              "flex flex-col gap-0.5",
              isMine ? "items-end" : "items-start",
            )}
          >
            {names && (
              <span className="px-1 text-xs font-medium text-muted">
                {names.get(item.senderId) ?? t("deleted")}
              </span>
            )}
            <DmBubbleRow
              item={item}
              isMine={isMine}
              canRevealUnsent={canRevealUnsent}
              isHighlighted={highlightId === item.id}
              isPinned={pinnedIds?.has(item.id) ?? false}
              onReply={onReply ? () => onReply(item) : undefined}
              onJumpToReply={(id) => void scrollToMessage(id)}
              authorOf={authorOf}
            />
            <div className="flex items-center gap-2 px-1 text-xs text-muted">
              <time dateTime={item.createdAt}>
                {formatTime(item.createdAt, locale)}
              </time>
              {item.pending === "failed" && onRetry && (
                <button
                  type="button"
                  onClick={() => onRetry(item.clientId)}
                  className="inline-flex min-h-8 items-center gap-1 font-semibold text-danger"
                >
                  <RotateCcw className="size-3.5" aria-hidden />
                  {t("retry")}
                </button>
              )}
              {isMine && !item.pending && seenId === item.id && (
                <span>{t("seen")}</span>
              )}
              {onTogglePin && !item.pending && !item.deleted && (
                <button
                  type="button"
                  onClick={() => onTogglePin(item)}
                  aria-label={
                    pinnedIds?.has(item.id)
                      ? tPin("actions.unpin")
                      : tPin("actions.pin")
                  }
                  className="-my-2.5 inline-flex size-11 items-center justify-center rounded-xl transition active:bg-line"
                >
                  {pinnedIds?.has(item.id) ? (
                    <PinOff className="size-4" aria-hidden />
                  ) : (
                    <Pin className="size-4" aria-hidden />
                  )}
                </button>
              )}
              {isMine && !item.pending && onUnsend && (
                <button
                  type="button"
                  onClick={() => onUnsend(item.id)}
                  className="inline-flex min-h-8 items-center font-semibold"
                >
                  {t("unsend")}
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
};
