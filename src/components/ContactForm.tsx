"use client";

import { useState } from "react";

/** The one support form, used on the contact and help pages. */
export function ContactForm() {
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (status === "sending") return;
    const data = new FormData(e.currentTarget);
    setStatus("sending");
    setError("");
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: data.get("name"), contact: data.get("contact"), message: data.get("message") }),
      });
      if (res.ok) return setStatus("done");
      const j = await res.json().catch(() => ({}));
      setError(j.error || "رسالتك ما وصلتش، جرب تاني بعد شوية.");
    } catch {
      setError("رسالتك ما وصلتش، اتأكد من النت وجرب تاني.");
    }
    setStatus("idle");
  };

  if (status === "done")
    return (
      <div role="status" className="note !p-5">
        <h2 className="font-sans text-xl font-bold">رسالتك وصلت</h2>
        <p>هنرد عليك على الرقم أو الإيميل اللي كتبته.</p>
      </div>
    );

  return (
    <form onSubmit={submit} className="space-y-5">
      <label className="field-label">
        اسمك أو اسم المحل
        <input required name="name" maxLength={100} autoComplete="name" className="field" />
      </label>
      <label className="field-label">
        رقم الواتساب أو الإيميل
        <input required name="contact" maxLength={100} dir="ltr" placeholder="010XXXXXXXX" className="field" />
      </label>
      <label className="field-label">
        رسالتك
        <textarea required name="message" minLength={10} maxLength={2000} rows={5} placeholder="اكتب سؤالك، أو الباقة اللي عايز تشترك فيها" className="field" />
      </label>
      <p className="text-sm text-muted">ماتكتبش كلمات سر أو بيانات كروت هنا.</p>
      {error && <p role="alert" className="note-error">{error}</p>}
      <button type="submit" disabled={status === "sending"} className="btn btn-pen btn-lg w-full sm:w-auto">
        {status === "sending" ? "بنبعت..." : "ابعت الرسالة"}
      </button>
    </form>
  );
}
