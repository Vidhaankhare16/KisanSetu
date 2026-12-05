"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track, type RemoteTrack, type TextStreamReader } from "livekit-client";

// Full-screen live voice with Kisan Mitra: a glowing orb that moves with the voice,
// live captions, mute and end. Two uses:
//   - talk: the farmer (or FPO staff) speaks first; mic on.
//   - call: an incoming call from the platform; Kisan Mitra speaks first with a
//           scheme approval or weather advisory, then hangs up (agent.py notify).
// Captions come from the agent's "lk.transcription" text streams.

export type CallSpec = { kind: "scheme" | "weather"; farmerId: string; appId?: string };
type Phase = "connecting" | "live" | "ended" | "error";
type Line = { id: string; who: "agent" | "you"; text: string };

export function LiveCall({
  onClose,
  memberId,
  call,
  title = "Kisan Mitra",
  subtitle,
}: {
  onClose: () => void;
  memberId?: string;
  call?: CallSpec;
  title?: string;
  subtitle?: string;
}) {
  const [phase, setPhase] = useState<Phase>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [seconds, setSeconds] = useState(0);
  const roomRef = useRef<Room | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const orbRef = useRef<HTMLDivElement | null>(null);
  const levels = useRef({ agent: 0, you: 0 });
  const analysers = useRef<{ agent?: AnalyserNode; you?: AnalyserNode; ctx?: AudioContext }>({});
  const started = useRef(false);

  const tap = useCallback((who: "agent" | "you", mst: MediaStreamTrack) => {
    try {
      const ctx = analysers.current.ctx ?? new AudioContext();
      analysers.current.ctx = ctx;
      void ctx.resume();
      const src = ctx.createMediaStreamSource(new MediaStream([mst]));
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      src.connect(an);
      analysers.current[who] = an;
    } catch { /* orb falls back to speaking state */ }
  }, []);

  const end = useCallback(async () => {
    await roomRef.current?.disconnect();
    roomRef.current = null;
    setPhase((p) => (p === "error" ? p : "ended"));
  }, []);

  // Connect once on open.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const segs = new Map<string, Line>();
    const order: string[] = [];
    const push = (id: string, who: Line["who"], text: string, replace: boolean) => {
      const cur = segs.get(id);
      if (!cur) order.push(id);
      segs.set(id, { id, who, text: replace || !cur ? text : cur.text + text });
      setLines(order.slice(-6).map((k) => segs.get(k)!));
    };

    (async () => {
      try {
        const res = await fetch("/api/voice", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "token" }),
        });
        if (!res.ok) throw new Error((await res.json()).error ?? `token ${res.status}`);
        const { url, token, room: roomName } = await res.json();
        const room = new Room({ adaptiveStream: true });
        roomRef.current = room;

        room.registerTextStreamHandler("lk.transcription", async (reader: TextStreamReader, info) => {
          const attrs = reader.info.attributes ?? {};
          const id = attrs["lk.segment_id"] ?? reader.info.id;
          const who: Line["who"] = info.identity === room.localParticipant.identity ? "you" : "agent";
          for await (const chunk of reader) push(id, who, chunk, false);
        });
        room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
          if (track.kind === Track.Kind.Audio && audioRef.current) {
            track.attach(audioRef.current);
            void audioRef.current.play().catch(() => {});
            tap("agent", track.mediaStreamTrack);
          }
        });
        room.on(RoomEvent.Disconnected, () => {
          roomRef.current = null;
          setPhase((p) => (p === "error" ? p : "ended"));
        });

        await room.connect(url, token);
        await room.startAudio().catch(() => {});
        if (!call) {
          // Mic before dispatch so the agent never joins a room that cannot hear back.
          await room.localParticipant.setMicrophoneEnabled(true);
          const mic = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track;
          if (mic) tap("you", mic.mediaStreamTrack);
        }
        const d = await fetch("/api/voice", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "dispatch", room: roomName, memberId, call }),
        });
        if (!d.ok) throw new Error((await d.json()).error ?? `dispatch ${d.status}`);
        setPhase("live");
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(
          /permission|NotAllowed|denied/i.test(msg)
            ? "Microphone blocked. Allow mic access, then try again."
            : /secure|getUserMedia/i.test(msg)
              ? "Microphone needs https (or localhost)."
              : msg,
        );
        setPhase("error");
        await roomRef.current?.disconnect();
        roomRef.current = null;
      }
    })();
  }, [call, memberId, tap]);

  // Tear down on unmount.
  useEffect(() => () => {
    void roomRef.current?.disconnect();
    void analysers.current.ctx?.close().catch(() => {});
  }, []);

  // Call timer.
  useEffect(() => {
    if (phase !== "live") return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  // Animate the orb from the audio levels.
  useEffect(() => {
    let raf = 0;
    const buf = new Uint8Array(128);
    const level = (an?: AnalyserNode) => {
      if (!an) return 0;
      an.getByteFrequencyData(buf);
      let s = 0;
      for (let i = 2; i < 64; i++) s += buf[i];
      return Math.min(1, s / (62 * 140));
    };
    const loop = () => {
      const a = level(analysers.current.agent);
      const y = muted ? 0 : level(analysers.current.you);
      levels.current.agent += (a - levels.current.agent) * 0.25;
      levels.current.you += (y - levels.current.you) * 0.25;
      const el = orbRef.current;
      if (el) {
        const amp = Math.max(levels.current.agent, levels.current.you * 0.7);
        el.style.setProperty("--amp", amp.toFixed(3));
        el.dataset.who = levels.current.agent > levels.current.you ? "agent" : "you";
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [muted]);

  // Close a moment after the call ends.
  useEffect(() => {
    if (phase !== "ended") return;
    const t = setTimeout(onClose, call ? 3500 : 1500);
    return () => clearTimeout(t);
  }, [phase, onClose, call]);

  async function toggleMute() {
    const next = !muted;
    setMuted(next);
    await roomRef.current?.localParticipant.setMicrophoneEnabled(!next).catch(() => {});
  }

  const agentLine = [...lines].reverse().find((l) => l.who === "agent");
  const youLine = [...lines].reverse().find((l) => l.who === "you");
  const status =
    phase === "connecting" ? (call ? "Connecting the call…" : "Connecting…")
      : phase === "ended" ? "Call ended"
        : phase === "error" ? "Could not connect"
          : call ? "On call" : "Live · speak in any language";
  const mm = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div className="live-call fixed inset-0 z-[60] flex flex-col overflow-hidden bg-[#0a0f0d] text-white">
      <audio ref={audioRef} autoPlay playsInline />
      <div className="live-aurora pointer-events-none absolute inset-x-0 bottom-0 h-[55%]" />

      {/* Top bar */}
      <div className="relative z-10 flex items-center gap-3 px-5 pt-5 sm:px-8">
        <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide">
          <span className={`h-2 w-2 rounded-full ${phase === "live" ? "bg-emerald-400 animate-pulse" : "bg-white/40"}`} />
          {phase === "live" ? (call ? mm : "Live") : status}
        </span>
        <div className="leading-tight">
          <div className="text-sm font-semibold">{title}</div>
          {subtitle && <div className="text-xs text-white/60">{subtitle}</div>}
        </div>
        <button onClick={() => { void end(); onClose(); }} className="ml-auto rounded-full p-2 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Close">✕</button>
      </div>

      {/* Orb + captions */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-10 px-6">
        <div ref={orbRef} className={`live-orb ${phase === "connecting" ? "is-connecting" : ""}`} data-who="agent">
          <span className="live-orb-ring" />
          <span className="live-orb-ring r2" />
          <span className="live-orb-core" />
        </div>
        <div className="min-h-[7.5rem] w-full max-w-2xl text-center">
          {agentLine ? (
            <p key={agentLine.id} className="live-caption text-xl font-medium leading-relaxed sm:text-2xl">{agentLine.text}</p>
          ) : (
            <p className="text-lg text-white/60">{phase === "live" ? (call ? "Kisan Mitra is speaking…" : "Say namaste, in any language") : status}</p>
          )}
          {youLine && !call && <p className="mt-3 text-sm text-white/50">You: {youLine.text}</p>}
          {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
        </div>
      </div>

      {/* Controls */}
      <div className="relative z-10 flex items-center justify-center gap-6 pb-10 pt-4">
        {!call && (
          <button
            onClick={toggleMute}
            disabled={phase !== "live"}
            className={`grid h-16 w-16 place-items-center rounded-full text-2xl transition disabled:opacity-40 ${muted ? "bg-white text-black" : "bg-white/12 hover:bg-white/20"}`}
            aria-label={muted ? "Unmute" : "Mute"}
            title={muted ? "Unmute" : "Mute"}
          >
            {muted ? "🔇" : "🎙️"}
          </button>
        )}
        <button
          onClick={() => { void end(); if (phase !== "live") onClose(); }}
          className="grid h-16 w-16 place-items-center rounded-full bg-red-500 text-2xl shadow-lg shadow-red-900/40 transition hover:bg-red-600"
          aria-label="End"
          title="End"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
