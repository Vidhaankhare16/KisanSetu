"use client";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { LiveCall } from "@/components/LiveCall";

// Floating "Talk to Kisan Mitra" on every page: opens the full-screen live voice.
// On the farmer screen it passes the selected member, so Kisan Mitra also knows
// that farmer's records.
const LS_KEY = "kisansetu.activeFarmer";

export function VoiceDock() {
  const pathname = usePathname();
  const [memberId, setMemberId] = useState<string | undefined | null>(null); // null = closed

  function open() {
    const id = pathname.startsWith("/farmer") ? localStorage.getItem(LS_KEY) ?? undefined : undefined;
    setMemberId(id && /^MAF-\d+$/.test(id) ? id : undefined);
  }

  return (
    <>
      {memberId !== null && (
        <LiveCall
          key={memberId ?? "fpo"}
          memberId={memberId}
          onClose={() => setMemberId(null)}
          title="Kisan Mitra"
          subtitle={memberId ? `Knows ${memberId}'s FPO records` : "Knows the FPO's records · Malihabad"}
        />
      )}
      <button
        onClick={open}
        className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-3 text-sm font-semibold text-white shadow-xl ring-4 ring-emerald-500/20 transition hover:scale-[1.03]"
      >
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/70" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
        </span>
        🎙️ Talk to Kisan Mitra
      </button>
    </>
  );
}
