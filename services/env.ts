import { DEFAULT_LOCAL_DATABASE_URL, REQUIRED_ENV } from "@/constants/errors";
import { MIN_SESSION_SECRET_LENGTH } from "@/constants/session";
import { AppError } from "@/utils/errors";

// Vercel sets VERCEL=1 on every build and function; Cloudflare Workers Builds
// sets WORKERS_CI=1 during the build only (not at runtime).
export const isHostedBuild = () =>
  Boolean(process.env.VERCEL || process.env.WORKERS_CI);

// Prebuild DB setup (schema push, seeds) writes to whatever Turso DB the build
// vars name. Vercel always runs it; a Workers Build runs it only on the one
// branch named by CF_DB_PUSH_BRANCH, so other branch builds never touch the DB.
export const shouldRunPrebuildDbSetup = (
  env: Record<string, string | undefined> = process.env,
) => {
  if (env.VERCEL) {
    return true;
  }
  if (!env.WORKERS_CI) {
    return false;
  }
  const branch = env.WORKERS_CI_BRANCH?.trim();
  const pushBranch = env.CF_DB_PUSH_BRANCH?.trim();

  return Boolean(branch && pushBranch && branch === pushBranch);
};

// True at runtime on Cloudflare Workers (workerd sets this documented
// navigator.userAgent) and wherever a hosted build runs. Guards that must never
// fall back to a local file use this.
export const isHostedRuntime = () =>
  isHostedBuild() ||
  (typeof navigator !== "undefined" &&
    navigator.userAgent === "Cloudflare-Workers");

const readEnv = (name: string) => process.env[name]?.trim() || undefined;

// Optional: without it chat falls back to polling only.
export const getAblyApiKey = () => readEnv("ABLY_API_KEY");

// Optional (KAN-144): without it the GIPHY sticker tab is hidden. Server only,
// never sent to the browser.
export const getGiphyApiKey = () => readEnv("GIPHY_API_KEY");

// Web Push (VAPID). Optional: without all three server values push is skipped.
// The public key may also be set as NEXT_PUBLIC_VAPID_PUBLIC_KEY (inlined into
// the browser bundle at build time).
export const getVapidPublicKey = () =>
  readEnv("VAPID_PUBLIC_KEY") ?? readEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY");

export const getVapidConfig = () => {
  const publicKey = getVapidPublicKey();
  const privateKey = readEnv("VAPID_PRIVATE_KEY");
  const subject = readEnv("VAPID_SUBJECT");

  return publicKey && privateKey && subject
    ? { publicKey, privateKey, subject }
    : null;
};

// The Vercel ↔ Turso integration injects TURSO_DATABASE_URL/TURSO_AUTH_TOKEN;
// DATABASE_URL/DATABASE_AUTH_TOKEN are the names used locally. The Turso pair
// wins so a stale DATABASE_URL (e.g. copied from .env.example) can't shadow it.
export const getDatabaseConfig = () => {
  const url = readEnv("TURSO_DATABASE_URL") ?? readEnv("DATABASE_URL");
  const authToken =
    readEnv("TURSO_AUTH_TOKEN") ?? readEnv("DATABASE_AUTH_TOKEN");

  if (!url) {
    if (isHostedRuntime()) {
      throw new AppError(
        "CONFIG_MISSING",
        `Thiếu TURSO_DATABASE_URL (hoặc ${REQUIRED_ENV.DATABASE_URL}) — đặt biến này trong Vercel (Storage) hoặc Cloudflare Workers (Variables and Secrets)`,
      );
    }
    return { url: DEFAULT_LOCAL_DATABASE_URL, authToken: undefined };
  }

  if (isHostedRuntime() && url.startsWith("file:")) {
    throw new AppError(
      "DB_FILE_UNAVAILABLE",
      `Database URL "${url}" là file SQLite; Vercel và Cloudflare Workers không có ổ đĩa ghi được, hãy dùng Turso (libsql://…)`,
    );
  }

  if (isHostedRuntime() && !authToken) {
    throw new AppError(
      "CONFIG_MISSING",
      "Thiếu TURSO_AUTH_TOKEN (hoặc DATABASE_AUTH_TOKEN) để đăng nhập vào database Turso",
    );
  }
  return { url, authToken };
};

// Scheme and host only, never credentials or query parameters.
export const describeDatabaseConfig = () => {
  const { url, authToken } = getDatabaseConfig();
  const { protocol, host, pathname } = new URL(url);

  return `${protocol}//${host || pathname}${authToken ? " (có auth token)" : ""}`;
};

export const getSessionSecret = () => {
  const secret = process.env.SESSION_SECRET;

  if (!secret) {
    throw new AppError(
      "CONFIG_MISSING",
      `Thiếu biến môi trường ${REQUIRED_ENV.SESSION_SECRET}`,
    );
  }
  if (secret.length < MIN_SESSION_SECRET_LENGTH) {
    throw new AppError(
      "CONFIG_INVALID",
      `${REQUIRED_ENV.SESSION_SECRET} cần ít nhất ${MIN_SESSION_SECRET_LENGTH} ký tự (hiện có ${secret.length})`,
    );
  }
  return secret;
};

// The super admin (P1) created by `pnpm db:setup` / `pnpm admin:create`.
// SUPER_ADMIN_* win; the older ADMIN_* names are still read when they are
// missing, so an existing deployment keeps working until it is renamed.
export const getSuperAdminCredentials = () => ({
  username: readEnv("SUPER_ADMIN_USERNAME") ?? readEnv("ADMIN_USERNAME") ?? "",
  // The password is not trimmed: leading/trailing spaces may be intended.
  password:
    process.env.SUPER_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || "",
});
