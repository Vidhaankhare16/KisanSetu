import { NextRequest, NextResponse } from "next/server";
import {
  ChainError,
  lotLedger,
  memberLedger,
  recentEvents,
  recordDispatch,
  recordPurchase,
  recordWarehouse,
  registerMember,
  status,
} from "@/lib/chain";
import { getMember } from "@/lib/malihabad";

// Trust layer API. Reads come from contract events on the node; writes send a
// transaction from the role account that the contract requires.
//   GET  ?view=status | member&id=MAF-0109 | lot&id=LOT-… | recent
//   POST { action: "register" | "purchase" | "warehouse" | "dispatch", memberId?, cultivationId?, lotId? }

export const dynamic = "force-dynamic";

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  const offline = /ECONNREFUSED|could not detect network|fetch failed|failed to detect/i.test(msg);
  return NextResponse.json(
    { error: offline ? "The ledger node is not reachable." : msg },
    { status: e instanceof ChainError ? 400 : offline ? 503 : 500 },
  );
}

export async function GET(req: NextRequest) {
  const view = req.nextUrl.searchParams.get("view") ?? "status";
  const id = req.nextUrl.searchParams.get("id") ?? "";
  try {
    if (view === "status") return NextResponse.json(await status());
    if (view === "member") {
      if (!getMember(id)) return NextResponse.json({ error: "member not found" }, { status: 404 });
      return NextResponse.json(await memberLedger(id));
    }
    if (view === "lot") return NextResponse.json(await lotLedger(id));
    if (view === "recent") return NextResponse.json({ events: await recentEvents() });
    return NextResponse.json({ error: "unknown view" }, { status: 400 });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    action: "register" | "purchase" | "warehouse" | "dispatch";
    memberId?: string;
    cultivationId?: string;
    lotId?: string;
  };
  try {
    switch (body.action) {
      case "register":
        if (!body.memberId || !getMember(body.memberId)) throw new ChainError("member not found");
        return NextResponse.json({ tx: await registerMember(body.memberId) });
      case "purchase":
        if (!body.memberId || !body.cultivationId) throw new ChainError("memberId and cultivationId are required");
        return NextResponse.json({ tx: await recordPurchase(body.memberId, body.cultivationId) });
      case "warehouse":
        if (!body.lotId) throw new ChainError("lotId is required");
        return NextResponse.json({ tx: await recordWarehouse(body.lotId) });
      case "dispatch":
        if (!body.lotId) throw new ChainError("lotId is required");
        return NextResponse.json({ tx: await recordDispatch(body.lotId) });
      default:
        throw new ChainError("unknown action");
    }
  } catch (e) {
    return fail(e);
  }
}
