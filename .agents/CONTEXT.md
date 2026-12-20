# CONTEXT — pr-agent (read this instead of exploring the repo)

**What it is:** multi-tenant WhatsApp/Instagram AI sales-assistant SaaS for Egyptian merchants (Arabic UI, RTL). Stack: Next.js 16.4 App Router + React 19 + TypeScript + Tailwind 4 + Supabase + Gemini. Deployed on Vercel (Hobby). Owner: Omar. Language of UI copy: Egyptian Arabic.

**BEFORE writing any Next.js code:** read the relevant guide in `node_modules/next/dist/docs/` (this Next version differs from your training data; `AGENTS.md` at repo root says the same).

## Commands
- `npm ci` · `npm run dev` · `npm run build` · `npm run lint`
- `npm run typecheck` and `npm test` (Vitest) are added by M0-T07. Until then use `npx tsc --noEmit`.
- Every PR needs build + lint + typecheck + tests green.

## Layout
- `src/app/**` pages and `src/app/api/**` route handlers (agents, auth, broadcast, canned-responses, channels, chat, comments, conversations, dashboard, health, macros, merchant, notifications, orders, payments, products, settings, shipping, telemetry, tenant, webhooks).
- `src/lib/**` logic: `creditLedger.ts`, `llmRouter.ts`, `aiModerator.ts`, `moderation.ts`, `antiBanProtection.ts`, `complianceGuard.ts`, `audit.ts`, `supabaseClient.ts`, `auth/{getTenantContext,withTenant}.ts`, `db.ts` (retry/circuit-breaker helpers).
- `src/data/agents.ts` AI persona templates. `supabase/migrations/*.sql` schema. `tests/` e2e + load scripts.
- New code goes in the folders named by each task in `.agents/PLAN.md`.

## Architecture rules (non-negotiable)
1. Tenant identity comes from `channel_connections` (webhooks) or the authenticated session. Never from a request body, never a default/"first" tenant.
2. Postgres is the source of truth. The AI decides; it never sends. Sending happens only in `src/lib/outbox/drain.ts` through a `ChannelProvider`.
3. Credits only through the SQL functions `reserve_credits / commit_credits / release_credits` (atomic). No in-memory fallback when `NODE_ENV==='production'`.
4. Every inbound webhook is signature/secret-verified and idempotent on `(connection_id, provider_message_id)`.
5. RLS on every table in `public`.
6. No new framework/vendor without a measurable justification recorded in `LESSONS.md` → Decisions.
7. **Zero recurring cost**: free tiers only. If a task would cost money, mark it `blocked-cost` and report it.

## Git/PR rules
- Branch `agent/<task-id>`, one task per PR, PR description = task id, what changed, how tested, risks.
- Never push to `main` (exception: `.agents/*.md` only, commit message ends with `[skip ci]`). Never merge. Never deploy. Never apply migrations to the production Supabase project.
- No secrets, no key values, no vulnerability details in code, commits, PR text or `.agents/` files. Write "security fix" and point to the daily report.
- Tests first (TDD) wherever behavior can be tested.

## Environments
- `dev` Supabase project: agents may apply migrations. `prod` Supabase project: Omar approves, Omar applies.
- Env names (values live in Vercel only): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CHANNEL_SECRET_KEY`, `CRON_SECRET`, `GEMINI_API_KEY`, `META_APP_ID`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`.
