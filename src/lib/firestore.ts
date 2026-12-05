// Document database, server-side only.
// DATA_STORE=firestore -> Firestore Admin SDK with Application Default
// Credentials (Cloud Run service account in production).
// Anything else (the default) -> the local store in ./store.ts, which keeps
// the whole platform running on one machine.
import "server-only";
import { getApps, initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { localDb } from "./store";

export const USE_FIRESTORE = process.env.DATA_STORE === "firestore";

function firestore(): Firestore {
  const projectId = process.env.GOOGLE_CLOUD_PROJECT || "causal-galaxy-415009";
  if (!getApps().length) initializeApp({ credential: applicationDefault(), projectId });
  return getFirestore();
}

// The local store implements the subset of the Firestore API used here.
export const db: Firestore = USE_FIRESTORE ? firestore() : (localDb as unknown as Firestore);

// Collection name constants keep string typos out of the codebase.
export const COL = {
  farmers: "farmers",
  queries: "queries",
  reports: "reports",
  tickets: "tickets",
  alerts: "alerts",
  schemes: "schemes",
  districts: "districts",
  fpos: "fpos",
  plans: "plans",
  applications: "applications",
  sms: "sms",
} as const;
