import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getDatabaseConfig,
  getSessionSecret,
  getSuperAdminCredentials,
  isHostedBuild,
  isHostedRuntime,
  shouldRunPrebuildDbSetup,
} from "@/services/env";
import { AppError } from "@/utils/errors";

const catchError = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return error as AppError;
  }
  throw new Error("Expected an error");
};

const clearDatabaseEnv = () => {
  for (const name of [
    "TURSO_DATABASE_URL",
    "TURSO_AUTH_TOKEN",
    "DATABASE_URL",
    "DATABASE_AUTH_TOKEN",
  ]) {
    vi.stubEnv(name, "");
  }
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getDatabaseConfig", () => {
  beforeEach(() => {
    clearDatabaseEnv();
    vi.stubEnv("WORKERS_CI", "");
  });

  it("falls back to the local SQLite file outside Vercel", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("DATABASE_URL", "");

    expect(getDatabaseConfig().url).toBe("file:local.db");
  });

  it("requires DATABASE_URL on Vercel", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("DATABASE_URL", "");

    expect(catchError(getDatabaseConfig).code).toBe("CONFIG_MISSING");
  });

  it("rejects a SQLite file on Vercel", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("DATABASE_URL", "file:local.db");

    expect(catchError(getDatabaseConfig).code).toBe("DB_FILE_UNAVAILABLE");
  });

  it("prefers the Vercel Turso integration variables", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("DATABASE_URL", "file:local.db");
    vi.stubEnv(
      "TURSO_DATABASE_URL",
      "libsql://database-coquelicot-basket.turso.io",
    );
    vi.stubEnv("TURSO_AUTH_TOKEN", "turso-token");

    expect(getDatabaseConfig()).toEqual({
      url: "libsql://database-coquelicot-basket.turso.io",
      authToken: "turso-token",
    });
  });

  it("requires an auth token for Turso on Vercel", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("DATABASE_URL", "libsql://pt-app.turso.io");

    expect(catchError(getDatabaseConfig).code).toBe("CONFIG_MISSING");
  });

  it("passes a Turso URL and token through", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("DATABASE_URL", "libsql://pt-app.turso.io");
    vi.stubEnv("DATABASE_AUTH_TOKEN", "token");

    expect(getDatabaseConfig()).toEqual({
      url: "libsql://pt-app.turso.io",
      authToken: "token",
    });
  });
});

describe("getSessionSecret", () => {
  it("reports a missing or short secret", () => {
    vi.stubEnv("SESSION_SECRET", "");
    expect(catchError(getSessionSecret).code).toBe("CONFIG_MISSING");

    vi.stubEnv("SESSION_SECRET", "short");
    expect(catchError(getSessionSecret).code).toBe("CONFIG_INVALID");
  });
});

describe("getSuperAdminCredentials", () => {
  const clear = () => {
    for (const name of [
      "SUPER_ADMIN_USERNAME",
      "SUPER_ADMIN_PASSWORD",
      "ADMIN_USERNAME",
      "ADMIN_PASSWORD",
    ]) {
      vi.stubEnv(name, "");
    }
  };

  it("reads SUPER_ADMIN_* when set", () => {
    clear();
    vi.stubEnv("SUPER_ADMIN_USERNAME", " boss ");
    vi.stubEnv("SUPER_ADMIN_PASSWORD", "super-secret-1");
    vi.stubEnv("ADMIN_USERNAME", "old");
    vi.stubEnv("ADMIN_PASSWORD", "old-password");

    expect(getSuperAdminCredentials()).toEqual({
      username: "boss",
      password: "super-secret-1",
    });
  });

  it("falls back to the old ADMIN_* names when the new ones are missing", () => {
    clear();
    vi.stubEnv("ADMIN_USERNAME", "old");
    vi.stubEnv("ADMIN_PASSWORD", "old-password");

    expect(getSuperAdminCredentials()).toEqual({
      username: "old",
      password: "old-password",
    });
  });

  it("returns empty strings when nothing is set", () => {
    clear();

    expect(getSuperAdminCredentials()).toEqual({ username: "", password: "" });
  });
});

describe("isHostedBuild", () => {
  it("is true on Vercel", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("WORKERS_CI", "");

    expect(isHostedBuild()).toBe(true);
  });

  it("is true on Cloudflare Workers Builds", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("WORKERS_CI", "1");

    expect(isHostedBuild()).toBe(true);
  });

  it("is false locally", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("WORKERS_CI", "");

    expect(isHostedBuild()).toBe(false);
  });
});

describe("isHostedRuntime", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("WORKERS_CI", "");
    clearDatabaseEnv();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is true on Cloudflare Workers at runtime", () => {
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });

    expect(isHostedRuntime()).toBe(true);
  });

  it("is false for another user agent without hosted env vars", () => {
    vi.stubGlobal("navigator", { userAgent: "node" });

    expect(isHostedRuntime()).toBe(false);
  });

  it("is true when a hosted build variable is set", () => {
    vi.stubGlobal("navigator", { userAgent: "node" });
    vi.stubEnv("WORKERS_CI", "1");

    expect(isHostedRuntime()).toBe(true);
  });

  it("makes a missing database URL throw on Workers", () => {
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });

    expect(catchError(getDatabaseConfig).code).toBe("CONFIG_MISSING");
  });

  it("rejects a SQLite file URL on Workers", () => {
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
    vi.stubEnv("DATABASE_URL", "file:local.db");

    expect(catchError(getDatabaseConfig).code).toBe("DB_FILE_UNAVAILABLE");
  });
});

describe("shouldRunPrebuildDbSetup", () => {
  it("always runs on Vercel", () => {
    expect(shouldRunPrebuildDbSetup({ VERCEL: "1" })).toBe(true);
  });

  it("does not run locally", () => {
    expect(shouldRunPrebuildDbSetup({})).toBe(false);
  });

  it("runs on Workers Builds only for the opted-in branch", () => {
    const base = { WORKERS_CI: "1", CF_DB_PUSH_BRANCH: "main" };

    expect(
      shouldRunPrebuildDbSetup({ ...base, WORKERS_CI_BRANCH: "main" }),
    ).toBe(true);
    expect(
      shouldRunPrebuildDbSetup({ ...base, WORKERS_CI_BRANCH: "feat/x" }),
    ).toBe(false);
  });

  it("skips on Workers Builds when either branch value is empty", () => {
    expect(
      shouldRunPrebuildDbSetup({ WORKERS_CI: "1", WORKERS_CI_BRANCH: "main" }),
    ).toBe(false);
    expect(
      shouldRunPrebuildDbSetup({ WORKERS_CI: "1", CF_DB_PUSH_BRANCH: "main" }),
    ).toBe(false);
    expect(
      shouldRunPrebuildDbSetup({
        WORKERS_CI: "1",
        WORKERS_CI_BRANCH: "",
        CF_DB_PUSH_BRANCH: "",
      }),
    ).toBe(false);
  });
});
