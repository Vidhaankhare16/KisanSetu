import { NextRequest, NextResponse } from "next/server";
import { voiceContext } from "@/lib/voiceBrief";

// Called by the voice worker when a browser conversation starts. Returns the
// instructions context (FPO records + optional member records) and greeting.
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const memberId = req.nextUrl.searchParams.get("memberId");
  return NextResponse.json(voiceContext(memberId));
}
