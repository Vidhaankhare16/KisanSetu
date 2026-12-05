// FPO ledger: the trust layer. Members are registered under a keyed-hash DID,
// FPO purchases and lot movements are written as transactions, and scheme
// approvals from the government dashboard are anchored in EntitlementRegistry.
// Everything listed here is read back from contract events on the node.
import { Suspense } from "react";
import { DATA } from "@/lib/malihabad";
import { Card } from "@/components/ui";
import { FpoTabs } from "@/components/FpoTabs";
import { LedgerConsole } from "@/components/LedgerConsole";

export const metadata = { title: "FPO ledger · KisanSetu" };

export default function FpoLedgerPage() {
  const members = DATA.members.map((m) => ({ id: m.id, name: m.name, village: m.village }));
  const lots = DATA.lots.map((l) => ({ id: l.id, commodity: l.commodity, date: l.date, qtyQ: l.qtyQ, buyer: l.buyer }));
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-wrap items-center gap-4 p-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-accent-soft text-2xl">⛓</span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted">Trust layer</div>
          <div className="text-lg font-bold">{DATA.fpo.shortName} ledger</div>
          <div className="text-xs text-muted">
            Farmer IDs are keyed hashes; only hashes go on-chain. Names stay inside the platform.
          </div>
        </div>
        <FpoTabs />
      </Card>
      <Suspense>
        <LedgerConsole members={members} lots={lots} />
      </Suspense>
    </div>
  );
}
