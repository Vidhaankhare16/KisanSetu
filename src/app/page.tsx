"use client";
import Link from "next/link";
import { LangSwitcher } from "@/lib/i18n";
import { STEPS } from "@/lib/journey";
import { VoiceDock } from "@/components/VoiceDock";

// Home: what KisanSetu is, and the seven steps of the walkthrough.
export default function Home() {
  return (
    <div className="flex min-h-screen flex-col">
      <div className="gov-stripe h-1.5 w-full" />
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:py-14">
        <div className="flex items-center gap-2">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary text-xl text-white">🌾</span>
          <div className="leading-tight">
            <div className="font-bold">KisanSetu</div>
            <div className="text-xs text-muted">Malihabad Awadh FPCL · Lucknow, Uttar Pradesh</div>
          </div>
          <div className="ml-auto"><LangSwitcher /></div>
        </div>

        <h1 className="mt-10 max-w-3xl text-3xl font-bold leading-tight sm:text-5xl">
          One platform from <span className="text-primary">sowing to payment</span> for small farmers and their FPO.
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-muted">
          Plan the season, get advice in your own language, reach every scheme you qualify for, and see each step of
          the value chain recorded on a blockchain. Built on our 168-member FPO dataset covering Malihabad.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href={STEPS[0].href} className="rounded-xl bg-primary px-6 py-3 text-base font-semibold text-white shadow-md hover:bg-primary-dark">
            Start the walkthrough →
          </Link>
        </div>

        <ol className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s) => (
            <li key={s.href}>
              <Link href={s.href} className="card group flex h-full flex-col gap-2 p-5 transition hover:-translate-y-0.5 hover:shadow-lg">
                <div className="flex items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-sm font-bold text-white">{s.n}</span>
                  <span className="text-2xl">{s.icon}</span>
                  <span className="ml-auto text-[11px] font-medium uppercase tracking-wide text-muted">{s.who}</span>
                </div>
                <div className="text-lg font-bold">{s.label}</div>
                <p className="text-sm text-muted">{s.desc}</p>
              </Link>
            </li>
          ))}
          <li className="card flex flex-col justify-center gap-2 bg-primary-soft/60 p-5">
            <div className="text-lg font-bold">🎙️ Kisan Mitra, anywhere</div>
            <p className="text-sm text-muted">Tap the green button at the bottom right of any page and just speak.</p>
          </li>
        </ol>

        <footer className="mt-14 border-t border-border pt-6 text-xs text-muted">
          KisanSetu · Capstone CPG 2026-197 · Thapar Institute of Engineering and Technology
        </footer>
      </div>
      <VoiceDock />
    </div>
  );
}
