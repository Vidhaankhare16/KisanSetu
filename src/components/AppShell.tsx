"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { LangSwitcher } from "@/lib/i18n";
import { STEPS, stepFor } from "@/lib/journey";
import { VoiceDock } from "@/components/VoiceDock";

// One simple path through the platform: a numbered step bar, a "Next" button,
// and Kisan Mitra (voice) available on every page.
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const current = stepFor(pathname);
  const next = current ? STEPS[current.n] : STEPS[0];

  return (
    <div className="flex min-h-screen flex-col">
      <div className="gov-stripe h-1 w-full shrink-0" />
      <header className="sticky top-0 z-30 shrink-0 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5">
          <Link href="/" className="flex shrink-0 items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-lg text-white">🌾</span>
            <div className="leading-tight">
              <div className="text-sm font-bold text-foreground">KisanSetu</div>
              <div className="hidden text-[11px] text-muted sm:block">Malihabad Awadh FPCL · Lucknow</div>
            </div>
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <LangSwitcher className="max-w-[7.5rem] truncate sm:max-w-none" />
            {next && (
              <Link
                href={next.href}
                className="whitespace-nowrap rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:brightness-95"
              >
                Next: {next.n}. {next.label} →
              </Link>
            )}
          </div>
        </div>

        {/* Step bar */}
        <nav className="bg-primary text-white">
          <ol className="mx-auto flex max-w-7xl overflow-x-auto px-2">
            {STEPS.map((s) => {
              const active = current?.n === s.n;
              const done = current ? s.n < current.n : false;
              return (
                <li key={s.href} className="shrink-0">
                  <Link
                    href={s.href}
                    className={`flex items-center gap-2 border-b-4 px-3 py-2.5 text-sm font-medium transition sm:px-4 ${
                      active ? "border-accent bg-black/15" : "border-transparent hover:border-accent/60 hover:bg-black/10"
                    }`}
                  >
                    <span
                      className={`grid h-6 w-6 place-items-center rounded-full text-xs font-bold ${
                        active ? "bg-accent text-white" : done ? "bg-white text-primary" : "bg-white/20"
                      }`}
                    >
                      {done ? "✓" : s.n}
                    </span>
                    <span>{s.icon} {s.label}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </nav>
      </header>

      {current && (
        <div className="mx-auto w-full max-w-7xl px-4 pt-4 text-xs text-muted">
          <b className="text-foreground">Step {current.n} · {current.who}:</b> {current.desc}
        </div>
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-4">{children}</main>

      <VoiceDock />
    </div>
  );
}
