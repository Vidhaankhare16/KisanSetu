// FPO insight board: the 19 registers of Malihabad Awadh FPCL, turned into the
// questions an FPO CEO and a block officer actually need answered.
// Server component: every figure is computed from src/data/malihabad.json.
import Link from "next/link";
import { fpoInsights } from "@/lib/malihabad";
import { inr, pct, fmtDate } from "@/lib/format";
import { Card, Badge, SectionTitle } from "@/components/ui";
import { FpoTabs } from "@/components/FpoTabs";
import { InsightBrief } from "@/components/InsightBrief";

export const metadata = { title: "FPO insights · KisanSetu" };

export default function FpoInsightsPage() {
  const i = fpoInsights();
  const pmfby = i.coverage.find((c) => c.schemeId === "pmfby")!;
  const unpaidLots = i.payments.pending + i.payments.partial;
  const maxQ = i.queries.byCategory[0][1];

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <Card className="flex flex-wrap items-center gap-4 p-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-accent-soft text-2xl">🤝</span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted">FPO (Farmer Producer Organisation)</div>
          <div className="text-lg font-bold">{i.fpo.name}</div>
          <div className="text-xs text-muted">
            {i.fpo.blocks} blocks · {i.fpo.district}, {i.fpo.state} · {i.members.total} members in {i.fpo.villages} villages ·{" "}
            {i.fpo.areaHa} ha · registers as on {fmtDate(i.fpo.dataAsOn)}
          </div>
        </div>
        <FpoTabs />
      </Card>

      {/* Headline numbers */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi value={`${pct(i.members.smallMarginal, i.members.total)}%`} label="members are small or marginal farmers" />
        <Kpi value={pmfby.notEnrolled} label={`members have no crop insurance (${pct(pmfby.notEnrolled, i.members.total)}%)`} tone="danger" />
        <Kpi value={inr(i.payments.pendingValue + i.payments.partialValue)} label={`owed on ${unpaidLots} produce lots not fully paid`} tone="danger" />
        <Kpi value={i.conflictRecords} label="records contradict each other across registers" tone="accent" />
        <Kpi value={i.credit.sma1 + i.credit.overdue} label={`KCC loan accounts under stress, of ${i.credit.accounts}`} tone="accent" />
      </div>

      <InsightBrief />

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Scheme coverage */}
        <Card className="p-4">
          <SectionTitle sub="Eligibility comes from the deterministic rules engine; enrolment from the member register.">
            Who is eligible but not enrolled
          </SectionTitle>
          <div className="flex flex-col gap-4">
            {i.coverage.map((c) => (
              <div key={c.schemeId}>
                <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium">{c.label}</span>
                  <span className="text-xs text-muted">
                    <b className="text-foreground">{c.notEnrolled}</b> not enrolled · {c.enrolled} enrolled
                  </span>
                </div>
                <Meter value={c.enrolled} total={i.members.total} label={`${c.label}: ${c.enrolled} of ${i.members.total} enrolled`} />
                <div className="mt-1 text-[11px] text-muted">
                  {c.eligible < i.members.total ? (
                    <>
                      {c.ineligibleNotEnrolled} of them are not eligible (no land in their own name).{" "}
                      {c.ineligibleEnrolled > 0 && (
                        <span className="text-danger">{c.ineligibleEnrolled} receiving it have no owned plot on record: verify land records. </span>
                      )}
                    </>
                  ) : (
                    "Every member is eligible. "
                  )}
                  {c.conflictRecords > 0 && <span className="text-accent">{c.conflictRecords} approved applications are missing from the register.</span>}
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Priority list */}
        <Card className="flex flex-col overflow-hidden">
          <div className="border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">Highest risk: rainfed and uninsured</span>
              <Badge tone="red">{i.priority.length} members</Badge>
            </div>
            <div className="text-xs text-muted">One failed monsoon wipes out their season. Smallest holdings first.</div>
          </div>
          <div className="max-h-[360px] divide-y divide-border overflow-y-auto">
            {i.priority.map((p) => (
              <Link
                key={p.id}
                href={`/fpo?member=${p.id}`}
                className="flex items-center gap-3 px-4 py-2.5 transition hover:bg-background"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-danger-soft text-xs font-bold text-danger">
                  {p.name.charAt(0)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{p.name}</div>
                  <div className="truncate text-xs text-muted">
                    {p.village} · {p.landHa} ha · {p.crops} · {p.gender === "Female" ? "woman farmer, " : ""}age {p.age}
                  </div>
                </div>
                <span className="text-xs font-medium text-primary">Apply →</span>
              </Link>
            ))}
          </div>
        </Card>

        {/* Payments */}
        <Card className="overflow-hidden">
          <div className="border-b border-border px-4 py-3">
            <div className="text-sm font-semibold">Produce sold, farmers still waiting</div>
            <div className="text-xs text-muted">
              {i.payments.pending} lots unpaid ({inr(i.payments.pendingValue)}) and {i.payments.partial} partly paid (
              {inr(i.payments.partialValue)}) of {i.payments.lots} lots worth {inr(i.payments.totalValue)}.{" "}
              {i.payments.negativeMargin} lots were sold below the procurement cost.
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-background text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2 font-medium">Lot</th>
                  <th className="px-2 py-2 font-medium">Buyer</th>
                  <th className="px-2 py-2 font-medium">Sold</th>
                  <th className="px-4 py-2 text-right font-medium">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {i.payments.oldestUnpaid.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2">
                      <div className="font-medium">{l.commodity}</div>
                      <div className="text-[11px] text-muted">{l.id} · {l.farmers} farmers</div>
                    </td>
                    <td className="px-2 py-2">
                      <div className="text-xs">{l.buyer}</div>
                      <div className="text-[11px] text-muted">{l.buyerType}</div>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-xs">
                      {fmtDate(l.saleDate)}
                      <div>
                        <Badge tone={l.status === "Pending" ? "red" : "saffron"}>{l.status === "Pending" ? "Unpaid" : "Part paid"}</Badge>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-right font-medium">{inr(l.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-border bg-cream px-4 py-2 text-xs text-muted">
            On the KisanSetu ledger every hand-off and payment is a signed, timestamped event, so a delay like this is visible to the farmer too.
          </div>
        </Card>

        {/* Conflicts */}
        <Card className="overflow-hidden">
          <div className="border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">Which record is true?</span>
              <Badge tone="saffron">{i.conflictRecords} conflicts</Badge>
            </div>
            <div className="text-xs text-muted">
              The member register says &ldquo;not enrolled&rdquo;, but the application log shows the same scheme approved. A bank or officer cannot tell which to trust.
            </div>
          </div>
          <div className="max-h-[300px] divide-y divide-border overflow-y-auto">
            {i.conflicts.map((c) => (
              <div key={c.appId} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{c.name} <span className="font-normal text-muted">· {c.village}</span></div>
                  <div className="truncate text-xs text-muted">{c.scheme} · approved {fmtDate(c.decided)} by {c.office}</div>
                </div>
                <div className="shrink-0 text-right text-[11px] leading-tight">
                  <div className="text-danger">Register: No</div>
                  <div className="text-primary">Log: Approved</div>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-border bg-cream px-4 py-2 text-xs text-muted">
            Anchoring each approval as a ledger event gives one record that the FPO, the bank and the department can all verify.
          </div>
        </Card>

        {/* What members ask */}
        <Card className="p-4">
          <SectionTitle sub={`${i.queries.total} helpline questions · ${i.queries.byLanguage.map(([k, v]) => `${k} ${v}`).join(", ")}`}>
            What members ask about
          </SectionTitle>
          <div className="flex flex-col gap-2">
            {i.queries.byCategory.map(([cat, n]) => (
              <div key={cat} className="grid grid-cols-[9.5rem_1fr_2rem] items-center gap-2 text-xs" title={`${cat}: ${n} questions`}>
                <span className="truncate text-muted">{cat}</span>
                <span className="h-3.5 rounded-r-[4px] bg-primary" style={{ width: `${(n / maxQ) * 100}%` }} />
                <span className="text-right font-medium">{n}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">
            Scheme and fertiliser questions lead. Kisan Mitra answers both with the caller&apos;s own Soil Health Card and eligibility.
          </p>
        </Card>

        {/* Credit + applications */}
        <Card className="p-4">
          <SectionTitle sub="Kisan Credit Card accounts held by members, and the FPO's scheme pipeline.">Credit and applications</SectionTitle>
          <div className="grid grid-cols-3 gap-2">
            <Status icon="✓" label="Regular" n={i.credit.regular} tone="text-primary bg-primary-soft" />
            <Status icon="!" label="SMA-1 (early stress)" n={i.credit.sma1} tone="text-accent bg-accent-soft" />
            <Status icon="✕" label="Overdue" n={i.credit.overdue} tone="text-danger bg-danger-soft" />
          </div>
          <p className="mt-2 text-xs text-muted">
            {inr(i.credit.stressedOutstanding)} outstanding on stressed accounts. Verified sales on the ledger give the bank real repayment evidence before it acts.
          </p>
          <div className="mt-4 border-t border-border pt-3">
            <div className="flex flex-wrap gap-2 text-xs">
              {i.applications.byStatus.map(([s, n]) => (
                <Badge key={s} tone={s === "Approved" ? "green" : s === "Rejected" ? "red" : "saffron"}>
                  {s}: {n}
                </Badge>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">
              {i.applications.total} applications filed, {inr(i.applications.approvedValue)} in benefits approved, {i.applications.stuck} still stuck at review or documents.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}

function Kpi({ value, label, tone = "primary" }: { value: React.ReactNode; label: string; tone?: "primary" | "danger" | "accent" }) {
  const color = { primary: "text-primary", danger: "text-danger", accent: "text-accent" }[tone];
  return (
    <Card className="p-4">
      <div className={`text-2xl font-bold ${color}`}>{value}</div>
      <div className="mt-1 text-xs font-medium text-muted">{label}</div>
    </Card>
  );
}

function Meter({ value, total, label }: { value: number; total: number; label: string }) {
  return (
    <div className="flex h-3.5 w-full gap-[2px]" title={label} role="img" aria-label={label}>
      <span className="rounded-l-[4px] bg-primary" style={{ width: `${(value / total) * 100}%` }} />
      <span className="flex-1 rounded-r-[4px] bg-border" />
    </div>
  );
}

function Status({ icon, label, n, tone }: { icon: string; label: string; n: number; tone: string }) {
  return (
    <div className={`rounded-xl p-3 ${tone}`}>
      <div className="flex items-center gap-1.5 text-xl font-bold">
        <span className="text-sm">{icon}</span>
        {n}
      </div>
      <div className="text-[11px] font-medium">{label}</div>
    </div>
  );
}
