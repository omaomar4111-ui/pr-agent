import { ContactForm } from "@/components/ContactForm";
import { PublicShell } from "@/components/PublicShell";

export default function ContactClient() {
  return (
    <PublicShell>
      <div className="mx-auto grid max-w-6xl gap-8 px-5 py-12 lg:grid-cols-[5fr_7fr] lg:gap-16 lg:py-20">
        <div>
          <h1 className="text-5xl">كلمنا</h1>
          <p className="mt-3 max-w-sm text-lg text-muted">عندك سؤال، أو عايز تشترك في باقة؟ اكتبلنا وهنرد عليك.</p>
        </div>
        <ContactForm />
      </div>
    </PublicShell>
  );
}
