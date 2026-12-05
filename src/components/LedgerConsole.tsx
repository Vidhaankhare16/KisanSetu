"use client";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getJSON } from "@/lib/client";
import { Badge, Button, Card, SectionTitle, Spinner } from "@/components/ui";

interface LedgerEvent {
  event: string;
  contract: string;
  hash: string;
  block: number;
  gasUsed: string;
  timestamp: number;
  detail: string;
}
interface Status {
  deployed: boolean;
  online?: boolean;
  chainId?: number;
  network?: string;
  block?: number;
  anchored?: number;
  contracts?: Record<string, string>;
}
interface MemberLedger {
  did: string;
  registered: boolean;
  registeredAt: number;
  events: LedgerEvent[];
  saleable: { id: string; crop: string; season: string; productionQ: number; onChain: boolean }[];
}
interface LotLedger {
  lot: { id: string; commodity: string; grade: string; qtyQ: number; storage: string; buyer: string; transport: string; saleDate: string | null };
  events: LedgerEvent[];
}
type MemberLite = { id: string; name: string; village: string };
type LotLite = { id: string; commodity: string; date: string; qtyQ: number; buyer: string };

const short = (h: string, n = 10) => `${h.slice(0, n)}…${h.slice(-4)}`;
const when = (t: number) => (t ? new Date(t).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "");

async function send(body: Record<string, string>): Promise<LedgerEvent> {
  const res = await fetch("/api/ledger", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { tx?: LedgerEvent; error?: string };
  if (!res.ok || !data.tx) throw new Error(data.error ?? `ledger returned ${res.status}`);
  return data.tx;
}

export function LedgerConsole({ members, lots }: { members: MemberLite[]; lots: LotLite[] }) {
  const params = useSearchParams();
  const focusTx = params.get("tx") ?? "";

  const [status, setStatus] = useState<Status | null>(null);
  const [recent, setRecent] = useState<LedgerEvent[]>([]);
  const [memberId, setMemberId] = useState("MAF-0109");
  const [member, setMember] = useState<MemberLedger | null>(null);
  const [lotId, setLotId] = useState(lots[0]?.id ?? "");
  const [lot, setLot] = useState<LotLedger | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    const s = await getJSON<Status>("/api/ledger?view=status").catch(() => ({ deployed: false }) as Status);
    setStatus(s);
    if (s.online) getJSON<{ events: LedgerEvent[] }>("/api/ledger?view=recent").then((d) => setRecent(d.events)).catch(() => {});
  }, []);
  const loadMember = useCallback(async (id: string) => {
    setMember(null);
    if (!members.some((m) => m.id === id)) return;
    setMember(await getJSON<MemberLedger>(`/api/ledger?view=member&id=${id}`).catch(() => null));
  }, [members]);
  const loadLot = useCallback(async (id: string) => {
    setLot(null);
    if (!id) return;
    setLot(await getJSON<LotLedger>(`/api/ledger?view=lot&id=${id}`).catch(() => null));
  }, []);

  useEffect(() => { loadStatus(); }, [loadStatus]);
  useEffect(() => { if (status?.online) loadMember(memberId); }, [memberId, status?.online, loadMember]);
  useEffect(() => { if (status?.online) loadLot(lotId); }, [lotId, status?.online, loadLot]);

  async function act(key: string, body: Record<string, string>, after: () => Promise<void>) {
    setBusy(key);
    setMsg(null);
    try {
      const tx = await send(body);
      setMsg({ ok: true, text: `${tx.event} mined in block ${tx.block} · gas ${tx.gasUsed} · ${short(tx.hash, 14)}` });
      await Promise.all([after(), loadStatus()]);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }

  if (!status) {
    return <Card className="flex items-center gap-2 p-6 text-sm text-muted"><Spinner /> Connecting to the ledger…</Card>;
  }
  if (!status.deployed || !status.online) {
    return (
      <Card className="p-6 text-sm">
        <div className="font-semibold">The ledger node is not reachable.</div>
        <p className="mt-1 text-muted">
          Start it with <code className="font-mono">npm run node</code> in <code className="font-mono">chain/</code>
          {status.deployed ? "." : ", then run npm run deploy."} Approvals made meanwhile are kept and marked as queued.
        </p>
        <Button className="mt-3" onClick={loadStatus}>Retry</Button>
      </Card>
    );
  }

  const m = members.find((x) => x.id === memberId);
  const selectedLot = lots.find((l) => l.id === lotId);

  return (
    <div className="flex flex-col gap-4">
      {/* Network strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Strip label="Network" value={`EVM · chain ${status.chainId}`} />
        <Strip label="Latest block" value={status.block} />
        <Strip label="Approvals anchored" value={status.anchored} />
        <Strip label="Ledger events" value={recent.length >= 15 ? "15+" : recent.length} />
      </div>

      {msg && (
        <div className={`rounded-xl px-4 py-2 text-sm ${msg.ok ? "bg-primary-soft text-primary-dark" : "bg-danger-soft text-danger"}`}>
          {msg.ok ? "✓ " : "✕ "}{msg.text}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Member journey */}
        <Card className="p-4">
          <SectionTitle sub="Register a member under a keyed-hash DID, then record produce the FPO bought from them.">
            Member on the ledger
          </SectionTitle>
          <input
            list="ledger-members"
            value={memberId}
            onChange={(e) => setMemberId(e.target.value.trim().toUpperCase())}
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm"
            placeholder="Member ID, e.g. MAF-0109"
          />
          <datalist id="ledger-members">
            {members.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.village}</option>)}
          </datalist>

          {m && !member && <div className="mt-3 flex items-center gap-2 text-sm text-muted"><Spinner /> Reading events…</div>}
          {m && member && (
            <div className="mt-3 flex flex-col gap-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{m.name}</span>
                <span className="text-muted">{m.village}</span>
                {member.registered
                  ? <Badge tone="green">⛓ registered {when(member.registeredAt)}</Badge>
                  : <Badge tone="gray">not on the ledger yet</Badge>}
              </div>
              <div className="rounded-lg bg-background px-3 py-2 font-mono text-xs break-all" title="HMAC-SHA256 of the member ID with the FPO's secret key">
                DID {member.did}
              </div>
              {!member.registered && (
                <Button
                  disabled={!!busy}
                  onClick={() => act("reg", { action: "register", memberId }, () => loadMember(memberId))}
                >
                  {busy === "reg" ? "Mining…" : "Register on ledger"}
                </Button>
              )}
              {member.registered && (
                <div>
                  <div className="mb-1 text-xs font-medium text-muted">Produce sold to the FPO</div>
                  {member.saleable.length === 0 && <div className="text-xs text-muted">No FPO sales in the cultivation register.</div>}
                  <div className="flex flex-col gap-1.5">
                    {member.saleable.map((c) => (
                      <div key={c.id} className="flex items-center gap-2">
                        <span className="flex-1">{c.crop} · {c.productionQ} q <span className="text-xs text-muted">({c.season})</span></span>
                        {c.onChain ? (
                          <Badge tone="green">⛓ recorded</Badge>
                        ) : (
                          <Button
                            disabled={!!busy}
                            onClick={() =>
                              act(`buy-${c.id}`, { action: "purchase", memberId, cultivationId: c.id }, () => loadMember(memberId))
                            }
                          >
                            {busy === `buy-${c.id}` ? "Mining…" : "Record purchase"}
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <Timeline events={member.events} focus={focusTx} empty="No events for this member yet." />
            </div>
          )}
        </Card>

        {/* Lot journey */}
        <Card className="p-4">
          <SectionTitle sub="Anchor a produce lot's storage state and its dispatch to the buyer.">
            Lot custody
          </SectionTitle>
          <select
            value={lotId}
            onChange={(e) => setLotId(e.target.value)}
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm"
          >
            {lots.map((l) => (
              <option key={l.id} value={l.id}>{l.id} · {l.commodity} · {l.qtyQ} q · {l.date}</option>
            ))}
          </select>
          {!lot && <div className="mt-3 flex items-center gap-2 text-sm text-muted"><Spinner /> Reading events…</div>}
          {lot && selectedLot && (
            <div className="mt-3 flex flex-col gap-3 text-sm">
              <div className="text-muted">
                {lot.lot.commodity} grade {lot.lot.grade}, {lot.lot.qtyQ} q · stored at {lot.lot.storage} · buyer {lot.lot.buyer}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!!busy || lot.events.some((e) => e.event === "WarehouseStateUpdated")}
                  onClick={() => act("wh", { action: "warehouse", lotId }, () => loadLot(lotId))}
                >
                  {busy === "wh" ? "Mining…" : "Anchor storage state"}
                </Button>
                <Button
                  disabled={!!busy || lot.events.some((e) => e.event === "LogisticsMilestone")}
                  onClick={() => act("lg", { action: "dispatch", lotId }, () => loadLot(lotId))}
                >
                  {busy === "lg" ? "Mining…" : lot.lot.saleDate ? "Record delivery" : "Record dispatch"}
                </Button>
              </div>
              <Timeline events={lot.events} focus={focusTx} empty="No events for this lot yet." />
            </div>
          )}
        </Card>
      </div>

      {/* Recent activity */}
      <Card className="overflow-hidden">
        <div className="border-b border-border px-4 py-3 text-sm font-semibold">Recent ledger activity</div>
        {recent.length === 0 ? (
          <div className="px-4 py-3 text-sm text-muted">No transactions yet.</div>
        ) : (
          <div className="divide-y divide-border">
            {recent.map((e) => (
              <div
                key={e.hash + e.event}
                className={`flex flex-wrap items-center gap-2 px-4 py-2 text-sm ${e.hash === focusTx ? "bg-accent-soft" : ""}`}
              >
                <Badge tone={e.contract === "EntitlementRegistry" ? "blue" : "green"}>{e.event}</Badge>
                <span>{e.detail}</span>
                <span className="ml-auto font-mono text-xs text-muted" title={e.hash}>
                  #{e.block} · {short(e.hash)} · gas {e.gasUsed}
                </span>
              </div>
            ))}
          </div>
        )}
        <div className="border-t border-border px-4 py-2 text-xs text-muted">
          Contracts:{" "}
          {Object.entries(status.contracts ?? {}).map(([k, v]) => (
            <span key={k} className="mr-3"><b>{k}</b> <span className="font-mono">{short(v, 8)}</span></span>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Strip({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Card className="p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="text-lg font-bold">{value}</div>
    </Card>
  );
}

function Timeline({ events, focus, empty }: { events: LedgerEvent[]; focus: string; empty: string }) {
  if (events.length === 0) return <div className="text-xs text-muted">{empty}</div>;
  return (
    <ol className="flex flex-col gap-2 border-l-2 border-primary/30 pl-3">
      {events.map((e) => (
        <li key={e.hash + e.event} className={`rounded-lg px-2 py-1 ${e.hash === focus ? "bg-accent-soft" : ""}`}>
          <div className="font-medium">{e.detail}</div>
          <div className="font-mono text-xs text-muted" title={e.hash}>
            {e.event} · block {e.block} · {short(e.hash, 14)} · gas {e.gasUsed} · {when(e.timestamp)}
          </div>
        </li>
      ))}
    </ol>
  );
}
