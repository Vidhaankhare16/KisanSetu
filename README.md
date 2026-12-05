# 🌾 KisanSetu — one platform from sowing to payment

KisanSetu connects small and marginal farmers, their Farmer Producer Organisation (FPO) and the government on one platform: season planning, advice in the farmer's own language, scheme eligibility and approvals, a blockchain ledger for the value chain, and weather alerts by SMS. It runs on our 168-member FPO dataset covering Malihabad (Malihabad Awadh FPCL, Lucknow, Uttar Pradesh).

Capstone project CPG 2026-197 · Thapar Institute of Engineering and Technology · Mentor: Dr. Prashant Singh Rana
Team: Vidhaan Khare (lead), Divjot Singh Gulati, Suyash Srivastava, Aishita Kumar, Kohana Singh

**Live:** https://kisansetu-platform-822987556610.us-central1.run.app

## The walkthrough: seven steps, one bar

The app has one numbered step bar and a **Next** button on every page. **Talk to Kisan Mitra** (bottom right) opens a full-screen live voice conversation on every page, with live captions.

| Step | Page | What it shows |
|---|---|---|
| 1. Plan | `/plan` | Season simulator: every crop run through ten seasons of NASA POWER satellite weather plus the live forecast (FAO-56 water balance, ISRIC SoilGrids soil). Which crop still pays in a bad year. |
| 2. Kisan Mitra | `/farmer` | Chat by text, photo or voice in any language, answered by Gemini using the farmer's own records (soil health card, crops, irrigation, credit, insurance). |
| 3. FPO insights | `/fpo/insights` | The FPO's 19 registers turned into answers: members without crop insurance, unpaid produce lots, stressed KCC loans, contradictory records, with a Gemini brief. |
| 4. Apply | `/fpo` | The rules engine shows each member's eligible schemes; the FPO applies on their behalf. |
| 5. Approve | `/gov` | The officer approves. The approval is anchored on the ledger (EntitlementRegistry). **Approve & SMS** opens the farmer's screen with the Hindi + English SMS (carrying the ledger reference); **Approve & Call** opens the farmer's screen with an incoming call, and Kisan Mitra explains the approved scheme by voice. |
| 6. Ledger | `/fpo/ledger` | FPO purchase desk: 1. farmer verification by keyed-hash DID (HMAC-SHA256), 2. purchase entry (batch, growing method, crop, quantity, price, transport, cost breakdown; the record's SHA-256 goes on-chain), 3. transaction receipt with QR, 4. farmer credit NFT minted from KCC and yield records. Below it, lot storage and dispatch and recent activity. Every hash, block and gas figure is read from the chain. |
| 7. Alerts | `/fpo/alerts` | Live 7-day forecast for all 20 villages, warning rules, a Gemini-drafted SMS in Hindi and English, sent to every active member in those villages. After sending, open a member's SMS or call them: Kisan Mitra reads out the weather advisory. |

## Architecture

| Service (Cloud Run, `us-central1`) | Source | Role |
|---|---|---|
| `kisansetu-platform` | this repo (`Dockerfile`, `start.sh`) | Next.js 16 web app **and** a Hardhat EVM node in the same container. On boot it starts the node, deploys the contracts (`chain/scripts/deploy.js`) and starts the app. |
| `kisansetu-planner` | season simulator repo | Step 1, shown inside the platform. |
| `kisan-voice` | `voice-agent/` | LiveKit worker running Kisan Mitra on the Gemini Live model. Browser conversations load the FPO's records (and the selected member's) from `GET /api/voice/context`. Calls to a farmer (scheme approval, weather advisory) use the notify mode with the briefing from `src/lib/callBrief.ts`. The same agent powers the phone line, built and tested on a real Indian number, answering in about 4.7 s. |

- **AI:** Gemini 3 Flash on Vertex AI (text, insights, translation, alert drafting); Gemini Live (`gemini-live-2.5-flash-native-audio`) on Vertex AI for voice.
- **Ledger contracts** (`chain/contracts`): `OilseedValueChain` (8-stage supply chain, role bitmap, commit–reveal AI scores), `FarmerCreditNFT` (ERC-721 credit profile), `EntitlementRegistry` (scheme approval anchors). Only hashes go on-chain. `cd chain && npx hardhat test` runs the 16 contract tests.
- **Data:** `src/data/malihabad.json`, built by `scripts/import_malihabad.py` (identifiers such as phone, PAN, GSTIN and account numbers are removed at import). App state (applications, SMS inbox) lives in `.data/` by default, or Firestore with `DATA_STORE=firestore`.

## Repository layout

```
src/app/(dash)/        plan, farmer, fpo (+ insights, ledger, alerts), gov pages
src/app/api/           applications, ledger, alerts, chat, insights, voice, sms, …
src/lib/               chain.ts (contracts), malihabad.ts (dataset), memberContext.ts,
                       voiceBrief.ts, alerts.ts, schemes.ts (rules engine), gemini.ts
src/components/        AppShell (step bar), LiveCall + VoiceDock (voice), IncomingCall,
                       PurchaseDesk + LedgerConsole (ledger), AlertConsole, SmsInbox, …
chain/                 Hardhat project: contracts, tests, deploy script
voice-agent/           LiveKit + Gemini Live worker (Python)
```

## Run locally

```bash
npm install && (cd chain && npm install)
gcloud auth application-default login          # Vertex AI via ADC
# .env.local: GOOGLE_CLOUD_PROJECT, VERTEX_LOCATION=global, GEMINI_MODEL=gemini-3-flash-preview,
#             LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET, AGENT_NAME (voice)

cd chain && npx hardhat node                    # terminal 1: ledger node
cd chain && npm run deploy                      # terminal 2: deploy contracts → .data/chain.json
npm run dev                                     # terminal 3: http://localhost:3000
```

## Deploy

```bash
# Platform (web + ledger node). One instance keeps the ledger and app state together.
gcloud run deploy kisansetu-platform --source . --region us-central1 \
  --allow-unauthenticated --min-instances 1 --max-instances 1 --no-cpu-throttling \
  --memory 2Gi --cpu 2 --env-vars-file web-env.yaml

# Voice worker
cd voice-agent && gcloud run deploy kisan-voice --source . --region us-central1 \
  --allow-unauthenticated --min-instances 1 --max-instances 1 --no-cpu-throttling \
  --port 8080 --memory 2Gi --env-vars-file voice-env.yaml
```

Env files (`.env*`, `web-env.yaml`, `voice-env.yaml`) hold secrets and are never committed.
