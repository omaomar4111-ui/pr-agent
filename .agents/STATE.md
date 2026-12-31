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

- 2026-12-25 noon: merchant pages redirect to login without a session; product edit/delete; assistant settings with web chat switch; contact form really saves; public pages list only working features; due replies retried from page polling (no cron). Open: a paid plan does not raise max_active_contacts (billing, needs Omar); orders are not created from the inbox yet.

## Run lock
RUN LOCK: 2026-12-31T01:09Z

## Open PRs
#22 closed. #35 M4-T02 MERGED 2026-12-25 (owner metrics at /admin/metrics).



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
2026-12-31 00:10Z idle run: errors 24h none, 0 dead outbox, 0 failed login-mail 24h, no open PRs, no unblocked task. Site check blocked by proxy (403). Daily report due on first run after 03:00 Cairo.
2026-12-30 10:10Z idle run: errors 24h none, 0 dead outbox, 0 failed login-mail 24h, no open PRs, no unblocked task. Site check blocked by proxy (403). Daily report already sent 12-30.
2026-12-30 04:10Z idle run: errors 24h none, 0 dead outbox, 0 failed login-mail 24h, no open PRs, no unblocked task. Site check blocked by proxy (403). Daily report already sent 12-30.
2026-12-30 01:10Z idle run: errors 24h none, 0 dead outbox, 0 failed login-mail 24h, no open PRs, no unblocked task. Site check blocked by proxy (403). Daily report sent 12-30.
2026-12-29 18:10Z idle run: errors 24h none, 0 dead outbox, 0 failed login-mail 24h, no open PRs, no unblocked task. Site check blocked by proxy (403). Daily report already sent 12-29.
2026-12-29 04:10Z idle run: errors 24h none, 0 dead outbox, 0 failed login-mail 24h, no open PRs, no unblocked task. Site check blocked by proxy (403). Daily report already sent 12-29.
2026-12-29 03:10Z idle run: errors 24h none, 0 dead outbox, 0 failed login-mail 24h, no open PRs, no unblocked task. Site check blocked by proxy (403). Daily report sent 12-29.
2026-12-28 19:10Z idle run: errors 24h none, 0 dead outbox, 0 failed login-mail 24h, no open PRs, no unblocked task. Site check blocked by proxy (403).
2026-12-28 13:10Z idle run: errors 24h none, 0 dead outbox, 0 failed login-mail 24h, no open PRs, no unblocked task. Site check blocked by proxy (403). Daily report already sent 12-28.
2026-12-28 07:10Z idle run (no runs 12-26 15:09 to 12-28 09:09 Cairo, machine was down): errors 24h none, 0 dead outbox, 0 failed login-mail in 24h (last 12-25 12:07Z), no open PRs, no unblocked task. Site check blocked by proxy (403). Daily report sent 12-28.
2026-12-26 13:10Z idle run: errors 24h none, 0 dead outbox, 0 failed login-mail in 24h (last 12-25 12:07Z), no open PRs, no unblocked task. Site check blocked by proxy (403).
2026-12-26 03:10Z idle run: errors 24h unchanged (1 llm timeout, 1 mail EAUTH, both 12-25), 0 dead outbox, no open PRs, no unblocked task. Site check blocked by proxy (403). Daily report sent 12-26.
2026-12-25 22:10Z idle run: errors 24h unchanged (1 llm timeout 13:07Z, 1 mail EAUTH 12:07Z; 4 failed login-mail audits all before 13Z, none since), 0 dead outbox, no open PRs, no unblocked task. Site check blocked by cloud proxy (403).
2026-12-25 04:10Z: Omar marked #35 ready; ran its 6 SQL checks on dev (read only, all valid, all zeros: no data in last 7 days); CI+Vercel green; squash-merged #35 (M4-T02, /admin/metrics owner only). Not compared on non-zero data yet.
2026-12-25 ~08:10 Cairo: #35 M4-T02 reviewed, verified columns/FK on dev (read-only SQL, 7-day data all zero so 0=0), CI+Vercel green, clean -> squash-merged (admin-only, no migration). Nothing else unblocked (M5-T03 needs Omar direction, M1-T14 needs OpenWA host, M3-T04 needs private repo). Immediate merge message sent; daily report already sent 03:10.
2026-12-24: #26 app_errors apply timed out on Supabase prompt 3x (later applied by Omar). Earlier history: see git log.
