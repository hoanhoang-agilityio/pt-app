"use client";

import clsx from "clsx";
import { ArrowUp, ImagePlus, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/common/Avatar";
import { BackButton } from "@/components/common/BackButton";
import { LoadOlderControl } from "@/components/common/LoadOlderControl";
import { ScrollJumpButton } from "@/components/common/ScrollJumpButton";
import { ROUTES } from "@/constants/routes";
import { ICON_BUTTON, PAGE_CONTAINER } from "@/constants/styles";
import { PhotoTray } from "@/features/chat/components/PhotoTray";
import { ReplyBar } from "@/features/chat/components/ReplyBar";
import { uploadPhotoToUrl } from "@/features/chat/hooks/use-chat-adapter";
import { useClearNotifications } from "@/features/chat/hooks/use-clear-notifications";
import { useMessagePhotos } from "@/features/chat/hooks/use-message-photos";
import { quoteText } from "@/features/chat/utils/chat-thread-rules";
import { dmNotificationTags } from "@/features/chat/utils/clear-notifications";
import { MAX_MESSAGE_PHOTOS } from "@/features/chat/utils/photo-rules";
import { PinnedSection } from "@/features/chat-pins/components/PinnedSection";
import { usePinnedMessages } from "@/features/chat-pins/hooks/use-pinned-messages";
import {
  DmBubbleList,
  type DmListHandle,
} from "@/features/social/components/DmBubbleList";
import { DmPostQuote } from "@/features/social/components/DmPostQuote";
import { DM_BODY_MAX_LENGTH } from "@/features/social/constants/dm";
import { useDmThread } from "@/features/social/hooks/use-dm-thread";
import type { DmReplyPostView, DmThreadPage } from "@/features/social/types/dm";
import { dmPhotoUrl } from "@/features/social/utils/dm-rules";
import {
  type DmThreadItem,
  lastSeenOwnId,
} from "@/features/social/utils/dm-thread-rules";
import { profilePath } from "@/features/social/utils/post-rules";
import { useLoadOlderOnScroll } from "@/hooks/use-load-older-on-scroll";
import { useScrollAway } from "@/hooks/use-scroll-away";
import { getFormatTranslator } from "@/i18n/format-translator";
import { useLocalizeMessage } from "@/i18n/use-localize-message";

interface DmThreadProps {
  conversationId: number;
  meId: number;
  other: { id: number; name: string; avatarUrl: string | null };
  // A post being replied to (opened from a post card); sent with the next message.
  replyPost?: (DmReplyPostView & { available: true }) | null;
  initial: DmThreadPage & {
    readOnlyReason: string | null;
    isReadOnly: boolean;
  };
}

// A friend chat (v1): text and up to 10 photos per message, unsend, "Đã xem", 10 s
// polling. When the chat is read-only the composer gives way to the reason.
export const DmThread = ({
  conversationId,
  meId,
  other,
  replyPost = null,
  initial,
}: DmThreadProps) => {
  const router = useRouter();
  const pathname = usePathname();
  const localize = useLocalizeMessage();
  const thread = useDmThread({ conversationId, meId, initial });
  const listHandle = useRef<DmListHandle>(null);
  // Pinning is not sending: a member can pin in a read-only (old) chat too.
  const pinned = usePinnedMessages({
    scope: "dm",
    threadId: conversationId,
    role: "user",
    canPin: true,
    serverPins: thread.pins,
    viewerKey: `user:${meId}`,
    viewerName: null,
  });
  const [text, setText] = useState("");
  // Up to 10 photos: each is resized and uploaded as soon as it is picked.
  const photos = useMessagePhotos((blob) =>
    uploadPhotoToUrl(blob, `/api/dm/photos?conversationId=${conversationId}`),
  );
  const tTray = useTranslations("chat.photoTray");
  const [quote, setQuote] = useState(replyPost);
  // The message of this chat being replied to (swipe, hover button, R key).
  const [replyId, setReplyId] = useState<number | null>(null);
  // A tapped quote is loading older pages to reach its original.
  const [isJumping, setIsJumping] = useState(false);
  const locale = useLocale();
  const tChat = useTranslations("chat.chatThread");
  const endRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const tJump = useTranslations("common.scrollJump");
  const { isAway, scrollToEdge } = useScrollAway({
    edge: "bottom",
    container: mainRef,
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const lastCount = thread.items.length;
  const isReadOnly = thread.readOnlyReason !== null;

  useClearNotifications(dmNotificationTags(conversationId), lastCount);

  // Keyed on the newest message, not the count: older messages prepended by
  // the load-older hook change the count but must not jump to the bottom.
  // clientId is stable across the pending -> sent swap of the same message.
  const lastKey = thread.items.at(-1)?.clientId ?? null;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [lastKey]);

  // A post reply needs a text; otherwise a text or at least one photo. Sending
  // waits while photos upload or when one failed (the button says why).
  const hasPhotos = photos.items.length > 0;
  const canSend = quote ? text.trim() !== "" : text.trim() !== "" || hasPhotos;

  // Drop "?replyPost=" so a refresh does not attach the post again.
  const clearQuote = () => {
    setQuote(null);
    if (replyPost) {
      router.replace(pathname, { scroll: false });
    }
  };

  const t = useTranslations("social.dmThread");
  // Gone from the list (unsent) = nothing to reply to any more.
  const replyItem =
    replyId === null
      ? null
      : (thread.items.find(
          (item) => item.id === replyId && !item.pending && !item.deleted,
        ) ?? null);
  const replyPhotoCount =
    replyItem?.photos?.length || (replyItem?.photo ? 1 : 0);

  const handleReply = (item: DmThreadItem) => {
    if (quote) {
      clearQuote();
    }
    setReplyId(item.id);
  };

  const handleTogglePin = (item: DmThreadItem) => {
    void pinned.toggle({
      messageId: item.id,
      senderKey: `user:${item.senderId}`,
      senderName: item.senderId === meId ? null : other.name,
      kind: item.photo ? "photo" : "text",
      text: item.body ?? "",
    });
  };

  const handleUnsend = (messageId: number) => {
    pinned.forget(messageId);
    void thread.unsend(messageId);
  };

  const handleSend = () => {
    if (!canSend) {
      return;
    }
    if (photos.isBlocked) {
      toast.error(tTray("pending"));
      return;
    }
    thread.send(
      text,
      photos.ready().map((photo) => ({
        id: photo.photoId,
        url: dmPhotoUrl(photo.photoId),
        width: photo.width,
        height: photo.height,
      })),
      quote,
      replyItem
        ? {
            id: replyItem.id,
            senderId: replyItem.senderId,
            body: replyItem.body?.trim().slice(0, 120) || null,
            photoCount: replyPhotoCount,
            deleted: false,
          }
        : null,
    );
    setReplyId(null);
    setText("");
    photos.reset();
    if (quote) {
      clearQuote();
    }
  };

  // Older messages load when the top sentinel nears the top; the hook also
  // keeps the reader's place after the prepend.
  const tCommon = useTranslations("common");
  const older = useLoadOlderOnScroll({
    rootRef: mainRef,
    hasMore: thread.hasMore,
    loadOlder: thread.loadOlder,
    firstKey: thread.items.find((item) => !item.pending)?.id ?? null,
    enabled: !isJumping,
  });

  return (
    <div className="flex h-dvh flex-col bg-bg">
      <header className="sticky top-0 z-30 shrink-0 border-b border-line bg-bg/95 pt-[env(safe-area-inset-top)]">
        <div
          className={clsx(PAGE_CONTAINER, "flex min-h-14 items-center gap-2")}
        >
          <BackButton href={ROUTES.MESSAGES} label={t("back")} />
          <Link
            href={profilePath("user", other.id)}
            className="flex min-w-0 flex-1 items-center gap-3"
          >
            <Avatar
              name={other.name}
              src={other.avatarUrl}
              className="size-9 shrink-0 text-sm"
            />
            <span className="truncate text-lg font-bold text-fg">
              {other.name}
            </span>
          </Link>
        </div>
      </header>
      <PinnedSection
        pinned={pinned}
        labelOf={(key, name) =>
          key === `user:${meId}`
            ? getFormatTranslator(locale)("thread.you")
            : (name ?? other.name)
        }
        avatarOf={(key) =>
          key === `user:${other.id}` ? other.avatarUrl : null
        }
        onJump={(id) => listHandle.current?.jumpTo(id)}
      />
      <div className="relative min-h-0 flex-1">
        <main
          ref={mainRef}
          className="h-full overflow-y-auto overflow-x-hidden"
        >
          <div className={clsx(PAGE_CONTAINER, "space-y-3 py-4")}>
            <LoadOlderControl
              sentinelRef={older.sentinelRef}
              hasMore={thread.hasMore}
              isLoading={older.isLoading || isJumping}
              hasError={older.error !== null}
              hasItems={thread.items.length > 0}
              onLoad={older.retry}
              labels={{
                loading: tCommon("loading"),
                loadOlder: t("loadOlder"),
                retry: t("loadOlderRetry"),
                start: t("conversationStart"),
              }}
              className="-my-1"
            />
            {thread.items.length === 0 ? (
              <p className="py-10 text-center text-muted">{t("noMessages")}</p>
            ) : (
              <DmBubbleList
                items={thread.items}
                meId={meId}
                seenId={lastSeenOwnId(thread.items, meId, thread.otherReadUpTo)}
                onUnsend={handleUnsend}
                pinnedIds={pinned.pinnedIds}
                onTogglePin={handleTogglePin}
                jumpRef={listHandle}
                onRetry={thread.retry}
                otherName={other.name}
                onReply={isReadOnly ? undefined : handleReply}
                hasMore={thread.hasMore}
                loadOlder={thread.loadOlder}
                isLoadingOlder={older.isLoading}
                scrollerRef={mainRef}
                onJumpingChange={setIsJumping}
              />
            )}
            <div ref={endRef} />
          </div>
        </main>
        <ScrollJumpButton
          direction="down"
          visible={isAway}
          label={tJump("toLatest")}
          onClick={scrollToEdge}
          className="absolute bottom-2 left-1/2 -translate-x-1/2"
        />
      </div>
      <footer className="shrink-0 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)]">
        {isReadOnly ? (
          <p
            role="status"
            className={clsx(
              PAGE_CONTAINER,
              "py-4 text-center text-sm text-muted",
            )}
          >
            {localize(thread.readOnlyReason ?? "")}
          </p>
        ) : (
          <div className={clsx(PAGE_CONTAINER, "space-y-2 py-2")}>
            {!quote && replyItem && (
              <ReplyBar
                title={tChat("replying", {
                  name:
                    replyItem.senderId === meId
                      ? getFormatTranslator(locale)("thread.you")
                      : other.name,
                })}
                snippet={quoteText(
                  {
                    deleted: false,
                    isPhoto: Boolean(replyItem.photo),
                    photoCount: replyPhotoCount,
                    body: replyItem.body ?? "",
                  },
                  locale,
                )}
                closeLabel={tChat("cancelReply")}
                onClose={() => setReplyId(null)}
              />
            )}
            {quote && (
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="px-1 text-xs font-semibold text-muted">
                    {t("replying")}
                  </p>
                  <DmPostQuote post={quote} variant="bar" />
                </div>
                <button
                  type="button"
                  onClick={clearQuote}
                  aria-label={t("cancelReply")}
                  className={ICON_BUTTON}
                >
                  <X className="size-5" aria-hidden />
                </button>
              </div>
            )}
            <PhotoTray photos={photos} onAdd={() => fileRef.current?.click()} />
            <div className="flex items-end gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event) => {
                  photos.pick(event.target.files);
                  // Picking the same file again must fire a change.
                  event.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() =>
                  photos.isFull
                    ? toast.error(
                        tTray("slotsFull", { max: MAX_MESSAGE_PHOTOS }),
                      )
                    : fileRef.current?.click()
                }
                aria-label={t("attachPhoto")}
                className={ICON_BUTTON}
              >
                <ImagePlus className="size-6" aria-hidden />
              </button>
              <textarea
                value={text}
                maxLength={DM_BODY_MAX_LENGTH}
                rows={1}
                placeholder={t("placeholder")}
                aria-label={t("messageLabel")}
                onChange={(event) => setText(event.target.value)}
                className="max-h-[120px] min-h-11 min-w-0 flex-1 resize-none rounded-2xl border border-line bg-surface px-4 py-2.5 text-base leading-6 text-fg placeholder:text-muted focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                disabled={!canSend}
                onClick={handleSend}
                aria-label={t("send")}
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg transition active:scale-90 disabled:opacity-40"
              >
                <ArrowUp className="size-5" strokeWidth={2.5} aria-hidden />
              </button>
            </div>
          </div>
        )}
      </footer>
    </div>
  );
};
