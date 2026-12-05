"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";

// Browser voice assistant. Knows the FPO's records; pass memberId to also give it
// that member's records. See api/voice/route.ts.
//
// Mic capture needs a secure origin: https, or localhost. Over plain http on a LAN
// IP the browser blocks getUserMedia and the call cannot start.

type Phase = "idle" | "connecting" | "live" | "ended" | "error";

export function VoiceCall({ compact = false, memberId }: { compact?: boolean; memberId?: string }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const roomRef = useRef<Room | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const hangUp = useCallback(async () => {
    await roomRef.current?.disconnect();
    roomRef.current = null;
    setAgentSpeaking(false);
    setPhase((p) => (p === "error" ? p : "ended"));
  }, []);

  useEffect(() => () => void roomRef.current?.disconnect(), []);

  async function call() {
    setError(null);
    setPhase("connecting");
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

      room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind === Track.Kind.Audio && audioRef.current) {
          track.attach(audioRef.current);
          void audioRef.current.play().catch(() => {});
        }
      });
      room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        setAgentSpeaking(speakers.some((s) => s.identity !== room.localParticipant.identity));
      });
      room.on(RoomEvent.Disconnected, () => {
        roomRef.current = null;
        setPhase((p) => (p === "error" ? p : "ended"));
      });

      await room.connect(url, token);
      // Mic BEFORE dispatch so the agent never joins a room that cannot hear back.
      await room.localParticipant.setMicrophoneEnabled(true);
      // iOS Safari will not play remote audio until a user gesture unlocks it; this
      // runs inside the click handler, which is that gesture.
      await room.startAudio().catch(() => {});

      const d = await fetch("/api/voice", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "dispatch", room: roomName, memberId }),
      });
      if (!d.ok) throw new Error((await d.json()).error ?? `dispatch ${d.status}`);

      setPhase("live");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(
        /permission|NotAllowed|denied/i.test(msg)
          ? "Microphone blocked. Allow mic access, then try again."
          : /secure|getUserMedia|undefined/i.test(msg)
            ? "Microphone needs https (or localhost)."
            : msg,
      );
      setPhase("error");
      await roomRef.current?.disconnect();
      roomRef.current = null;
    }
  }

  const live = phase === "live";
  const busy = phase === "connecting";

  return (
    <div className={compact ? "" : "mx-auto max-w-sm"}>
      <audio ref={audioRef} autoPlay playsInline />

      <button
        onClick={live ? hangUp : call}
        disabled={busy}
        className={`w-full rounded-xl px-6 py-3 text-base font-semibold text-white shadow-md transition disabled:opacity-45 ${
          live ? "bg-danger hover:opacity-90" : "bg-primary hover:bg-primary-dark"
        }`}
      >
        {busy ? "Connecting…" : live ? "■ End conversation" : "🎙️ Talk to Kisan Mitra"}
      </button>

      {live ? (
        <p className="mt-2 flex items-center justify-center gap-2 text-xs text-primary-dark">
          <span className={`inline-block h-2 w-2 rounded-full ${agentSpeaking ? "bg-primary animate-pulse" : "bg-primary/40"}`} />
          {agentSpeaking ? "Kisan Mitra is speaking…" : "Listening — say hello, in any language"}
        </p>
      ) : phase === "idle" ? (
        <p className="mt-2 text-center text-xs text-muted">
          Say hello to start — it replies in your language.
        </p>
      ) : null}

      {phase === "ended" && <p className="mt-2 text-center text-xs text-muted">Conversation ended.</p>}
      {error && <p className="mt-2 text-center text-xs text-danger">{error}</p>}
    </div>
  );
}
