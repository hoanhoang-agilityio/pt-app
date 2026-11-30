import { NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NoteCard } from "@/features/training-notes/components/NoteCard";
import type { TrainingNote } from "@/features/training-notes/types/training-note";
import { viMessages } from "@/i18n/messages";

const set = (position: number, reps: number) => ({
  position,
  unit: "reps" as const,
  reps,
  durationSec: null,
  weightKg: 50,
  note: null,
});

const baseNote: TrainingNote = {
  id: 7,
  date: "2026-11-20",
  title: "Leg day",
  note: null,
  items: [],
};

// `children` is required by the provider's props type but is passed as the
// createElement argument (react/no-children-prop), hence the cast.
const providerProps = {
  locale: "vi",
  messages: viMessages,
} as ComponentProps<typeof NextIntlClientProvider>;

const render = (note: TrainingNote) =>
  renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      providerProps,
      createElement(NoteCard, {
        note,
        onEdit: () => {},
        onCopy: () => {},
        onDelete: () => {},
      }),
    ),
  );

describe("NoteCard initial state", () => {
  it("starts collapsed: toggle closed, body hidden, summary shown", () => {
    const html = render({
      ...baseNote,
      items: [
        {
          id: 1,
          position: 0,
          exerciseName: "Squat",
          exerciseRef: null,
          muscles: null,
          note: null,
          sets: [set(1, 8), set(2, 8)],
        },
        {
          id: 2,
          position: 1,
          exerciseName: "Lunge",
          exerciseRef: null,
          muscles: null,
          note: null,
          sets: [set(1, 10)],
        },
      ],
    });

    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="Mở rộng ghi chú: Leg day"');
    expect(html).not.toContain('aria-expanded="true"');
    expect(html).toMatch(/<div id="note-7-body" hidden="">/);
    expect(html).toContain("2 bài · 3 set");
  });

  it("renders no expand toggle for a card without a body", () => {
    const html = render(baseNote);

    expect(html).not.toContain('aria-controls="note-7-body"');
    expect(html).not.toContain("Mở rộng ghi chú");
    expect(html).not.toContain("Thu gọn ghi chú");
  });
});

describe("NoteCard copy button", () => {
  it("renders a labelled button before the delete button, even without a body", () => {
    const html = render(baseNote);
    const copy = html.indexOf('aria-label="Sao chép note"');
    const remove = html.indexOf('aria-label="Xóa ghi chú"');

    expect(copy).toBeGreaterThan(-1);
    expect(remove).toBeGreaterThan(copy);
    expect(html.match(/aria-label="Sao chép note"/g)).toHaveLength(1);
  });

  it("is a plain button, so it never submits a form", () => {
    const html = render(baseNote);

    expect(html).toMatch(
      /<button[^>]*type="button"[^>]*aria-label="Sao chép note"/,
    );
  });
});

describe("NoteCard exercise notes", () => {
  const item = (id: number, name: string, note: string | null) => ({
    id,
    position: id,
    exerciseName: name,
    exerciseRef: null,
    muscles: null,
    note,
    sets: [set(1, 8)],
  });

  it("adds the note count to the collapsed summary", () => {
    const html = render({
      ...baseNote,
      items: [
        item(1, "Squat", "Hạ chậm 3 giây"),
        item(2, "Lunge", null),
        item(3, "Row", "Giữ lưng"),
      ],
    });

    expect(html).toContain("3 bài · 3 set · 2 ghi chú");
  });

  it("leaves the summary as it was without exercise notes", () => {
    const html = render({ ...baseNote, items: [item(1, "Squat", null)] });

    expect(html).toContain("1 bài · 1 set<");
    expect(html).not.toContain("ghi chú<");
  });

  it("renders each note under its exercise, not for exercises without one", () => {
    const html = render({
      ...baseNote,
      items: [item(1, "Squat", "Hạ chậm 3 giây"), item(2, "Lunge", null)],
    });

    expect(html.match(/Hạ chậm 3 giây/g)).toHaveLength(1);
    expect(html.indexOf("Squat")).toBeLessThan(html.indexOf("Hạ chậm 3 giây"));
    expect(html.indexOf("Hạ chậm 3 giây")).toBeLessThan(html.indexOf("Lunge"));
  });
});

describe("NoteCard progress link", () => {
  const item = (
    id: number,
    exerciseName: string,
    exerciseRef: string | null,
    sets: TrainingNote["items"][number]["sets"],
  ) => ({
    id,
    position: id,
    exerciseName,
    exerciseRef,
    muscles: null,
    note: null,
    sets,
  });

  it("links an exercise to its progress page with the key encoded", () => {
    const html = render({
      ...baseNote,
      items: [
        item(1, "Bench Press", "b:Bench_Press", [set(0, 8)]),
        item(2, "Đẩy  Vai", null, [set(0, 10)]),
      ],
    });

    expect(html).toContain('href="/admin/notes/stats/b%3ABench_Press"');
    expect(html).toContain(
      `href="/admin/notes/stats/${encodeURIComponent("đẩy vai")}"`,
    );
    expect(html).toContain('aria-label="Xem tiến bộ Bench Press"');
  });

  it("keeps the saved ref in the link when the library exercise was deleted", () => {
    const html = render({
      ...baseNote,
      items: [{ ...item(1, "Kéo xà", null, [set(0, 8)]), savedRef: "c:5" }],
    });

    expect(html).toContain('href="/admin/notes/stats/c%3A5"');
  });

  it("has no link for an exercise without a measurable set", () => {
    const html = render({
      ...baseNote,
      items: [
        item(1, "Stretch", null, []),
        item(2, "Curl", null, [
          {
            position: 0,
            unit: "reps",
            reps: null,
            durationSec: null,
            weightKg: null,
            note: "felt heavy",
          },
        ]),
      ],
    });

    expect(html).not.toContain("/admin/notes/stats/");
  });
});
