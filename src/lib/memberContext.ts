// Kisan Mitra's view of one FPO member, built from the dataset registers:
// land and soil card, recent crops, credit, scheme status and past questions.
// Used by the text chat, the personalise API and the browser voice assistant.
// Server-side only; contains no phone numbers or account identifiers.
import "server-only";
import { memberRecord, DATA } from "@/lib/malihabad";

export interface MemberContext {
  known: true;
  memberId: string;
  farmer: { name: string; village: string; district: string; crops: string[]; lang: string; langLabel: string };
  greeting: string;
  context: string;
  recentQueries: string[];
  facts: string[]; // short labels shown in the chat, e.g. "Loam soil"
}

const LANG_CODE: Record<string, string> = { Hindi: "hi", Awadhi: "hi", Urdu: "ur", English: "en" };

export function memberContext(memberId: string): MemberContext | null {
  const r = memberRecord(memberId);
  if (!r) return null;
  const m = r.member;
  const crops = m.crops.split(",").map((c) => c.trim()).filter(Boolean);
  const lines: string[] = [];

  lines.push(
    `${m.name}, member ${m.id} of ${DATA.fpo.shortName}. ${m.gender}, ${m.age}, ${m.village} village, ${m.block} block, ` +
      `${m.district}. ${m.holdingClass} farmer, ${m.landHa} ha in ${m.plots} plot(s), ${m.soil} soil, irrigation: ${m.irrigation}. ` +
      `Grows ${crops.join(", ")}.${m.livestock && m.livestock !== "None" ? ` Livestock: ${m.livestock}.` : ""}`,
  );
  if (r.soil) {
    const s = r.soil;
    lines.push(
      `Soil Health Card (${s.sampled}): pH ${s.pH}, organic carbon ${s.oc}% (${s.ocRating}), N ${s.nRating}, P ${s.pRating}, ` +
        `K ${s.kRating}, zinc ${s.znRating}. Card advice: ${s.recommendation}`,
    );
  } else {
    lines.push("No Soil Health Card on record.");
  }
  const recent = r.cultivation.slice(0, 4);
  if (recent.length) {
    lines.push(
      "Recent seasons: " +
        recent
          .map((c) => `${c.season} ${c.crop} (${c.variety}) ${c.areaHa} ha, ${c.yieldQha} q/ha, net Rs ${c.net}, sold via ${c.channel}${c.pest && c.pest !== "None" ? `, pest: ${c.pest}` : ""}`)
          .join("; ") + ".",
    );
  }
  if (r.credit) {
    lines.push(
      `Kisan Credit Card with ${r.credit.bank}: limit Rs ${r.credit.limit}, outstanding Rs ${r.credit.outstanding}, account ${r.credit.status}.`,
    );
  } else {
    lines.push(`No KCC loan on record (register says KCC: ${m.kcc}).`);
  }
  lines.push(
    `Enrolled: PM-KISAN ${m.pmKisan}, crop insurance (PMFBY) ${m.pmfby}, Soil Health Card ${m.shc}, KCC ${m.kcc}.`,
  );
  const eligibleNotEnrolled = r.eligibility.filter((e) => e.eligible).map((e) => e.name);
  if (eligibleNotEnrolled.length) lines.push(`Eligible by the rules engine for: ${eligibleNotEnrolled.join(", ")}.`);
  if (r.applications.length) {
    lines.push(
      "Scheme applications: " + r.applications.map((a) => `${a.scheme} – ${a.status}${a.decided ? ` (${a.decided})` : ""}`).join("; ") + ".",
    );
  }

  const low = r.soil
    ? (["n", "p", "k", "zn"] as const)
        .filter((k) => /low|deficient/i.test(String(r.soil![`${k}Rating` as "nRating"])))
        .map((k) => k.toUpperCase())
    : [];
  const facts = [
    `${m.landHa} ha · ${m.soil}`,
    crops.slice(0, 3).join(", "),
    m.irrigation,
    r.soil ? (low.length ? `Soil card: low ${low.join(", ")}` : "Soil card on record") : "No Soil Health Card",
    r.credit ? `KCC ${r.credit.status}` : "No KCC loan",
    m.pmfby === "Yes" ? "Crop insurance ✓" : "No crop insurance",
  ];
  const queries = r.queries.slice(0, 3);
  const langLabel = m.language || "Hindi";
  return {
    known: true,
    memberId: m.id,
    farmer: { name: m.name, village: m.village, district: m.district, crops, lang: LANG_CODE[langLabel] ?? "hi", langLabel },
    greeting: `नमस्ते ${m.name.split(" ")[0]} जी! किसानसेतु से किसान मित्र बोल रहा हूँ। बताइए, ${m.village} में खेती कैसी चल रही है?`,
    context:
      "Registered FPO member. Use these records to personalise advice; mention a record only when it helps the answer, " +
      "and never read out loan or account figures unless the farmer asks.\n" +
      lines.join("\n"),
    recentQueries: queries.map((q) => `${q.category}: ${q.summary}`),
    facts,
  };
}
