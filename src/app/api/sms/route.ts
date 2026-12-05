import { NextRequest, NextResponse } from "next/server";
import { newId } from "@/lib/data";
import { db, COL } from "@/lib/firestore";
import type { SmsMessage } from "@/lib/types";
import { sendRealSms } from "@/lib/textbee";

// SMS channel. Every message is stored and shown in the farmer's in-app inbox
// (shared state, so an SMS sent from the FPO or Government dashboard appears in
// the farmer dashboard at once). When the recipient has a +91 number on record
// the same text also goes out through the TextBee SMS gateway.

export async function POST(req: NextRequest) {
  const { to, farmerId, from, body } = (await req.json()) as {
    to: string; farmerId?: string | null; from: string; body: string;
  };
  if (!to || !from || !body?.trim()) {
    return NextResponse.json({ error: "to, from and body are required" }, { status: 400 });
  }
  const sms: SmsMessage = {
    id: newId("sms"),
    to,
    farmerId: farmerId ?? null,
    from,
    body: body.trim(),
    createdAt: Date.now(),
  };
  const { id, ...rest } = sms;
  await db.collection(COL.sms).doc(id).set(rest);
  const gateway = /^\+91\d{10}$/.test(to)
    ? await sendRealSms(to, sms.body)
    : { status: "skipped" as const, reason: "no phone number on record" };
  return NextResponse.json({ ok: true, sms, gateway });
}

export async function GET(req: NextRequest) {
  const phone = req.nextUrl.searchParams.get("phone");
  const farmerId = req.nextUrl.searchParams.get("farmerId");
  let q = db.collection(COL.sms) as FirebaseFirestore.Query;
  if (farmerId) q = q.where("farmerId", "==", farmerId);
  else if (phone) q = q.where("to", "==", phone);
  const snap = await q.get();
  const messages = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as SmsMessage)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 50);
  return NextResponse.json({ messages });
}
