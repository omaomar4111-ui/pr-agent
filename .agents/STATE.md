# STATE (coordinator updates after every run; keep under 60 lines)

**Updated:** 2026-12-21 03:50 Cairo (Ops sprint)
**Plan:** approved by Omar 2026-12-20 (`PLAN.md`)

## Progress (done / total)
M0 done: T05,T06,T07,T08,T10,T11 · M1 done: T01-T09,T12 (T10 blocked on Meta/Omar; T11,T13 left) · Total 18/39. dev DB has all migrations through M1-T12 (payments_tenant_unique). outbox_cron migration NOT applied (needs Vault secrets app_url, cron_secret).

## Current focus
M3 hardening. Done on main: M2-T01..T04, M1-T11, M1-T13, M3-T02. Total ~25/39.


## OMAR DECISIONS 2026-12-22 (live, go-live mode)
- Goal: real launch, first paying merchant ASAP. No demo/simulated flows.
- Payment: InstaPay transfer; merchant uploads transfer screenshot on the page; owner verifies in the panel (#22 fits). Online gateway only after first customer.
- WhatsApp: support BOTH Meta official and Evolution (unofficial); coordinator recommends which first.
- Production Supabase: APPROVED by Omar (create real prod project, move work to it; migrations to prod now allowed, one by one, verified). Needs his account to create (DB password never typed by agent).
- Support form: stored in DB (owner panel) AND forwarded to Telegram bot (Omar creates bot, sets token env himself).
- Ask for: design polish + SEO pass on landing page (new tasks to add to PLAN: M5-T01 design, M5-T02 SEO).

## 2026-12-24 (session with Omar, fleet schedule paused meanwhile)
- Sell to many merchants (PVC, medical, restaurant, gym, real estate). WhatsApp is postponed; launch with the web chat link /c/[slug].
- Added: industry packs, current AI models (env GEMINI_MODEL/GROQ_MODEL), login codes in DB, session refresh, web chat, staff reply, unfinished pages removed.
- Merged to main (72143e3). Dev DB: 20261229_web_channel and 20261231_manual_reply applied; 20261230_otp_store applied too. Production DB: none of the three.
- 2026-12-25: live site now runs on pr-agent-dev (testing only) with login email configured by Omar. Failed login emails answer 502 and /api/health answers 503 when the DB is unreachable.
- Next: Omar logs in, test store, /c/[slug] real AI reply, one trial client. Before the first paying client: separate production DB, private repo, outbox cron (CRON_SECRET + Vault), owner switch for web chat.

## 2026-12-25 swarm test
- Isolated copy (real Postgres, PostgREST, GoTrue; fake AI and email), 2 CPU cores: 92/92 functional checks, 500 simultaneous visitors with no failed request, 1000 with 16 failed opens and no lost or unanswered message. Not measured on Vercel or Supabase free plans.
- Fixed: login audit entries, input validation, duplicate conversations (migration 20270101_open_conversation), orders reported saved when not, phone inbox, hydration errors. Store caps now 200 new visitors and 2000 messages a day.

- 2026-12-25 hardening pass: client roles read-only (20270102), response headers, receipt checks, quantity limits, prompt rules. Applied on dev; the future production DB needs every migration.

## Run lock
RUN LOCK: none

## Open PRs
#22 M2-T05 closed (check outcome).
#26 M3-T01 MERGED 2026-12-24 (dev app_errors applied by Omar, verified RLS on).
#28 M3-T06 MERGED 19:20Z (squash, all gates green).
#29 M3-T03 MERGED 19:20Z (300 sent, 0 dup, 0 lost, p95 3.7s simulated). Gemini free-tier limits still to verify.
#27 M3-T05 MERGED 16:20Z (squash, all gates green).
Dev already has: rls_policies, active_contacts_atomic, admin_grant, realtime_inbox, rate_limit_hit. Not applied: outbox_cron, app_errors.

#30 M4-T03/T03b MERGED 12-23 18:2xZ (squash; real insert check on dev passed via rollback DO block; all gates green). Support form stores to support_messages; Telegram forward needs env.

#31 M5-T02 SEO MERGED 22:16Z (CI, Vercel, clean all green). Set NEXT_PUBLIC_SITE_URL in Vercel (Omar).
#30 now has M4-T03b (support_messages migration NOT applied on dev; Telegram forward; needs TELEGRAM_BOT_TOKEN/CHAT_ID env by Omar). Next: apply migration to dev + real insert test, owner panel to read messages.
Next run: (M5-T01 MERGED 12-23 by Omar request), prod Supabase project (needs Omar account), InstaPay screenshot upload task check.

## Waiting on Omar
- support_messages migration is on dev only; prod later (when prod Supabase exists). Owner panel to read messages not built yet.
- 2026-12-23: for daily report (03:00+): set NEXT_PUBLIC_SITE_URL in Vercel; create Telegram bot and set its 2 env vars himself; create prod Supabase project (his account).
- 2026-12-21 22:30Z: M4-T01/T02 wait on #22 (owner gate). Decide: where should support-form messages go (a table in DB, or email)?
- 2026-12-21 16:20Z: applying app_errors to dev timed out again on the Supabase confirmation prompt. Omar: approve prompt or apply it. Also M2-T05 (#22) needs his OK to merge (billing).
- M0-T01 make the repo private. **NOT DONE.** (I tried 2026-12-21: the proxy blocks repo-settings writes, so Omar must do it in GitHub Settings.) Omar chose to start on a PUBLIC repo (2026-12-20 23:37). Therefore: zero security details, zero secret values, zero merchant data anywhere in the repo, PRs and reports-in-repo. Security findings go only to Omar's daily report message. Remind Omar once per report until it is private.
- M0-T02 dev project done; prod project later; check Vercel env points Preview to dev
- M0-T03 start Meta Business verification + Meta app + Tech Provider (longest lead time)
- M0-T04 (optional) free host for Evolution API, or decide to defer it

## Blockers
none yet

## Last run
2026-12-25 03:10 Cairo: no open PRs; main CI green. M4-T01 obsolete (pilot_applications unused, self-signup exists). Dispatched M4-T02 -> draft PR #35 (owner metrics panel, mocked DB only; needs dev data comparison before merge). Others wait on Omar (M5-T03 direction, M1-T14 OpenWA host, M3-T04 private repo). Daily report sent.
2026-12-24 03:10 Cairo: no lock needed. #26 clean+green but app_errors apply to dev timed out a 3rd time (Supabase confirm prompt, nobody answers; not retried). #22 waits Omar (billing). M4-T01/T02 wait on #22; M3-T04 waits private repo; M5-T03 waits Omar direction pick. Nothing dispatched. Daily report sent.
2026-12-24 00:10 Cairo: only unblocked item was #26 (clean, CI+Vercel green). Applying app_errors to dev timed out AGAIN on the Supabase confirmation prompt (nobody to answer); not retried. #26 stays draft. No lock taken, no report (before 03:00). Daily report due on first run after 03:00.
2026-12-23 18:10Z: dev insert check on support_messages passed (Supabase worked, no prompt); #30 marked ready and squash-merged (live: help page + support form, Telegram forward off until Omar sets env). Report goes in the daily message after 03:00 12-24. #22/#26 still wait on Omar. Lock not needed.
## RESUME NOTE (Ops, 2026-12-21 04:10 Cairo) - usage limit may hit; continue immediately on return
In flight (branches pushed or in progress, PRs may be open): agent/M1-T13 (core-loop e2e gate), agent/M2-T01 (signup tenant+trial), agent/M2-T02 (RLS policies).
For each PR: review diff vs PLAN card, wait CI+Vercel green and mergeable_state clean, apply its migration to dev project gaqfxzgxuovtozuqrnmp ONLY and verify on real DB (DO block + RAISE EXCEPTION pattern), then squash-merge via gh api. M2-T02 needs a 2-tenant isolation test on dev.
Next after those: M1-T11 (inbox realtime, needs RLS), M2-T03, M2-T04, M2-T05, then M3, M4. M1-T10 blocked on Meta/Omar.
Not applied on dev: 20261222_outbox_cron.sql (needs Vault secrets app_url, cron_secret from Omar).
Omar to-dos: repo private, Meta verification, Vault secrets + Vercel envs, check docker-compose password (commit 27dddad).
Report to Omar in Egyptian Arabic, child-simple, numbered steps.
