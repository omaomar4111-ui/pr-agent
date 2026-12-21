# Weekly backup

Omar runs this once a week (dev or prod, from his own machine; values stay in his env, never in git).

1. Set env names: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `BACKUP_KEY` (32 bytes; falls back to `CHANNEL_SECRET_KEY`).
2. `npm run backup:export` writes `backups/<date>/<table>.jsonl` (8 tables) plus `counts.json`.
3. Credentials in `channel_connections` are never plaintext: values already stored encrypted are kept as stored; any other form is encrypted with `BACKUP_KEY` (prefix `bk1:`).
4. Restore into an EMPTY database: `npm run backup:import -- backups/<date>`. It refuses a non-empty target and prints per-table row counts (exit 1 on mismatch).
5. Keep the backup folder private; `backups/` must never be committed.
