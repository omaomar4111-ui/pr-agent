/** Frame of every merchant page: one title, one line under it, actions on the side. */
export function Page({ title, hint, actions, narrow, children }: { title: string; hint?: string; actions?: React.ReactNode; narrow?: boolean; children: React.ReactNode }) {
  return (
    <main className={`mx-auto px-4 py-6 md:py-10 ${narrow ? "max-w-3xl" : "max-w-6xl"}`}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl">{title}</h1>
          {hint && <p className="mt-1 max-w-xl text-muted">{hint}</p>}
        </div>
        {actions}
      </div>
      <div className="space-y-6">{children}</div>
    </main>
  );
}
