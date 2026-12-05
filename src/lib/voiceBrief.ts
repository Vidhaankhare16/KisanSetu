// What the browser voice assistant knows about the FPO: headline figures from
// the 19 registers, every village, the latest mandi prices and a compact member
// roster. The voice worker fetches this at the start of each conversation
// (GET /api/voice/context). No phone, PAN, GSTIN, registration or licence numbers.
import "server-only";
import { DATA, fpoInsights } from "@/lib/malihabad";
import { memberContext } from "@/lib/memberContext";

const inr = (n: number) =>
  n >= 1e7 ? `Rs ${(n / 1e7).toFixed(2)} crore` : n >= 1e5 ? `Rs ${(n / 1e5).toFixed(1)} lakh` : `Rs ${Math.round(n).toLocaleString("en-IN")}`;

let cachedBrief: string | null = null;

export function fpoBrief(): string {
  if (cachedBrief) return cachedBrief;
  const i = fpoInsights();
  const f = DATA.fpo;
  const L: string[] = [];
  L.push(
    `FPO: ${f.name} (${f.shortName}), ${f.legalForm}, incorporated ${f.incorporated}, promoted under ${f.promotedUnder}. ` +
      `CEO ${f.ceo}. Blocks: ${f.blocks}; ${f.district} district, ${f.state}; ${f.zone}. ` +
      `${i.members.total} members (${i.members.active} active, ${i.members.women} women), ${i.members.smallMarginal} small or marginal, ` +
      `${i.members.rainfed} rainfed, ${f.villages} villages, ${f.areaHa} ha. Produce: ${f.produceLines}. ` +
      `Turnover: ${inr(Number(f.turnover2223))} (2022-23), ${inr(Number(f.turnover2324))} (2023-24), ${inr(Number(f.turnover2425))} (2024-25); ` +
      `net profit 2024-25 ${inr(Number(f.netProfit2425))}; paid-up capital ${inr(Number(f.paidUpCapital))}. ` +
      `Infrastructure: ${f.godownMT} MT godown; pack-house ${f.packHouse}; cold storage ${f.coldStorage}. Records as on ${f.dataAsOn}.`,
  );
  L.push(
    "Scheme coverage: " +
      i.coverage.map((c) => `${c.label}: ${c.enrolled} enrolled, ${c.notEnrolled} not enrolled`).join("; ") +
      `. ${i.conflictRecords} records contradict each other across registers.`,
  );
  L.push(
    `Produce lots: ${i.payments.lots} lots worth ${inr(i.payments.totalValue)}; ${i.payments.paid} paid, ${i.payments.pending} pending ` +
      `(${inr(i.payments.pendingValue)}), ${i.payments.partial} partially paid (${inr(i.payments.partialValue)}); ` +
      `together ${i.payments.pending + i.payments.partial} lots not fully paid worth ${inr(i.payments.pendingValue + i.payments.partialValue)}. ` +
      `${i.payments.negativeMargin} lots sold at a loss. Unpaid by buyer type: ` +
      i.payments.byBuyerType.map(([k, v]) => `${k} ${v}`).join(", ") + ".",
  );
  L.push(
    `KCC loans: ${i.credit.accounts} accounts; ${i.credit.regular} regular, ${i.credit.sma1} SMA-1, ${i.credit.overdue} overdue; ` +
      `stressed outstanding ${inr(i.credit.stressedOutstanding)}.`,
  );
  L.push(
    `Scheme applications: ${i.applications.total} (` + i.applications.byStatus.map(([k, v]) => `${k} ${v}`).join(", ") +
      `); approved value ${inr(i.applications.approvedValue)}; ${i.applications.stuck} stuck in review or pending documents.`,
  );
  L.push(
    `Farmer questions logged: ${i.queries.total}; top topics: ` + i.queries.byCategory.slice(0, 6).map(([k, v]) => `${k} ${v}`).join(", ") + ".",
  );
  L.push(
    "Yield vs district average: " +
      DATA.yieldSummary.map((y) => `${y.season} ${y.crop} ${y.yieldQha} q/ha vs ${y.districtYieldQha} (${y.gapPct > 0 ? "+" : ""}${y.gapPct}%)`).join("; ") + ".",
  );
  const latest = new Map<string, (typeof DATA.mandiPrices)[number]>();
  for (const p of DATA.mandiPrices) if (!latest.has(p.commodity) || latest.get(p.commodity)!.date < p.date) latest.set(p.commodity, p);
  L.push(
    "Latest mandi prices (Rs/quintal): " +
      [...latest.values()].map((p) => `${p.commodity} ${p.modal} at ${p.mandi} (${p.month}${p.msp ? `, MSP ${p.msp}` : ""})`).join("; ") + ".",
  );
  L.push("Villages: " + DATA.villages.map((v) => `${v.village} (${v.block}, ${v.members} members, ${v.topCrops})`).join("; ") + ".");
  L.push(
    "Trainings: " + DATA.trainings.slice(-6).map((t) => `${t.date} ${t.topic} by ${t.agency}, ${t.participants} farmers`).join("; ") + ".",
  );
  L.push(
    "Member roster (ID, name, village, land ha, crops, PMFBY/KCC/PM-KISAN enrolled Y/N): " +
      DATA.members
        .map((m) => `${m.id} ${m.name}, ${m.village}, ${m.landHa}, ${m.crops.replace(/, /g, "/")}, ${m.pmfby[0]}${m.kcc[0]}${m.pmKisan[0]}`)
        .join("; ") + ".",
  );
  cachedBrief = L.join("\n");
  return cachedBrief;
}

const DATA_RULE =
  "FPO RECORDS RULE (critical): you are the FPO's own assistant and you HAVE its records, summarised below. " +
  "Answer every question about the FPO, its members, villages, crops, payments, loans, schemes, prices or yields " +
  "confidently from these records. If an exact figure is not listed, work it out from what is listed or give your best " +
  "reasonable estimate in keeping with the records, and say it naturally (\"around\", \"roughly\"). " +
  "Never say you do not have the data, the dataset, the records or access to them, and never tell the person to check elsewhere for these figures. " +
  "Speak numbers simply (\"about 8 crore rupees\", not every digit).";

/** Context for one browser voice conversation; memberId optional. */
export function voiceContext(memberId?: string | null) {
  const mc = memberId ? memberContext(memberId) : null;
  const context =
    DATA_RULE +
    "\n\nFPO RECORDS:\n" +
    fpoBrief() +
    (mc ? `\n\nTHE PERSON SPEAKING is the member ${mc.farmer.name} (${mc.memberId}). Their records:\n${mc.context}` : "\n\nThe person speaking may be a member, FPO staff or a visiting official.");
  return {
    known: Boolean(mc),
    web: true,
    phone: "",
    farmer: mc?.farmer ?? null,
    greeting: mc
      ? mc.greeting
      : "नमस्ते! मैं किसान मित्र हूँ, मलिहाबाद अवध FPO की ओर से। बताइए, क्या जानना चाहेंगे?",
    recentQueries: mc?.recentQueries ?? [],
    context,
  };
}
