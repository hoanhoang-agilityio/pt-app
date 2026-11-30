"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";

import { useConfirm } from "@/components/common/ConfirmDialog/use-confirm";
import {
  pinMessageAction,
  unpinMessageAction,
} from "@/features/chat-pins/services/pin-actions";
import {
  adminPinMessageAction,
  adminUnpinMessageAction,
} from "@/features/chat-pins/services/pin-admin-actions";
import type {
  PinDraft,
  PinResult,
  PinScope,
  PinView,
} from "@/features/chat-pins/types";
import {
  clampPinIndex,
  isPinLimitReached,
  nextPinIndex,
  provisionalPin,
  withoutPin,
  withPin,
} from "@/features/chat-pins/utils/pin-rules";
import { useLocalizeMessage } from "@/i18n/use-localize-message";

interface Options {
  scope: PinScope;
  threadId: number;
  // Which session the actions run as: a PT's pins go through the admin
  // actions, a trainee's through the user ones.
  role: "user" | "admin";
  // The viewer may pin and unpin here (scope rules plus a thread that is open
  // for writing); the server checks again.
  canPin: boolean;
  // What the thread's payload last said (newest first). Every new array
  // replaces the list, unless a pin or unpin of mine is still on its way.
  serverPins: readonly PinView[];
  // My key in the scope's format and name, for the optimistic pin.
  viewerKey: string;
  viewerName: string | null;
}

const actionsFor = (role: "user" | "admin") =>
  role === "admin"
    ? {
        pin: adminPinMessageAction,
        unpin: adminUnpinMessageAction,
      }
    : {
        pin: pinMessageAction,
        unpin: unpinMessageAction,
      };

// The pins of one thread: the list, which one the bar shows, and pin / unpin
// with an optimistic update. The server answers every change with the full
// list, which replaces the guess; a failure puts the old list back.
export const usePinnedMessages = ({
  scope,
  threadId,
  role,
  canPin,
  serverPins,
  viewerKey,
  viewerName,
}: Options) => {
  const t = useTranslations("chatPins");
  const localize = useLocalizeMessage();
  const confirm = useConfirm();
  const [pins, setPins] = useState<PinView[]>([...serverPins]);
  const [syncedFrom, setSyncedFrom] = useState(serverPins);
  // Changes of mine that the server has not answered yet.
  const [pending, setPending] = useState(0);
  const [index, setIndex] = useState(0);
  const [isListOpen, setIsListOpen] = useState(false);
  const newestId = pins[0]?.messageId ?? null;
  const [seenNewestId, setSeenNewestId] = useState(newestId);

  // A fresh payload from the thread replaces the list (adjusting state while
  // rendering, not in an effect, so there is no frame with the old list).
  if (syncedFrom !== serverPins) {
    setSyncedFrom(serverPins);
    if (pending === 0) {
      setPins([...serverPins]);
    }
  }
  // The last pin went (unpinned, or its message was unsent): close the list,
  // so the next pin does not open it.
  if (isListOpen && pins.length === 0) {
    setIsListOpen(false);
  }
  // A newer pin (mine or someone's) is shown first again.
  if (seenNewestId !== newestId) {
    setSeenNewestId(newestId);
    setIndex(0);
  }

  const pinnedIds = useMemo(
    () => new Set(pins.map((pin) => pin.messageId)),
    [pins],
  );
  const activeIndex = clampPinIndex(index, pins.length);
  const current = pins[activeIndex] ?? null;

  const advance = useCallback(
    () =>
      setIndex((value) =>
        nextPinIndex(clampPinIndex(value, pins.length), pins.length),
      ),
    [pins.length],
  );

  const confirmReplace = useCallback(
    () =>
      confirm({
        title: t("limit.title"),
        description: t("limit.description"),
        confirmLabel: t("limit.confirm"),
      }),
    [confirm, t],
  );

  const fail = useCallback(
    (message?: string) =>
      toast.error(message ? localize(message) : t("toasts.failed")),
    [localize, t],
  );

  // Runs one change and always ends with the server's list or the old one.
  const run = useCallback(
    async (
      start: () => Promise<PinResult>,
      previous: PinView[],
      onSuccess?: () => void,
    ): Promise<PinResult | null> => {
      setPending((value) => value + 1);
      try {
        const result = await start();

        if (result.status === "success") {
          setPins(result.pins);
          onSuccess?.();
        } else if (result.status === "error") {
          setPins(previous);
          fail(result.message);
        }
        return result;
      } catch {
        setPins(previous);
        fail();
        return null;
      } finally {
        setPending((value) => value - 1);
      }
    },
    [fail],
  );

  const pin = useCallback(
    async (draft: PinDraft) => {
      if (!canPin || pinnedIds.has(draft.messageId)) {
        return;
      }
      const actions = actionsFor(role);
      const previous = pins;
      let replaceOldest = false;

      // The thread is full: the person decides whether the oldest makes room.
      if (isPinLimitReached(pins.length)) {
        if (!(await confirmReplace())) {
          return;
        }
        replaceOldest = true;
      }
      setPins(
        withPin(
          previous,
          provisionalPin(
            draft,
            { key: viewerKey, name: viewerName },
            new Date(),
          ),
          replaceOldest,
        ),
      );
      const send = (replace: boolean) =>
        actions.pin({
          scope,
          threadId,
          messageId: draft.messageId,
          replaceOldest: replace,
        });
      const result = await run(
        () => send(replaceOldest),
        previous,
        () => toast.success(t("toasts.pinned")),
      );

      // Someone else filled the last slot first: ask, then try once more.
      if (result?.status === "needs-confirm") {
        setPins(result.pins);
        if (await confirmReplace()) {
          await run(
            () => send(true),
            result.pins,
            () => toast.success(t("toasts.pinned")),
          );
        }
      }
    },
    [
      canPin,
      confirmReplace,
      pinnedIds,
      pins,
      role,
      run,
      scope,
      t,
      threadId,
      viewerKey,
      viewerName,
    ],
  );

  const unpin = useCallback(
    async (messageId: number) => {
      if (!canPin) {
        return;
      }
      const previous = pins;

      setPins(withoutPin(previous, messageId));
      await run(
        () => actionsFor(role).unpin({ scope, threadId, messageId }),
        previous,
        () => toast.success(t("toasts.unpinned")),
      );
    },
    [canPin, pins, role, run, scope, t, threadId],
  );

  // The message was unsent here: the server dropped its pin, so does the bar.
  const forget = useCallback(
    (messageId: number) => setPins((value) => withoutPin(value, messageId)),
    [],
  );

  const toggle = useCallback(
    (draft: PinDraft) =>
      pinnedIds.has(draft.messageId) ? unpin(draft.messageId) : pin(draft),
    [pin, pinnedIds, unpin],
  );

  return {
    pins,
    pinnedIds,
    current,
    // 1-based, as the bar says "Pinned #i/n".
    position: activeIndex + 1,
    canPin,
    isListOpen,
    setIsListOpen,
    advance,
    pin,
    unpin,
    toggle,
    forget,
  };
};

export type PinnedMessages = ReturnType<typeof usePinnedMessages>;
