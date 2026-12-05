import { NextRequest, NextResponse } from "next/server";
import { callBrief } from "@/lib/callBrief";

// GET /api/voice/brief?farmerId=&kind=scheme|weather&appId= : who is calling and why.
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const brief = await callBrief(p.get("kind") ?? "scheme", p.get("farmerId") ?? "", p.get("appId") ?? undefined);
  if (!brief) return NextResponse.json({ error: "farmer not found" }, { status: 404 });
  return NextResponse.json({ brief });
}
