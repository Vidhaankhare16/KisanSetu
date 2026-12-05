// Contract test suite for the KisanSetu Trust layer.
// OilseedValueChain (8-stage ledger, bitmap RBAC, commit-reveal oracle) and
// FarmerCreditNFT (ERC-721-style credit profile).
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

const ROLE = { ADMIN: 1n, FARMER: 2n, FPO: 4n, WAREHOUSE: 8n, LOGISTICS: 16n, PROCESSOR: 32n, PACKAGER: 64n, ORACLE: 128n };
const h = (s) => ethers.keccak256(ethers.toUtf8Bytes(s));
const GAS = [];
async function gas(label, txPromise) {
  const tx = await txPromise;
  const r = await tx.wait();
  GAS.push([label, r.gasUsed]);
  return r;
}

describe("OilseedValueChain ledger", function () {
  let c, admin, fpo, wh, lg, pr, pk, oracle, outsider;
  const did = h("HMAC(member MAF-0109)"), crop = h("wheat"), batch = h("LOT-00112");

  beforeEach(async () => {
    [admin, fpo, wh, lg, pr, pk, oracle, outsider] = await ethers.getSigners();
    c = await (await ethers.getContractFactory("OilseedValueChain")).deploy();
    await c.grantRole(fpo.address, ROLE.FPO);
    await c.grantRole(wh.address, ROLE.WAREHOUSE);
    await c.grantRole(lg.address, ROLE.LOGISTICS);
    await c.grantRole(pr.address, ROLE.PROCESSOR);
    await c.grantRole(pk.address, ROLE.PACKAGER);
    await c.grantRole(oracle.address, ROLE.ORACLE);
  });

  it("T1 grants the deployer the admin bit and stores roles as a bitmap", async () => {
    expect(await c.getRoles(admin.address)).to.equal(ROLE.ADMIN);
    await c.grantRole(fpo.address, ROLE.WAREHOUSE);
    expect(await c.getRoles(fpo.address)).to.equal(ROLE.FPO | ROLE.WAREHOUSE);
  });

  it("T2 rejects a farmer registration from an address without the FPO role", async () => {
    await expect(c.connect(outsider).registerFarmer(did, crop, "")).to.be.revertedWithCustomError(c, "Unauthorized");
  });

  it("T3 registers a farmer once and rejects a duplicate", async () => {
    await expect(c.connect(fpo).registerFarmer(did, crop, "ipfs://profile")).to.emit(c, "FarmerRegistered");
    await expect(c.connect(fpo).registerFarmer(did, crop, "")).to.be.revertedWithCustomError(c, "AlreadyRegistered");
  });

  it("T4 refuses an FPO purchase for an unregistered farmer", async () => {
    await expect(c.connect(fpo).fpoPurchase(batch, did, "")).to.be.revertedWithCustomError(c, "FarmerNotRegistered");
  });

  it("T5 records all eight stages end to end, each emitting its event", async () => {
    await expect(c.connect(fpo).registerFarmer(did, crop, "")).to.emit(c, "FarmerRegistered");
    await expect(c.connect(fpo).fpoPurchase(batch, did, "ipfs://weighslip")).to.emit(c, "OwnershipTransfer");
    await expect(c.connect(wh).updateWarehouseState(h("WH-1"), h("temp 18C rh 60"), "")).to.emit(c, "WarehouseStateUpdated");
    await expect(c.connect(lg).recordLogistics(h("SHP-1"), h("Kakori"), true, "")).to.emit(c, "LogisticsMilestone");
    await expect(c.connect(pr).processBatch(batch, h("milling"), [h("OUT-1"), h("OUT-2")], "")).to.emit(c, "BatchProcessed");
    await expect(c.connect(pk).createSKU(h("SKU-1"), h("OUT-1"), h("merkle"), "")).to.emit(c, "SKUPackaged");
    await expect(c.connect(outsider).reportFraud(h("SKU-1"), h("photo"), "")).to.emit(c, "FraudDetected");
    const nonce = h("nonce"), score = h("score:92");
    await expect(c.connect(oracle).commitAIScore(batch, await c.computeAIScoreCommit(score, nonce))).to.emit(c, "AIScoreCommitted");
    await time.increase(3600);
    await expect(c.connect(oracle).revealAIScore(batch, score, nonce, "")).to.emit(c, "AIScoreRevealed");
  });

  it("T6 rejects a reveal with no prior commit", async () => {
    await expect(c.connect(oracle).revealAIScore(batch, h("s"), h("n"), "")).to.be.revertedWithCustomError(c, "NotCommitted");
  });

  it("T7 enforces the 1-24 h reveal window and the commit hash", async () => {
    const nonce = h("n1"), score = h("score:40");
    await c.connect(oracle).commitAIScore(batch, await c.computeAIScoreCommit(score, nonce));
    await expect(c.connect(oracle).revealAIScore(batch, score, nonce, "")).to.be.revertedWithCustomError(c, "RevealTooEarly");
    await time.increase(3600);
    await expect(c.connect(oracle).revealAIScore(batch, h("score:99"), nonce, "")).to.be.revertedWithCustomError(c, "InvalidReveal");
    await time.increase(24 * 3600);
    await expect(c.connect(oracle).revealAIScore(batch, score, nonce, "")).to.be.revertedWithCustomError(c, "RevealTooLate");
  });

  it("T8 blocks a fraud report against an SKU that does not exist", async () => {
    await expect(c.connect(outsider).reportFraud(h("SKU-X"), h("e"), "")).to.be.revertedWithCustomError(c, "SKUNotFound");
  });

  it("T9 removes access immediately when the admin revokes a role", async () => {
    await c.revokeRole(fpo.address, ROLE.FPO);
    await expect(c.connect(fpo).registerFarmer(did, crop, "")).to.be.revertedWithCustomError(c, "Unauthorized");
  });

  it("G1 measures gas for each ledger stage", async () => {
    await gas("registerFarmer (Stage 1)", c.connect(fpo).registerFarmer(did, crop, "bafy-profile-cid"));
    await gas("fpoPurchase (Stage 2)", c.connect(fpo).fpoPurchase(batch, did, "bafy-weighslip-cid"));
    await gas("updateWarehouseState (Stage 3)", c.connect(wh).updateWarehouseState(h("WH-1"), h("s"), ""));
    await gas("recordLogistics (Stage 4)", c.connect(lg).recordLogistics(h("SHP-1"), h("loc"), false, ""));
    await gas("processBatch, 2 outputs (Stage 5)", c.connect(pr).processBatch(batch, h("t"), [h("O1"), h("O2")], ""));
    await gas("createSKU (Stage 6)", c.connect(pk).createSKU(h("SKU-1"), h("O1"), h("m"), ""));
    await gas("reportFraud (Stage 7)", c.connect(outsider).reportFraud(h("SKU-1"), h("e"), ""));
    const nonce = h("n"), score = h("s");
    await gas("commitAIScore (Stage 8)", c.connect(oracle).commitAIScore(batch, await c.computeAIScoreCommit(score, nonce)));
    await time.increase(3600);
    await gas("revealAIScore (Stage 8)", c.connect(oracle).revealAIScore(batch, score, nonce, ""));
    // Fair comparison: both paths write ten warehouses never seen before.
    const bIds = Array.from({ length: 10 }, (_, i) => h(`BW-${i}`));
    const sIds = Array.from({ length: 10 }, (_, i) => h(`SW-${i}`));
    await gas("batchUpdateWarehouse, 10 warehouses", c.connect(wh).batchUpdateWarehouse(bIds, bIds));
    for (let i = 0; i < 10; i++) await gas(`updateWarehouseState single #${i}`, c.connect(wh).updateWarehouseState(sIds[i], h(`x${i}`), ""));
  });
});

describe("FarmerCreditNFT credit profile", function () {
  let n, admin, farmer, outsider;
  const profile = (did, trust = 8, onTime = 3, defaults = 0) => ({
    farmerDID: did, stateCode: 9, districtCode: 162, cropClusterCode: 4,
    avgYieldKgPerAcre: 1450, AvgSeasonYieldIndex: 102,
    totalDisbursed: 3_900_000, totalRepaid: 2_600_000,
    onTimeRepayments: onTime, lateRepayments: 0, defaults,
    trustMetric: trust, incentiveScore: 0, updateDate: 0, lastUpdated: 0,
  });

  beforeEach(async () => {
    [admin, farmer, outsider] = await ethers.getSigners();
    n = await (await ethers.getContractFactory("FarmerCreditNFT")).deploy();
  });

  it("T10 rejects minting from an unauthorised address", async () => {
    await expect(n.connect(outsider).mintCreditProfile(farmer.address, profile(h("d1")), "ipfs://m")).to.be.revertedWithCustomError(n, "Unauthorized");
  });

  it("T11 mints the profile to the farmer, who then owns it", async () => {
    await expect(n.mintCreditProfile(farmer.address, profile(h("d1")), "ipfs://m")).to.emit(n, "CreditProfileMinted");
    const id = await n.farmerDIDToTokenId(h("d1"));
    expect(await n.ownerOf(id)).to.equal(farmer.address);
    expect(await n.balanceOf(farmer.address)).to.equal(1n);
  });

  it("T12 rejects a trust metric above 10 and a second profile for the same farmer", async () => {
    await expect(n.mintCreditProfile(farmer.address, profile(h("d1"), 11), "")).to.be.revertedWithCustomError(n, "InvalidTrustMetric");
    await n.mintCreditProfile(farmer.address, profile(h("d1")), "");
    await expect(n.mintCreditProfile(farmer.address, profile(h("d1")), "")).to.be.revertedWithCustomError(n, "ProfileAlreadyExists");
  });

  it("T13 applies the premium-tier rule (trust >= 8, no defaults, >= 3 on-time)", async () => {
    await n.mintCreditProfile(farmer.address, profile(h("good")), "");
    await n.mintCreditProfile(outsider.address, profile(h("bad"), 9, 5, 1), "");
    expect(await n.isPremiumEligible(await n.farmerDIDToTokenId(h("good")))).to.equal(true);
    expect(await n.isPremiumEligible(await n.farmerDIDToTokenId(h("bad")))).to.equal(false);
  });

  it("T14 token-ID space: random IDs in 12..48 allow at most 37 profiles", async () => {
    let minted = 0, failed = 0;
    for (let i = 0; i < 40; i++) {
      try { await (await n.mintCreditProfile(farmer.address, profile(h(`f${i}`)), "")).wait(); minted++; } catch { failed++; }
    }
    console.log(`      minted ${minted} of 40 profiles; ${failed} collided on a token ID`);
    expect(minted).to.be.at.most(37);
    expect(failed).to.be.greaterThan(0);
  });

  it("G2 measures gas for credit-profile operations", async () => {
    const r = await gas("FarmerCreditNFT mintCreditProfile", n.mintCreditProfile(farmer.address, profile(h("g1")), "ipfs://bafy-metadata"));
    const id = await n.farmerDIDToTokenId(h("g1"));
    await gas("FarmerCreditNFT updateLoanPerformance", n.updateLoanPerformance(id, 4_000_000, 3_000_000, 4, 0, 0));
    await gas("FarmerCreditNFT updateTrustMetric", n.updateTrustMetric(id, 9, "on-time KCC repayment"));
    expect(r.status).to.equal(1);
  });
});

after(async () => {
  const ledger = await ethers.getContractFactory("OilseedValueChain");
  const nft = await ethers.getContractFactory("FarmerCreditNFT");
  const d1 = await (await ledger.deploy()).deploymentTransaction().wait();
  const d2 = await (await nft.deploy()).deploymentTransaction().wait();
  GAS.unshift(["Deploy OilseedValueChain", d1.gasUsed], ["Deploy FarmerCreditNFT", d2.gasUsed]);
  const singles = GAS.filter(([l]) => l.startsWith("updateWarehouseState single")).reduce((a, [, g]) => a + g, 0n);
  const rows = GAS.filter(([l]) => !l.startsWith("updateWarehouseState single"));
  rows.push(["10 x updateWarehouseState (separate txs)", singles]);
  console.log("\nGAS_REPORT_JSON " + JSON.stringify(rows.map(([l, g]) => [l, Number(g)])));
});
