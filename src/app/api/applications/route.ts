import { NextRequest, NextResponse } from "next/server";
import { sendRealSms } from "@/lib/textbee";
import { getFarmer, getFarmers, newId } from "@/lib/data";
import { db, COL } from "@/lib/firestore";
import { getScheme } from "@/lib/schemes";
import { dispatchCall } from "@/lib/notify";
import { anchorApproval } from "@/lib/chain";
import { LANG_LABELS, type Application, type Farmer } from "@/lib/types";

// Scheme applications — the thread that ties the three dashboards together:
//   FPO applies on a farmer's behalf  →  Government sees & approves  →
//   farmer is notified by simulated SMS or a real voice call.

export async function GET(req: NextRequest) {
  const fpoId = req.nextUrl.searchParams.get("fpoId");
  const farmerId = req.nextUrl.searchParams.get("farmerId");
  const snap = await db.collection(COL.applications).get();
  let apps = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Application);
  if (fpoId) apps = apps.filter((a) => a.fpoId === fpoId);
  if (farmerId) apps = apps.filter((a) => a.farmerId === farmerId);
  apps.sort((a, b) => b.createdAt - a.createdAt);

  const farmers = await getFarmers();
  const byId = new Map(farmers.map((f) => [f.id, f]));
  const applications = apps.map((a) => ({ ...a, farmer: byId.get(a.farmerId) ?? null }));
  return NextResponse.json({ applications });
}

export async function POST(req: NextRequest) {
  const { farmerId, schemeId, appliedBy = "fpo", fpoId, reason } = (await req.json()) as {
    farmerId: string; schemeId: string; appliedBy?: "fpo" | "gov"; fpoId?: string | null; reason?: string;
  };
  const farmer = await getFarmer(farmerId);
  const scheme = getScheme(schemeId);
  if (!farmer) return NextResponse.json({ error: "farmer not found" }, { status: 404 });
  if (!scheme) return NextResponse.json({ error: "scheme not found" }, { status: 404 });

  // One live application per farmer+scheme — re-applying returns the existing one.
  const existing = await db.collection(COL.applications)
    .where("farmerId", "==", farmerId).where("schemeId", "==", schemeId).get();
  if (!existing.empty) {
    const d = existing.docs[0];
    return NextResponse.json({ application: { id: d.id, ...d.data() }, duplicate: true });
  }

  const app: Application = {
    id: newId("app"),
    farmerId,
    fpoId: fpoId ?? farmer.fpoId ?? null,
    schemeId,
    schemeName: scheme.name,
    status: "applied",
    appliedBy,
    reason: reason ?? scheme.benefit,
    createdAt: Date.now(),
  };
  const { id, ...rest } = app;
  await db.collection(COL.applications).doc(id).set(rest);
  return NextResponse.json({ application: app });
}

// Approve (government action). notify: "sms" writes an SMS to the farmer's
// KisanSetu inbox; "call" dials the farmer through the voice agent.
export async function PATCH(req: NextRequest) {
  const { id, notify = "sms" } = (await req.json()) as { id: string; notify?: "sms" | "call" | "none" };
  const doc = await db.collection(COL.applications).doc(id).get();
  if (!doc.exists) return NextResponse.json({ error: "application not found" }, { status: 404 });
  const app = { id: doc.id, ...doc.data() } as Application;
  const farmer = (await getFarmer(app.farmerId)) as Farmer | null;
  const scheme = getScheme(app.schemeId);
  if (!farmer || !scheme) return NextResponse.json({ error: "farmer or scheme missing" }, { status: 404 });

  // Anchor the approval on the ledger first, so the SMS can carry the receipt.
  // If the node is unreachable the approval still goes through and is marked queued.
  let ledger: NonNullable<Application["ledger"]>;
  if (app.ledger?.status === "anchored") {
    ledger = app.ledger;
  } else {
    try {
      const tx = await anchorApproval(app.id, app.farmerId, app.schemeId);
      ledger = { status: "anchored", txHash: tx.hash, block: tx.block, gasUsed: tx.gasUsed, anchoredAt: tx.timestamp };
    } catch (e) {
      ledger = { status: "queued", reason: e instanceof Error ? e.message.slice(0, 120) : "ledger unavailable" };
    }
  }

  await doc.ref.set(
    { status: "approved", approvedAt: Date.now(), ledger, ...(notify !== "none" ? { notifiedVia: notify } : {}) },
    { merge: true },
  );
  const receipt = ledger.status === "anchored" ? ` Ledger ref: ${ledger.txHash!.slice(0, 10)}…, block ${ledger.block}.` : "";

  let delivery: string = "none";
  if (notify === "sms") {
    const smsId = newId("sms");
    // Bilingual (English + Hindi) so every farmer can read it.
    const body =
        `Namaste ${farmer.name}! Good news — you are eligible for ${scheme.name} and your application has been APPROVED. ` +
        `${scheme.benefit} To avail the benefits, please visit your block agriculture office or FPO office ` +
        `with your Aadhaar card, bank passbook and land records. ` +
        `This is a free government service — never pay any agent, never share OTP.${receipt}\n\n` +
        `नमस्ते ${farmer.name}! खुशखबरी — आप ${scheme.name} योजना के लिए पात्र हैं और आपका आवेदन स्वीकृत हो गया है। ` +
        `लाभ पाने के लिए कृपया अपने ब्लॉक कृषि कार्यालय या FPO कार्यालय में आधार कार्ड, बैंक पासबुक और ` +
        `ज़मीन के कागज़ात लेकर जाएँ। यह सरकारी सेवा पूरी तरह निःशुल्क है — किसी एजेंट को पैसे न दें, OTP साझा न करें। — KisanSetu`;
    await db.collection(COL.sms).doc(smsId).set({
      to: farmer.phone || farmer.id, farmerId: farmer.id, from: "GOVT-AGRI", body, createdAt: Date.now(),
    });
    // Inbox first; the same text goes through the SMS gateway when a +91 number is on record.
    const gw = /^\+91\d{10}$/.test(farmer.phone ?? "") ? await sendRealSms(farmer.phone, body) : null;
    delivery = gw?.status === "sent" ? "sms + gateway" : "sms";
  } else if (notify === "call" && !farmer.phone) {
    delivery = "call needs a registered phone number";
  } else if (notify === "call") {
    const result = await dispatchCall({
      phone: farmer.phone,
      title: `Scheme approved: ${scheme.name}`,
      area: farmer.village,
      farmerName: farmer.name,
      lang: LANG_LABELS[farmer.lang],
      schemeName: scheme.name,
      message:
        `${farmer.name}, you are eligible for ${scheme.name} and your application has been approved. ${scheme.benefit} ` +
        `To avail the benefits, visit your block agriculture office or FPO office with your Aadhaar card, ` +
        `bank passbook and land records. This is a free government service — never pay any agent, ` +
        `and never share OTP or bank details.`,
    });
    delivery = result.status === "sent" ? "call" : `call queued (${result.reason})`;
  }

  return NextResponse.json({ ok: true, delivery, ledger });
}
