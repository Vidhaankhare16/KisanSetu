import { NextRequest, NextResponse } from "next/server";
import {
  ChainError,
  creditCard,
  creditPreview,
  findMember,
  lotLedger,
  mintCredit,
  purchaseEntry,
  verifyMember,
  type PurchaseInput,
  memberLedger,
  recentEvents,
  recordDispatch,
  recordPurchase,
  recordWarehouse,
  registerMember,
  status,
} from "@/lib/chain";
import { getMember } from "@/lib/malihabad";
import { db } from "@/lib/firestore";

// Trust layer API. Reads come from contract events on the node; writes send a
// transaction from the role account that the contract requires.
//   GET  ?view=status | member&id=MAF-0109 | lot&id=LOT-… | recent
//        | verify&q=MAF-0109 or a name | credit&id=MAF-0109
//   POST { action: "register" | "purchase" | "warehouse" | "dispatch", memberId?, cultivationId?, lotId? }
//        { action: "entry", entry: PurchaseInput }  FPO purchase entry (fpoPurchase, record hash as CID)
//        { action: "mint", memberId }              Farmer credit NFT (FarmerCreditNFT.mintCreditProfile)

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
    if (view === "verify") {
      const m = findMember(req.nextUrl.searchParams.get("q") ?? id);
      if (!m) return NextResponse.json({ error: "No FPO member matches that ID or name." }, { status: 404 });
      return NextResponse.json(await verifyMember(m.id));
    }
    if (view === "credit") {
      if (!getMember(id)) return NextResponse.json({ error: "member not found" }, { status: 404 });
      return NextResponse.json({ card: await creditCard(id), preview: creditPreview(id) });
    }
    if (view === "recent") return NextResponse.json({ events: await recentEvents() });
    return NextResponse.json({ error: "unknown view" }, { status: 400 });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    action: "register" | "purchase" | "warehouse" | "dispatch" | "entry" | "mint";
    entry?: PurchaseInput;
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
      case "entry": {
        const e = body.entry;
        if (!e?.memberId) throw new ChainError("entry is required");
        const out = await purchaseEntry({
          ...e, landAcres: +e.landAcres, qtyKg: +e.qtyKg, pricePerKg: +e.pricePerKg, distanceKm: +e.distanceKm,
        });
        // The full record stays off-chain with the FPO; the chain holds its SHA-256.
        await db.collection("purchases").doc(e.batchId).set({ ...out.record, memberId: e.memberId, recordHash: out.recordHash, tx: out.tx });
        return NextResponse.json(out);
      }
      case "mint":
        if (!body.memberId || !getMember(body.memberId)) throw new ChainError("member not found");
        return NextResponse.json(await mintCredit(body.memberId));
      default:
        throw new ChainError("unknown action");
    }
  } catch (e) {
    return fail(e);
  }
}
