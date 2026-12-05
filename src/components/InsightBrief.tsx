"use client";
// "Explain it to me": a live Gemini brief over the FPO's computed analytics.
import { useState } from "react";
import { postJSON } from "@/lib/client";
import { Button, Card, Spinner } from "@/components/ui";

interface Brief { headline: string; actions: { title: string; why: string; owner: string }[]; generatedAt: number }

export function InsightBrief() {
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [brief, setBrief] = useState<Brief | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function run(l: "en" | "hi") {
    setLang(l);
    setLoading(true);
    setError("");
    try {
      setBrief(await postJSON<Brief>("/api/insights/brief", { lang: l }));
    } catch {
      setError("The AI brief is unavailable right now. Every figure on this page is computed directly from the registers.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-border bg-cream px-4 py-3">
        <span className="text-xl">✨</span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">This week&apos;s priorities, in plain language</div>
          <div className="text-xs text-muted">Gemini reads the figures below and turns them into actions. It never invents numbers.</div>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant={lang === "en" && brief ? "primary" : "ghost"} onClick={() => run("en")} disabled={loading}>English</Button>
          <Button size="sm" variant={lang === "hi" && brief ? "primary" : "ghost"} onClick={() => run("hi")} disabled={loading}>हिन्दी</Button>
        </div>
      </div>
      <div className="p-4">
        {loading && <Spinner label="Reading 19 registers…" />}
        {!loading && error && <p className="text-sm text-danger">{error}</p>}
        {!loading && !error && !brief && (
          <p className="text-sm text-muted">Choose a language to generate the brief for the FPO CEO.</p>
        )}
        {!loading && brief && (
          <div className="flex flex-col gap-3">
            <p className="font-serif text-lg leading-snug">{brief.headline}</p>
            <ol className="grid gap-2 sm:grid-cols-2">
              {brief.actions.map((a, n) => (
                <li key={n} className="flex gap-3 rounded-xl bg-background p-3">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-white">{n + 1}</span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">{a.title}</div>
                    <div className="text-xs text-muted">{a.why}</div>
                    <div className="mt-1 text-[11px] font-medium uppercase tracking-wide text-primary-dark">{a.owner}</div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </Card>
  );
}
