// Server-side data access helpers.
// Member farmers, the FPO and the district come from the Malihabad registers
// (src/lib/malihabad.ts); farmers who self-register by app or phone, plus all
// live activity (queries, applications, SMS), live in the document store.
import "server-only";
import { db, COL } from "./firestore";
import { DATA, FPO_ID, toFarmer, LUCKNOW } from "./malihabad";
import type { Farmer, Query, District } from "./types";

async function all<T>(col: string): Promise<T[]> {
  const snap = await db.collection(col).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
}

const MEMBERS: Farmer[] = DATA.members.map(toFarmer);
const MEMBER_BY_ID = new Map(MEMBERS.map((f) => [f.id, f]));

export async function getFarmers(): Promise<Farmer[]> {
  const registered = await all<Farmer>(COL.farmers).catch(() => []);
  return [...MEMBERS, ...registered.filter((f) => !MEMBER_BY_ID.has(f.id))];
}

export async function getDistricts(): Promise<District[]> {
  const stored = await all<District>(COL.districts).catch(() => []);
  return [LUCKNOW, ...stored.filter((d) => d.name !== LUCKNOW.name)];
}

export async function getFpos() {
  const stored = await all<{ id: string; name: string; district: string; staff: string }>(COL.fpos).catch(() => []);
  const own = { id: FPO_ID, name: String(DATA.fpo.shortName), district: String(DATA.fpo.district), staff: `CEO ${DATA.fpo.ceo}` };
  return [own, ...stored.filter((f) => f.id !== FPO_ID)];
}

export async function getFarmer(id: string): Promise<Farmer | null> {
  const member = MEMBER_BY_ID.get(id);
  if (member) return member;
  const d = await db.collection(COL.farmers).doc(id).get();
  return d.exists ? ({ id: d.id, ...d.data() } as Farmer) : null;
}

export async function getFarmerByPhone(phone: string): Promise<Farmer | null> {
  const snap = await db.collection(COL.farmers).where("phone", "==", phone).limit(1).get();
  if (snap.empty) return null;
  const d = snap.docs[0];
  return { id: d.id, ...d.data() } as Farmer;
}

export async function getDistrictByName(name: string): Promise<District | null> {
  return (await getDistricts()).find((d) => d.name === name) ?? null;
}

export async function getQueriesForFarmer(farmerId: string): Promise<Query[]> {
  const snap = await db.collection(COL.queries).where("farmerId", "==", farmerId).get();
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as Query)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function getQueriesByPhone(phone: string): Promise<Query[]> {
  const snap = await db.collection(COL.queries).where("phone", "==", phone).get();
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as Query)
    .sort((a, b) => b.createdAt - a.createdAt);
}

// Writes ---------------------------------------------------------------
export async function addDoc<T extends object>(col: string, id: string, data: T) {
  await db.collection(col).doc(id).set(data as Record<string, unknown>, { merge: true });
}

export function newId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
