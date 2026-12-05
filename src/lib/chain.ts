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
    providerCache = { url, p: new ethers.JsonRpcProvider(url, dep.chainId, { staticNetwork: true }) };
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
  let event = "";
  for (const log of receipt.logs) {
    try {
      const parsed = c.interface.parseLog(log);
      if (parsed) { event = parsed.name; break; }
    } catch { /* not ours */ }
  }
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
