# Agent notes (one small file per task or area)

Each subagent reads its own notes file FIRST, then the task card, instead of re-reading any chat or the whole repo.
At the end it appends at most 20 lines: what it learned, what it changed, where it stopped, what to do next.
Coordinator prunes files over 40 lines into a short summary. No secrets, no vulnerability details, no merchant data (repo is public).
