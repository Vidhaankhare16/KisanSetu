"use client";
import { useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

// FPO purchase desk on the ledger, in four steps:
//   1. Farmer verification   (DID lookup in OilseedValueChain, register if new)
//   2. FPO purchase entry    (fpoPurchase: batch hash + farmer DID + SHA-256 of the record)
//   3. Transaction result    (read back from the node; QR opens it on the ledger page)
//   4. Farmer credit NFT     (FarmerCreditNFT.mintCreditProfile from KCC and yield records)
// Every hash, block and gas figure shown comes from the node's receipts.

type MemberLite = { id: string; name: string; village: string };
type Verify = {
  member: { id: string; name: string; village: string; block: string; district: string; landAcres: number; crops: string; kcc: string; status: string };
  did: string; registered: boolean; registeredAt: number; tokenId: number | null; purchases: number;
};
type Tx = { hash: string; block: number; gasUsed: string; timestamp: number; event: string; contract: string };
type Entry = { tx: Tx; record: Record<string, string | number>; recordHash: string; batchHash: string };
type Card = {
  tokenId: number; owner: string; contract: string; stateCode: number; districtCode: number;
  avgYieldKgPerAcre: number; yieldIndex: number; totalDisbursed: number; totalRepaid: number;
  onTime: number; late: number; defaults: number; trustMetric: number; incentiveScore: number; updated: number;
};
type Preview = { trustMetric: number; incentiveScore: number; avgYieldKgPerAcre: number; yieldIndex: number; totalDisbursed: number; totalRepaid: number; onTime: number; late: number; defaults: number };

const RATES: Record<string, number> = { tractor: 18, tempo: 22, truck: 35 };
const OILSEEDS = ["Mustard", "Groundnut", "Soybean", "Sunflower", "Sesame", "Linseed"];
const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const short = (s: string, n = 10) => (s.length > 2 * n ? `${s.slice(0, n + 2)}…${s.slice(-n)}` : s);

async function api<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `ledger returned ${res.status}`);
  return data as T;
}

function newBatchId() {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return `MAF-B-${ymd}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function Section({ n, title, children, right }: { n: number; title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-5 shadow-md ring-1 ring-emerald-900/5 sm:p-6">
      <div className="mb-5 flex items-center gap-3 border-b-[3px] border-emerald-600 pb-3">
        <h2 className="text-lg font-bold text-emerald-900">{n}. {title}</h2>
        <div className="ml-auto">{right}</div>
      </div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-emerald-950">{label}</span>
      {children}
    </label>
  );
}

const inputCls = "rounded-lg border-2 border-emerald-100 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-500";

export function PurchaseDesk({ members, prices }: { members: MemberLite[]; prices: Record<string, number> }) {
  const [q, setQ] = useState("MAF-0109");
  const [farmer, setFarmer] = useState<Verify | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<{ step: number; text: string } | null>(null);
  const [regTx, setRegTx] = useState<Tx | null>(null);

  const [batchId, setBatchId] = useState("");
  const [method, setMethod] = useState("organic");
  const [landAcres, setLandAcres] = useState(1);
  const [crop, setCrop] = useState("Mustard");
  const [qtyKg, setQtyKg] = useState(500);
  const [pricePerKg, setPricePerKg] = useState(56);
  const [transport, setTransport] = useState("tractor");
  const [distanceKm, setDistanceKm] = useState(12);
  const [entry, setEntry] = useState<Entry | null>(null);

  const [card, setCard] = useState<Card | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mintTx, setMintTx] = useState<Tx | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    // Client-only values (window origin, a fresh batch ID) set after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrigin(window.location.origin);
    setBatchId(newBatchId());
  }, []);

  const crops = useMemo(() => {
    const own = (farmer?.member.crops ?? "").split(",").map((c) => c.trim()).filter(Boolean);
    return Array.from(new Set([...own, ...OILSEEDS]));
  }, [farmer]);

  const productCost = qtyKg * pricePerKg;
  const transportCost = distanceKm * (RATES[transport] ?? 25);

  async function verify() {
    setBusy("verify"); setErr(null); setRegTx(null); setEntry(null); setMintTx(null);
    try {
      const v = await api<Verify>(`/api/ledger?view=verify&q=${encodeURIComponent(q)}`);
      setFarmer(v);
      setLandAcres(Math.max(0.1, +(v.member.landAcres || 1).toFixed(2)));
      const first = v.member.crops.split(",")[0]?.trim() || "Mustard";
      setCrop(first);
      if (prices[first]) setPricePerKg(+(prices[first] / 100).toFixed(2));
      const c = await api<{ card: Card | null; preview: Preview | null }>(`/api/ledger?view=credit&id=${v.member.id}`);
      setCard(c.card); setPreview(c.preview);
    } catch (e) {
      setFarmer(null);
      setErr({ step: 1, text: e instanceof Error ? e.message : String(e) });
    } finally { setBusy(null); }
  }

  async function register() {
    if (!farmer) return;
    setBusy("register"); setErr(null);
    try {
      const { tx } = await api<{ tx: Tx }>("/api/ledger", { action: "register", memberId: farmer.member.id });
      setRegTx(tx);
      setFarmer({ ...farmer, registered: true, registeredAt: tx.timestamp });
    } catch (e) { setErr({ step: 1, text: e instanceof Error ? e.message : String(e) }); }
    finally { setBusy(null); }
  }

  async function submit() {
    if (!farmer) return;
    setBusy("entry"); setErr(null);
    try {
      const out = await api<Entry>("/api/ledger", {
        action: "entry",
        entry: { memberId: farmer.member.id, batchId, method, landAcres, crop, qtyKg, pricePerKg, transport, distanceKm },
      });
      setEntry(out);
      setFarmer({ ...farmer, purchases: farmer.purchases + 1 });
      setBatchId(newBatchId());
      setTimeout(() => document.getElementById("tx-result")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (e) { setErr({ step: 2, text: e instanceof Error ? e.message : String(e) }); }
    finally { setBusy(null); }
  }

  async function mint() {
    if (!farmer) return;
    setBusy("mint"); setErr(null);
    try {
      const out = await api<{ tx: Tx; card: Card }>("/api/ledger", { action: "mint", memberId: farmer.member.id });
      setMintTx(out.tx); setCard(out.card);
    } catch (e) { setErr({ step: 4, text: e instanceof Error ? e.message : String(e) }); }
    finally { setBusy(null); }
  }

  const errLine = (step: number) =>
    err?.step === step ? <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err.text}</p> : null;

  const lastTx = entry?.tx ?? regTx ?? mintTx;

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Farmer verification */}
      <Section n={1} title="Farmer Verification">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Field label="Member ID or name">
              <input list="ks-members" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && verify()} className={inputCls} placeholder="MAF-0109 or a farmer's name" />
              <datalist id="ks-members">
                {members.map((m) => <option key={m.id} value={m.id}>{m.name} · {m.village}</option>)}
              </datalist>
            </Field>
          </div>
          <button onClick={verify} disabled={!!busy} className="rounded-full bg-gradient-to-r from-emerald-600 to-green-700 px-7 py-3 text-sm font-bold text-white shadow-md transition hover:shadow-lg disabled:opacity-50">
            {busy === "verify" ? "Verifying…" : "Verify Farmer"}
          </button>
        </div>
        {farmer && (
          <div className={`mt-4 rounded-xl border-l-4 p-4 ${farmer.registered ? "border-emerald-600 bg-emerald-50" : "border-amber-500 bg-amber-50"}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-slate-900">{farmer.member.name}</span>
              <span className="text-sm text-slate-600">· {farmer.member.id} · {farmer.member.village}, {farmer.member.block}</span>
              <span className={`ml-auto rounded-full px-3 py-1 text-xs font-bold ${farmer.registered ? "bg-emerald-600 text-white" : "bg-amber-500 text-white"}`}>
                {farmer.registered ? "✓ Verified on ledger" : "Not on ledger yet"}
              </span>
            </div>
            <div className="mt-3 grid gap-2 text-sm sm:grid-cols-4">
              <div><div className="text-xs text-slate-500">Land</div><div className="font-semibold">{farmer.member.landAcres} acres</div></div>
              <div><div className="text-xs text-slate-500">Crops</div><div className="font-semibold">{farmer.member.crops}</div></div>
              <div><div className="text-xs text-slate-500">Purchases on ledger</div><div className="font-semibold">{farmer.purchases}</div></div>
              <div><div className="text-xs text-slate-500">Credit NFT</div><div className="font-semibold">{card ? `Token #${card.tokenId}` : "Not minted"}</div></div>
            </div>
            <div className="mt-3 rounded-lg bg-white/70 px-3 py-2 font-mono text-xs break-all text-slate-700" title="HMAC-SHA256 of the member ID with the FPO's secret key">
              Farmer DID: {farmer.did}
            </div>
            {!farmer.registered && (
              <button onClick={register} disabled={!!busy} className="mt-3 rounded-full bg-amber-500 px-5 py-2 text-sm font-bold text-white hover:bg-amber-600 disabled:opacity-50">
                {busy === "register" ? "Registering…" : "Register farmer on ledger"}
              </button>
            )}
            {regTx && <p className="mt-2 text-xs text-emerald-800">✓ {regTx.event} · block {regTx.block} · {short(regTx.hash)}</p>}
          </div>
        )}
        {errLine(1)}
      </Section>

      {/* 2. FPO purchase entry */}
      <Section n={2} title="FPO Purchase Entry">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Batch ID">
            <div className="flex gap-2">
              <input value={batchId} onChange={(e) => setBatchId(e.target.value)} className={`${inputCls} flex-1 font-mono`} />
              <button onClick={() => setBatchId(newBatchId())} className="rounded-lg border-2 border-emerald-100 px-3 text-sm text-emerald-800 hover:border-emerald-400" title="New batch ID">↻</button>
            </div>
          </Field>
          <Field label="Growing Method">
            <select value={method} onChange={(e) => setMethod(e.target.value)} className={inputCls}>
              <option value="organic">Organic</option>
              <option value="natural">Natural farming</option>
              <option value="conventional">Conventional</option>
              <option value="chemical">Chemical</option>
            </select>
          </Field>
          <Field label="Land Area (acres)">
            <input type="number" min={0.1} step={0.1} value={landAcres} onChange={(e) => setLandAcres(+e.target.value)} className={inputCls} />
          </Field>
          <Field label="Crop Type">
            <select value={crop} onChange={(e) => { setCrop(e.target.value); if (prices[e.target.value]) setPricePerKg(+(prices[e.target.value] / 100).toFixed(2)); }} className={inputCls}>
              {crops.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Quantity (kg)">
            <input type="number" min={1} value={qtyKg} onChange={(e) => setQtyKg(+e.target.value)} className={inputCls} />
          </Field>
          <Field label={`Price per kg (₹)${prices[crop] ? ` · mandi ₹${prices[crop]}/q` : ""}`}>
            <input type="number" min={0.5} step={0.5} value={pricePerKg} onChange={(e) => setPricePerKg(+e.target.value)} className={inputCls} />
          </Field>
          <Field label="Transport Method">
            <select value={transport} onChange={(e) => setTransport(e.target.value)} className={inputCls}>
              <option value="tractor">Tractor trolley (₹18/km)</option>
              <option value="tempo">Tempo (₹22/km)</option>
              <option value="truck">Truck (₹35/km)</option>
            </select>
          </Field>
          <Field label="Travel Distance (km)">
            <input type="number" min={0} value={distanceKm} onChange={(e) => setDistanceKm(+e.target.value)} className={inputCls} />
          </Field>
        </div>

        <div className="mt-5 rounded-xl bg-gradient-to-br from-emerald-50 to-green-100 p-4">
          <div className="mb-2 text-sm font-bold text-emerald-900">Cost Breakdown</div>
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div className="rounded-lg bg-white p-3"><div className="text-xs text-slate-500">Product cost</div><div className="text-lg font-bold">{inr(productCost)}</div></div>
            <div className="rounded-lg bg-white p-3"><div className="text-xs text-slate-500">Transport cost</div><div className="text-lg font-bold">{inr(transportCost)}</div></div>
            <div className="rounded-lg bg-emerald-700 p-3 text-white"><div className="text-xs text-emerald-100">Total</div><div className="text-lg font-bold">{inr(productCost + transportCost)}</div></div>
          </div>
        </div>

        <details className="mt-4 rounded-xl border border-emerald-100 p-3 text-sm">
          <summary className="cursor-pointer font-semibold text-emerald-900">Record preview (kept off-chain; its SHA-256 goes into the transaction)</summary>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-emerald-200">{JSON.stringify({
            batchId, farmerDID: farmer?.did ?? "(verify a farmer first)", method, landAcres, crop, qtyKg, pricePerKg, transport, distanceKm,
            productCost: Math.round(productCost), transportCost: Math.round(transportCost), totalCost: Math.round(productCost + transportCost),
          }, null, 2)}</pre>
        </details>

        <div className="mt-5 flex justify-center">
          <button onClick={submit} disabled={!!busy || !farmer?.registered} className="rounded-full bg-gradient-to-r from-emerald-600 to-green-700 px-12 py-3.5 text-base font-bold text-white shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl disabled:translate-y-0 disabled:opacity-50">
            {busy === "entry" ? "Writing to ledger…" : "Submit Purchase"}
          </button>
        </div>
        {!farmer?.registered && <p className="mt-2 text-center text-xs text-slate-500">Verify a registered farmer in step 1 to submit.</p>}
        {errLine(2)}
      </Section>

      {/* 3. Transaction result */}
      <div id="tx-result">
        <Section n={3} title="Transaction Result" right={lastTx && <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white">✓ Confirmed</span>}>
          {lastTx ? (
            <div className="flex flex-col gap-5 md:flex-row">
              <div className="grid flex-1 gap-2 text-sm">
                {[
                  ["Event", `${lastTx.event} (${lastTx.contract})`],
                  ["Transaction hash", lastTx.hash],
                  ["Block", String(lastTx.block)],
                  ["Gas used", Number(lastTx.gasUsed).toLocaleString("en-IN")],
                  ["Time", new Date(lastTx.timestamp).toLocaleString("en-IN")],
                  ...(entry && lastTx === entry.tx ? [
                    ["Batch", `${entry.record.batchId} · ${entry.record.crop} · ${entry.record.qtyKg} kg · ${inr(+entry.record.totalCost)}`],
                    ["Batch hash", entry.batchHash],
                    ["Record SHA-256", entry.recordHash],
                  ] : []),
                ].map(([k, v]) => (
                  <div key={k} className="flex flex-col gap-0.5 border-b border-slate-100 pb-2 sm:flex-row sm:gap-3">
                    <span className="w-36 shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-500">{k}</span>
                    <span className="font-mono text-xs break-all text-slate-800">{v}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-col items-center gap-2 rounded-xl bg-emerald-50 p-4">
                <QRCodeSVG value={`${origin}/fpo/ledger?tx=${lastTx.hash}`} size={148} fgColor="#064e3b" />
                <span className="text-xs text-slate-600">Scan to open on the ledger</span>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Submit a purchase or mint a credit NFT; the receipt from the node appears here.</p>
          )}
        </Section>
      </div>

      {/* 4. Farmer credit NFT */}
      <Section n={4} title="Farmer Credit NFT">
        {!farmer ? (
          <p className="text-sm text-slate-500">Verify a farmer to see their credit profile.</p>
        ) : card ? (
          <CreditCard card={card} name={farmer.member.name} village={farmer.member.village} />
        ) : (
          <div className="flex flex-col gap-4 md:flex-row md:items-center">
            <div className="flex-1 text-sm text-slate-700">
              <p>
                <b>{farmer.member.name}</b> has no credit NFT yet. It is minted from the FPO&apos;s KCC register and the
                member&apos;s yields, and lenders can verify it on the ledger without seeing the farmer&apos;s name.
              </p>
              {preview && (
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-emerald-50 p-2"><div className="text-xl font-bold text-emerald-800">{preview.trustMetric}/10</div><div className="text-xs text-slate-500">Trust score</div></div>
                  <div className="rounded-lg bg-emerald-50 p-2"><div className="text-xl font-bold text-emerald-800">{preview.incentiveScore}</div><div className="text-xs text-slate-500">Incentive score</div></div>
                  <div className="rounded-lg bg-emerald-50 p-2"><div className="text-xl font-bold text-emerald-800">{preview.yieldIndex}</div><div className="text-xs text-slate-500">Yield index</div></div>
                </div>
              )}
            </div>
            <button onClick={mint} disabled={!!busy || !farmer.registered} className="rounded-full bg-gradient-to-r from-amber-500 to-orange-600 px-8 py-3 text-sm font-bold text-white shadow-md hover:shadow-lg disabled:opacity-50">
              {busy === "mint" ? "Minting…" : "⬡ Mint Credit NFT"}
            </button>
          </div>
        )}
        {errLine(4)}
      </Section>
    </div>
  );
}

function CreditCard({ card, name, village }: { card: Card; name: string; village: string }) {
  const repaidPct = card.totalDisbursed ? Math.round((100 * card.totalRepaid) / card.totalDisbursed) : 0;
  return (
    <div className="grid gap-5 md:grid-cols-[1.1fr_1fr]">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-800 via-green-700 to-emerald-950 p-6 text-white shadow-xl">
        <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
        <div className="absolute -bottom-16 -left-10 h-48 w-48 rounded-full bg-amber-300/10" />
        <div className="relative flex items-start justify-between">
          <div>
            <div className="text-xs uppercase tracking-[0.2em] text-emerald-200">Farmer Credit NFT</div>
            <div className="mt-1 text-2xl font-bold">{name}</div>
            <div className="text-sm text-emerald-100">{village} · Malihabad</div>
          </div>
          <div className="rounded-xl bg-white/15 px-3 py-2 text-center">
            <div className="text-[10px] uppercase text-emerald-100">Token ID</div>
            <div className="text-2xl font-black">#{card.tokenId}</div>
          </div>
        </div>
        <div className="relative mt-6 flex items-center gap-6">
          <div className="grid h-24 w-24 place-items-center rounded-full" style={{ background: `conic-gradient(#fbbf24 ${card.trustMetric * 36}deg, rgba(255,255,255,0.15) 0)` }}>
            <div className="grid h-[76px] w-[76px] place-items-center rounded-full bg-emerald-900">
              <div className="text-center leading-none"><div className="text-2xl font-black">{card.trustMetric}</div><div className="text-[10px] text-emerald-200">/ 10 trust</div></div>
            </div>
          </div>
          <div className="flex-1">
            <div className="flex justify-between text-xs text-emerald-100"><span>Incentive score</span><span className="font-bold text-white">{card.incentiveScore}/100</span></div>
            <div className="mt-1 h-2 rounded-full bg-white/15"><div className="h-2 rounded-full bg-amber-400" style={{ width: `${card.incentiveScore}%` }} /></div>
            <div className="mt-3 flex justify-between text-xs text-emerald-100"><span>Repayment progress</span><span className="font-bold text-white">{repaidPct}%</span></div>
            <div className="mt-1 h-2 rounded-full bg-white/15"><div className="h-2 rounded-full bg-emerald-300" style={{ width: `${repaidPct}%` }} /></div>
          </div>
        </div>
        <div className="relative mt-6 flex items-center justify-between text-xs text-emerald-100">
          <span>⬡ Verified on the KisanSetu ledger</span>
          <span className="font-mono">{short(card.contract, 6)}</span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm">
        {[
          ["Total loans (KCC)", inr(card.totalDisbursed)],
          ["Repaid", inr(card.totalRepaid)],
          ["On-time repayments", String(card.onTime)],
          ["Late / Defaults", `${card.late} / ${card.defaults}`],
          ["Avg yield", `${card.avgYieldKgPerAcre} kg/acre`],
          ["Yield index", `${card.yieldIndex} (district = 100)`],
          ["State / District code", `${card.stateCode} / ${card.districtCode}`],
          ["Updated", new Date(card.updated).toLocaleDateString("en-IN")],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-emerald-50 p-3">
            <div className="text-xs text-slate-500">{k}</div>
            <div className="font-bold text-slate-900">{v}</div>
          </div>
        ))}
        <div className="col-span-2 rounded-xl bg-slate-50 p-3 font-mono text-[11px] break-all text-slate-600">Holder: {card.owner}</div>
      </div>
    </div>
  );
}
