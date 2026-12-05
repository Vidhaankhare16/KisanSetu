"use client";
import { useEffect, useRef, useState } from "react";
import { LiveCall, type CallSpec } from "@/components/LiveCall";

// The farmer's phone ringing: an incoming call from the platform with a scheme
// approval or the weather advisory. Accept → Kisan Mitra delivers it by voice.

type Brief = { farmerName: string; title: string; caller: string };

function PhoneIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={`h-7 w-7 ${className}`} aria-hidden>
      <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1L6.6 10.8z" />
    </svg>
  );
}

function useRingtone(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let ctx: AudioContext | null = null;
    try { ctx = new AudioContext(); } catch { return; }
    const c = ctx;
    void c.resume();
    const ring = () => {
      if (c.state !== "running") { void c.resume(); return; }
      const t0 = c.currentTime;
      for (const [start, dur] of [[0, 0.4], [0.6, 0.4]]) {
        const g = c.createGain();
        g.gain.setValueAtTime(0, t0 + start);
        g.gain.linearRampToValueAtTime(0.12, t0 + start + 0.02);
        g.gain.setValueAtTime(0.12, t0 + start + dur - 0.05);
        g.gain.linearRampToValueAtTime(0, t0 + start + dur);
        g.connect(c.destination);
        for (const f of [440, 480]) {
          const o = c.createOscillator();
          o.frequency.value = f;
          o.connect(g);
          o.start(t0 + start);
          o.stop(t0 + start + dur);
        }
      }
    };
    ring();
    const t = setInterval(ring, 2600);
    return () => { clearInterval(t); void c.close().catch(() => {}); };
  }, [on]);
}

export function IncomingCall({ call, onDone }: { call: CallSpec; onDone: () => void }) {
  const [brief, setBrief] = useState<Brief | null>(null);
  const [accepted, setAccepted] = useState(false);
  const missedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const q = new URLSearchParams({ kind: call.kind, farmerId: call.farmerId, ...(call.appId ? { appId: call.appId } : {}) });
    fetch(`/api/voice/brief?${q}`).then((r) => r.json()).then((d) => d.brief && setBrief(d.brief)).catch(() => {});
    missedTimer.current = setTimeout(onDone, 45000);
    return () => { if (missedTimer.current) clearTimeout(missedTimer.current); };
  }, [call, onDone]);

  useRingtone(!accepted);

  if (accepted) {
    return (
      <LiveCall
        call={call}
        onClose={onDone}
        title={brief?.caller ?? "KisanSetu"}
        subtitle={brief?.title}
      />
    );
  }

  const caller = brief?.caller ?? (call.kind === "weather" ? "KisanSetu FPO · Malihabad" : "Agriculture Department · KisanSetu");
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
      <div className="flex w-full max-w-xs flex-col items-center rounded-[2.5rem] bg-gradient-to-b from-[#0f2a1f] to-[#07130e] px-6 pb-10 pt-12 text-white shadow-2xl ring-4 ring-black/60">
        <div className="text-xs uppercase tracking-[0.2em] text-emerald-300/80">Incoming call</div>
        <div className="ring-pulse mt-8 grid h-24 w-24 place-items-center rounded-full bg-emerald-600 text-4xl">🌾</div>
        <div className="mt-6 text-center text-xl font-bold leading-snug">{caller}</div>
        <div className="mt-1 text-center text-sm text-white/70">{brief?.title ?? (call.kind === "weather" ? "Weather advisory" : "Scheme update")}</div>
        {brief && <div className="mt-1 text-xs text-white/50">to {brief.farmerName}</div>}
        <div className="mt-14 flex w-full items-center justify-around">
          <div className="flex flex-col items-center gap-2">
            <button onClick={onDone} className="grid h-16 w-16 place-items-center rounded-full bg-red-500 text-2xl hover:bg-red-600" aria-label="Decline">
              <PhoneIcon className="rotate-[135deg] text-white" />
            </button>
            <span className="text-xs text-white/60">Decline</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <button
              onClick={() => { if (missedTimer.current) clearTimeout(missedTimer.current); setAccepted(true); }}
              className="ring-shake grid h-16 w-16 place-items-center rounded-full bg-emerald-500 text-2xl hover:bg-emerald-600"
              aria-label="Accept"
            >
              <PhoneIcon className="text-white" />
            </button>
            <span className="text-xs text-white/60">Accept</span>
          </div>
        </div>
      </div>
    </div>
  );
}
