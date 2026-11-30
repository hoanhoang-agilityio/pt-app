import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { ProgressListView } from "@/features/training-notes/components/ProgressListView";
import { listExerciseProgress } from "@/features/training-notes/services/training-note-queries";
import { toProgressSummary } from "@/features/training-notes/utils/exercise-progress";
import { progressRangeSchema } from "@/features/training-notes/utils/progress-schema";
import { requireAdmin } from "@/services/auth-guard";
import { parseLocale } from "@/utils/locale";
import { readSearchParam } from "@/utils/search-params";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("trainingNotes.stats");

  return { title: t("metaTitle") };
};

const AdminNotesStatsPage = async ({
  searchParams,
}: PageProps<"/admin/notes/stats">) => {
  const admin = await requireAdmin();
  const params = await searchParams;
  const range = progressRangeSchema.parse(readSearchParam(params.range));
  const all = await listExerciseProgress(
    admin.id,
    range,
    undefined,
    parseLocale(await getLocale()),
  );

  return (
    <ProgressListView
      items={all
        .filter((entry) => entry.sessionsInRange > 0)
        .map(toProgressSummary)}
      range={range}
      hasNoNotes={all.length === 0}
    />
  );
};

export default AdminNotesStatsPage;
