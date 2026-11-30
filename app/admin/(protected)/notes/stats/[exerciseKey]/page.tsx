import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { ProgressDetailView } from "@/features/training-notes/components/ProgressDetailView";
import { getExerciseProgress } from "@/features/training-notes/services/training-note-queries";
import {
  parseExerciseKey,
  progressRangeSchema,
} from "@/features/training-notes/utils/progress-schema";
import { requireAdmin } from "@/services/auth-guard";
import { parseLocale } from "@/utils/locale";
import { readSearchParam } from "@/utils/search-params";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("trainingNotes.stats");

  return { title: t("metaTitle") };
};

const AdminExerciseProgressPage = async ({
  params,
  searchParams,
}: PageProps<"/admin/notes/stats/[exerciseKey]">) => {
  const admin = await requireAdmin();
  const key = parseExerciseKey((await params).exerciseKey);
  const range = progressRangeSchema.parse(
    readSearchParam((await searchParams).range),
  );

  if (key === null) {
    notFound();
  }
  // The key is looked up among this admin's own exercises only, so another
  // admin's exercise is as unknown as a typo.
  const progress = await getExerciseProgress(
    admin.id,
    range,
    key,
    undefined,
    parseLocale(await getLocale()),
  );

  if (!progress) {
    notFound();
  }
  return <ProgressDetailView progress={progress} range={range} />;
};

export default AdminExerciseProgressPage;
