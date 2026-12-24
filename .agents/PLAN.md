# pr-agent Master Plan (M0 → M4)

> **للإيجنتس:** الخطة دي هي `.agents/PLAN.md`. نفّذ مهمة واحدة في المرة، على branch `agent/<task-id>`، بـ TDD (الاختبار الأول)، وكل الخطوات checkboxes. المنسّق (Opus) هو الوحيد اللي يعلّم المهمة ✅.

**Goal:** نوصّل `pr-agent` من demo لمنتج SaaS شغال في production: تاجر يربط رقم واتساب حقيقي، والـ AI يرد، والأوردر والدفع يتسجّلوا، لحد **10 تجار pilot أسبوعين متواصلين و3 منهم دفعوا**.

**Architecture:** الـ webhook (Cloud API أو Evolution) ← `processInbound` يحدد الـ tenant من `channel_connections` (مش من الـ request) ويخزّن في Postgres ← `generateReply` يحجز credit بـ RPC ذرّي ويكتب الرد + صف في `outbox` ← `drainOutbox` (worker) هو الوحيد اللي بيبعت فعليًا عن طريق `ChannelProvider`، مع retry وidempotency. **مفيش n8n**: طبقة الـ outbox هي بديل "n8n بينفّذ الأفعال الخارجية" عشان الـ AI يقرر ومينفّذش مباشرة.

**Tech Stack:** Next.js 16.4 + React 19 (اقرأ `node_modules/next/dist/docs/` قبل أي كود)، Supabase (Postgres, RLS, Auth, Realtime, `pg_cron` + `pg_net`)، Gemini عن طريق `src/lib/llmRouter.ts`، Vitest (بيتضاف في M0-T07)، Playwright (موجود)، Vercel (Hobby)، وEvolution API **اختياري** لو توفرت استضافة مجانية. **كل البنية على خطط مجانية.**

**Spec:** `docs/2026-12-20-agent-fleet-design.md` (القسم 9 قرارات عمر، والقسم 10.5 إلغاء n8n).

## Global Constraints

- العمل على `agent/<task-id>` وPR فقط. **ممنوع** push/merge/deploy على main. الاستثناء: ملفات `.agents/*.md` بـ `[skip ci]`.
- ممنوع أي secret في الكود أو الـ PRs أو التقارير في الريبو. التفاصيل الأمنية بتتبلّغ لعمر في التقرير بس، وفي الريبو بيتكتب "security fix".
- **هوية الـ tenant** بتتحدد من `channel_connections` أو الـ session، **أبدًا** من body الـ request ولا من "أول tenant" ولا من env افتراضي.
- Postgres مصدر الحقيقة. الـ AI بيكتب نية في `outbox`، والـ worker بس بيبعت.
- Migrations: الإيجنت بيطبّقها على مشروع **dev** بس. الـ production بعد موافقة عمر.
- مفيش framework أو vendor جديد من غير سطر تبرير قابل للقياس في `.agents/LESSONS.md` تحت "Decisions".
- **صفر اشتراكات حاليًا (قرار عمر):** ممنوع أي مهمة تتطلب دفع شهري أو إنشاء مشروع/خدمة مدفوعة. لو مهمة محتاجة كده تتعلّم `blocked-cost` وتتبلّغ في التقرير. نقطة قرار الدفع الوحيدة في M4-T04، وبعد أول إيراد.
- ألوان الـ UI الستة وتصميمه ثابتين (مش في النطاق). نصوص الـ UI عربي مصري.
- كل PR: `npm run build` و`npm run lint` و`npm test` لازم يعدّوا، وVercel preview شغال، والوصف فيه: المهمة، اللي اتعمل، إزاي اتختبر، المخاطر.
- **قاعدة التوسعة:** الإيجنت مسموحله يقسّم مهمة لخطوات صغيرة جوه PR بتاعها. **مش مسموحله** يضيف أو يحذف مهام. ده بيحتاج موافقة عمر.

## Review Focus (كل واحد ليه اختبار في المهمة المذكورة)

1. Meta أو Evolution يبعتوا نفس الـ webhook مرتين ← رد واحد وخصم credit واحد (M1-T04، M1-T07).
2. رسالتين متزامنتين من نفس العميل أو خصمين متزامنين ← الرصيد مايبقاش سالب (M1-T05).
3. رسالة جاية على رقم مش مربوط بأي tenant ← تتسقط وتتسجّل، ومتتنسبش لتاجر تاني (M1-T01، M1-T04).
4. العميل يبعت صورة أو voice أو sticker بدل نص ← مفيش crash، وسلوك محدد (M1-T04).
5. فشل الإرسال (نافذة 24 ساعة اتقفلت، الـ provider واقع) أو العميل يكتب "stop" ← retry بـ backoff، يظهر "فشل" في الـ inbox، والـ opt-out يتحترم (M1-T08).

## الاعتماديات والـ critical path

- **Meta verification (M0-T03) هو الأطول** (أسابيع). أي مهمة Cloud API بتتبني وتتختبر على Meta test number لحد ما الموافقة تيجي.
- M1-T10 (Evolution) محتاجة M0-T04 (استضافة).
- كل مهام الداتابيز محتاجة M0-T02.

---

## M0: Foundation & Security

### M0-T01 — (عمر) تحويل `pr-agent` لـ private
**AC:** الريبو private. (باقي ريبوز الوكالة public ومحتاجة تتراجع، خارج الخطة دي.)

### M0-T02 — (عمر) Supabase: مشروعين على الخطة المجانية
- المشروع الحالي `iybdolorzximtjkafnyl` حالته INACTIVE (متوقف) ومتعمل من شهر 7، فغالبًا فات وقت الاستعادة. الأسهل **إنشاء مشروعين جداد مجانًا**: `pr-agent-dev` و`pr-agent-prod` (الخطة المجانية بتسمح باتنين).
- الخطة المجانية **بتوقف المشروع بعد أسبوع من عدم النشاط، ومفيهاش backups**. التعامل: heartbeat من `pg_cron` كل ساعة (M3-T01) بيمنع التوقف، وتصدير احتياطي أسبوعي (M3-T06).
- env في Vercel: Preview ← dev، Production ← prod. المتغيرات: `NEXT_PUBLIC_SUPABASE_URL`، `NEXT_PUBLIC_SUPABASE_ANON_KEY`، `SUPABASE_SERVICE_ROLE_KEY`، `CHANNEL_SECRET_KEY` (32 byte)، `CRON_SECRET`، `GEMINI_API_KEY`.
**AC:** الـ preview بيتصل بـ dev، والـ production بـ prod، وكلهم Free.

### M0-T03 — (عمر) Meta
بدء Business Verification، وإنشاء Meta app، وتقديم طلب Tech Provider وEmbedded Signup، وتجهيز test phone number. **AC:** `META_APP_ID`، `META_APP_SECRET`، `META_VERIFY_TOKEN` في Vercel (Preview) على الأقل.

### M0-T04 — (عمر، اختياري) استضافة Evolution API مجانية
**الأولوية منخفضة.** الطريق المجاني الوحيد المناسب هو Oracle Cloud Always Free VM (بيطلب كارت للتحقق بس، مفيش خصم). لو مش عايز، **Evolution بيتأجّل** والإطلاق بيمشي على Cloud API الرسمي بس (مجاني من Meta، وبيتجرّب على test number). **AC:** `EVOLUTION_API_URL` و`EVOLUTION_API_KEY` في Vercel، أو قرار مكتوب بالتأجيل.

### M0-T05 — (agent) تنظيف الريبو من بقايا coach-pr
**Files:** Modify/Delete: `src/lib/db.ts` (فيها `AgentStore` ببيانات تمارين وعملاء وهميين)، أي استيراد لـ `globalStore`، ومجلدات/ملفات غير مرتبطة بالمنتج (`floorplans/`, `blueprint-spec.zip`, `test-results/`) **بعد التأكد بـ grep إنها مش مستخدمة**.
**Interfaces:** Produces: `src/lib/db.ts` يحتوي `executeWithRetry` وأخطاء الـ DB فقط.
- [ ] اختبار: `tests/unit/repo-hygiene.test.ts` يتأكد إن مفيش `globalStore` ولا `AgentStore` في `src/`.
- [ ] تنفيذ الحذف، وتأكيد `npm run build`.
**AC:** البناء ينجح، وما اتحذفش شيء مستخدم (grep قبل وبعد في وصف الـ PR).

### M0-T06 — (agent) فحص الأسرار + `.env.example`
- [ ] سكريبت `scripts/scan-secrets.mjs` يفحص working tree وتاريخ git بأنماط مفاتيح (مفاتيح Google وSupabase وJWT وأي مفتاح API معروف الشكل)، **ونتيجته تتكتب في التقرير لعمر بس، مش في الريبو**.
- [ ] `.env.example` كامل: كل `process.env.*` مستخدم في `src/` موثّق باسمه بلا قيم.
**AC:** أي مفتاح اتلقى بيتبلّغ بيه عمر ليلغيه من عنده (الإيجنت مايلمسش المفاتيح). `.env.example` فيه كل المتغيرات (اختبار: grep يقارن).

### M0-T07 — (agent) Vitest + CI
**Files:** Create: `vitest.config.ts`, `.github/workflows/ci.yml`. Modify: `package.json` (scripts: `test`, `typecheck`).
**Justification (للـ LESSONS):** مفيش test runner حاليًا في `package.json`؛ القياس: CI أحمر على أي PR بيكسر build/lint/test/typecheck.
- [ ] اختبار smoke `tests/unit/smoke.test.ts`. - [ ] workflow يشغّل `npm ci && npm run lint && npm run typecheck && npm test && npm run build`.
**AC:** PR تجريبي بيكسر اختبار يطلع CI أحمر.

### M0-T08 — (agent) توحيد الـ migrations وتطبيقها على dev
**Files:** Modify: `supabase/migrations/*`. Create: `supabase/seed.sql` (tenant تجريبي).
**الأساس:** فيه 8 migrations، ودوال `reserve_credits/commit_credits/release_credits` بتعتمد على جدول `subscriptions.credits_balance`، بينما `creditLedger.ts` بيكلّم `tenant_subscriptions.current_credits_balance`. لازم نحدد جدول واحد.
- [ ] اختبار: `tests/db/schema.test.ts` يطبّق كل الـ migrations على DB فاضية ويتأكد من وجود الجداول: `tenants, team_members, customers, conversations, messages, orders, order_items, products, payments, audit_logs, subscriptions, credit_ledger, credit_reservations, active_contacts_meter`.
- [ ] تعديل الـ migrations لحد ما تطبّق من الصفر بلا أخطاء (migration جديدة بدل تعديل القديمة لو اتطبّقت قبل كده).
**AC:** مشروع dev متطبّق عليه كل شيء، والاختبار أخضر. (محتاج M0-T02. لو أدوات Supabase مش متاحة في الجلسة، المهمة تتعلّم blocked.)

### M0-T10 — (agent) إصلاح الـ lint عشان الـ CI يبقى gate
أضافه المنسّق بتفويض عمر (2026-12-21). **Files:** `eslint.config.*`, ملفات `src/app/**` اللي فيها أخطاء، `public/widget.js` (تجاهل لو ملف مولّد).
- [ ] تقليل أخطاء `npm run lint` إلى صفر (أخطاء حقيقية تتصلح، ملفات مولّدة/خارجية تتستثنى من الـ lint بسبب مكتوب، من غير تعطيل قواعد على كود المنتج).
**AC:** `npm run lint` أخضر في نسخة جديدة من الريبو، والـ CI يعدّي، وبعدها PR #2 (CI) يتدمج.

### M0-T09 — (المنسّق) `.agents/` + الـ scheduled task اليومي
إنشاء `PLAN.md` (الخطة دي) و`STATE.md` و`LESSONS.md` و`CONTEXT.md`، وجدولة الـ run اليومي 3 فجرًا بتوقيت القاهرة. **AC:** أول run اشتغل وبعت تقرير.

---

## M1: Core Loop حقيقي

### M0-T11 — (agent) remove legacy coach-pr migrations
**Depends:** M0-T08. Delete from `supabase/migrations/`: `20261114_medical_vault_bucket.sql`, `20261114_otp_verifications.sql`, `20261116_pilot_applications.sql` (not part of the product; never applied). Add `!.env.example` to `.gitignore` if missing. **AC:** `npx vitest run` + lint green; no reference to removed files.

### M1-T01 — (agent) `channel_connections` + التشفير + تحديد الـ tenant
**Depends:** M0-T08. **Files:** Create: `supabase/migrations/<ts>_channel_connections.sql`, `src/lib/crypto.ts`, `src/lib/channels/resolveTenant.ts`; Test: `tests/unit/crypto.test.ts`, `tests/db/resolve-tenant.test.ts`.
**Interfaces — Produces:**
```ts
type ProviderKind = 'cloud_api' | 'evolution';
interface ChannelConnection { id: string; tenantId: string; provider: ProviderKind; externalId: string; credentials: Record<string,string>; status: 'pending'|'active'|'disconnected' }
encryptSecret(plain: string): string        // AES-256-GCM, مفتاح CHANNEL_SECRET_KEY، node:crypto بس
decryptSecret(cipher: string): string
resolveChannelConnection(provider: ProviderKind, externalId: string): Promise<ChannelConnection | null>
```
الجدول: `(id, tenant_id, provider, external_id, credentials_enc, status)` مع `UNIQUE(provider, external_id)`.
- [ ] اختبار: round-trip للتشفير؛ cipher مغيّر يرمي خطأ؛ `resolveChannelConnection('evolution','غير-موجود')` يرجع `null`.
**AC:** مفيش credentials بتتخزّن plaintext.

### M1-T02 — (agent) `ChannelProvider` + `CloudApiProvider` + webhook
**Depends:** M1-T01. **Files:** Create: `src/lib/channels/types.ts`, `src/lib/channels/cloudApi.ts`; Modify: `src/app/api/webhooks/whatsapp/route.ts`; Test: `tests/unit/cloudApi.test.ts`.
**Interfaces — Produces:**
```ts
interface InboundMessage { providerMessageId: string; externalUserId: string; externalUserName?: string; kind: 'text'|'image'|'audio'|'other'; text?: string; mediaRef?: string; receivedAt: Date; channelExternalId: string }
interface OutboundMessage { to: string; text: string; idempotencyKey: string }
interface SendResult { ok: boolean; providerMessageId?: string; retryable: boolean; errorCode?: 'window_closed'|'rate_limited'|'invalid_recipient'|'provider_down'|'unauthorized'; error?: string }
interface ChannelProvider { kind: ProviderKind; verifyWebhook(headers: Headers, rawBody: string): boolean; parseInbound(body: unknown): InboundMessage[]; send(conn: ChannelConnection, msg: OutboundMessage): Promise<SendResult> }
```
- [ ] اختبارات: توقيع `X-Hub-Signature-256` غلط ← `verifyWebhook` false؛ payload text ← رسالة kind `text`؛ payload صورة ← kind `image`؛ status updates بتتجاهل؛ `send` بيحوّل خطأ نافذة 24 ساعة لـ `errorCode:'window_closed', retryable:false`.
- [ ] الـ route: `GET` يرد على verify challenge بـ `META_VERIFY_TOKEN`؛ `POST` يتحقق من التوقيع (401 لو غلط) ويستدعي `processInbound` ويرد 200 بسرعة.
**AC:** الـ webhook الحالي (اللي بيسجّل بس) اتحوّل لـ pipeline حقيقي. اختبار على Meta test number لو متاح.

### M1-T03 — (agent) `EvolutionProvider` + دورة حياة الـ instance
**Depends:** M1-T02. **ملاحظة:** الكود والاختبارات بتتبني بـ provider مموّه من غير استضافة؛ التشغيل الفعلي مستني M0-T04. **Files:** Create: `src/lib/channels/evolution.ts`; Modify: `src/app/api/webhooks/whatsapp-evolution/route.ts`; Test: `tests/unit/evolution.test.ts`.
**Interfaces — Produces:** `EvolutionProvider implements ChannelProvider` + `createInstance(tenantId): Promise<{instanceName: string; qrBase64: string}>`, `getInstanceStatus(instanceName): Promise<'connecting'|'open'|'close'>`.
- [ ] الـ webhook يتحقق من secret في الهيدر أو الـ query (بيتولّد لكل instance)؛ يرفض بـ 401 بدونه.
- [ ] اختبارات: رسالة `fromMe` تتجاهل؛ payload نص يتحوّل لـ `InboundMessage`؛ `send` ينجح/يفشل ويتصنّف.
**AC:** الـ route القديم (اللي بيعمل كل حاجة inline) اتبسّط لاستدعاء `processInbound` بس.

### M1-T04 — (agent) `processInbound`
**Depends:** M1-T01,02. **Files:** Create: `src/lib/inbound/processInbound.ts`, migration (`customers UNIQUE(tenant_id, channel, external_user_id)`، `messages UNIQUE(connection_id, provider_message_id)`، `messages.kind`)؛ Test: `tests/db/processInbound.test.ts`.
**Interfaces — Produces:**
`processInbound(provider: ProviderKind, messages: InboundMessage[]): Promise<{ accepted: number; duplicates: number; dropped: number }>`
- [ ] اختبارات (على dev DB): نفس `providerMessageId` مرتين ← `duplicates:1` وصف واحد في `messages`؛ `channelExternalId` مش مربوط ← `dropped:1` وسجل في `audit_logs`؛ نفس رقم العميل عند tenantين مختلفين ← customerين منفصلين؛ kind `audio` ← تتخزّن برسالة `kind='audio'` ولا تستدعي الـ AI، وتتحط على الـ conversation علامة `needs_human`.
- [ ] التنفيذ: resolve ← upsert customer ← find/create conversation مفتوحة ← insert message ← enqueue `generateReply` (للنص بس).
**AC:** مفيش `limit(1)` على `tenants`، ومفيش `DEMO_TENANT_ID` في المسار ده.

### M1-T05 — (agent) Credits ذرّية
**Depends:** M0-T08. **Files:** Modify: `src/lib/creditLedger.ts`; Create: migration (فحص الـ trial داخل `reserve_credits`)؛ Test: `tests/db/credits.test.ts`.
**Interfaces — Produces:**
```ts
reserveCredits(tenantId: string, amount: number, action: 'ai_reply'|'vision_ocr_verify'|'proactive_trigger', reservationId: string): Promise<{ ok: boolean; balance: number; error?: 'no_subscription'|'insufficient_credits'|'trial_expired' }>
commitCredits(reservationId: string): Promise<void>
releaseCredits(reservationId: string, reason: string): Promise<void>
```
بتنادي RPCs الموجودة (`reserve_credits` وغيرها) بدل القراءة ثم التحديث. **ممنوع أي in-memory fallback أو رصيد افتراضي لما `NODE_ENV==='production'`.**
- [ ] اختبارات: 20 حجز متوازي على رصيد 10 ← بالظبط 10 ينجحوا والرصيد 0؛ نفس `reservationId` مرتين ← خصم واحد؛ trial منتهي ← `trial_expired`؛ `release` يرجّع الرصيد.
**AC:** مفيش استخدام تاني لـ `tenant_subscriptions.current_credits_balance`.

### M1-T06 — (agent) `buildSystemPrompt` من بيانات التاجر
**Depends:** M0-T08. **Files:** Create: `src/lib/ai/buildSystemPrompt.ts`, migration `tenant_settings` (إن لم يكن موجودًا)؛ Modify: `src/data/agents.ts` (يبقى قوالب شخصيات عامة بلا منتجات/أسعار)؛ Test: `tests/unit/buildSystemPrompt.test.ts`.
**Interfaces — Produces:** `buildSystemPrompt(tenantId: string): Promise<string>` من: industry وقواعد من الـ onboarding + جدول `products` (الاسم، السعر، المخزون) + سياسات الشحن/الدفع.
- [ ] اختبارات: tenant بمنتجات ← الـ prompt بيحتويها؛ tenant بلا منتجات ← بيطلب من الـ AI يحوّل للبشري لأي سؤال سعر (ما يخترعش)؛ مفيش نص "هودي 650" ثابت في الناتج.
**AC:** المنتجات والأسعار القديمة الثابتة اتشالت من الكود.

### M1-T07 — (agent) `generateReply`
**Depends:** M1-T04,05,06. **(Ops 2026-12-21: T07 now also owns the `outbox` table migration + `claim_outbox_batch` + `customers.opted_out` from T08, to break the T07/T08 cycle; T08 keeps drain/cron/opt-out logic.)** **Files:** Create: `src/lib/ai/generateReply.ts`, migration (outbox); Test: `tests/db/generateReply.test.ts` (مع LLM مموّه).
**Interfaces — Produces:** `generateReply(conversationId: string, triggerMessageId: string): Promise<{ status: 'queued'|'handoff'|'no_credits'|'skipped' }>`
الخطوات: تخطي لو `ai_enabled=false` أو الرسالة مردودة قبل كده ← `reserveCredits` (`reservationId = reply:<triggerMessageId>`) ← LLM ← في **transaction واحدة** insert رسالة outbound بحالة `queued` + صف `outbox` ← الـ commit بيحصل بعد نجاح الإرسال (M1-T08). لو الـ LLM فشل: `releaseCredits` + `needs_human` + رسالة تحويل ثابتة مرة واحدة.
- [ ] اختبارات: نفس `triggerMessageId` مرتين ← رد واحد؛ LLM بيرمي ← الرصيد رجع و`status:'handoff'`؛ رصيد صفر ← `no_credits` ومفيش outbox.
**AC:** `generateReply` مابيعملش `fetch` لأي provider.

### M1-T08 — (agent) Outbox + worker + opt-out
**Depends:** M1-T02,03,07. **Files:** Create: migration (`outbox`: `id, tenant_id, connection_id, conversation_id, message_id, payload jsonb, status ('pending'|'sending'|'sent'|'retry'|'dead'), attempts int, next_attempt_at, idempotency_key UNIQUE, last_error`, ودالة `claim_outbox_batch(p_limit int)` بـ `FOR UPDATE SKIP LOCKED`، و`customers.opted_out boolean`)، `src/lib/outbox/drain.ts`, `src/app/api/cron/outbox/route.ts`; Test: `tests/db/outbox.test.ts`.
**Interfaces — Produces:** `drainOutbox(opts: { limit: number }): Promise<{ sent: number; retried: number; dead: number }>`
- backoff: 30ث، 2د، 10د، 1س، ثم `dead` بعد 5 محاولات. `window_closed` و`invalid_recipient` ← `dead` فورًا ويظهروا "فشل" في الـ inbox.
- الـ route محمي بهيدر Authorization بقيمة متغير `CRON_SECRET`. التشغيل: (1) فورًا بعد الـ enqueue عن طريق `after()` (تأكد من الـ API في docs Next المحلية) لزمن رد قصير، (2) `pg_cron` + `pg_net` كل دقيقة كـ safety net (migration لإعدادهم).
- opt-out: رسالة وارد نصها "stop"/"إيقاف"/"الغاء الاشتراك" ← `opted_out=true`، وأي outbox لعميل opted_out يتلغى.
- [ ] اختبارات: عاملين متوازيين ما يبعتوش نفس الصف مرتين؛ فشل مؤقت ← retry بالـ backoff؛ `window_closed` ← `dead`؛ إرسال ناجح ← `commitCredits`؛ `dead` ← `releaseCredits`؛ رسالة "stop" ← opt-out وإلغاء الـ pending.
**AC:** مفيش `fetch` للـ providers خارج `drain.ts`.

### M1-T09 — (agent) فصل الـ demo chat عن الإنتاج
**Depends:** M0-T07. **Files:** Modify: `src/app/api/chat/route.ts`; Test: `tests/unit/demoChat.test.ts`.
`/api/chat` يبقى للـ demo العام فقط: بلا credits ولا tenant من الـ body، مع rate limit بسيط لكل IP، ومحتوى المتجر التجريبي ثابت ومعلَّم "demo". المحادثات الحقيقية بتعدّي من الـ pipeline بس.
- [ ] اختبارات: body فيه `tenantId` ← بيتجاهل؛ تجاوز الحد ← 429.

### M1-T10 — (agent) ربط القنوات الحقيقي (UI + API)
**Depends:** M1-T02,03، M0-T04. **Files:** Modify: `src/app/api/channels/connect/route.ts`, `src/app/channels/page.tsx`; Create: `src/app/api/channels/meta/callback/route.ts`; Test: `tests/unit/channelsConnect.test.ts`.
- Evolution (التشغيل الفعلي بعد M0-T04): ينشئ instance للـ tenant ويرجّع **QR حقيقي** ويعمل polling للحالة (`open` ← `status='active'`)، بعد **شاشة موافقة صريحة** على خطر حظر الرقم (تتسجّل في `audit_logs` مع الوقت والمستخدم).
- Cloud API: Embedded Signup callback يخزّن الـ token مشفّر ويسجّل `phone_number_id`. (يتجرّب على test number لحد موافقة Meta.)
- [ ] اختبارات: من غير موافقة المخاطرة ← 400؛ مستخدم بدون tenant ← 403؛ مفيش ردّ بأرقام/صفحات ثابتة وهمية.
**AC:** مفيش أي استجابة mock متبقية في الـ route.

### M1-T11 — (agent) Inbox realtime وحالة الإرسال
**Depends:** M1-T08. **Files:** Modify: `src/app/inbox/page.tsx` + APIs المرتبطة (تحل محل الـ mock)؛ Test: `tests/e2e/inbox.spec.ts`.
Supabase Realtime على `messages` و`outbox` (بسياسات RLS من M2-T02)، ويظهر لكل رسالة outbound: في الانتظار/اتبعتت/فشلت (مع زرار إعادة محاولة يدوي).
- [ ] اختبار E2E: رسالة وارد ← تظهر بدون refresh؛ رسالة فاشلة ← تظهر "فشلت".

### M1-T12 — (agent) الدفع عن طريق InstaPay والأوردرات
**Depends:** M1-T05,07. **Files:** Modify: `src/app/api/payments/verify/route.ts`, `src/app/api/orders/*`; migration (`payments UNIQUE(tenant_id, reference_number)`)؛ Test: `tests/db/payments.test.ts`.
- صورة إيصال من عميل (kind `image` في محادثة فيها أوردر معلّق) ← OCR ← مطابقة المبلغ والمستلم ← تأكيد الأوردر. نفس الإيصال مرتين ← الثاني يُرفض. خصم credits عن طريق `reserveCredits('vision_ocr_verify', 2)`.
- [ ] اختبارات: إيصال مكرر ← رفض؛ مبلغ مختلف ← `needs_review` (بيروح للتاجر)؛ أوردر tenant تاني ← مرفوض.

### M1-T13 — (agent) اختبار Core Loop من الطرف للطرف
**Depends:** M1-T01 → T12. **Files:** Create: `tests/e2e/core-loop.test.ts`, سكريبت `npm run test:core`.
على dev DB وprovider مموّه: webhook ← رد ← outbox ← "اتبعت" ← أوردر ← إيصال ← تأكيد، بالإضافة لتشغيل حالات الـ Review Focus الخمسة.
**AC:** الاختبار أخضر في CI. (ده بوابة نهاية M1.)

---

## M2: SaaS Foundation

- **M2-T01 (agent) تسجيل التاجر ← tenant ← trial:** signup يعمل tenant وعضوية owner وsubscription بـ trial 3 أيام وحدّ credits أولي، كله في transaction. **AC:** اختبار: تسجيل مرتين بنفس الإيميل ما يعملش tenant تاني.
- **M2-T02 (agent) RLS على كل الجداول + اختبارات العزل:** `ENABLE ROW LEVEL SECURITY` وسياسات لكل جدول، واختبار بـ tenantين: كل عملية (select/insert/update/delete) من tenant A على بيانات B ← مرفوضة. **AC:** سكريبت يتأكد إن مفيش جدول في `public` بدون RLS.
- **M2-T03 (agent) حدود الباقات + active contacts:** عدّاد الـ active contacts الشهري بـ upsert ذرّي، وتطبيق حدود الباقة، وتنبيه عند 80%. **AC:** اختبار تزامن: 50 رسالة من نفس العميل ← عميل نشط واحد.
- **M2-T04 (agent) إزالة آخر الـ mocks والـ Instagram:** كل API route ما زال بيرجع بيانات ثابتة يتحوّل لحقيقي أو يتشال، وكل شيء خاص بـ Instagram ورا `FEATURE_INSTAGRAM=false`. **AC:** سكريبت `grep` في الـ CI يفشل لو لقى نمط mock معروف.
- **M2-T05 (agent) لوحة عمر لإدارة الدفع اليدوي:** صفحة للـ owner بس: يختار tenant ويضيف credits أو يمدّ الباقة بعد تأكيد InstaPay يدوي، مع تسجيل في `audit_logs`. **AC:** مستخدم غير owner ← 403.

## M3: Production Hardening

- **M3-T01 (agent) تتبع الأخطاء والـ heartbeat:** جدول `app_errors` وlogger مشترك، وheartbeat من `pg_cron`، وتقرير يومي بعدد الأخطاء حسب النوع. (vendor خارجي بس لو الأرقام تبرر.) **AC:** خطأ متعمّد يظهر في التقرير.
- **M3-T02 (agent) Rate limiting:** على كل endpoint عام غير موقّع (auth، demo chat، callbacks). **AC:** اختبار تجاوز الحد ← 429.
- **M3-T03 (agent) Load test للـ Core Loop:** باستخدام `tests/load-swarm.ts` المعدّل. **الهدف:** 10 تجار × رسالة/ثانية، **صفر** رسائل مكرّرة أو ضايعة، وp95 من استلام الرسالة لحد الإرسال أقل من 8 ثواني. **AC:** النتائج في التقرير. ويتقاس كمان حد الـ Gemini المجاني (طلبات/دقيقة وطلبات/يوم) مقابل حجم الـ pilot المتوقع، ولو الحد مش هيكفي بيتبلّغ بيه عمر كنقطة قرار في M4-T04.
- **M3-T04 (agent) فحص أمني شامل:** تشغيل `claude-security` على الـ branch، وإصلاح كل Critical/High. **AC:** التقرير (لعمر بس) مافيهوش Critical/High مفتوح.
- **M3-T05 (agent) أداء الواجهة:** lazy-load لمكتبات three.js وreact-three-fiber، وLighthouse mobile **80+** للـ landing والـ inbox. **AC:** قبل/بعد في وصف الـ PR.

- **M3-T06 (agent) تصدير احتياطي أسبوعي:** سكريبت `scripts/export-backup.mjs` بيصدّر جداول `tenants, customers, conversations, messages, orders, payments, credit_ledger, channel_connections` JSONL، ويشفّر ملف الـ credentials، وعمر بيشغّله أسبوعيًا والتقرير بيفكّره. **AC:** الاستيراد على DB فاضية بيرجّع نفس عدد الصفوف.

## M4: Pilot Launch

- **M4-T01 (agent) تجهيز الـ onboarding للتجار:** تحويل طلب `pilot_applications` المقبول لـ tenant جاهز بضغطة من لوحة عمر، وخطوات مرشدة للتاجر لحد أول رسالة حقيقية. **AC:** E2E: طلب ← tenant ← قناة متصلة.
- **M4-T02 (agent) لوحة مؤشرات الـ pilot:** تجار نشطين، رسائل/يوم، نسبة نجاح الردود، credits مستهلكة، أوردرات، حوادث. **AC:** الأرقام بتطابق استعلامات SQL مباشرة.
- **M4-T03 (agent) دعم التجار:** صفحة مساعدة بالعربي ونموذج تواصل، ورسائل حالة واضحة داخل التطبيق (قناة منفصلة، رصيد قليل، فشل إرسال). **AC:** كل حالة خطأ معروفة ليها رسالة عربي.
- **M4-T04 (عمر + المنسّق) بوابة الإطلاق + نقطة قرار الدفع:** قبل أول تاجر بيدفع، المنسّق بيقدّم لعمر أرقام: هل Vercel Hobby كفاية (الاستخدام التجاري محتاج Pro حسب شروط Vercel)، وهل Supabase Free كفاية، وهل حد Gemini المجاني كفاية، وتكلفة كل ترقية مقابل الإيراد. القرار لعمر.
  **المعيار:** تتحقق لما: 10 تجار شغالين 14 يوم متواصل، 3 منهم دفعوا، صفر حوادث Critical. **AC:** المنسّق يكتب تقرير البوابة، وعمر يوافق.

- **M0-T04b (Omar) host for OpenWA (Omar 12-24 chose: free big-provider VM, i.e. same path as M0-T04 Oracle Always Free):** Omar creates the VM (card for verification only, no charge) and runs OpenWA with Docker; Claude Code on his machine reads the OpenWA README first. Reminder only for the agent.
- **M1-T14 (agent, waits on M0-T04b) OpenWA provider (unofficial, test number only):** `OpenWaProvider` implementing `ChannelProvider` (same pattern as EvolutionProvider), webhook verified by secret, merchant consent to ban risk required, behind flag `FEATURE_OPENWA=false`. **AC:** unit tests (fromMe ignored, text -> InboundMessage, send ok/fail classified, bad secret -> 401). Tested live only on Omar's own test number, never a merchant number.

## M5: Go-live polish (added 2026-12-23 per Omar's 12-22 go-live decisions)

- **M4-T03b (agent) support form real storage + messages wired:** on branch of #30: table `support_messages` (tenant_id nullable, name, contact, message, created_at, RLS: insert by anyone through rate-limited API only, select owner only), API stores the row, then forwards to Telegram via env `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` (skipped silently if unset; failure never loses the stored row; no secret values in repo), Arabic status messages wired into inbox/channel UI. **AC:** tests: row stored; Telegram failure still returns success and keeps row; missing env skips; rate limit 429. Migration file added, NOT applied by the agent.
- **M5-T01 (agent) landing design polish:** landing page (`src/app/page.tsx`, pricing, about, contact) mobile-first RTL polish, no new dependency. **AC:** before/after screenshots in PR, Lighthouse mobile >= 80 kept.
- **M5-T02 (agent) SEO pass:** Arabic title/description per page, OpenGraph, canonical, `robots.ts`, `sitemap.ts` correct, JSON-LD Organization/SoftwareApplication, one h1 per page. **AC:** unit test that every public page exports metadata; build green.

- **M5-T03 (agent) futuristic redesign (Omar 12-23: back to the original dark look, but with heavy craft and heavy animation, "from the future"):** start from the restored dark design; keep 3D/animated hero feel; fix the AI tells (no purple-neon-on-black default, no glass blobs, no hype copy, no fake stats); one signature animated moment, strict palette tokens shared by public pages AND the app inside; prefers-reduced-motion respected; Lighthouse mobile >= 70 with lazy-loaded heavy parts. **AC:** same tokens on landing and inbox; screenshots; tests green. Wait for Omar to pick direction A/B/C first (artifact).

---

## ترتيب التنفيذ المقترح

M0-T05..T08 (بالتوازي مع مهام عمر T01..T04) ← M1-T01 → T02/T03 → T04 + T05 + T06 → T07 → T08 → T09..T12 → T13 ← M2 ← M3 ← M4. الـ run اليومي بياخد مهمتين كحد أقصى، ومفيش مهمة بتبدأ قبل ما اعتمادياتها تتدمج.
