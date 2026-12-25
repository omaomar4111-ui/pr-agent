import { NextResponse } from "next/server";
import { createHmac, randomInt } from "crypto";
import { Resend } from "resend";
import nodemailer from "nodemailer";
import { rateLimit } from "@/lib/rateLimit";
import { otpStore, OtpStoreError } from "@/lib/auth/otpStore";
import { logAudit } from "@/lib/audit";
import { supabaseAdmin, isSupabaseConfigured } from "@/lib/supabaseClient";
import { signupMerchant, type SignupClient } from "@/lib/auth/signup";
import { mintSession, setSessionCookies, type SessionAdminClient, type SessionTokens } from "@/lib/auth/session";

/** Keyed hash (server pepper) for stored identifiers and codes. */
function keyedHash(value: string): string {
  const pepper = process.env.OTP_PEPPER_SECRET || (process.env.NODE_ENV === "production" ? "" : "dev-only-otp-pepper");
  if (!pepper) throw new Error("OTP_PEPPER_SECRET is required in production");
  return createHmac("sha256", pepper).update(value).digest("hex");
}

const hashIdentifier = (identifier: string) => keyedHash(`id:${identifier}`);
const hashOtp = (identifier: string, code: unknown) => keyedHash(`code:${identifier}:${String(code).trim()}`);

function storeUnavailable(error: OtpStoreError) {
  console.error("[otp]", error.message);
  return NextResponse.json(
    { error: "خدمة تسجيل الدخول مش متاحة دلوقتي، جرب تاني بعد شوية.", code: "otp_store_unavailable" },
    { status: 503 }
  );
}

/**
 * Unifonic SMS Adapter Interface
 */
async function sendSmsViaUnifonic(phone: string, code: string): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const appSid = process.env.UNIFONIC_APPSID;
  const senderId = process.env.UNIFONIC_SENDER_ID || "PR Agent";

  if (!appSid) {
    return { success: false, error: "sms_provider_not_configured" };
  }

  try {
    const res = await fetch("https://el.cloud.unifonic.com/rest/SMS/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        AppSid: appSid,
        SenderID: senderId,
        Recipient: phone,
        Body: `رمز التحقق لمنصة PR Agent هو: ${code}. صالح لمدة 10 دقائق. لا تشاركه مع أحد.`,
      }),
    });

    const data = await res.json();
    if (res.ok && data?.success !== false) {
      return { success: true, messageId: data?.data?.MessageID || data?.messageId };
    }
    return { success: false, error: data?.message || "Unifonic error" };
  } catch (err: unknown) {
    return { success: false, error: (err as Error)?.message };
  }
}

/**
 * POST /api/auth/otp
 * Generates and sends OTP with strict Rate Limiting:
 * - Max 5 sends / hour per phone/email
 * - Max 10 sends / hour per IP
 */
export async function POST(req: Request) {
  try {
    // Auth endpoint: fail CLOSED if the shared limiter store is unavailable.
    const limited = await rateLimit(req, { route: "auth.otp.send", max: 10, windowSeconds: 3600, failMode: "closed" });
    if (limited) return limited;
    const { email, phone } = await req.json();
    const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";

    const isPhone = !!phone && phone.trim().length >= 8;
    const identifier = isPhone
      ? phone.replace(/\s+/g, "").trim()
      : (email || "").toLowerCase().trim();

    if (!identifier || (!isPhone && !identifier.includes("@"))) {
      return NextResponse.json({ error: "رقم الهاتف أو البريد الإلكتروني غير صالح" }, { status: 400 });
    }

    // Per-network limits are handled by rateLimit above; the per-account limit lives with the code.
    const code = randomInt(100000, 1000000).toString();
    const issued = await otpStore().issue(hashIdentifier(identifier), hashOtp(identifier, code));
    if (issued === "throttled") {
      await logAudit({
        actorRole: "system",
        action: "auth.otp_rate_limited",
        resourceType: "system",
        ip: clientIp,
        metadata: { reason: "identifier_limit_exceeded", identifier_masked: `***${identifier.slice(-4)}` },
      });
      return NextResponse.json(
        { error: "تم تجاوز الحد المسموح للإرسال (5 محاولات في الساعة). يرجى الانتظار." },
        { status: 429 }
      );
    }

    let deliverySuccess = false;
    let providerNotice = "";

    if (isPhone) {
      // Send via Unifonic SMS
      const smsRes = await sendSmsViaUnifonic(identifier, code);
      deliverySuccess = smsRes.success;
      if (!smsRes.success) providerNotice = smsRes.error || "SMS provider notice";
    } else {
      // Send via Email (Resend or Gmail)
      const resendKey = process.env.RESEND_API_KEY;
      if (resendKey) {
        try {
          const resend = new Resend(resendKey);
          const data = await resend.emails.send({
            from: "PR Agent <onboarding@resend.dev>",
            to: identifier,
            subject: `${code} هو كود تسجيل الدخول لمنصة PR Agent`,
            html: `
              <div dir="rtl" style="font-family: Arial, sans-serif; background-color: #07040D; color: #FFFFFF; padding: 32px; border-radius: 16px; max-width: 480px; margin: auto; border: 1px solid #2B184F;">
                <div style="text-align: center; margin-bottom: 24px;">
                  <h1 style="color: #8052FF; margin: 0; font-size: 26px; letter-spacing: 2px;">PR <span style="color: #FFFFFF;">AGENT</span></h1>
                  <p style="color: #94A3B8; font-size: 13px; margin-top: 6px;">كود تسجيل الدخول السريع</p>
                </div>
                <div style="background-color: #120A21; border: 1px dashed #7C3AED; border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 24px;">
                  <span style="font-size: 38px; font-weight: 900; letter-spacing: 8px; color: #FFFFFF; font-family: monospace;">${code}</span>
                </div>
                <p style="color: #CBD5E1; font-size: 13px; line-height: 1.6; margin: 0 0 12px 0;">
                  صلاحية هذا الكود 10 دقائق فقط. لا تشاركه مع أي شخص.
                </p>
              </div>
            `,
          });
          if (data?.data?.id) deliverySuccess = true;
        } catch (e: unknown) {
          providerNotice = (e as Error)?.message;
        }
      }

      if (!deliverySuccess) {
        // Google shows app passwords in groups; copying them can bring (non-breaking) spaces along.
        const smtpUser = (process.env.SMTP_USER || process.env.GMAIL_USER)?.trim();
        const smtpPass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
        if (smtpUser && smtpPass) {
          try {
            const transporter = nodemailer.createTransport({
              service: "gmail",
              auth: { user: smtpUser, pass: smtpPass },
            });
            await transporter.sendMail({
              from: `"PR Agent Security" <${smtpUser}>`,
              to: identifier,
              subject: `${code} هو كود تسجيل الدخول لمنصة PR Agent`,
              text: `كود الدخول الخاص بك في PR Agent هو: ${code}`,
            });
            deliverySuccess = true;
          } catch (e: unknown) {
            // Provider code only: the message can contain the account address.
            providerNotice = (e as { code?: string })?.code || "smtp_error";
          }
        }
      }
    }

    // Audit Log: fire-and-forget, sanitized (strictly NO plain code or full phone)
    await logAudit({
      actorRole: "system",
      action: "auth.otp_sent",
      resourceType: "system",
      ip: clientIp,
      metadata: {
        identifier_masked: `***${identifier.slice(-4)}`,
        deliveryType: isPhone ? "sms_unifonic" : "email",
        success: deliverySuccess,
      },
    });

    if (!deliverySuccess && process.env.NODE_ENV === "production") {
      console.error("[otp] delivery failed:", isPhone ? "sms" : "email", isPhone ? "" : providerNotice || "email_provider_not_configured");
      return NextResponse.json(
        { error: "معرفناش نبعت الكود دلوقتي، جرب تاني بعد شوية.", code: "otp_delivery_failed" },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      deliverySuccess,
      providerNotice: deliverySuccess ? undefined : providerNotice,
      message: deliverySuccess
        ? "تم إرسال كود التأكيد بنجاح"
        : "تم توليد الكود بنجاح",
      fallbackCode: deliverySuccess || process.env.NODE_ENV === "production" ? undefined : code,
    });
  } catch (error) {
    if (error instanceof OtpStoreError) return storeUnavailable(error);
    console.error("OTP send fatal error:", error);
    return NextResponse.json({ error: "فشل إرسال كود التأكيد" }, { status: 500 });
  }
}

/**
 * PUT /api/auth/otp
 * Verifies OTP with lockout & cooldown policies:
 * - 3 wrong attempts -> 15 minutes cooldown
 * - 5 wrong attempts -> 30 minutes lockout
 */
export async function PUT(req: Request) {
  try {
    const limited = await rateLimit(req, { route: "auth.otp.verify", max: 20, windowSeconds: 900, failMode: "closed" });
    if (limited) return limited;
    const { email, phone, code } = await req.json();
    const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";

    const isPhone = !!phone && phone.trim().length >= 8;
    const identifier = isPhone
      ? phone.replace(/\s+/g, "").trim()
      : (email || "").toLowerCase().trim();

    if (!identifier || !code) {
      return NextResponse.json({ error: "البيانات غير مكتملة" }, { status: 400 });
    }

    const check = await otpStore().consume(hashIdentifier(identifier), hashOtp(identifier, code));
    const minutes = Math.ceil(check.retryAfterSeconds / 60);
    const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
    const audit = (action: "auth.otp_locked" | "auth.otp_cooldown") =>
      logAudit({
        actorRole: "system",
        action,
        resourceType: "system",
        ip: clientIp,
        metadata: { identifier_masked: `***${identifier.slice(-4)}`, attempts: check.attempts },
      });

    switch (check.status) {
      case "not_found":
        return fail("لم يتم العثور على طلب كود لهذا الحساب أو انتهت صلاحيته", 400);
      case "locked":
        return fail(`الحساب مقفل مؤقتاً لكثرة المحاولات الخاطئة. يرجى المحاولة بعد ${minutes} دقيقة.`, 423);
      case "cooldown":
        return fail(`يرجى الانتظار ${minutes} دقيقة قبل المحاولة مرة أخرى.`, 429);
      case "expired":
        return fail("انتهت صلاحية الرمز، اطلب رمزاً جديداً.", 400);
      case "lock_started":
        await audit("auth.otp_locked");
        return fail("تم قفل الحساب لمدة 30 دقيقة بعد 5 محاولات خاطئة.", 423);
      case "cooldown_started":
        await audit("auth.otp_cooldown");
        return fail("تم تعليق المحاولات لمدة 15 دقيقة بعد 3 محاولات خاطئة.", 429);
      case "mismatch":
        return fail(`الكود غير صحيح. المتبقي لك ${5 - check.attempts} محاولات.`, 400);
    }

    await logAudit({
      actorRole: "system",
      action: "auth.otp_verified",
      resourceType: "system",
      ip: clientIp,
      metadata: { identifier_masked: `***${identifier.slice(-4)}` },
    });

    let session: SessionTokens | null = null;
    // Verified email: ensure tenant + owner + trial exist (idempotent). Tenant comes from the DB only.
    if (!isPhone && isSupabaseConfigured()) {
      try {
        await signupMerchant(supabaseAdmin as unknown as SignupClient, identifier);
      } catch (e) {
        console.error("Signup provisioning failed:", (e as Error)?.message);
        return NextResponse.json({ error: "تعذر إنشاء الحساب، حاول مرة أخرى" }, { status: 500 });
      }
      try {
        session = await mintSession(supabaseAdmin as unknown as SessionAdminClient, identifier);
      } catch (e) {
        console.error("Session creation failed:", (e as Error)?.message);
        return NextResponse.json({ error: "تعذر إنشاء الجلسة، حاول مرة أخرى" }, { status: 500 });
      }
    }

    const res = NextResponse.json({ success: true, message: "تم التحقق بنجاح" });
    if (session) setSessionCookies(res, session);
    return res;
  } catch (error) {
    if (error instanceof OtpStoreError) return storeUnavailable(error);
    console.error("OTP verify fatal error:", error);
    return NextResponse.json({ error: "حدث خطأ أثناء فحص الكود" }, { status: 500 });
  }
}
