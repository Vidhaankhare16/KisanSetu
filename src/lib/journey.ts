// The walkthrough: one numbered path through the whole platform.
export interface Step {
  n: number;
  href: string;
  label: string;
  icon: string;
  who: string;
  desc: string;
}

export const STEPS: Step[] = [
  { n: 1, href: "/plan", label: "Plan", icon: "📅", who: "Farmer · FPO", desc: "Season simulator: which crop still pays in a bad year, from ten seasons of satellite weather." },
  { n: 2, href: "/farmer", label: "Kisan Mitra", icon: "💬", who: "Farmer", desc: "Ask by text, photo or voice in any language. Answers use the farmer's own records." },
  { n: 3, href: "/fpo/insights", label: "FPO insights", icon: "📊", who: "FPO", desc: "168 members' registers turned into answers: who is uninsured, which lots are unpaid." },
  { n: 4, href: "/fpo", label: "Apply", icon: "📝", who: "FPO", desc: "The rules engine shows each member's eligible schemes; the FPO applies for them." },
  { n: 5, href: "/gov", label: "Approve", icon: "🏛️", who: "Government", desc: "The officer approves; the approval is written to the blockchain and the farmer gets an SMS or a call from Kisan Mitra." },
  { n: 6, href: "/fpo/ledger", label: "Ledger", icon: "⛓", who: "FPO · Buyer", desc: "Verify the farmer, enter the purchase, mint the farmer's credit NFT: each step a transaction on the ledger." },
  { n: 7, href: "/fpo/alerts", label: "Alerts", icon: "🌦️", who: "FPO", desc: "Live forecast for 20 villages, warning rules, and an SMS in Hindi and English to every member." },
];

/** The step a path belongs to (longest matching href wins). */
export function stepFor(pathname: string): Step | null {
  let best: Step | null = null;
  for (const s of STEPS) {
    const hit = pathname === s.href || pathname.startsWith(s.href + "/");
    if (hit && (!best || s.href.length > best.href.length)) best = s;
  }
  return best;
}
