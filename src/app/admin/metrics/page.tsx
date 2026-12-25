"use client";

import React, { useEffect, useState } from "react";
import type { Metrics } from "@/lib/admin/metricsApi";

export default function AdminMetricsPage() {
  const [m, setM] = useState<Metrics | null>(null);
  const [denied, setDenied] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/metrics")
      .then(async (r) => {
        if (cancelled) return;
        if (r.status === 401) return setDenied("لازم تسجل دخول الأول");
        if (r.status === 403) return setDenied("الصفحة دي لمالك المنصة بس");
        if (!r.ok) return setDenied("تعذر تحميل البيانات");
        setM((await r.json()).metrics);
      })
      .catch(() => !cancelled && setDenied("تعذر تحميل البيانات"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <div dir="rtl" className="p-6">جاري التحميل...</div>;
  if (denied || !m) return <div dir="rtl" className="p-6 text-red-600">{denied ?? "تعذر تحميل البيانات"}</div>;

  const cards: [string, string][] = [
    ["تجار نشطين", String(m.activeTenants)],
    ["رسائل العملاء", String(m.messagesTotal)],
    ["نسبة نجاح الردود", `${(m.replySuccessRate * 100).toFixed(1)}% (${m.replySent} / ${m.replySent + m.replyDead})`],
    ["كريديت مستهلكة", String(m.creditsConsumed)],
    ["أوردرات", String(m.orders)],
    ["حوادث", String(m.incidentsTotal)],
  ];

  return (
    <main dir="rtl" className="mx-auto max-w-3xl space-y-6 p-6">
      <h1 className="text-2xl font-bold">مؤشرات الـ pilot (آخر {m.windowDays} أيام)</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded border p-4">
            <div className="text-sm text-gray-500">{label}</div>
            <div className="text-xl font-semibold">{value}</div>
          </div>
        ))}
      </div>
      <section>
        <h2 className="mb-2 font-semibold">رسائل/يوم</h2>
        <table className="w-full text-sm">
          <tbody>
            {m.messagesPerDay.map((d) => (
              <tr key={d.day} className="border-b"><td className="py-1">{d.day}</td><td>{d.count}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <h2 className="mb-2 font-semibold">الحوادث حسب النوع</h2>
        {m.incidentsByKind.length === 0 ? (
          <p className="text-sm text-gray-500">مفيش حوادث</p>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              {m.incidentsByKind.map((k) => (
                <tr key={k.kind} className="border-b"><td className="py-1">{k.kind}</td><td>{k.count}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
