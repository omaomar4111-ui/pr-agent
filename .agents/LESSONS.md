# LESSONS (read before every task; keep under 80 lines; one line per item; summarize when it grows)

## Decisions (why things are the way they are)
- 2026-12-20: no n8n. External actions go through the Postgres `outbox` + `drainOutbox` worker. Metric: send success on first attempt, duplicate sends = 0.
- 2026-12-20: zero recurring cost. Free tiers only (Supabase Free x2, Vercel Hobby, GitHub Free, Meta Cloud API, Gemini free tier, pg_cron + pg_net). Paid upgrades are decided by Omar at M4-T04 with measured numbers.
- 2026-12-20: Cloud API (official) is the default channel. Evolution/QR is optional, requires explicit merchant consent to the number-ban risk, and waits for a free host.
- 2026-12-20: Temporal is not adopted. Postgres + outbox covers the Core Loop; revisit only with a measured reason.
- 2026-12-20: Instagram is out of the launch scope; hide it behind `FEATURE_INSTAGRAM=false`.
- 2026-12-21: Omar delegated pushing, opening PRs and merging to the coordinator. Merge only approved-plan tasks with reviewed diff, Vercel preview success, clean mergeable state, typecheck and tests green; never prod migrations; once a real merchant is live, merges changing live behavior need Omar first.
- 2026-12-21: fleet runs every 3h (not daily) so work never stops; idle runs exit silently; one daily report plus immediate messages on decisions/blockers/merges. Memory is in-repo files only (STATE, LESSONS, CONTEXT, .agents/agents/*), never chat history. No third-party memory/token tools without measured justification and Omar's approval.

## Rules learned (format: when X, do Y — source)
- When writing Next.js code, read the local docs in `node_modules/next/dist/docs/` first — repo AGENTS.md.
- When a task would add a paid service, stop and mark `blocked-cost` — Omar, 2026-12-20.
- When you find a security problem, describe it only in the report to Omar, never in the repo — design doc §9.
- When a PR's tests pass only with mocks for the database, also run the DB tests against the dev project, or mark the task blocked — design review.
- When `npm ci` hangs in the sandbox, use `--replace-registry-host=always` (lockfile has npmmirror entries); `next build` fails there on Google Fonts, rely on the Vercel preview — run 1.
- `.env.example` is gitignored: add `!.env.example` to .gitignore — run 1.
- 2026-12-21 Decision: vitest accepted as the test runner (plan M0-T07; measured: CI red on any lint/typecheck/test/build break). @types/node bumped to ^22 for its peer dep.
- When a PR is based on old main and CI is red from already-fixed code, rebase and force-with-lease the agent branch before judging it — run 2.
- When a task is marked done, re-run its AC command on main (M0-T10 left 20 lint errors) — run 2.
- Chatwoot webhook still calls /api/chat; replace with processInbound in M1-T04 — run 2.
- Reports to Omar: always Egyptian colloquial Arabic, explained like to a small child (short simple sentences, no jargon, numbered next steps) — Omar, 2026-12-21.

- 2026-12-21 Plan edit (Ops, delegated): added M0-T11 (remove 3 legacy coach-pr migrations). Omar: proceed on plan without waiting for per-step approval (dev Supabase only; no prod).
- When I need something on Omar's computer or accounts, put it in a 'محتاج من جهازك' section with a ready-to-paste Claude Code prompt (no secret values); never hunt for secrets myself — Omar, 2026-12-21.
- 2026-12-21 Plan edit (Ops): outbox migration moved from M1-T08 to M1-T07 (T07 needs the table; T08 depended on T07).
- 2026-12-21 Plan note (Ops): M3-T04 security fixes wait until the repo is private (public PRs would reveal details). Reason: public repo rule.
- 2026-12-23 Plan edit (Ops): added M4-T03b, M5-T01 design, M5-T02 SEO. Reason: Omar go-live decisions of 12-22 (DB+Telegram support form, design polish, SEO) shorten path to first paying merchant.
- 2026-12-23 Omar rule: every report must include the live site link (https://pr-agent.vercel.app) and say exactly which changes are live vs not merged.
- 2026-12-23 Plan edit (Ops): M5-T01 minimal redesign (#32) reverted by Omar (looked ugly); added M5-T03 futuristic dark redesign, shared tokens public+app. Reason: Omar liked the dark look, disliked AI tells.
- 2026-12-24 Plan edit (Ops): added M0-T04b (Omar hosts OpenWA) and M1-T14 (OpenWaProvider, flagged off). Reason: Omar asked for OpenWA as unofficial channel and approved it; official Cloud API stays default for first merchant.
- 2026-12-25 Plan note (Ops): M4-T01 (pilot_applications to tenant) dropped as obsolete: self-signup + owner panel replaced it. Reason: shortest path to first merchant.
