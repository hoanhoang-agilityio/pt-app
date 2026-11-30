import {
  ADMIN_MESSAGES_SEGMENT,
  ADMIN_NUTRITION_SEGMENT,
  ADMIN_PREVIEW_SEGMENT,
  ADMIN_SUMMARY_SEGMENT,
  ROUTES,
} from "@/constants/routes";

export const getAdminUserPath = (userId: number) =>
  `${ROUTES.ADMIN_USERS}/${userId}`;

export const getAdminPreviewPath = (userId: number) =>
  `${getAdminUserPath(userId)}/${ADMIN_PREVIEW_SEGMENT}`;

export const getAdminNutritionPath = (userId: number) =>
  `${getAdminUserPath(userId)}/${ADMIN_NUTRITION_SEGMENT}`;

export const getAdminSummaryPath = (userId: number) =>
  `${getAdminUserPath(userId)}/${ADMIN_SUMMARY_SEGMENT}`;

export const getAdminMessagesPath = (userId: number) =>
  `${getAdminUserPath(userId)}/${ADMIN_MESSAGES_SEGMENT}`;

export const getAdminGroupPath = (groupId: number) =>
  `${ROUTES.ADMIN_MESSAGES}/groups/${groupId}`;

export const getAdminGroupInfoPath = (groupId: number) =>
  `${getAdminGroupPath(groupId)}/info`;

// A trainee's group thread and its info page.
export const getUserGroupPath = (groupId: number) =>
  `${ROUTES.MESSAGES_GROUPS}/${groupId}`;

export const getUserGroupInfoPath = (groupId: number) =>
  `${getUserGroupPath(groupId)}/info`;

export const getFoodPath = (foodId: number) => `${ROUTES.FOODS}/${foodId}`;

export const getAdminFoodPath = (foodId: number) =>
  `${ROUTES.ADMIN_FOODS}/${foodId}`;

// The progress page of one exercise. The key may hold ":", spaces and accents,
// so it is always encoded.
export const getExerciseProgressPath = (exerciseKey: string, range?: string) =>
  `${ROUTES.ADMIN_NOTES_STATS}/${encodeURIComponent(exerciseKey)}${
    range ? `?range=${range}` : ""
  }`;
