import type { Application } from "@/lib/types";
import { Badge } from "@/components/ui";

// Shows where an approval sits on the ledger. Every value comes from the
// transaction receipt stored on the application at approval time.
export function LedgerBadge({ ledger }: { ledger?: Application["ledger"] }) {
  if (!ledger) return null;
  if (ledger.status === "queued") {
    return (
      <span title={ledger.reason}>
        <Badge tone="saffron">⛓ ledger anchor queued</Badge>
      </span>
    );
  }
  return (
    <a href={`/fpo/ledger?tx=${ledger.txHash}`} title={`Transaction ${ledger.txHash}\nGas used ${ledger.gasUsed}`}>
      <Badge tone="green">
        ⛓ Ledger-verified · block {ledger.block} · <span className="font-mono">{ledger.txHash?.slice(0, 10)}…</span>
      </Badge>
    </a>
  );
}

export function ledgerNote(ledger?: Application["ledger"]) {
  if (!ledger) return "";
  return ledger.status === "anchored"
    ? ` Anchored on the ledger in block ${ledger.block}.`
    : " Ledger anchor queued (node unreachable).";
}
