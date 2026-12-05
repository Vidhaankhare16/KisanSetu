// Malihabad Awadh FPCL: our 168-member FPO dataset (19 registers, joined).
// Server-side only. Source: scripts/import_malihabad.py -> src/data/malihabad.json
// (identifiers such as phone, PAN, GSTIN and account numbers are removed at import).
import "server-only";
import raw from "@/data/malihabad.json";
import { evaluateSchemes, type EligibilityProfile } from "./schemes";
import type { Farmer, District, SoilType, WaterSource } from "./types";

type YesNo = "Yes" | "No";

export interface Member {
  id: string; name: string; gender: "Male" | "Female"; age: number; category: string;
  village: string; block: string; district: string; lat: number; lon: number;
  language: string; landHa: number; holdingClass: string; plots: number; soil: string;
  irrigation: string; crops: string; kcc: YesNo; pmKisan: YesNo; shc: YesNo; pmfby: YesNo;
  livestock: string; joined: string; status: "Active" | "Dormant";
}
export interface Parcel { id: string; memberId: string; areaHa: number; soil: string; situation: string; irrigationSource: string; irrigationStatus: string; tenure: "Owned" | "Share-cropped" | "Leased-in" }
export interface SoilCard { memberId: string; sampled: string; lab: string; soil: string; landType: string; pH: number; ec: number; oc: number; ocRating: string; n: number; nRating: string; p: number; pRating: string; k: number; kRating: string; s: number; zn: number; znRating: string; b: number; recommendation: string }
export interface Cultivation { id: string; season: string; seasonType: string; memberId: string; crop: string; variety: string; areaHa: number; yieldQha: number; productionQ: number; cost: number; gross: number; net: number; channel: string; pest: string }
export interface YieldRow { season: string; crop: string; farmers: number; areaHa: number; yieldQha: number; districtYieldQha: number; gapPct: number; netIncome: number }
export interface Lot { id: string; date: string; commodity: string; grade: string; farmers: number; qtyQ: number; procRate: number; procValue: number; buyer: string; buyerType: string; saleDate: string | null; saleRate: number; saleValue: number; margin: number; marginPct: number; storage: string; transport: string; paymentStatus: "Paid" | "Pending" | "Partially paid"; tradeMode: string }
export interface MandiPrice { date: string; month: string; commodity: string; mandi: string; modal: number; msp: number | null }
export interface WeatherRow { period: string; rainMm: number; normalMm: number; departurePct: number; category: string; advisory: string }
export interface SchemeApp { id: string; applied: string; memberId: string; scheme: string; benefit: string; route: string; status: "Approved" | "Under review" | "Pending documents" | "Rejected"; decided: string | null; amount: number | null; office: string }
export interface Credit { memberId: string; bank: string; sanctioned: string; limit: number; outstanding: number; status: "Regular" | "SMA-1" | "Overdue"; purpose: string }
export interface FarmerQuery { id: string; date: string; memberId: string; language: string; category: string; summary: string }
export interface InputSale { id: string; date: string; memberId: string; category: string; item: string; value: number; saving: number; paymentMode: string }

export interface Dataset {
  fpo: Record<string, string | number>;
  members: Member[];
  villages: { village: string; block: string; lat: number; lon: number; members: number; women: number; areaHa: number; avgHoldingHa: number; topCrops: string }[];
  parcels: Parcel[];
  soilCards: SoilCard[];
  cultivation: Cultivation[];
  yieldSummary: YieldRow[];
  inputs: InputSale[];
  lots: Lot[];
  mandiPrices: MandiPrice[];
  weather: WeatherRow[];
  applications: SchemeApp[];
  credit: Credit[];
  queries: FarmerQuery[];
  trainings: { date: string; topic: string; agency: string; participants: number; women: number }[];
}

export const DATA = raw as unknown as Dataset;
export const FPO_ID = "malihabad-awadh";

const by = <T extends { memberId: string }>(rows: T[]) => {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(r.memberId, [...(m.get(r.memberId) ?? []), r]);
  return m;
};
const PARCELS = by(DATA.parcels);
const SOIL = by(DATA.soilCards);
const CULT = by(DATA.cultivation);
const APPS = by(DATA.applications);
const CREDIT = by(DATA.credit);
const QUERIES = by(DATA.queries);

export const getMember = (id: string) => DATA.members.find((m) => m.id === id) ?? null;

// ---------------------------------------------------------------------------
// Scheme coverage: the four schemes every member should have, mapped to the
// member register flag and the scheme name used in the application log.
// ---------------------------------------------------------------------------
export const CORE_SCHEMES = [
  { id: "pmfby", label: "Crop insurance (PMFBY)", flag: "pmfby", logName: "Pradhan Mantri Fasal Bima Yojana (PMFBY)" },
  { id: "soil-health-card", label: "Soil Health Card", flag: "shc", logName: "Soil Health Card Scheme" },
  { id: "kcc", label: "Kisan Credit Card", flag: "kcc", logName: "Kisan Credit Card (KCC)" },
  { id: "pm-kisan", label: "PM-KISAN", flag: "pmKisan", logName: "PM-KISAN" },
] as const;
export type CoreSchemeId = (typeof CORE_SCHEMES)[number]["id"];

/** Eligibility profile built from the registers, not from self-declaration. */
export function eligibilityProfile(m: Member): EligibilityProfile {
  const parcels = PARCELS.get(m.id) ?? [];
  const owned = parcels.some((p) => p.tenure === "Owned");
  const cult = CULT.get(m.id) ?? [];
  const paddyKharif = cult.some((c) => c.seasonType === "Kharif" && c.crop === "Paddy");
  const anyRabi = cult.some((c) => c.seasonType === "Rabi");
  const landAcres = +(m.landHa * 2.471).toFixed(2);
  const cls = m.holdingClass.toLowerCase();
  return {
    farmerType: !owned ? "sharecropper" : cls.startsWith("marginal") ? "marginal" : cls.startsWith("small") ? "small" : "large",
    landAcres,
    isFPOMember: true,
    isInCluster: /mustard/i.test(m.crops),
    hasRiceFallow: paddyKharif && !anyRabi,
    isRegistered: owned,
    category: m.category === "SC" ? "sc" : m.category === "ST" ? "st" : "general",
    gender: m.gender === "Female" ? "female" : "male",
    district: m.district,
    hasBankLoan: m.kcc === "Yes",
  };
}

export interface CoverageRow {
  schemeId: CoreSchemeId; label: string;
  eligible: number;          // by the rules engine
  enrolled: number;          // register flag says Yes
  gap: string[];             // eligible, register says No, no approved application
  conflicts: string[];       // members whose register says No while the application log shows Approved
  conflictRecords: number;   // the approved application records behind those conflicts
  notEnrolled: number;       // register says No
  ineligibleNotEnrolled: number; // register says No and the rules say not eligible
  ineligibleEnrolled: number;    // register says Yes but the rules say not eligible: verify
}

export function coverage(): CoverageRow[] {
  return CORE_SCHEMES.map((s) => {
    let eligible = 0, enrolled = 0;
    const gap: string[] = [], conflicts: string[] = [];
    let conflictRecords = 0, notEnrolled = 0, ineligibleNotEnrolled = 0, ineligibleEnrolled = 0;
    for (const m of DATA.members) {
      const res = evaluateSchemes(eligibilityProfile(m)).find((x) => x.scheme.id === s.id)!;
      if (res.result.eligible) eligible++;
      const flag = m[s.flag] === "Yes";
      if (flag) { enrolled++; if (!res.result.eligible) ineligibleEnrolled++; continue; }
      notEnrolled++;
      if (!res.result.eligible) ineligibleNotEnrolled++;
      const approved = (APPS.get(m.id) ?? []).filter((a) => a.scheme === s.logName && a.status === "Approved").length;
      if (approved) { conflicts.push(m.id); conflictRecords += approved; }
      else if (res.result.eligible) gap.push(m.id);
    }
    return { schemeId: s.id, label: s.label, eligible, enrolled, gap, conflicts, conflictRecords, notEnrolled, ineligibleNotEnrolled, ineligibleEnrolled };
  });
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const count = <T,>(xs: T[], key: (x: T) => string) => {
  const m: Record<string, number> = {};
  for (const x of xs) m[key(x)] = (m[key(x)] ?? 0) + 1;
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
};

/** Everything the FPO insight board shows, computed from the registers. */
export function fpoInsights() {
  const members = DATA.members;
  const cov = coverage();
  const rainfedUninsured = members.filter((m) => m.irrigation === "Rainfed" && m.pmfby === "No");

  const unpaid = DATA.lots.filter((l) => l.paymentStatus !== "Paid");
  const credit = DATA.credit;
  const apps = DATA.applications;
  const below = DATA.yieldSummary.filter((y) => y.gapPct < 0).sort((a, b) => a.gapPct - b.gapPct);

  return {
    fpo: {
      name: String(DATA.fpo.name), shortName: String(DATA.fpo.shortName),
      blocks: String(DATA.fpo.blocks), district: String(DATA.fpo.district), state: String(DATA.fpo.state),
      villages: DATA.villages.length, areaHa: Number(DATA.fpo.areaHa), dataAsOn: String(DATA.fpo.dataAsOn),
      turnover: Number(DATA.fpo.turnover2425),
    },
    members: {
      total: members.length,
      active: members.filter((m) => m.status === "Active").length,
      women: members.filter((m) => m.gender === "Female").length,
      smallMarginal: members.filter((m) => /^(Marginal|Small)/.test(m.holdingClass)).length,
      marginal: members.filter((m) => m.holdingClass.startsWith("Marginal")).length,
      rainfed: members.filter((m) => m.irrigation === "Rainfed").length,
      byLanguage: count(members, (m) => m.language),
    },
    coverage: cov,
    conflictRecords: sum(cov.map((c) => c.conflictRecords)),
    priority: rainfedUninsured
      .sort((a, b) => a.landHa - b.landHa)
      .map((m) => ({ id: m.id, name: m.name, gender: m.gender, age: m.age, village: m.village, landHa: m.landHa, crops: m.crops, holdingClass: m.holdingClass })),
    payments: {
      lots: DATA.lots.length,
      paid: DATA.lots.filter((l) => l.paymentStatus === "Paid").length,
      pending: unpaid.filter((l) => l.paymentStatus === "Pending").length,
      partial: unpaid.filter((l) => l.paymentStatus === "Partially paid").length,
      pendingValue: sum(unpaid.filter((l) => l.paymentStatus === "Pending").map((l) => l.procValue)),
      partialValue: sum(unpaid.filter((l) => l.paymentStatus === "Partially paid").map((l) => l.procValue)),
      totalValue: sum(DATA.lots.map((l) => l.procValue)),
      negativeMargin: DATA.lots.filter((l) => l.margin < 0).length,
      oldestUnpaid: unpaid
        .filter((l) => l.saleDate)
        .sort((a, b) => (a.saleDate! < b.saleDate! ? -1 : 1))
        .slice(0, 6)
        .map((l) => ({ id: l.id, commodity: l.commodity, buyer: l.buyer, buyerType: l.buyerType, saleDate: l.saleDate, value: l.procValue, status: l.paymentStatus, farmers: l.farmers })),
      byBuyerType: count(unpaid, (l) => l.buyerType),
    },
    credit: {
      accounts: credit.length,
      regular: credit.filter((c) => c.status === "Regular").length,
      sma1: credit.filter((c) => c.status === "SMA-1").length,
      overdue: credit.filter((c) => c.status === "Overdue").length,
      stressedOutstanding: sum(credit.filter((c) => c.status !== "Regular").map((c) => c.outstanding)),
    },
    applications: {
      total: apps.length,
      byStatus: count(apps, (a) => a.status),
      approvedValue: sum(apps.filter((a) => a.status === "Approved").map((a) => a.amount ?? 0)),
      stuck: apps.filter((a) => a.status === "Pending documents" || a.status === "Under review").length,
    },
    queries: {
      total: DATA.queries.length,
      byCategory: count(DATA.queries, (q) => q.category),
      byLanguage: count(DATA.queries, (q) => q.language),
    },
    yieldGaps: below.slice(0, 5),
    cropsAboveDistrict: DATA.yieldSummary.length - below.length,
    cropsTracked: DATA.yieldSummary.length,
    conflicts: cov.flatMap((c) => {
      const s = CORE_SCHEMES.find((x) => x.id === c.schemeId)!;
      return c.conflicts.flatMap((id) =>
        (APPS.get(id) ?? [])
          .filter((a) => a.scheme === s.logName && a.status === "Approved")
          .map((a) => {
            const m = getMember(id)!;
            return { appId: a.id, memberId: id, name: m.name, village: m.village, scheme: s.label, decided: a.decided, office: a.office };
          }),
      );
    }),
  };
}
export type FpoInsights = ReturnType<typeof fpoInsights>;

// ---------------------------------------------------------------------------
// One joined record per member: what Kisan Mitra and the dashboards read.
// ---------------------------------------------------------------------------
export function memberRecord(id: string) {
  const m = getMember(id);
  if (!m) return null;
  const soil = (SOIL.get(id) ?? []).sort((a, b) => (a.sampled < b.sampled ? 1 : -1))[0] ?? null;
  const cult = (CULT.get(id) ?? []).sort((a, b) => (a.season < b.season ? 1 : -1));
  const schemes = evaluateSchemes(eligibilityProfile(m));
  return {
    member: m,
    parcels: PARCELS.get(id) ?? [],
    soil,
    cultivation: cult,
    applications: APPS.get(id) ?? [],
    credit: CREDIT.get(id)?.[0] ?? null,
    queries: (QUERIES.get(id) ?? []).sort((a, b) => (a.date < b.date ? 1 : -1)),
    eligibility: schemes.map((s) => ({ id: s.scheme.id, name: s.scheme.shortName, eligible: s.result.eligible, reason: s.result.reason })),
  };
}
export type MemberRecord = NonNullable<ReturnType<typeof memberRecord>>;

// ---------------------------------------------------------------------------
// Members as app Farmers. No phone numbers: members are addressed by member ID
// in the in-app inbox; real SMS goes only to numbers entered by the user.
// ---------------------------------------------------------------------------
const SOIL_TYPE: Record<string, SoilType> = {
  Loam: "loamy", "Silty loam": "loamy", "Clay loam": "clay", "Sandy loam": "sandy", "Sandy loam (sodic patch)": "sandy",
};
function water(irrigation: string): WaterSource {
  if (/rainfed/i.test(irrigation)) return "rainfed";
  if (/canal/i.test(irrigation)) return "canal";
  if (/pond|reservoir/i.test(irrigation)) return "tank";
  return "borewell";
}

export function toFarmer(m: Member): Farmer {
  return {
    id: m.id,
    name: m.name,
    phone: "",
    village: m.village,
    district: m.district,
    landAcres: +(m.landHa * 2.471).toFixed(2),
    soilType: SOIL_TYPE[m.soil] ?? "alluvial",
    waterSource: water(m.irrigation),
    crops: m.crops.split(",").map((c) => c.trim()).filter(Boolean),
    lang: "hi",
    fpoId: FPO_ID,
    registeredBy: "fpo",
    createdAt: Date.parse(m.joined),
    category: m.category === "SC" ? "sc" : m.category === "ST" ? "st" : "general",
    gender: m.gender === "Female" ? "female" : "male",
    eligibility: eligibilityProfile(m),
    memberId: m.id,
    block: m.block,
    landHa: m.landHa,
    irrigation: m.irrigation,
    soilLabel: m.soil,
  };
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const LUCKNOW: District = {
  id: "lucknow",
  name: "Lucknow",
  state: "Uttar Pradesh",
  lat: +avg(DATA.villages.map((v) => v.lat)).toFixed(4),
  lon: +avg(DATA.villages.map((v) => v.lon)).toFixed(4),
  soilProfile: `${DATA.fpo.zone}; loam and clay loam with sodic (usar) patches`,
};
