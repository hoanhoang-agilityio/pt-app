import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { ScrollToTopButton } from "@/components/common/ScrollToTopButton";
import { AppHeader } from "@/components/layout/AppHeader";
import { HeaderMenus } from "@/components/layout/HeaderMenus";
import { ROUTES } from "@/constants/routes";
import { ICON_BUTTON, PAGE_CONTAINER } from "@/constants/styles";
import { TIME_ZONE } from "@/constants/time";
import { getAvatarUrl } from "@/features/avatar/services/avatar";
import { AdminUnreadBadge } from "@/features/chat/components/UnreadBadge";
import { loadAdminAccountColor } from "@/features/chat/services/chat-profile";
import { countUnreadForAdmin } from "@/features/chat/services/chat-queries";
import { sessionOfAdmin } from "@/features/chat-groups/services/group-access";
import { countGroupUnread } from "@/features/chat-groups/services/group-queries";
import { AdminActionTiles } from "@/features/dashboard/components/AdminActionTiles";
import { UsersOverviewCard } from "@/features/dashboard/components/UsersOverviewCard";
import { countMembersInScope } from "@/features/dashboard/services/dashboard-queries";
import {
  homeTileRoleOf,
  loadHomeTileLayout,
} from "@/features/dashboard/services/home-tile-layout";
import { countOpenReports } from "@/features/social/services/report-queries";
import { adminProfilePath } from "@/features/social/utils/post-rules";
import { canPickPersonalColor } from "@/features/theme/services/theme-queries";
import { isSuperAdmin } from "@/services/admin-scope";
import { requireAdmin } from "@/services/auth-guard";
import { getTodayDate, getWeekStart } from "@/utils/week";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("adminPages.home");

  return { title: t("metaTitle") };
};

const AdminDashboardPage = async () => {
  const admin = await requireAdmin();
  const t = await getTranslations("adminPages.home");
  const weekStart = getWeekStart(getTodayDate(TIME_ZONE));
  const isSuper = isSuperAdmin(admin);
  const [
    memberCounts,
    unreadMessages,
    avatarUrl,
    accountColor,
    openReports,
    tileLayout,
  ] = await Promise.all([
    countMembersInScope(weekStart, admin.id),
    // Trainee chats plus group chats: the badge counts both.
    Promise.all([
      countUnreadForAdmin(admin.id),
      countGroupUnread(sessionOfAdmin(admin)),
    ]).then(([chats, groups]) => chats + groups.total),
    getAvatarUrl("admin", admin.id),
    loadAdminAccountColor(admin.id),
    isSuperAdmin(admin) ? countOpenReports() : 0,
    loadHomeTileLayout(admin),
  ]);

  return (
    <>
      <AppHeader
        eyebrow={t("eyebrow", { username: admin.username })}
        title={t("title")}
        actions={
          <>
            <Link
              href={ROUTES.ADMIN_MESSAGES}
              className={`${ICON_BUTTON} relative text-fg`}
              aria-label={t("tiles.messages")}
            >
              <MessageCircle className="size-5" />
              <AdminUnreadBadge
                initialCount={unreadMessages}
                className="absolute top-1 right-1"
              />
            </Link>
            <HeaderMenus
              role="admin"
              name={admin.username}
              avatarUrl={avatarUrl}
              accountColor={accountColor}
              isPresenceHidden={admin.presenceHidden}
              canPickAppColor={await canPickPersonalColor(
                isSuper ? "super" : "pt",
              )}
              hasPasscode={admin.hasPasscode}
              profileHref={adminProfilePath("admin", admin.id)}
            />
          </>
        }
      />
      <main
        className={`${PAGE_CONTAINER} space-y-6 pt-4 pb-[calc(env(safe-area-inset-bottom)+2rem)]`}
      >
        {!isSuper && (
          <h2 className="text-lg font-bold text-fg">
            {t("workspace", { username: admin.username })}
          </h2>
        )}
        <AdminActionTiles
          initialLayout={tileLayout}
          role={homeTileRoleOf(admin)}
          openReports={openReports}
          unreadMessages={unreadMessages}
        />
        <UsersOverviewCard
          count={memberCounts.memberCount}
          plannedCount={memberCounts.plannedCount}
        />
      </main>
      <ScrollToTopButton />
    </>
  );
};

export default AdminDashboardPage;
