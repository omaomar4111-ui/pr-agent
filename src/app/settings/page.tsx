"use client";

import React, { useEffect, useState } from "react";
import { DoorIcon } from "@/components/icons";
import { Page } from "@/components/Page";
import { AssistantSettings } from "@/components/settings/AssistantSettings";
import { toast } from "@/components/ui/Toast";

type TabType = "assistant" | "profile" | "team";

interface TeamMember {
  id: string;
  email: string;
  role: "owner" | "admin" | "agent" | "viewer";
  status: "active" | "pending" | "revoked";
  created_at?: string;
}

const ROLE_LABEL: Record<TeamMember["role"], string> = { owner: "صاحب الحساب", admin: "مدير", agent: "موظف مبيعات", viewer: "مشاهدة فقط" };
const STATUS_LABEL: Record<TeamMember["status"], string> = { active: "نشط", pending: "في الانتظار", revoked: "موقوف" };

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<TabType>("assistant");
  const [profile, setProfile] = useState<{ name: string; phone: string; email: string } | null>(null);
  const [members, setMembers] = useState<TeamMember[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/settings/profile")
      .then((r) => r.json())
      .then((d) => (d.success ? setProfile(d.profile) : setLoadError(true)))
      .catch(() => setLoadError(true));
    fetch("/api/settings/team")
      .then((r) => r.json())
      .then((d) => (d.success ? setMembers(d.members) : setLoadError(true)))
      .catch(() => setLoadError(true));
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/settings/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      if (res.status === 403) toast("error", "صاحب الحساب أو المدير بس يقدر يعدّل البيانات");
      else if (!res.ok) toast("error", "معرفناش نحفظ، جرب تاني");
      else toast("success", "اتحفظ");
    } catch {
      toast("error", "معرفناش نحفظ، اتأكد من النت");
    } finally {
      setSaving(false);
    }
  };

  const logout = async () => {
    try {
      const r = await fetch("/api/auth/logout", { method: "POST" });
      if (!r.ok) throw new Error("logout_failed");
      window.location.href = "/login";
    } catch {
      toast("error", "معرفناش نخرّجك، جرب تاني");
    }
  };

  return (
    <Page narrow title="الإعدادات">
      <div className="flex border-b border-line" role="tablist" aria-label="أقسام الإعدادات">
        {([["assistant", "المساعد"], ["profile", "بيانات المحل"], ["team", "الفريق"]] as const).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={`-mb-px min-h-12 border-b-[3px] px-4 font-semibold transition-colors ${activeTab === id ? "border-pen text-pen" : "border-transparent text-muted hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {loadError && <p role="alert" className="note-error">مقدرناش نحمّل البيانات، حدّث الصفحة وجرب تاني.</p>}

      {activeTab === "assistant" && <AssistantSettings />}

      {activeTab === "profile" && profile && (
        <form onSubmit={save} className="sheet space-y-5 p-5 md:p-6">
          <label className="field-label">
            اسم المحل
            <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} className="field" required />
          </label>
          <label className="field-label">
            رقم الموبايل
            <input type="tel" dir="ltr" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className="field" />
          </label>
          <label className="field-label">
            إيميل الدخول
            <input dir="ltr" value={profile.email} disabled className="field" />
          </label>
          <button type="submit" disabled={saving} className="btn btn-pen w-full sm:w-auto">{saving ? "بنحفظ..." : "حفظ"}</button>
        </form>
      )}

      {activeTab === "team" && members && (
        <section className="sheet p-5 md:p-6">
          <ul className="divide-y divide-line">
            {members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-x-4 py-3 first:pt-0">
                <span dir="ltr" className="min-w-0 break-all font-semibold">{m.email}</span>
                <span className="text-muted">{ROLE_LABEL[m.role] ?? m.role}، {STATUS_LABEL[m.status] ?? m.status}</span>
              </li>
            ))}
          </ul>
          <p className="border-t border-line pt-4 text-muted">إضافة موظفين لسه بنجهزها.</p>
        </section>
      )}

      <button onClick={logout} className="btn btn-stamp -ms-3"><DoorIcon /> تسجيل الخروج</button>
    </Page>
  );
}
