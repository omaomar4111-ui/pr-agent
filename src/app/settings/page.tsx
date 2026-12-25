"use client";

import React, { useEffect, useState } from "react";
import { Bot, LogOut, Save, User, Users } from "lucide-react";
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
const inputClass = "w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500 transition disabled:opacity-60";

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
      else toast("success", "تم حفظ البيانات");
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
    <div className="min-h-screen bg-[#07040D] text-white p-6 md:p-10 font-sans pb-24" dir="rtl">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl md:text-3xl font-extrabold mb-6">الإعدادات</h1>

        <div className="flex flex-wrap gap-2 border-b border-white/10 pb-4 mb-6">
          {([
            { id: "assistant", label: "المساعد", icon: Bot },
            { id: "profile", label: "بيانات المتجر", icon: User },
            { id: "team", label: "فريق العمل", icon: Users },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition ${
                activeTab === id ? "bg-indigo-600 text-white" : "text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </div>

        {loadError && <p className="text-sm text-red-300 mb-4">مقدرناش نحمّل البيانات، حدّث الصفحة وجرب تاني.</p>}

        {activeTab === "assistant" && <AssistantSettings />}

        {activeTab === "profile" && profile && (
          <form onSubmit={save} className="p-6 rounded-2xl bg-white/[0.02] border border-white/10 space-y-4">
            <label className="block text-xs font-semibold text-gray-300 space-y-2">
              <span>اسم المتجر</span>
              <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} className={inputClass} required />
            </label>
            <label className="block text-xs font-semibold text-gray-300 space-y-2">
              <span>رقم الموبايل</span>
              <input type="tel" dir="ltr" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className={inputClass} />
            </label>
            <label className="block text-xs font-semibold text-gray-300 space-y-2">
              <span>إيميل الدخول</span>
              <input dir="ltr" value={profile.email} disabled className={inputClass} />
            </label>
            <div className="flex justify-end">
              <button type="submit" disabled={saving} className="bg-indigo-600 hover:bg-indigo-500 px-6 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 disabled:opacity-50">
                <Save size={16} />
                {saving ? "جاري الحفظ..." : "حفظ"}
              </button>
            </div>
          </form>
        )}

        {activeTab === "team" && members && (
          <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/10 space-y-4 overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs text-gray-400">
                  <th className="pb-3 font-semibold">الإيميل</th>
                  <th className="pb-3 font-semibold">الدور</th>
                  <th className="pb-3 font-semibold">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {members.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3 font-mono text-xs">{m.email}</td>
                    <td className="py-3 text-xs">{ROLE_LABEL[m.role] ?? m.role}</td>
                    <td className="py-3 text-xs text-gray-400">{STATUS_LABEL[m.status] ?? m.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-gray-500">إضافة أعضاء جديدة للفريق هتتفتح قريباً.</p>
          </div>
        )}

        <button onClick={logout} className="mt-8 min-h-11 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-sm text-red-300 flex items-center gap-2">
          <LogOut size={16} /> تسجيل الخروج
        </button>
      </div>
    </div>
  );
}
