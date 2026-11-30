import { describe, expect, it } from "vitest";

import {
  coachPinDraft,
  coachPinLabel,
  coachSenderKey,
  coachViewerKey,
} from "@/features/chat/utils/chat-pin-rules";
import {
  type CoachViewer,
  type ThreadMessage,
} from "@/features/chat/utils/chat-thread-rules";

const admin: CoachViewer = {
  role: "admin",
  adminId: 7,
  adminName: "Lan",
  peerName: "An",
};
const trainee: CoachViewer = { role: "user" };
const labels = { you: "Bạn", trainee: "Học viên", deletedAdmin: "PT (đã xoá)" };

const message = (patch: Partial<ThreadMessage>): ThreadMessage =>
  ({
    id: 5,
    senderRole: "user",
    senderAdminId: null,
    senderAdminName: null,
    body: "hello",
    sticker: null,
    photo: null,
    photos: [],
    ...patch,
  }) as ThreadMessage;

describe("coach pin keys", () => {
  it("keys the viewer and the sender like the read cursors", () => {
    expect(coachViewerKey(trainee)).toBe("user");
    expect(coachViewerKey(admin)).toBe("admin:7");
    expect(coachSenderKey(message({}))).toBe("user");
    expect(
      coachSenderKey(message({ senderRole: "admin", senderAdminId: 3 })),
    ).toBe("admin:3");
  });
});

describe("coachPinDraft", () => {
  it("names a trainee's text message for an admin viewer", () => {
    expect(coachPinDraft(message({}), 5, admin)).toEqual({
      messageId: 5,
      senderKey: "user",
      senderName: "An",
      kind: "text",
      text: "hello",
    });
  });

  it("takes the admin sender's name and detects stickers and photos", () => {
    const sticker = coachPinDraft(
      message({
        senderRole: "admin",
        senderAdminId: 3,
        senderAdminName: "Minh",
        sticker: { kind: "pack", url: "/s.png", alt: "s" } as never,
      }),
      9,
      trainee,
    );
    const photo = coachPinDraft(
      message({
        photo: { url: "/p", width: 1, height: 1, alt: "" },
        photos: [{ url: "/p", width: 1, height: 1, alt: "" }],
        body: "",
      }),
      9,
      trainee,
    );

    expect(sticker).toMatchObject({
      senderKey: "admin:3",
      senderName: "Minh",
      kind: "sticker",
    });
    expect(photo.kind).toBe("photo");
  });
});

describe("coachPinLabel", () => {
  const base = { viewer: trainee, nicknames: {}, labels };

  it("says 'you' for the viewer", () => {
    expect(coachPinLabel({ ...base, key: "user", name: "An" })).toBe("Bạn");
    expect(
      coachPinLabel({ ...base, viewer: admin, key: "admin:7", name: "Lan" }),
    ).toBe("Bạn");
  });

  it("applies the shared nicknames", () => {
    expect(
      coachPinLabel({
        ...base,
        viewer: admin,
        key: "user",
        name: "An",
        nicknames: { user: "Bé An" },
      }),
    ).toBe("Bé An");
    expect(
      coachPinLabel({
        ...base,
        key: "admin:3",
        name: "Minh",
        nicknames: { pt: "Coach" },
      }),
    ).toBe("Coach");
    expect(
      coachPinLabel({
        ...base,
        key: "admin:3",
        name: "Minh",
        nicknames: { "admin:3": "Anh Minh", pt: "Coach" },
      }),
    ).toBe("Anh Minh");
  });

  it("falls back for missing names", () => {
    expect(
      coachPinLabel({ ...base, viewer: admin, key: "user", name: null }),
    ).toBe("Học viên");
    expect(coachPinLabel({ ...base, key: "admin:9", name: null })).toBe(
      "PT (đã xoá)",
    );
  });
});
