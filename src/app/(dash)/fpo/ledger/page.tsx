// FPO ledger: the purchase desk (verify farmer → purchase entry → receipt → credit
// NFT), then the value chain and recent activity. Farmers are registered under a
// keyed-hash DID, only hashes go on-chain, and everything shown is read back from
// the contracts on the node.
import { Suspense } from "react";
import { DATA } from "@/lib/malihabad";
import { LedgerConsole } from "@/components/LedgerConsole";
import { PurchaseDesk } from "@/components/PurchaseDesk";

export const metadata = { title: "FPO ledger · KisanSetu" };

// Latest mandi modal price (₹/quintal) per crop, keyed by the crop names members use.
function latestPrices() {
  const out: Record<string, number> = {};
  const sorted = [...DATA.mandiPrices].sort((a, b) => a.date.localeCompare(b.date));
  for (const p of sorted) {
    const key = p.commodity.replace(/ \(.*\)$/, "");
    out[key] = p.modal;
  }
  return out;
}

export default function FpoLedgerPage() {
  const members = DATA.members.map((m) => ({ id: m.id, name: m.name, village: m.village }));
  const lots = DATA.lots.map((l) => ({ id: l.id, commodity: l.commodity, date: l.date, qtyQ: l.qtyQ, buyer: l.buyer }));
  return (
    <div className="-mx-1 flex flex-col gap-5 rounded-3xl bg-gradient-to-b from-emerald-50 to-white p-1 sm:p-2">
      <header className="overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-800 via-green-700 to-emerald-600 text-white shadow-lg">
        <div className="flex flex-wrap items-center gap-4 px-5 py-5 sm:px-7">
          <div className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 border-amber-300 bg-white/10 text-2xl">⛓</div>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold sm:text-2xl">Supply Chain Blockchain System</h1>
            <p className="text-sm text-emerald-100">{DATA.fpo.shortName} · Lucknow, Uttar Pradesh</p>
          </div>
          <span className="rounded-full bg-amber-400 px-4 py-1.5 text-xs font-bold text-emerald-950 shadow">FPO Management Portal</span>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1 bg-black/15 px-5 py-2 text-xs text-emerald-50 sm:px-7">
          <span>⬡ EVM ledger · 3 contracts</span>
          <span>🔐 Farmer IDs are keyed hashes (HMAC-SHA256)</span>
          <span>📄 Full records off-chain, SHA-256 on-chain</span>
        </div>
      </header>

      <h2 className="px-1 text-2xl font-bold text-emerald-950">📋 FPO Purchase Entry System</h2>
      <PurchaseDesk members={members} prices={latestPrices()} />

      <h2 className="mt-4 px-1 text-xl font-bold text-emerald-950">🚚 Value chain on the ledger</h2>
      <Suspense>
        <LedgerConsole members={members} lots={lots} />
      </Suspense>

      <footer className="rounded-2xl bg-gradient-to-r from-emerald-800 to-green-700 px-6 py-4 text-center text-xs text-emerald-100">
        KisanSetu trust layer · OilseedValueChain · FarmerCreditNFT · EntitlementRegistry
      </footer>
    </div>
  );
}
