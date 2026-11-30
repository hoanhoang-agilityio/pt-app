import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { chatPins } from "@/db/schema";
import type { PinKind, PinScope, PinView } from "@/features/chat-pins/types";

// The chat_pins table, scope-agnostic. The screens' own services say who a
// message belongs to and how its sender is named (PinSource); this module only
// stores rows and turns them into views.

export type PinExecutor = Pick<typeof db, "select" | "insert" | "delete">;

export interface PinMessageInfo {
  senderKey: string;
  senderName: string | null;
  kind: PinKind;
  text: string;
  // Unsent or hidden: nothing to show, so the pin is not listed.
  isGone: boolean;
}

// How one scope reads its messages and people, for the views.
export interface PinSource {
  scope: PinScope;
  threadId: number;
  describe: (messageIds: number[]) => Promise<Map<number, PinMessageInfo>>;
  // Names of the people who pinned, by the scope's key format; a missing key
  // or a null name is a deleted account.
  namesOf: (keys: string[]) => Promise<Map<string, string | null>>;
}

// Newest first; the id breaks a tie inside one millisecond.
export const listPinRows = (
  scope: PinScope,
  threadId: number,
  executor: PinExecutor = db,
) =>
  executor
    .select()
    .from(chatPins)
    .where(and(eq(chatPins.scope, scope), eq(chatPins.threadId, threadId)))
    .orderBy(desc(chatPins.pinnedAt), desc(chatPins.id));

// The thread's pins as the bar draws them. A row whose message is gone
// (unsent or hidden after the pin) or unknown is left out.
export const loadPinViews = async (source: PinSource): Promise<PinView[]> => {
  const rows = await listPinRows(source.scope, source.threadId);

  if (rows.length === 0) {
    return [];
  }
  const [infos, names] = await Promise.all([
    source.describe(rows.map((row) => row.messageId)),
    source.namesOf([...new Set(rows.map((row) => row.pinnedByKey))]),
  ]);

  return rows.flatMap((row) => {
    const info = infos.get(row.messageId);

    return info && !info.isGone
      ? [
          {
            messageId: row.messageId,
            pinnedAt: row.pinnedAt.toISOString(),
            pinnedByKey: row.pinnedByKey,
            pinnedByName: names.get(row.pinnedByKey) ?? null,
            senderKey: info.senderKey,
            senderName: info.senderName,
            kind: info.kind,
            text: info.text,
          },
        ]
      : [];
  });
};

// The message is no longer pinnable (unsent or hidden): its pin goes with it.
export const deletePinsOfMessage = async (
  scope: PinScope,
  messageId: number,
  executor: Pick<typeof db, "delete"> = db,
) => {
  await executor
    .delete(chatPins)
    .where(and(eq(chatPins.scope, scope), eq(chatPins.messageId, messageId)));
};

// A conversation is deleted (account delete): all of its pins go.
export const deletePinsOfThreads = async (
  scope: PinScope,
  threadIds: number[],
  executor: Pick<typeof db, "delete"> = db,
) => {
  if (threadIds.length === 0) {
    return;
  }
  await executor
    .delete(chatPins)
    .where(
      and(eq(chatPins.scope, scope), inArray(chatPins.threadId, threadIds)),
    );
};
