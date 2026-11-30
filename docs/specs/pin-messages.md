# Spec: Pin messages

Status: approved by Hoan (decisions below are final). Jira: none yet; add the KAN key when the ticket exists. Prototype: `prototypes/pin-messages/index.html` (project files).

## Goal

Pin up to 10 messages per thread in the coach chat, a group and a friend chat. Everyone in the thread sees the same pins in a bar under the header and in a list sheet; tapping a pin scrolls to the message (loading older pages when needed).

## Decisions

| #   | Decision                                                                                                                                                                                                                                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | **Who pins.** Coach chat: the trainee and any admin who can open the chat. Friend chat: either member (a super admin only reads). Group: staff only (super admins and PTs, `actor.role !== "trainee"`); trainees see the bar and the list but no pin or unpin.                                                 |
| P2  | **Shared.** One list per thread, the same for everyone.                                                                                                                                                                                                                                                        |
| P3  | **Limit 10.** The 11th pin shows a confirm ("10 pins reached, unpin the oldest and pin?"). The client then calls the action with `replaceOldest: true`; the server deletes the oldest pin and inserts the new one in one transaction. Without the flag the server answers `needs-confirm` and changes nothing. |
| P4  | **Unsend removes the pin** (all three scopes). Unsent messages cannot be pinned; the action is hidden and the server refuses. A hidden message (coach moderation, group hide) is treated the same. Deleting a trainee removes the coach and friend-chat pins of their conversations.                           |
| P5  | **No push.** Group: a system line "{name} pinned a message" (`system_event` type `pin`, tapping it jumps to the message). Coach and friend chat: no line, the bar update is enough.                                                                                                                            |
| P6  | **Bar.** Newest pin first; vertical indicator (max 4 segments), pin icon, "Pinned #i/n", one-line preview (sender + text, or a photo / sticker icon with its label). Tap = jump, then move to the next older pin (wraps). A list button opens the sheet.                                                       |
| P7  | **List sheet.** Newest first: avatar, sender, preview, "Pinned by X · time", unpin button (only for people who may pin). Tap a row = close and jump.                                                                                                                                                           |
| P8  | **Badge.** A pinned bubble carries a tiny pin on its corner.                                                                                                                                                                                                                                                   |
| P9  | **Entry points.** "Pin / Unpin" in the long-press actions sheet (coach chat and groups). The friend chat has no actions sheet, so each bubble row gets a pin button next to the time. Hover pin buttons on desktop are not added.                                                                              |

## Data model

`chat_pins` (additive, no foreign keys):

| Column          | Notes                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------ |
| `id`            | integer PK autoincrement                                                                         |
| `scope`         | `coach` \| `group` \| `dm`                                                                       |
| `thread_id`     | `chat_conversations.id`, `chat_groups.id` or `dm_conversations.id`                               |
| `message_id`    | the scope's message id                                                                           |
| `pinned_by_key` | `user` / `admin:<id>` (coach, like `chat_reads.reader_key`), `user:<id>` / `admin:<id>` (others) |
| `pinned_at`     | timestamp_ms                                                                                     |

Indexes: unique `(scope, message_id)`, `(scope, thread_id, pinned_at)`.

## Code

- `features/chat-pins/`: `constants` (`MAX_PINS`), `types`, `utils/pin-rules.ts` (Zod schemas, `canPin`, `pickOldest`, `sortNewestFirst`, `nextPinIndex`, `indicatorSegments`, optimistic helpers), `services/pin-store.ts` (table access and views), `services/pin-service.ts` (pin, unpin, list with the limit rules), `services/pin-access.ts` (who may open and change a thread, per scope), `services/pin-actions.ts` (trainee) and `services/pin-admin-actions.ts` (admin), `hooks/use-pinned-messages.ts`, and the components `PinnedBar`, `PinnedListSheet`, `PinnedSection`, `PinBadge`, `PinPreview`.
- Per-scope sources and contexts live with their feature: `features/chat/services/chat-pins.ts`, `features/chat-groups/services/group-pins.ts` and `group-pin-context.ts`, `features/social/services/dm-pins.ts`.
- Actions (input validated with Zod, errors through `withResultErrorHandling`):
  - `pinMessageAction` / `adminPinMessageAction`: `{ scope, threadId, messageId, replaceOldest? }` returns `success` (full list), `needs-confirm` (full list, nothing changed) or `error`.
  - `unpinMessageAction` / `adminUnpinMessageAction`: `{ scope, threadId, messageId }`, idempotent.
  - `listPinsAction` / `adminListPinsAction`: `{ scope, threadId }`.
- A write needs the same rights as reacting: chat on, group not dissolved, trainee not restricted (a restricted trainee may still unpin, like unsend). A friend chat stays pinnable although sending is off (pinning is not sending).

## Refresh across clients

Pin and unpin bump the thread's change cursor (`chat_conversations.last_change_at`, `chat_groups.last_change_at`) and publish the event reactions use (`message_update` on the conversation or group channel; the friend chat's `UPDATE` event). Every full thread payload carries `pins` (coach and group payloads, and every friend-chat poll answer), so the open client refreshes through its normal sync (Ably event, or polling). The coach 204 fast path cannot hide a pin change because the cursor moved. The friend chat has no cursor; its poll always returns the pins.

## Test matrix

| Area                | Cases                                                                                                                                                                                                                                                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules (`pin-rules`) | `canPin` per scope and role; `pickOldest` (incl. tie); newest-first sort; cycle and clamp; indicator segments (<= 4 and proportional); preview text; optimistic `withPin` (full + replace) and `withoutPin`; Zod inputs                                                                                                                                  |
| Coach chat          | trainee and admin pin; names and keys; cursor bump and event; idempotent re-pin; unpin of a non-pin publishes nothing; unsent / foreign-conversation / other trainee refused; locked chat read-only; bad input; limit: 11th needs-confirm, `replaceOldest` replaces the oldest; unsend drops the pin; hidden message not listed; sticker and photo kinds |
| Group               | PT and non-member super admin pin; system line written once; trainee cannot pin or unpin but can list; non-member and outsider PT refused; system line, unsent, hidden refused; dissolved blocked; unsend and hide drop the pin; names use the reader's alias                                                                                            |
| Friend chat         | either member pins and the other sees it in the poll; non-member, admin and missing conversation refused; unsend drops the pin; account delete removes the pins                                                                                                                                                                                          |
| Cleanup             | deleting a trainee removes only their coach pins                                                                                                                                                                                                                                                                                                         |
| Events              | `pin` system event: round trip, line key, named keys, invalid id rejected                                                                                                                                                                                                                                                                                |
| Labels              | coach pin keys, drafts and nickname-aware labels                                                                                                                                                                                                                                                                                                         |

Admin trainee chat page no longer shows the member section tabs (owner request 2026-11-30).
