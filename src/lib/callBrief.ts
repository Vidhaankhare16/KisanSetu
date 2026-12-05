// What Kisan Mitra says when the platform calls a farmer: a scheme approval
// (from the application) or the weather advisory (the FPO's latest alert SMS to
// that farmer, or the live forecast for their village). The browser call uses the
// same NotifyAgent as the phone line (agent.py, mode "notify").
import "server-only";
import { db, COL } from "@/lib/firestore";
import { getFarmer } from "@/lib/data";
import { getScheme } from "@/lib/schemes";
import { villageForecasts, evaluate } from "@/lib/alerts";
import { LANG_LABELS, type Application } from "@/lib/types";

export interface CallBrief {
  farmerId: string;
  farmerName: string;
  lang: string;
  area: string;
  title: string;
  caller: string;
  schemeName?: string;
  message: string;
}

export async function callBrief(kind: string, farmerId: string, appId?: string): Promise<CallBrief | null> {
  const farmer = await getFarmer(farmerId);
  if (!farmer) return null;
  const base = {
    farmerId: farmer.id,
    farmerName: farmer.name,
    lang: LANG_LABELS[farmer.lang] ?? "Hindi",
    area: `${farmer.village}, ${farmer.district}`,
  };

  if (kind !== "weather") {
    let app: Application | null = null;
    if (appId) {
      const d = await db.collection(COL.applications).doc(appId).get();
      if (d.exists) app = { id: d.id, ...d.data() } as Application;
    }
    if (!app) {
      const snap = await db.collection(COL.applications).where("farmerId", "==", farmer.id).get();
      const approved = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Application)
        .filter((a) => a.status === "approved")
        .sort((a, b) => (b.approvedAt ?? 0) - (a.approvedAt ?? 0));
      app = approved[0] ?? null;
    }
    const scheme = app ? getScheme(app.schemeId) : null;
    if (app && scheme) {
      const ref = app.ledger?.status === "anchored" ? ` The approval is recorded on the KisanSetu ledger at block ${app.ledger.block}.` : "";
      return {
        ...base,
        title: `Scheme approved: ${scheme.name}`,
        caller: "Agriculture Department · KisanSetu",
        schemeName: scheme.name,
        message:
          `${farmer.name}, you are eligible for ${scheme.name} and your application has been approved. ${scheme.benefit} ` +
          `To avail the benefits, visit your block agriculture office or FPO office with your Aadhaar card, ` +
          `bank passbook and land records. This is a free government service: never pay any agent, ` +
          `and never share OTP or bank details.${ref}`,
      };
    }
  }

  // Weather advisory: the FPO's latest alert SMS to this farmer, else the live forecast.
  const snap = await db.collection(COL.sms).where("farmerId", "==", farmer.id).get();
  const alert = snap.docs.map((d) => d.data() as { from?: string; body?: string; createdAt?: number })
    .filter((m) => m.from === "KisanSetu FPO" && m.body)
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0];
  let message = alert?.body ?? "";
  if (!message) {
    const all = await villageForecasts();
    const mine = all.find((v) => v.village === farmer.village) ?? all[0];
    const days = mine.days.slice(0, 3).map((d) =>
      `${d.date}: ${d.tmin}–${d.tmax}°C, rain ${d.rainMm} mm (${d.rainProb}% chance), wind ${d.windKmh} km/h`).join("; ");
    const hits = evaluate([mine]).map((h) => `${h.label} from ${h.date} (${h.value})`).join("; ");
    message =
      `Forecast for ${mine.village} for the next three days: ${days}. ` +
      (hits ? `Warnings: ${hits}. ` : "No severe weather is expected. ") +
      `Advise the farmer on what to do for their crops (${farmer.crops.join(", ") || mine.topCrops}): irrigation, spraying, harvest and storage timing.`;
  }
  return {
    ...base,
    title: "Weather advisory for your village",
    caller: "KisanSetu FPO · Malihabad",
    message,
  };
}
