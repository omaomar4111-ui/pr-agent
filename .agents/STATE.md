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

## Run lock
RUN LOCK: none

## Open PRs
#22 M2-T05 (billing panel): CI green, NOT self-merged (billing gate) - needs Omar review; admin_grant already applied on dev, call-twice test still to do.
#26 M3-T01 error tracking (draft): migration app_errors NOT applied on dev (Supabase prompt unanswered). Merge after dev apply + check.
#28 M3-T06 MERGED 19:20Z (squash, all gates green).
#29 M3-T03 MERGED 19:20Z (300 sent, 0 dup, 0 lost, p95 3.7s simulated). Gemini free-tier limits still to verify.
#27 M3-T05 MERGED 16:20Z (squash, all gates green).
Dev already has: rls_policies, active_contacts_atomic, admin_grant, realtime_inbox, rate_limit_hit. Not applied: outbox_cron, app_errors.

#30 M4-T03 (help page, Arabic messages, support form) draft, NOT merged: form does not store/deliver messages yet (needs a table or email sink = Omar decision); messages not wired into UI yet.

#31 M5-T02 SEO MERGED 22:16Z (CI, Vercel, clean all green). Set NEXT_PUBLIC_SITE_URL in Vercel (Omar).
#30 now has M4-T03b (support_messages migration NOT applied on dev; Telegram forward; needs TELEGRAM_BOT_TOKEN/CHAT_ID env by Omar). Next: apply migration to dev + real insert test, owner panel to read messages.
Next run: (M5-T01 MERGED 12-23 by Omar request), prod Supabase project (needs Omar account), InstaPay screenshot upload task check.

## Waiting on Omar
- 2026-12-23 15:10Z: Supabase asked a question on a test insert+delete on dev (support_messages), no answer. Omar: approve the prompt next time, then #30 can be merged.
- 2026-12-23: for daily report (03:00+): set NEXT_PUBLIC_SITE_URL in Vercel; create Telegram bot and set its 2 env vars himself; create prod Supabase project (his account).
- 2026-12-21 22:30Z: M4-T01/T02 wait on #22 (owner gate). Decide: where should support-form messages go (a table in DB, or email)?
- 2026-12-21 16:20Z: applying app_errors to dev timed out again on the Supabase confirmation prompt. Omar: approve prompt or apply it. Also M2-T05 (#22) needs his OK to merge (billing).
- 2026-12-21 09:10Z: 3rd try to apply 20261225_rls_policies to dev timed out on the Supabase confirmation prompt (180s, no answer). I stopped; no more tries until Omar answers the prompt or applies it. All tasks that need RLS or DB changes (M2-T02 merge, M1-T11, M2-T03) wait on this. Not re-dispatching M2-T04/T05 (push was blocked before).
- 2026-12-21 07:30Z: (a) applying 20261225_rls_policies to dev asked a question again, no answer, timed out. (b) pushing agent/M2-T04 and agent/M2-T05 and opening their PRs was blocked by the auto-mode classifier. Both branches were built (tests green) but live only in a cloud worktree and will be lost; next run re-dispatches them (cards in PLAN, notes in .agents/agents) unless Omar unblocks pushing. M2-T04 breaks frontend calls (501 stubs), M2-T05 is billing: both need Omar review, not self-merge.
- 2026-12-21 06:15Z: apply of 20261225_rls_policies to dev was blocked by a confirmation prompt (contains DROP POLICY). Omar: approve it when the prompt shows, or apply it himself.
- M0-T01 make the repo private. **NOT DONE.** (I tried 2026-12-21: the proxy blocks repo-settings writes, so Omar must do it in GitHub Settings.) Omar chose to start on a PUBLIC repo (2026-12-20 23:37). Therefore: zero security details, zero secret values, zero merchant data anywhere in the repo, PRs and reports-in-repo. Security findings go only to Omar's daily report message. Remind Omar once per report until it is private.
- M0-T02 dev project done; prod project later; check Vercel env points Preview to dev
- M0-T03 start Meta Business verification + Meta app + Tech Provider (longest lead time)
- M0-T04 (optional) free host for Evolution API, or decide to defer it

## Blockers
none yet

## Last run
2026-12-23 15:10: applied support_messages migration to dev (table + RLS ok). Real-insert check (DO block with DELETE) timed out on the Supabase confirm prompt, not retried. #30 stays draft until that check passes. Nothing else unblocked. No lock taken.
2026-12-23 03:10 Cairo: idle run (all open PRs #22/#26/#30, M5-T03, prod Supabase, M3-T04 wait on Omar). Daily report SENT 12-23 (next after 03:00 on 12-24). No lock taken. Repo still public.
2026-12-23 00:10 Cairo: added M4-T03b/M5-T01/M5-T02 to PLAN; dispatched M4-T03b (pushed to #30) and M5-T02 (#31 draft). Before 03:00, no report sent.
2026-12-21 21:10 Cairo: dispatched M3-T06 (#28) and M3-T03 (#29), PRs opened as drafts. M3-T04 (security scan) skipped: fixes would expose details in a public repo; do it after repo is private. #22/#26 still wait on Omar. No daily report sent this run.
2026-12-21 03:20: merged #2, #5, #6 (all gates green: CI, Vercel, clean). Lint is now 0 errors on main. Chatwoot webhook still posts to /api/chat (demo replies now); fine until a merchant is live.
## RESUME NOTE (Ops, 2026-12-21 04:10 Cairo) - usage limit may hit; continue immediately on return
In flight (branches pushed or in progress, PRs may be open): agent/M1-T13 (core-loop e2e gate), agent/M2-T01 (signup tenant+trial), agent/M2-T02 (RLS policies).
For each PR: review diff vs PLAN card, wait CI+Vercel green and mergeable_state clean, apply its migration to dev project gaqfxzgxuovtozuqrnmp ONLY and verify on real DB (DO block + RAISE EXCEPTION pattern), then squash-merge via gh api. M2-T02 needs a 2-tenant isolation test on dev.
Next after those: M1-T11 (inbox realtime, needs RLS), M2-T03, M2-T04, M2-T05, then M3, M4. M1-T10 blocked on Meta/Omar.
Not applied on dev: 20261222_outbox_cron.sql (needs Vault secrets app_url, cron_secret from Omar).
Omar to-dos: repo private, Meta verification, Vault secrets + Vercel envs, check docker-compose password (commit 27dddad).
Report to Omar in Egyptian Arabic, child-simple, numbered steps.
