import { NextRequest, NextResponse } from "next/server";
import { AccessToken, AgentDispatchClient } from "livekit-server-sdk";
import { callBrief } from "@/lib/callBrief";

// Browser voice assistant (Kisan Mitra in the browser). It knows the FPO's
// records; when the app has a member selected, the browser passes memberId and
// the worker also loads that member's records (GET /api/voice/context).
//
// Two steps, and the ORDER MATTERS:
//   1. "token"    — mint a join token; the browser connects FIRST.
//   2. "dispatch" — only once the browser is in the room do we dispatch the agent,
//                   so nothing is said into an empty room.
//
// mode "web" (see agent.py) selects the 3.1 Live model for the best conversational
// turn-taking, browser-grade noise cancellation, and a much more patient
// end-of-turn window than telephony uses.

const AGENT_NAME = process.env.AGENT_NAME ?? "kisan-voice";

function creds() {
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  if (!url || !key || !secret) return null;
  return { url, key, secret };
}

export async function POST(req: NextRequest) {
  const c = creds();
  if (!c) {
    return NextResponse.json(
      { error: "voice not configured (LIVEKIT_URL / _API_KEY / _API_SECRET unset)" },
      { status: 503 },
    );
  }

  const { action, room, memberId, call } = (await req.json()) as {
    action?: string; room?: string; memberId?: string;
    // An incoming call from the platform: Kisan Mitra speaks first (agent.py mode "notify").
    call?: { kind: "scheme" | "weather"; farmerId: string; appId?: string };
  };

  if (action === "dispatch") {
    if (!room) return NextResponse.json({ error: "room required" }, { status: 400 });
    const client = new AgentDispatchClient(c.url, c.key, c.secret);
    let metadata: Record<string, unknown> = { mode: "web", memberId: memberId ?? "" };
    if (call) {
      const brief = await callBrief(call.kind, call.farmerId, call.appId);
      if (!brief) return NextResponse.json({ error: "farmer not found" }, { status: 404 });
      metadata = { mode: "notify", web: true, ...brief };
    }
    const dispatch = await client.createDispatch(room, AGENT_NAME, { metadata: JSON.stringify(metadata) });
    return NextResponse.json({ ok: true, dispatchId: dispatch.id });
  }

  const suffix = Math.random().toString(36).slice(2, 10);
  const roomName = `web-${suffix}`;
  const at = new AccessToken(c.key, c.secret, {
    identity: `web-${suffix}`,
    name: "Web visitor",
    ttl: "15m",
  });
  at.addGrant({ room: roomName, roomJoin: true, canPublish: true, canSubscribe: true });

  return NextResponse.json({ url: c.url, token: await at.toJwt(), room: roomName });
}
