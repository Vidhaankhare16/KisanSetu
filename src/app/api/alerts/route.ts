import { NextRequest, NextResponse } from "next/server";
import { evaluate, recipients, villageForecasts } from "@/lib/alerts";
import { genJson, Type } from "@/lib/gemini";
import { newId } from "@/lib/data";
import { db, COL } from "@/lib/firestore";
import { DATA } from "@/lib/malihabad";

// Weather alert broadcast.
//   GET                          → live forecast for every village + triggered alerts
//   POST {action:"draft", ...}   → Gemini writes the SMS (Hindi + English)
//   POST {action:"send", ...}    → message goes to each active member's inbox

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const forecasts = await villageForecasts();
    return NextResponse.json({ forecasts, alerts: evaluate(forecasts), fetchedAt: Date.now() });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "forecast unavailable" }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    action: "draft" | "send";
    hazard?: string;
    label?: string;
    date?: string;
    value?: string;
    villages: string[];
    hi?: string;
    en?: string;
  };
  const villages = (body.villages ?? []).filter((v) => DATA.villages.some((x) => x.village === v));
  if (!villages.length) return NextResponse.json({ error: "choose at least one village" }, { status: 400 });

  if (body.action === "draft") {
    const crops = [...new Set(DATA.villages.filter((v) => villages.includes(v.village)).flatMap((v) => v.topCrops.split(",").map((c) => c.trim())))];
    const forecasts = (await villageForecasts()).filter((f) => villages.includes(f.village));
    const days = forecasts[0]?.days.slice(0, 3).map((d) => `${d.date}: ${d.tmin}-${d.tmax}°C, rain ${d.rainMm} mm (${d.rainProb}%), wind ${d.windKmh} km/h`).join("; ");
    const prompt =
      `Write a farmer SMS weather alert for members of ${DATA.fpo.shortName} (Lucknow district, Uttar Pradesh).\n` +
      `Alert: ${body.label ?? "Weekly weather advisory"}${body.value ? ` (${body.value})` : ""}${body.date ? ` from ${body.date}` : ""}.\n` +
      `Villages: ${villages.join(", ")}. Crops in the field now: ${crops.join(", ")}.\n` +
      `Forecast (first village): ${days}.\n` +
      `Give 2 concrete, low-cost actions for these crops in this season (e.g. irrigation timing, covering nursery, delaying spraying or harvest). ` +
      `Each message at most 320 characters, plain text, no emojis, no links. Start with "KisanSetu मौसम चेतावनी" (Hindi) / "KisanSetu weather alert" (English). ` +
      `Do not invent government schemes or phone numbers.`;
    const draft = await genJson<{ hi: string; en: string }>(
      prompt,
      { type: Type.OBJECT, properties: { hi: { type: Type.STRING }, en: { type: Type.STRING } }, required: ["hi", "en"] },
      "You write short, practical agro-advisory SMS for small farmers in Uttar Pradesh. Hindi in Devanagari, simple words.",
    );
    return NextResponse.json({ draft, recipients: recipients(villages).length });
  }

  if (body.action === "send") {
    const text = [body.hi?.trim(), body.en?.trim()].filter(Boolean).join("\n\n");
    if (!text) return NextResponse.json({ error: "message is empty" }, { status: 400 });
    const to = recipients(villages);
    const now = Date.now();
    for (const m of to) {
      await db.collection(COL.sms).doc(newId("sms")).set({ to: m.id, farmerId: m.id, from: "KisanSetu FPO", body: text, createdAt: now });
    }
    const perVillage = villages.map((v) => ({ village: v, sent: to.filter((m) => m.village === v).length }));
    return NextResponse.json({ ok: true, sent: to.length, perVillage, sample: to.slice(0, 3).map((m) => ({ id: m.id, name: m.name })) });
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
