# Core Loop load test results (M3-T03)

Harness: `tests/load-swarm.ts` (in-process, real code path: signed webhook -> handleInbound -> processInbound -> generateReply -> outbox -> drainOutbox -> ChannelProvider.send).
Fakes: in-memory DB (unique indexes + enqueue/claim RPC mirrors), credit ledger, LLM with configurable latency, provider send. Run: `npm run load:core` (full), short mode runs in `npm test` (tests/e2e/core-load-short.test.ts, <1s).
Time is compressed (1 simulated second = 50 ms real); latencies are in simulated ms. LLM latency model: 2.0-3.5 s, send latency 0.3 s. Real LLM/Meta latency is NOT measured here.

## Result (10 tenants x 1 msg/s x 30 s, ~25% of messages redelivered 1-2 extra times)
| Metric | Value | Target |
|---|---|---|
| Webhook deliveries (incl. redeliveries) | 423 | - |
| Unique inbound messages | 300 | - |
| Duplicate deliveries injected | 123 | - |
| LLM calls | 300 | = unique inbound |
| Sent (outbox status sent) | 300 | = unique inbound |
| Provider send calls | 300 | - |
| Duplicate sends | 0 | 0 |
| Lost messages | 0 | 0 |
| Credits committed / still held | 300 / 0 | - |
| Latency p50 / p95 / max (receipt -> send) | 3041 / 3749 / 3855 ms | p95 < 8000 ms |

Verdict: PASS under the modelled latencies. The p95 is dominated by the assumed LLM latency; with a 5 s LLM p95 the budget would still hold, beyond ~7 s of LLM time it would not.

## Gemini free tier vs expected pilot volume
Limits are not documented in this repo, so they are NOT stated here: **to be verified by coordinator** (RPM and RPD for the model chosen in src/lib/ai/gemini.ts, from the official Gemini API rate-limit page).

| Quantity | Value |
|---|---|
| LLM calls per inbound text message | 1 (receipts/orders use extra OCR/extract calls, not modelled) |
| Test peak load | 10 merchants x 1 msg/s = 600 requests/min |
| Daily calls at test rate sustained 1 h | 36,000 |
| Free-tier RPM / RPD | to be verified by coordinator |

Decision point for M4-T04: if the verified free-tier RPM is below the pilot's real peak (merchants x msgs/min) or RPD is below daily message volume, Omar decides between paid tier and a fallback model/queue throttle. Compare against real pilot traffic, which is likely far below the 600/min stress rate.
