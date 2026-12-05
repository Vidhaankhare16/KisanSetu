"use client";
// Farmer dashboard — three clean tabs, nothing else:
//   AI Assistant (Gemini-style chat) · Crop Recommendation · Govt Schemes
// Plus the simulated SMS inbox, where FPO/Government messages arrive.
import { useEffect, useState } from "react";
import { getJSON } from "@/lib/client";
import type { Farmer, Application } from "@/lib/types";
import { ChatPanel } from "@/components/farmer/ChatPanel";
import { CropPlanner } from "@/components/CropPlanner";
import { SchemeChecker } from "@/components/SchemeChecker";
import { SmsInbox } from "@/components/SmsInbox";
import { IncomingCall } from "@/components/IncomingCall";
import type { CallSpec } from "@/components/LiveCall";
import { useI18n } from "@/lib/i18n";

const LS_KEY = "kisansetu.activeFarmer";

type Tab = "assistant" | "crops" | "schemes";
const TABS: { id: Tab; labelKey: string; icon: string }[] = [
  { id: "assistant", labelKey: "tab.assistant", icon: "💬" },
  { id: "crops", labelKey: "tab.crops", icon: "🌱" },
  { id: "schemes", labelKey: "tab.schemes", icon: "🏛️" },
];

export default function FarmerPage() {
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [tab, setTab] = useState<Tab>("assistant");
  const [apps, setApps] = useState<Application[]>([]);
  // ?sms=1 opens the inbox on the new message; ?incoming=<appId>|weather rings the phone.
  const [smsOpen, setSmsOpen] = useState(false);
  const [incoming, setIncoming] = useState<CallSpec | null>(null);
  // Chat language follows the global header language switcher.
  const { lang, t } = useI18n();

  useEffect(() => {
    getJSON<{ farmers: Farmer[] }>("/api/farmers").then(({ farmers }) => {
      setFarmers(farmers);
      // ?id=MAF-0109 (links from the FPO alerts/ledger pages) wins over the saved choice.
      const fromUrl = new URLSearchParams(window.location.search).get("id");
      const saved = localStorage.getItem(LS_KEY);
      const initial = farmers.find((f) => f.id === fromUrl) ?? farmers.find((f) => f.id === saved) ?? farmers[0];
      if (initial) {
        setActiveId(initial.id);
        if (fromUrl === initial.id) localStorage.setItem(LS_KEY, initial.id);
        const q = new URLSearchParams(window.location.search);
        const inc = q.get("incoming");
        if (q.get("sms") === "1") setSmsOpen(true);
        if (inc) {
          setTimeout(() => setIncoming(
            inc === "weather" ? { kind: "weather", farmerId: initial.id } : { kind: "scheme", farmerId: initial.id, appId: inc },
          ), 900);
        }
        if (inc || q.get("sms")) window.history.replaceState(null, "", `/farmer?id=${initial.id}`);
      }
    });
  }, []);

  // Applications, so the schemes tab shows applied/approved states set by FPO/Gov.
  useEffect(() => {
    if (!activeId) return;
    getJSON<{ applications: Application[] }>(`/api/applications?farmerId=${activeId}`)
      .then((d) => setApps(d.applications))
      .catch(() => setApps([]));
  }, [activeId, tab]);

  const farmer = farmers.find((f) => f.id === activeId) ?? null;

  function pick(id: string) {
    setActiveId(id);
    localStorage.setItem(LS_KEY, id);
  }

  if (!farmer) {
    return <div className="py-20 text-center text-muted">{t("common.loading")}</div>;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Top bar: tabs + identity + SMS inbox */}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <nav className="flex w-full items-center gap-1 overflow-x-auto rounded-xl bg-surface p-1 ring-1 ring-border sm:w-auto">
          {TABS.map((tb) => (
            <button
              key={tb.id}
              onClick={() => setTab(tb.id)}
              title={t(tb.labelKey)}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition sm:flex-none sm:justify-start sm:py-1.5 ${
                tab === tb.id ? "bg-primary text-white shadow-sm" : "text-muted hover:text-foreground"
              }`}
            >
              <span>{tb.icon}</span>
              <span className={tab === tb.id ? "" : "hidden sm:inline"}>{t(tb.labelKey)}</span>
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-2 sm:ml-auto">
          <SmsInbox key={farmer.id} farmer={farmer} autoOpen={smsOpen} />
          <select
            value={activeId}
            onChange={(e) => pick(e.target.value)}
            title={t("farmer.switcher")}
            className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 py-2 text-sm font-medium text-foreground sm:flex-none sm:py-1.5"
          >
            {farmers.map((f) => (
              <option key={f.id} value={f.id}>🌾 {f.name} · {f.village}</option>
            ))}
          </select>
        </div>
      </div>

      {incoming && <IncomingCall call={incoming} onDone={() => setIncoming(null)} />}

      {tab === "assistant" && <ChatPanel key={farmer.id} farmer={farmer} lang={lang} />}
      {tab === "crops" && <CropPlanner key={farmer.id} farmer={farmer} createdBy="farmer" showWeather />}
      {tab === "schemes" && <SchemeChecker key={farmer.id} farmer={farmer} applications={apps} />}
    </div>
  );
}
