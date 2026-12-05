import { NextRequest, NextResponse } from "next/server";
import { genJson, Type } from "@/lib/gemini";
import { fpoInsights } from "@/lib/malihabad";
import { inr } from "@/lib/format";

// Turns the FPO's computed register analytics into a plain-language action
// brief for the CEO or a block officer. Gemini only explains: every number
// it may use is computed deterministically and passed in below.
export async function POST(req: NextRequest) {
  const { lang = "en" } = (await req.json().catch(() => ({}))) as { lang?: "en" | "hi" };
  const i = fpoInsights();
  const cov = i.coverage.map((c) => `${c.label}: ${c.enrolled} enrolled, ${c.notEnrolled} not enrolled (${c.conflictRecords} of them have an approved application on file that contradicts the register)`);

  const facts = [
    `FPO: ${i.fpo.name}, ${i.fpo.district}, ${i.fpo.state}. ${i.members.total} members (${i.members.smallMarginal} small or marginal, ${i.members.women} women, ${i.members.rainfed} rainfed), ${i.fpo.villages} villages.`,
    ...cov,
    `${i.priority.length} members are rainfed AND uninsured. Smallest holdings: ${i.priority.slice(0, 3).map((p) => `${p.name} (${p.village}, ${p.landHa} ha)`).join("; ")}.`,
    `Produce lots: ${i.payments.lots}. ${i.payments.pending} unpaid (${inr(i.payments.pendingValue)}), ${i.payments.partial} partly paid (${inr(i.payments.partialValue)}). ${i.payments.negativeMargin} lots sold at a loss to the FPO. Oldest unpaid: ${i.payments.oldestUnpaid.slice(0, 2).map((l) => `${l.id} ${l.commodity} to ${l.buyer}, sold ${l.saleDate}`).join("; ")}.`,
    `Kisan Credit Card accounts: ${i.credit.accounts}; ${i.credit.sma1} SMA-1 (early stress) and ${i.credit.overdue} overdue, ${inr(i.credit.stressedOutstanding)} outstanding on stressed accounts.`,
    `Scheme applications: ${i.applications.total}, ${i.applications.stuck} stuck in "under review" or "pending documents"; ${inr(i.applications.approvedValue)} approved so far.`,
    `Records that contradict each other: ${i.conflictRecords}.`,
    `What members ask the helpline most: ${i.queries.byCategory.slice(0, 3).map(([k, v]) => `${k} (${v})`).join(", ")}.`,
  ].join("\n");

  const system =
    "You are an analyst for an Indian Farmer Producer Organisation. Write for a busy FPO CEO who is not a data person. " +
    "Use ONLY the facts given; never invent numbers, names or scheme rules. Be concrete: who to call, what to file, which buyer to chase. " +
    (lang === "hi"
      ? "Write in simple Hindi (Devanagari). Keep scheme names and ₹ amounts as given."
      : "Write in plain English.");

  try {
    const brief = await genJson<{ headline: string; actions: { title: string; why: string; owner: string }[] }>(
      `Facts from the FPO's registers:\n${facts}\n\nGive one headline sentence and the 4 most important actions for this week, most urgent first.`,
      {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING },
          actions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING, description: "Imperative, under 10 words" },
                why: { type: Type.STRING, description: "One sentence with the number that justifies it" },
                owner: { type: Type.STRING, description: "Who does it: FPO CEO, accountant, field staff, block office" },
              },
              required: ["title", "why", "owner"],
            },
          },
        },
        required: ["headline", "actions"],
      },
      system,
      { thinkingBudget: 0 },
    );
    return NextResponse.json({ ...brief, model: "gemini", generatedAt: Date.now() });
  } catch (e) {
    console.error("insights/brief", e);
    return NextResponse.json({ error: "The AI brief is unavailable right now. The figures above are computed directly from the registers." }, { status: 502 });
  }
}
