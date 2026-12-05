"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { VoiceCall } from "@/components/VoiceCall";

// Floating "Talk to Kisan Mitra" on every page. On the farmer screen it passes
// the selected member, so the voice assistant also knows that farmer's records.
const LS_KEY = "kisansetu.activeFarmer";

export function VoiceDock() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [memberId, setMemberId] = useState<string | undefined>();

  useEffect(() => {
    if (!open) return;
    const id = pathname.startsWith("/farmer") ? localStorage.getItem(LS_KEY) ?? undefined : undefined;
    setMemberId(id && /^MAF-\d+$/.test(id) ? id : undefined);
  }, [open, pathname]);

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2">
      {open && (
        <div className="w-72 rounded-2xl bg-surface p-4 shadow-2xl ring-1 ring-border">
          <div className="mb-1 flex items-center justify-between">
            <div className="text-sm font-bold">🎙️ Kisan Mitra</div>
            <button onClick={() => setOpen(false)} className="text-muted hover:text-foreground" aria-label="Close">✕</button>
          </div>
          <p className="mb-3 text-xs text-muted">
            Ask anything about farming or about the FPO, in Hindi, Awadhi, English or any language.
            {memberId ? ` Speaking as member ${memberId}.` : ""}
          </p>
          <VoiceCall compact key={memberId ?? "fpo"} memberId={memberId} />
        </div>
      )}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white shadow-xl hover:bg-primary-dark"
        >
          🎙️ Talk to Kisan Mitra
        </button>
      )}
    </div>
  );
}
