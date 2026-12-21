# STATE (coordinator updates after every run; keep under 60 lines)

**Updated:** 2026-12-21 03:50 Cairo (Ops sprint)
**Plan:** approved by Omar 2026-12-20 (`PLAN.md`)

## Progress (done / total)
M0 done: T05,T06,T07,T08,T10,T11 · M1 done: T01-T09,T12 (T10 blocked on Meta/Omar; T11,T13 left) · Total 18/39. dev DB has all migrations through M1-T12 (payments_tenant_unique). outbox_cron migration NOT applied (needs Vault secrets app_url, cron_secret).

## Current focus
M0-T08 is now unblocked: dev Supabase project `pr-agent-dev` EXISTS and is healthy (found 2026-12-21). Dev already has 9 migrations applied; 4 of them (reconcile_credits_and_core, channel_connections, tenant_settings, credits_trial_and_search_path) are NOT in the repo. M0-T08 = bring those SQL files into supabase/migrations, add schema test + seed, dev only. Prod project does not exist yet (not needed yet).

## Run lock
RUN LOCK: none

## Open PRs
none

## Waiting on Omar
- M0-T01 make the repo private. **NOT DONE.** (I tried 2026-12-21: the proxy blocks repo-settings writes, so Omar must do it in GitHub Settings.) Omar chose to start on a PUBLIC repo (2026-12-20 23:37). Therefore: zero security details, zero secret values, zero merchant data anywhere in the repo, PRs and reports-in-repo. Security findings go only to Omar's daily report message. Remind Omar once per report until it is private.
- M0-T02 dev project done; prod project later; check Vercel env points Preview to dev
- M0-T03 start Meta Business verification + Meta app + Tech Provider (longest lead time)
- M0-T04 (optional) free host for Evolution API, or decide to defer it

## Blockers
none yet

## Last run
2026-12-21 03:20: merged #2, #5, #6 (all gates green: CI, Vercel, clean). Lint is now 0 errors on main. Chatwoot webhook still posts to /api/chat (demo replies now); fine until a merchant is live.