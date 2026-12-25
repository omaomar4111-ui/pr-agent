"use client";

import React, { useEffect, useRef, useState } from "react";
import { Page } from "@/components/Page";

interface TenantRow {
  id: string;
  name: string;
  plan: string | null;
  status: string | null;
  credits_balance: number | null;
  current_period_end: string | null;
}

const PLANS = ["", "trial", "starter", "growth", "enterprise"];
const ERRORS: Record<string, string> = {
  invalid_tenant: "اختار عميل من القائمة",
  invalid_amount: "عدد الكريديت لازم يكون رقم صحيح",
  invalid_extend_days: "عدد الأيام لازم يكون من 1 لـ 366",
  nothing_to_apply: "ضيف كريديت أو أيام تمديد أو باقة",
  server_error: "حصل خطأ في السيرفر، جرّب تاني",
};

function newKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.random()}`;
}

export default function AdminPaymentsPage() {
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [denied, setDenied] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tenantId, setTenantId] = useState("");
  const [amount, setAmount] = useState("");
  const [extendDays, setExtendDays] = useState("");
  const [plan, setPlan] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // One key per form attempt: a double click or retry re-sends the same key (server ignores repeats).
  const keyRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/payments")
      .then(async (r) => {
        if (cancelled) return;
        if (r.status === 401) return setDenied("لازم تسجل دخول الأول");
        if (r.status === 403) return setDenied("الصفحة دي لمالك المنصة بس");
        if (!r.ok) return setDenied("تعذر تحميل البيانات");
        const j = await r.json();
        setTenants(j.tenants ?? []);
      })
      .catch(() => !cancelled && setDenied("تعذر تحميل البيانات"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          amount: amount === "" ? 0 : Number(amount),
          extendDays: extendDays === "" ? null : Number(extendDays),
          plan: plan || null,
          note,
          idempotencyKey: (keyRef.current ??= newKey()),
        }),
      });
      const j = await res.json();
      if (!res.ok) {
        setMessage(ERRORS[j.error] ?? "فشل التنفيذ");
      } else {
        setMessage(
          j.applied
            ? `تم التنفيذ. الرصيد الحالي: ${j.creditsBalance}`
            : `العملية دي اتنفذت قبل كده ومفيش تغيير. الرصيد: ${j.creditsBalance}`,
        );
        setTenants((list) =>
          list.map((t) => (t.id === tenantId ? { ...t, credits_balance: j.creditsBalance, current_period_end: j.currentPeriodEnd } : t)),
        );
        keyRef.current = null;
        setAmount("");
        setExtendDays("");
        setNote("");
      }
    } catch {
      setMessage("تعذر الاتصال بالسيرفر");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page narrow title="تفعيل باقة عميل" hint="استخدمها بعد ما تتأكد بنفسك إن التحويل وصل.">

        {loading && <p className="text-muted">جاري التحميل...</p>}
        {denied && <p className="note-error">{denied}</p>}

        {!loading && !denied && (
          <form onSubmit={submit} className="sheet space-y-5 p-5 md:p-6">
            <label className="field-label">
              العميل
              <select className="field" value={tenantId} onChange={(e) => setTenantId(e.target.value)} required>
                <option value="">اختار عميل</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} — {t.plan ?? "بدون باقة"} — رصيد {t.credits_balance ?? 0}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="field-label">
                كريديت يتضاف
                <input className="field" type="number" min={0} max={1000000} value={amount} onChange={(e) => setAmount(e.target.value)} />
              </label>
              <label className="field-label">
                تمديد (أيام)
                <input className="field" type="number" min={1} max={366} value={extendDays} onChange={(e) => setExtendDays(e.target.value)} />
              </label>
              <label className="field-label">
                الباقة
                <select className="field" value={plan} onChange={(e) => setPlan(e.target.value)}>
                  {PLANS.map((p) => (
                    <option key={p} value={p}>
                      {p || "من غير تغيير"}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field-label">
              ملاحظة (اختياري)
              <input className="field" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <button
              type="submit"
              disabled={busy || !tenantId}
              className="btn btn-pen"
            >
              {busy ? "جاري التنفيذ..." : "تأكيد وتنفيذ"}
            </button>
            {message && <p className="note">{message}</p>}
          </form>
        )}
    </Page>
  );
}
