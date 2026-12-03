# Spec: Cloudflare Workers migration (trial)

KAN: none (Hoan skipped Jira for this). Intent: `intent/2026-12-03-cloudflare-migration.md`.

## 1. Goal and scope

Move web production from Vercel Hobby to Cloudflare Workers.

| Item                            | Status                        |
| ------------------------------- | ----------------------------- |
| This plan and the preview trial | Approved now                  |
| Production cutover              | Needs Hoan's explicit approve |
| Vercel project, DNS, domains    | Untouched                     |

## 2. Architecture

Today:

```mermaid
flowchart LR
  B[Browser / PWA] --> V[Vercel: Next 16]
  V --> T[(Turso libSQL)]
  V --> A[Ably]
  V --> P[Web push services]
  V --> Y[i.ytimg.com]
```

Target:

```mermaid
flowchart LR
  B[Browser / PWA] --> W[Cloudflare Worker<br/>OpenNext worker.js]
  W --> S[ASSETS: static files]
  W --> I[IMAGES binding]
  W -->|libSQL over HTTPS<br/>workerd = web client| T[(Same Turso)]
  W --> A[Ably]
  W --> P[Web push services]
  W --> Y[i.ytimg.com]
```

## 3. Options

| Option                                     | Verdict                                                              |
| ------------------------------------------ | -------------------------------------------------------------------- |
| OpenNext on Workers                        | Recommended: closest to today, small code change                     |
| vinext (Vite reimplementation of Next API) | Too new and riskier for this app                                     |
| Cloudflare Pages                           | Not viable: static only, app needs server actions and route handlers |
| Hono API on Workers + static Vite SPA      | Long term: about 100-300 KB, 1-2 ms CPU, fits Free                   |
| NestJS backend (`feat/backend`)            | Cannot run on Workers; needs Render or Railway                       |

Decision for Hoan at the monorepo refactor: Hono on Workers vs NestJS elsewhere.

## 4. Measured facts

Installed: `@opennextjs/cloudflare` 1.20.19, `wrangler` 4.170.0.

| Metric              | Value                                             |
| ------------------- | ------------------------------------------------- |
| Worker raw          | 41.6 MiB                                          |
| Worker gzip         | 8.2 MiB                                           |
| Free limit (3 MiB)  | Exceeded                                          |
| Paid limit (10 MiB) | Fits, about 1.8 MiB headroom (growth is the risk) |

| Limit            | Free  | Paid                      |
| ---------------- | ----- | ------------------------- |
| CPU per request  | 10 ms | 30 s default, up to 5 min |
| Requests per day | 100k  | Unlimited                 |
| Subrequests      | 50    | 10,000                    |
| Worker size      | 3 MiB | 10 MiB                    |
| Cron triggers    | 5     | 1000                      |

Cost: Workers Paid is $5/month; Vercel Hobby is $0 today but near the Fluid CPU cap (about 4 h/month).

## 5. Runtime compatibility

| Feature                          | Status                                                                    | Action                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| libSQL                           | Auto web client (workerd)                                                 | `file:` URLs unsupported; preview needs a remote Turso DB. Missing URL now throws on Workers |
| Server actions, route handlers   | Supported                                                                 | Smoke test                                                                                   |
| `proxy.ts` Node middleware       | Experimental (since 1.20.3)                                               | Test login guards in preview                                                                 |
| `onRequestError` instrumentation | Unknown                                                                   | Verify in preview                                                                            |
| `after()`                        | Unknown                                                                   | Verify push still sends                                                                      |
| `unstable_cache`                 | No persistent cache without R2                                            | Per-isolate; fine for theme accents; add R2 + D1/DO tag cache later if needed                |
| `next/image`                     | IMAGES binding                                                            | May cost; fallback `images.unoptimized`                                                      |
| `node:crypto` scrypt             | Supported, CPU heavy                                                      | Fine on Paid                                                                                 |
| web-push                         | Top risk: needs `https` + `https-proxy-agent`; partial on `nodejs_compat` | Fallback: Web Crypto + fetch library (e.g. `@pushforge/builder`), vet first                  |
| Ably                             | Fine (client side + token route)                                          | None                                                                                         |
| BLOB photos in Turso             | Fine                                                                      | Watch 100 MB request body limit                                                              |
| Cron                             | None used today                                                           | Cron Triggers available if needed                                                            |

## 6. Env vars and secrets

Names (from `.env.example`): `DATABASE_URL`, `DATABASE_AUTH_TOKEN` (or `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`), `SESSION_SECRET`, `SUPER_ADMIN_USERNAME`, `SUPER_ADMIN_PASSWORD` (older `ADMIN_*`), `ABLY_API_KEY`, `GIPHY_API_KEY`, `HEALTH_CHECK_TOKEN`, `VAPID_PUBLIC_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.

| Kind            | Where                                 | Notes                                       |
| --------------- | ------------------------------------- | ------------------------------------------- |
| Build vars      | Workers Builds settings               | `NEXT_PUBLIC_*`, Turso pair for schema push |
| Runtime secrets | `wrangler secret put` or dashboard    | Never in `wrangler.jsonc`                   |
| Preview DB      | Separate Turso DB `pt-app-cf-preview` | Never the production DB                     |

`drizzle-kit push` and the seeds run in a Cloudflare build only when `WORKERS_CI` is set and `WORKERS_CI_BRANCH` equals the build variable `CF_DB_PUSH_BRANCH` (both non-empty); other branch builds log a skip line and never touch the DB. Vercel always runs it. Trial: set `CF_DB_PUSH_BRANCH=chore/cloudflare-preview`; at P3 set it to `main`.

## 7. Rollout

```mermaid
flowchart LR
  P0[P0 trial branch + preview<br/>now] --> P1[P1 preview smoke checklist]
  P1 --> P2[P2 decide Paid plan, fix gaps<br/>web-push]
  P2 --> P3[P3 prod Worker on workers.dev<br/>prod Turso, Vercel still live]
  P3 --> P4[P4 cutover: custom domain or redirect<br/>needs approve]
  P4 --> P5[P5 decommission Vercel<br/>after 2 weeks]
```

## 8. Rollback

- Vercel stays deployed until P5; rollback means pointing users back to `pt-app-sepia.vercel.app`.
- PWA installs are bound to the origin: moving origin means users reinstall the PWA and re-subscribe to push. A custom domain avoids this in future.
- Worker versions: `wrangler rollback`.

## 9. Impact on the NestJS split / monorepo

| Part           | Effect                |
| -------------- | --------------------- |
| NestJS API     | Cannot run on Workers |
| Next web (BFF) | Runs on OpenNext      |
| Expo app       | Unaffected            |

## 10. Preview smoke checklist and open questions

- [ ] Login (user and admin), guards via `proxy.ts`
- [ ] Workouts: view, log, save
- [ ] Chat: send and receive in realtime
- [ ] Push on a real device
- [ ] Photo upload and display
- [ ] Image thumbnails (`i.ytimg.com`)
- [ ] Admin screens
- [ ] Error reporting (`onRequestError`)

Open questions for Hoan:

1. Is the Workers Paid plan ($5/month) OK?
2. Do you want a custom domain for production?
3. Hono vs NestJS for the later backend?
