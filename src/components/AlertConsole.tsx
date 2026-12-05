"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, SectionTitle, Spinner } from "@/components/ui";

interface Day { date: string; tmax: number; tmin: number; rainMm: number; rainProb: number; windKmh: number; code: number }
interface VF { village: string; block: string; members: number; topCrops: string; days: Day[] }
interface Hit { hazard: string; label: string; severity: "warning" | "watch"; date: string; value: string; villages: string[] }

const ICON = (c: number) =>
  c === 0 ? "☀️" : c <= 2 ? "🌤️" : c === 3 ? "☁️" : c === 45 || c === 48 ? "🌫️" : c >= 95 ? "⛈️" : c >= 51 ? "🌧️" : "🌥️";
const dayLabel = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric" });

const THRESHOLDS = [
  ["Heavy rain", "≥ 35 mm in a day"],
  ["Ground frost", "minimum ≤ 4 °C"],
  ["Heat stress", "maximum ≥ 40 °C"],
  ["Strong wind", "≥ 40 km/h"],
  ["Rain likely", "≥ 60% chance and ≥ 5 mm"],
  ["Cold nights", "minimum ≤ 8 °C"],
  ["Dense fog", "fog in the forecast"],
];

async function post<T>(body: unknown): Promise<T> {
  const res = await fetch("/api/alerts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `request failed (${res.status})`);
  return data as T;
}

export function AlertConsole() {
  const [data, setData] = useState<{ forecasts: VF[]; alerts: Hit[]; fetchedAt: number } | null>(null);
  const [err, setErr] = useState("");
  const [picked, setPicked] = useState<Hit | null>(null);
  const [villages, setVillages] = useState<string[]>([]);
  const [draft, setDraft] = useState<{ hi: string; en: string } | null>(null);
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState<"draft" | "send" | null>(null);
  const [sent, setSent] = useState<{ sent: number; perVillage: { village: string; sent: number }[]; sample: { id: string; name: string }[] } | null>(null);

  useEffect(() => {
    fetch("/api/alerts")
      .then(async (r) => (r.ok ? r.json() : Promise.reject(new Error((await r.json()).error))))
      .then(setData)
      .catch((e) => setErr(e.message));
  }, []);

  const area = data?.forecasts[0];
  const weekly: Hit = useMemo(() => ({ hazard: "advisory", label: "Weekly weather advisory", severity: "watch", date: area?.days[0]?.date ?? "", value: "", villages: data?.forecasts.map((f) => f.village) ?? [] }), [data, area]);

  function choose(h: Hit) {
    setPicked(h);
    setVillages(h.villages);
    setDraft(null);
    setSent(null);
    setErr("");
  }

  async function makeDraft() {
    if (!picked) return;
    setBusy("draft");
    setErr("");
    try {
      const r = await post<{ draft: { hi: string; en: string }; recipients: number }>({ action: "draft", ...picked, villages });
      setDraft(r.draft);
      setCount(r.recipients);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function send() {
    if (!draft) return;
    setBusy("send");
    setErr("");
    try {
      setSent(await post({ action: "send", villages, hi: draft.hi, en: draft.en }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (!data) {
    return <Card className="p-6">{err ? <span className="text-sm text-danger">{err}</span> : <Spinner label="Fetching the 7-day forecast for 20 villages…" />}</Card>;
  }

  const recipientsNow = data.forecasts.filter((f) => villages.includes(f.village)).reduce((a, f) => a + f.members, 0);

  return (
    <div className="flex flex-col gap-4">
      {/* Area forecast */}
      <Card className="p-4">
        <SectionTitle sub={`Open-Meteo forecast for each member village · updated ${new Date(data.fetchedAt).toLocaleTimeString("en-IN", { timeStyle: "short" })}`}>
          Next 7 days · {area?.village} and 19 other villages
        </SectionTitle>
        <div className="grid grid-cols-7 gap-2">
          {area?.days.map((d) => (
            <div key={d.date} className="rounded-xl bg-background p-2 text-center">
              <div className="text-xs text-muted">{dayLabel(d.date)}</div>
              <div className="text-2xl">{ICON(d.code)}</div>
              <div className="text-sm font-semibold">{Math.round(d.tmax)}° <span className="font-normal text-muted">{Math.round(d.tmin)}°</span></div>
              <div className="text-xs text-muted">{d.rainMm} mm · {d.windKmh} km/h</div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-5">
        {/* Rule results */}
        <Card className="p-4 lg:col-span-2">
          <SectionTitle sub="Every village's forecast is checked against these rules.">Warnings</SectionTitle>
          {data.alerts.length === 0 ? (
            <div className="rounded-xl bg-primary-soft px-3 py-2 text-sm text-primary-dark">
              ✓ No weather warning for any village in the next 7 days.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {data.alerts.map((a) => (
                <button
                  key={a.hazard}
                  onClick={() => choose(a)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition ${picked?.hazard === a.hazard ? "border-primary bg-primary-soft" : "border-border hover:bg-border/30"}`}
                >
                  <Badge tone={a.severity === "warning" ? "red" : "saffron"}>{a.severity}</Badge>
                  <span className="flex-1"><b>{a.label}</b> from {dayLabel(a.date)} · {a.value}</span>
                  <span className="text-xs text-muted">{a.villages.length} villages</span>
                </button>
              ))}
            </div>
          )}
          <button
            onClick={() => choose(weekly)}
            className={`mt-2 flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition ${picked?.hazard === "advisory" ? "border-primary bg-primary-soft" : "border-border hover:bg-border/30"}`}
          >
            <Badge tone="blue">advisory</Badge>
            <span className="flex-1"><b>Weekly weather advisory</b> for all villages</span>
          </button>
          <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-muted">
            {THRESHOLDS.map(([k, v]) => (
              <div key={k}><span className="font-medium text-foreground">{k}</span>: {v}</div>
            ))}
          </div>
        </Card>

        {/* Compose and send */}
        <Card className="p-4 lg:col-span-3">
          <SectionTitle sub="Gemini drafts the message in Hindi and English from the forecast and the crops in those villages.">
            Broadcast to members
          </SectionTitle>
          {!picked ? (
            <div className="text-sm text-muted">Pick a warning or the weekly advisory on the left.</div>
          ) : (
            <div className="flex flex-col gap-3 text-sm">
              <div className="flex flex-wrap gap-1.5">
                {data.forecasts.map((f) => {
                  const on = villages.includes(f.village);
                  return (
                    <button
                      key={f.village}
                      onClick={() => { setVillages(on ? villages.filter((v) => v !== f.village) : [...villages, f.village]); setSent(null); }}
                      className={`rounded-full px-2.5 py-0.5 text-xs ring-1 transition ${on ? "bg-primary text-white ring-primary" : "text-muted ring-border hover:text-foreground"}`}
                    >
                      {f.village} · {f.members}
                    </button>
                  );
                })}
              </div>
              <div className="text-xs text-muted">{villages.length} villages · <b className="text-foreground">{recipientsNow}</b> active members will receive it</div>
              <Button onClick={makeDraft} disabled={!!busy || villages.length === 0} variant={draft ? "ghost" : "primary"}>
                {busy === "draft" ? <Spinner label="Gemini is writing…" /> : draft ? "↻ Redraft" : "✨ Draft the SMS"}
              </Button>
              {draft && (
                <>
                  <label className="text-xs font-medium text-muted">Hindi</label>
                  <textarea value={draft.hi} onChange={(e) => setDraft({ ...draft, hi: e.target.value })} rows={4} className="rounded-xl border border-border bg-surface p-2 text-sm" />
                  <label className="text-xs font-medium text-muted">English</label>
                  <textarea value={draft.en} onChange={(e) => setDraft({ ...draft, en: e.target.value })} rows={3} className="rounded-xl border border-border bg-surface p-2 text-sm" />
                  <Button onClick={send} disabled={!!busy || !!sent} variant="accent">
                    {busy === "send" ? "Sending…" : sent ? `✓ Sent to ${sent.sent} members` : `📨 Send to ${recipientsNow || count} members`}
                  </Button>
                </>
              )}
              {sent && (
                <div className="rounded-xl bg-primary-soft px-3 py-2 text-primary-dark">
                  ✓ Delivered to {sent.sent} member inboxes across {sent.perVillage.filter((v) => v.sent).length} villages.{" "}
                  {sent.sample[0] && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Link href={`/farmer?id=${sent.sample[0].id}&sms=1`} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white hover:bg-primary-dark">
                        💬 Open {sent.sample[0].name}&apos;s SMS
                      </Link>
                      <Link href={`/farmer?id=${sent.sample[0].id}&incoming=weather`} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90">
                        📞 Call {sent.sample[0].name} with this advisory
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {err && <div className="mt-3 text-sm text-danger">{err}</div>}
        </Card>
      </div>
    </div>
  );
}
