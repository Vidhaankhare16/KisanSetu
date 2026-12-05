// Trust layer: live calls to the KisanSetu contracts on the EVM node.
// Server-side only. Deployment (addresses + ABIs) comes from .data/chain.json,
// written by chain/scripts/deploy.js. Every hash, block and event returned by
// this module comes from the node itself; nothing is generated client-side.
import "server-only";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ethers } from "ethers";
import { DATA, getMember, type Lot } from "@/lib/malihabad";

type ContractName = "OilseedValueChain" | "FarmerCreditNFT" | "EntitlementRegistry";
type AccountName = "admin" | "fpo" | "warehouse" | "logistics" | "processor" | "packager" | "oracle" | "govOfficer";

interface Deployment {
  network: string;
  chainId: number;
  rpcUrl: string;
  deployedAt: string;
  deployBlock: number;
  accounts: Record<AccountName, number>;
  addresses: Record<AccountName, string>;
  contracts: Record<ContractName, { address: string; abi: ethers.InterfaceAbi }>;
}

const DATA_DIR = path.join(process.cwd(), ".data");
const DEPLOY_FILE = path.join(DATA_DIR, "chain.json");

let cached: { mtime: number; dep: Deployment } | null = null;
export function deployment(): Deployment | null {
  try {
    const mtime = fs.statSync(DEPLOY_FILE).mtimeMs;
    if (!cached || cached.mtime !== mtime) {
      cached = { mtime, dep: JSON.parse(fs.readFileSync(DEPLOY_FILE, "utf8")) as Deployment };
    }
    return cached.dep;
  } catch {
    return null;
  }
}

let providerCache: { url: string; p: ethers.JsonRpcProvider } | null = null;
function provider(dep: Deployment): ethers.JsonRpcProvider {
  const url = process.env.CHAIN_RPC_URL || dep.rpcUrl;
  if (!providerCache || providerCache.url !== url) {
    providerCache = { url, p: new ethers.JsonRpcProvider(url, dep.chainId, { staticNetwork: true, cacheTimeout: -1 }) };
  }
  return providerCache.p;
}

function need(): Deployment {
  const dep = deployment();
  if (!dep) throw new ChainError("The ledger is not deployed yet. Run the chain node and the deploy script.");
  return dep;
}

export class ChainError extends Error {}

async function contract(name: ContractName, as?: AccountName) {
  const dep = need();
  const p = provider(dep);
  const runner = as ? await p.getSigner(dep.accounts[as]) : p;
  return new ethers.Contract(dep.contracts[name].address, dep.contracts[name].abi, runner);
}

// --------------------------------------------------------------------------
// Identifiers. The farmer DID is a keyed hash (HMAC-SHA256) of the member ID
// with a secret the FPO holds off-chain, so it cannot be reversed by guessing.
// --------------------------------------------------------------------------
function didSecret(): string {
  if (process.env.CHAIN_DID_SECRET) return process.env.CHAIN_DID_SECRET;
  const f = path.join(DATA_DIR, "did-secret");
  try {
    return fs.readFileSync(f, "utf8").trim();
  } catch {
    const s = crypto.randomBytes(32).toString("hex");
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(f, s, { mode: 0o600 });
    return s;
  }
}
export const farmerDID = (memberId: string) =>
  "0x" + crypto.createHmac("sha256", didSecret()).update(memberId).digest("hex");
export const h = (s: string) => ethers.keccak256(ethers.toUtf8Bytes(s));

const lotSnapshot = (l: Lot) => h(`${l.id}|${l.storage}|${l.commodity}|${l.grade}|${l.qtyQ}`);
export const applicationHash = (appId: string, farmerId: string, schemeId: string) =>
  h(`application|${appId}|${farmerId}|${schemeId}`);

// --------------------------------------------------------------------------
// Transactions
// --------------------------------------------------------------------------
export interface TxResult {
  hash: string;
  block: number;
  gasUsed: string;
  timestamp: number;
  event: string;
  contract: ContractName;
}

function revertReason(c: ethers.Contract, e: unknown): string {
  const err = e as { data?: string; info?: { error?: { data?: string } }; shortMessage?: string; message?: string };
  const data = err.data ?? err.info?.error?.data;
  if (typeof data === "string" && data.length >= 10) {
    try {
      const parsed = c.interface.parseError(data);
      if (parsed) return parsed.name;
    } catch { /* fall through */ }
  }
  return err.shortMessage ?? err.message ?? "transaction failed";
}

async function send(
  name: ContractName,
  as: AccountName,
  fn: string,
  args: unknown[],
): Promise<TxResult> {
  const c = await contract(name, as);
  let receipt: ethers.TransactionReceipt | null;
  try {
    const tx = (await c.getFunction(fn)(...args)) as ethers.ContractTransactionResponse;
    receipt = await tx.wait();
  } catch (e) {
    throw new ChainError(revertReason(c, e));
  }
  if (!receipt) throw new ChainError("no receipt");
  const block = await receipt.getBlock();
  // The contract's own event (e.g. CreditProfileMinted) over the ERC-721 Transfer it also emits.
  const names: string[] = [];
  for (const log of receipt.logs) {
    try {
      const parsed = c.interface.parseLog(log);
      if (parsed) names.push(parsed.name);
    } catch { /* not ours */ }
  }
  const event = names.filter((n) => n !== "Transfer" && n !== "Approval").pop() ?? names[0] ?? "";
  return {
    hash: receipt.hash,
    block: receipt.blockNumber,
    gasUsed: receipt.gasUsed.toString(),
    timestamp: block.timestamp * 1000,
    event,
    contract: name,
  };
}

function primaryCrop(memberId: string): string {
  const m = getMember(memberId);
  return m?.crops.split(",")[0]?.trim() || "unspecified";
}

export async function registerMember(memberId: string) {
  return send("OilseedValueChain", "fpo", "registerFarmer", [farmerDID(memberId), h(primaryCrop(memberId)), ""]);
}

export async function recordPurchase(memberId: string, cultivationId: string) {
  const row = DATA.cultivation.find((c) => c.id === cultivationId && c.memberId === memberId);
  if (!row) throw new ChainError("cultivation record not found for this member");
  if (!/FPO/i.test(row.channel)) throw new ChainError("this crop was not sold to the FPO");
  const ledger = await contract("OilseedValueChain");
  const prior = await ledger.queryFilter(ledger.filters.OwnershipTransfer(h(cultivationId)), need().deployBlock);
  if (prior.length) throw new ChainError("this purchase is already on the ledger");
  return send("OilseedValueChain", "fpo", "fpoPurchase", [h(cultivationId), farmerDID(memberId), ""]);
}

function getLot(lotId: string): Lot {
  const l = DATA.lots.find((x) => x.id === lotId);
  if (!l) throw new ChainError("lot not found");
  return l;
}

export async function recordWarehouse(lotId: string) {
  const l = getLot(lotId);
  return send("OilseedValueChain", "warehouse", "updateWarehouseState", [h(l.storage), lotSnapshot(l), ""]);
}

export async function recordDispatch(lotId: string) {
  const l = getLot(lotId);
  return send("OilseedValueChain", "logistics", "recordLogistics", [h(l.id), h(l.buyer), Boolean(l.saleDate), ""]);
}

export async function anchorApproval(appId: string, farmerId: string, schemeId: string) {
  return send("EntitlementRegistry", "govOfficer", "anchorApproval", [
    farmerDID(farmerId),
    h(schemeId),
    applicationHash(appId, farmerId, schemeId),
  ]);
}

// --------------------------------------------------------------------------
// Reads (events straight from the node)
// --------------------------------------------------------------------------
export interface LedgerEvent {
  event: string;
  contract: ContractName;
  hash: string;
  block: number;
  gasUsed: string;
  timestamp: number;
  detail: string;
}

async function toEvents(name: ContractName, logs: (ethers.EventLog | ethers.Log)[], describe: (l: ethers.EventLog) => string) {
  const dep = need();
  const p = provider(dep);
  const out: LedgerEvent[] = [];
  for (const log of logs) {
    if (!("args" in log)) continue;
    const [receipt, block] = await Promise.all([p.getTransactionReceipt(log.transactionHash), p.getBlock(log.blockNumber)]);
    out.push({
      event: log.eventName,
      contract: name,
      hash: log.transactionHash,
      block: log.blockNumber,
      gasUsed: receipt?.gasUsed.toString() ?? "",
      timestamp: (block?.timestamp ?? 0) * 1000,
      detail: describe(log),
    });
  }
  return out;
}

export async function status() {
  const dep = deployment();
  if (!dep) return { deployed: false as const };
  try {
    const p = provider(dep);
    const [block, net] = await Promise.all([p.getBlockNumber(), p.getNetwork()]);
    const registry = await contract("EntitlementRegistry");
    const anchored = Number(await registry.getFunction("totalAnchored")());
    return {
      deployed: true as const,
      online: true,
      chainId: Number(net.chainId),
      network: dep.network,
      block,
      deployedAt: dep.deployedAt,
      anchored,
      contracts: Object.fromEntries(Object.entries(dep.contracts).map(([k, v]) => [k, v.address])),
    };
  } catch {
    return { deployed: true as const, online: false, network: dep.network };
  }
}

export async function memberLedger(memberId: string) {
  const dep = need();
  const did = farmerDID(memberId);
  const ledger = await contract("OilseedValueChain");
  const registry = await contract("EntitlementRegistry");
  const [exists, , registeredAt] = (await ledger.getFunction("verifyFarmer")(did)) as [boolean, string, bigint];

  const cult = DATA.cultivation.filter((c) => c.memberId === memberId);
  const byBatch = new Map(cult.map((c) => [h(c.id), c]));

  const reg = await ledger.queryFilter(ledger.filters.FarmerRegistered(did), dep.deployBlock);
  const buys = await ledger.queryFilter(ledger.filters.OwnershipTransfer(null, did), dep.deployBlock);
  const approvals = await registry.queryFilter(registry.filters.EntitlementApproved(did), dep.deployBlock);

  const events = [
    ...(await toEvents("OilseedValueChain", reg, () => `Farmer registered (crop: ${primaryCrop(memberId)})`)),
    ...(await toEvents("OilseedValueChain", buys, (l) => {
      const c = byBatch.get(l.args[0] as string);
      return c ? `FPO purchase: ${c.crop}, ${c.productionQ} q (${c.season}, ${c.id})` : "FPO purchase";
    })),
    ...(await toEvents("EntitlementRegistry", approvals, () => "Scheme approval anchored")),
  ].sort((a, b) => a.block - b.block);

  const purchased = new Set(buys.map((l) => ("args" in l ? (l.args[0] as string) : "")));
  return {
    did,
    registered: exists,
    registeredAt: Number(registeredAt) * 1000,
    events,
    saleable: cult
      .filter((c) => /FPO/i.test(c.channel))
      .map((c) => ({ id: c.id, crop: c.crop, season: c.season, productionQ: c.productionQ, onChain: purchased.has(h(c.id)) })),
  };
}

export async function lotLedger(lotId: string) {
  const dep = need();
  const l = getLot(lotId);
  const ledger = await contract("OilseedValueChain");
  const snap = lotSnapshot(l);
  const wh = (await ledger.queryFilter(ledger.filters.WarehouseStateUpdated(h(l.storage)), dep.deployBlock))
    .filter((x) => "args" in x && x.args[1] === snap);
  const lg = await ledger.queryFilter(ledger.filters.LogisticsMilestone(h(l.id)), dep.deployBlock);
  const events = [
    ...(await toEvents("OilseedValueChain", wh, () => `Stored at ${l.storage}: ${l.commodity} grade ${l.grade}, ${l.qtyQ} q`)),
    ...(await toEvents("OilseedValueChain", lg, (x) =>
      `Dispatched by ${l.transport} to ${l.buyer}${x.args[3] ? " · delivered" : ""}`)),
  ].sort((a, b) => a.block - b.block);
  return { lot: l, events };
}

export async function verifyAnchor(appId: string, farmerId: string, schemeId: string) {
  const registry = await contract("EntitlementRegistry");
  const [exists, , , approvedAt] = (await registry.getFunction("verifyApproval")(
    applicationHash(appId, farmerId, schemeId),
  )) as [boolean, string, string, bigint];
  return { exists, approvedAt: Number(approvedAt) * 1000 };
}

export async function recentEvents(limit = 15) {
  const dep = need();
  const ledger = await contract("OilseedValueChain");
  const registry = await contract("EntitlementRegistry");
  const names = new Map(DATA.members.map((m) => [farmerDID(m.id), m]));
  const who = (did: string) => {
    const m = names.get(did);
    return m ? `${m.name} (${m.id})` : "farmer";
  };
  const [reg, buys, wh, lg, appr] = await Promise.all([
    ledger.queryFilter(ledger.filters.FarmerRegistered(), dep.deployBlock),
    ledger.queryFilter(ledger.filters.OwnershipTransfer(), dep.deployBlock),
    ledger.queryFilter(ledger.filters.WarehouseStateUpdated(), dep.deployBlock),
    ledger.queryFilter(ledger.filters.LogisticsMilestone(), dep.deployBlock),
    registry.queryFilter(registry.filters.EntitlementApproved(), dep.deployBlock),
  ]);
  const all = [
    ...(await toEvents("OilseedValueChain", reg, (l) => `Registered ${who(l.args[0] as string)}`)),
    ...(await toEvents("OilseedValueChain", buys, (l) => `FPO purchase from ${who(l.args[1] as string)}`)),
    ...(await toEvents("OilseedValueChain", wh, () => "Warehouse state anchored")),
    ...(await toEvents("OilseedValueChain", lg, (l) => (l.args[3] ? "Lot delivered to buyer" : "Lot dispatched"))),
    ...(await toEvents("EntitlementRegistry", appr, (l) => `Scheme approval for ${who(l.args[0] as string)}`)),
  ];
  return all.sort((a, b) => b.block - a.block || a.hash.localeCompare(b.hash)).slice(0, limit);
}

// --------------------------------------------------------------------------
// FPO purchase desk: verify a farmer, record a purchase entry with its full
// record hashed into the transaction, and mint the farmer's credit NFT.
// --------------------------------------------------------------------------
const HA_TO_ACRE = 2.471;

export function findMember(q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return null;
  return DATA.members.find((m) => m.id.toLowerCase() === s)
    ?? DATA.members.find((m) => m.id.toLowerCase().endsWith(s.padStart(4, "0")) && /^\d+$/.test(s))
    ?? DATA.members.find((m) => m.name.toLowerCase().includes(s))
    ?? null;
}

export async function verifyMember(memberId: string) {
  const m = getMember(memberId);
  if (!m) throw new ChainError("member not found");
  const did = farmerDID(memberId);
  const ledger = await contract("OilseedValueChain");
  const nft = await contract("FarmerCreditNFT");
  const [exists, , registeredAt] = (await ledger.getFunction("verifyFarmer")(did)) as [boolean, string, bigint];
  const tokenId = Number(await nft.getFunction("farmerDIDToTokenId")(did));
  const buys = await ledger.queryFilter(ledger.filters.OwnershipTransfer(null, did), need().deployBlock);
  return {
    member: {
      id: m.id, name: m.name, village: m.village, block: m.block, district: m.district,
      landAcres: +(m.landHa * HA_TO_ACRE).toFixed(2), crops: m.crops, kcc: m.kcc, status: m.status,
    },
    did,
    registered: exists,
    registeredAt: Number(registeredAt) * 1000,
    tokenId: tokenId || null,
    purchases: buys.length,
  };
}

export const TRANSPORT_RATE: Record<string, number> = { tractor: 18, tempo: 22, truck: 35 }; // ₹ per km

export interface PurchaseInput {
  memberId: string; batchId: string; method: string; landAcres: number; crop: string;
  qtyKg: number; pricePerKg: number; transport: string; distanceKm: number;
}

export function purchaseRecord(p: PurchaseInput) {
  const productCost = Math.round(p.qtyKg * p.pricePerKg);
  const transportCost = Math.round(p.distanceKm * (TRANSPORT_RATE[p.transport] ?? 25));
  const record = {
    batchId: p.batchId, farmerDID: farmerDID(p.memberId), fpo: String(DATA.fpo.name ?? "Malihabad Awadh FPCL"),
    method: p.method, landAcres: p.landAcres, crop: p.crop, qtyKg: p.qtyKg, pricePerKg: p.pricePerKg,
    transport: p.transport, distanceKm: p.distanceKm, productCost, transportCost, totalCost: productCost + transportCost,
  };
  const recordHash = crypto.createHash("sha256").update(JSON.stringify(record)).digest("hex");
  return { record, recordHash, cid: `sha256:${recordHash}` };
}

let deskQueue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = deskQueue.then(fn, fn);
  deskQueue = run.catch(() => {});
  return run;
}

export function purchaseEntry(p: PurchaseInput) {
  return serial(() => purchaseEntryNow(p));
}

async function purchaseEntryNow(p: PurchaseInput) {
  if (!getMember(p.memberId)) throw new ChainError("member not found");
  if (!/^[A-Za-z0-9-]{3,40}$/.test(p.batchId)) throw new ChainError("batch ID: 3-40 letters, digits or dashes");
  if (!(p.qtyKg > 0) || !(p.pricePerKg > 0)) throw new ChainError("quantity and price must be positive");
  const ledger = await contract("OilseedValueChain");
  const [exists] = (await ledger.getFunction("verifyFarmer")(farmerDID(p.memberId))) as [boolean];
  if (!exists) throw new ChainError("FarmerNotRegistered: verify and register the farmer in step 1 first");
  const prior = await ledger.queryFilter(ledger.filters.OwnershipTransfer(h(p.batchId)), need().deployBlock);
  if (prior.length) throw new ChainError(`batch ${p.batchId} is already on the ledger`);
  const rec = purchaseRecord(p);
  const tx = await send("OilseedValueChain", "fpo", "fpoPurchase", [h(p.batchId), rec.record.farmerDID, rec.cid]);
  return { tx, ...rec, batchHash: h(p.batchId) };
}

function creditProfile(memberId: string) {
  const m = getMember(memberId)!;
  const credit = DATA.credit.filter((c) => c.memberId === memberId);
  const cult = DATA.cultivation.filter((c) => c.memberId === memberId);
  const yieldQha = cult.length ? cult.reduce((s, c) => s + c.yieldQha, 0) / cult.length : 0;
  const yieldKgAcre = Math.round((yieldQha * 100) / HA_TO_ACRE);
  // Yield index: the member's yield against the district yield for the same crops (100 = district level).
  const ratios = cult.map((c) => {
    const d = DATA.yieldSummary.find((y) => y.crop === c.crop && y.season === c.season);
    return d && d.districtYieldQha ? c.yieldQha / d.districtYieldQha : 1;
  });
  const yieldIndex = Math.round(100 * (ratios.length ? ratios.reduce((a, b) => a + b, 0) / ratios.length : 1));
  const years = credit.map((c) => Math.max(1, new Date().getFullYear() - new Date(c.sanctioned).getFullYear() || 1));
  // KCC is renewed every year: drawn = limit × years on the books; repaid = drawn − outstanding.
  const limit = credit.reduce((s, c, i) => s + c.limit * years[i], 0);
  const outstanding = credit.reduce((s, c) => s + c.outstanding, 0);
  const onTime = credit.reduce((s, c, i) => s + (c.status === "Regular" ? years[i] : Math.max(0, years[i] - 1)), 0);
  const late = credit.filter((c) => c.status === "SMA-1").length;
  const defaults = credit.filter((c) => c.status === "Overdue").length;
  const repaidShare = limit ? Math.max(0, Math.min(1, (limit - outstanding) / limit)) : 0;
  let trust = 5 + Math.min(3, onTime) - late - 2 * defaults + (yieldIndex >= 100 ? 1 : 0) + (m.pmfby === "Yes" ? 1 : 0);
  trust = Math.max(1, Math.min(10, trust));
  const incentive = Math.max(0, Math.min(100, Math.round(trust * 7 + (m.landHa < 1 ? 20 : m.landHa < 2 ? 12 : 5) + (m.gender === "Female" ? 8 : 0))));
  const now = BigInt(Math.floor(Date.now() / 1000));
  const crop = m.crops.split(",")[0]?.trim() ?? "";
  return {
    view: {
      trustMetric: trust, incentiveScore: incentive, avgYieldKgPerAcre: yieldKgAcre, yieldIndex,
      totalDisbursed: limit, totalRepaid: Math.round(limit * repaidShare), onTime, late, defaults,
      stateCode: 9, districtCode: 162, cropCluster: crop,
    },
    tuple: [
      farmerDID(memberId), 9, 162, Number(BigInt(h(crop)) % BigInt(1000)),
      BigInt(yieldKgAcre), BigInt(yieldIndex),
      BigInt(limit) * BigInt(100), BigInt(Math.round(limit * repaidShare)) * BigInt(100),
      onTime, late, defaults, trust, incentive, now, now,
    ],
  };
}

async function readCredit(did: string) {
  const nft = await contract("FarmerCreditNFT");
  const tokenId = Number(await nft.getFunction("farmerDIDToTokenId")(did));
  if (!tokenId) return null;
  const p = (await nft.getFunction("getCreditProfileByDID")(did)) as unknown as bigint[] & Record<string, bigint>;
  const owner = (await nft.getFunction("ownerOf")(tokenId)) as string;
  return {
    tokenId, owner, contract: need().contracts.FarmerCreditNFT.address,
    stateCode: Number(p.stateCode), districtCode: Number(p.districtCode),
    avgYieldKgPerAcre: Number(p.avgYieldKgPerAcre), yieldIndex: Number(p.AvgSeasonYieldIndex),
    totalDisbursed: Number(p.totalDisbursed) / 100, totalRepaid: Number(p.totalRepaid) / 100,
    onTime: Number(p.onTimeRepayments), late: Number(p.lateRepayments), defaults: Number(p.defaults),
    trustMetric: Number(p.trustMetric), incentiveScore: Number(p.incentiveScore),
    updated: Number(p.lastUpdated) * 1000,
  };
}

export async function creditCard(memberId: string) {
  return readCredit(farmerDID(memberId));
}

export function mintCredit(memberId: string) {
  return serial(() => mintCreditNow(memberId));
}

async function mintCreditNow(memberId: string) {
  if (!getMember(memberId)) throw new ChainError("member not found");
  const did = farmerDID(memberId);
  if (await readCredit(did)) throw new ChainError("ProfileAlreadyExists: this farmer already holds a credit NFT");
  const { tuple } = creditProfile(memberId);
  // The farmer's wallet: an address derived from the DID (the FPO holds custody).
  const recipient = ethers.getAddress("0x" + did.slice(-40));
  let lastErr: unknown;
  // Token IDs are drawn from a small range in the contract; on a collision, retry in the next block.
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const tx = await send("FarmerCreditNFT", "fpo", "mintCreditProfile", [recipient, tuple, `kisansetu://credit/${did}`]);
      return { tx, card: await readCredit(did) };
    } catch (e) {
      lastErr = e;
      if (e instanceof ChainError && /ProfileAlreadyExists|Unauthorized|Invalid/.test(e.message)) throw e;
      await new Promise((r) => setTimeout(r, 1100));
    }
  }
  throw lastErr instanceof Error ? lastErr : new ChainError("mint failed");
}

export function creditPreview(memberId: string) {
  if (!getMember(memberId)) return null;
  return creditProfile(memberId).view;
}
