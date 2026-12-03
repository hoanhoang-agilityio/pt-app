# Intent: Move web production from Vercel to Cloudflare Workers

- **Author:** Hoan Hoang
- **Status:** draft
- **KAN key:** KAN: none (Hoan skipped Jira for this)

## Problem

Vercel Hobby is close to its Fluid CPU cap (about 4 hours per month). Hoan wants to know whether Cloudflare Workers can host the Next.js web app at lower risk and cost.

## Proposed outcome

A written plan and a working preview of the app on Cloudflare Workers (OpenNext adapter), backed by a separate Turso preview database. Production stays on Vercel until Hoan explicitly approves a cutover.

## Affected users and systems

Trainees and admins (PWA installs are bound to the origin), the Next.js web app, Turso, Ably, web push. Spec: `docs/specs/cloudflare-migration.md`.

## Constraints

- Additive only: Vercel config, DNS and domains are untouched.
- Preview must never use the production database.
- Cutover needs Hoan's explicit approval.

## Open questions

- Is the Workers Paid plan ($5/month) acceptable?
- Custom domain for production (avoids PWA reinstall on future moves)?
- Later: Hono on Workers or the NestJS backend (feat/backend)?

## Out of scope

Cutover, DNS changes, decommissioning Vercel, the NestJS/monorepo refactor.
