import { NextRequest, NextResponse } from "next/server";
import { sendRealSms } from "@/lib/textbee";

// Judge-facing demo: enter your own number and receive the EXACT dry-spell /
// monsoon advisory SMS a farmer gets from KisanSetu — real carrier SMS, delivered
// via the TextBee Android gateway (see src/lib/textbee.ts). Bilingual English +
// Hindi, mirroring the in-app SMS inbox simulation. Deliberately separate from the
// voice/telephony stack. Sandboxed: no Firestore writes, degrades to demo mode.

// The advisory the judge receives. English first, then Hindi (Devanagari) — the
// same anti-scam, actionable style farmers see in the simulated inbox. Anantapur +
// groundnut match a seeded district/crop so it reads like a real localized alert.
const ALERT_SMS =
  "KisanSetu ALERT (Malihabad, Lucknow): Dry spell likely - no significant rain expected " +
  "for the next 10 days. Wheat: give a light irrigation now if water is " +
  "available, above all at crown-root or flowering stage; delay urea " +
  "top-dressing until the field is moist again. This is a free " +
  "advisory - never pay any agent, never share your OTP.\n\n" +
  "किसानसेतु चेतावनी (मलिहाबाद, लखनऊ): अगले 10 दिनों में अच्छी बारिश की संभावना नहीं। " +
  "गेहूँ: पानी उपलब्ध हो तो अभी हल्की सिंचाई करें, खासकर ताजमूल या फूल आने की अवस्था में; " +
  "खेत में नमी लौटने तक यूरिया की ऊपरी खुराक टालें। " +
  "यह मुफ्त सलाह है - किसी एजेंट को पैसा न दें, अपना ओटीपी किसी से साझा न करें।";

// In-memory guards protect the demo SIM (100 SMS/day plan; TRAI velocity limits).
// Fine for a single-instance demo — resets on cold start, which is acceptable.
const COOLDOWN_MS = 2 * 60_000; // one send per number per 2 minutes
const DAILY_CAP = 30; // well under the 100 SMS/day allowance
const lastSentTo = new Map<string, number>();
let dayKey = "";
let dayCount = 0;

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function POST(req: NextRequest) {
  const { phone } = (await req.json().catch(() => ({}))) as { phone?: string };
  const cleaned = (phone ?? "").replace(/[\s-]/g, "");
  if (!/^(\+91)?[6-9]\d{9}$/.test(cleaned)) {
    return NextResponse.json({ error: "valid Indian mobile number required" }, { status: 400 });
  }
  const e164 = cleaned.startsWith("+91") ? cleaned : `+91${cleaned}`;
  const now = Date.now();

  // Per-number cooldown — treat as a soft success so the judge sees a calm message.
  const prev = lastSentTo.get(e164);
  if (prev && now - prev < COOLDOWN_MS) {
    return NextResponse.json({ delivery: "skipped", reason: "already sent to this number just now", to: e164 });
  }

  // Daily cap (resets at UTC midnight).
  const key = todayKey();
  if (key !== dayKey) { dayKey = key; dayCount = 0; }
  if (dayCount >= DAILY_CAP) {
    return NextResponse.json({ delivery: "skipped", reason: "daily SMS limit reached", to: e164 });
  }

  const result = await sendRealSms(e164, ALERT_SMS);
  if (result.status === "sent") {
    lastSentTo.set(e164, now);
    dayCount += 1;
  }
  return NextResponse.json({ delivery: result.status, reason: result.reason, to: e164 });
}
