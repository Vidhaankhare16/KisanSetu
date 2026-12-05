"""Import the Malihabad Awadh FPO workbook into the app's data file.

Usage (from kisan-alert/):
    python scripts/import_malihabad.py "../Malihabad_Awadh_FPO_Dataset.xlsx"

Writes src/data/malihabad.json. The app reads that file server-side, so FPO
analytics keep working even when the network is slow.

Privacy (DPDP Act 2023): phone numbers, the company's CIN/PAN/GSTIN and
licence numbers, bank account numbers, khasra numbers and Soil Health Card
numbers are dropped here and never reach the app. From the helpline log we
keep only what farmers asked about (category, summary, language, date).
"""
import datetime as dt
import json
import pathlib
import sys

import openpyxl

OUT = pathlib.Path(__file__).resolve().parent.parent / "src" / "data" / "malihabad.json"


def clean(v):
    if isinstance(v, dt.datetime):
        return v.date().isoformat()
    if isinstance(v, str):
        return v.replace("�", "–").strip()
    if isinstance(v, float):
        return round(v, 4)
    return v


def sheet(wb, name, cols):
    """Rows of `name` as dicts, keeping only `cols` (header -> key)."""
    rows = list(wb[name].iter_rows(values_only=True))
    head = [clean(h) for h in rows[0]]
    idx = {key: head.index(h) for h, key in cols.items()}
    out = []
    for r in rows[1:]:
        if all(c is None for c in r):
            continue
        out.append({k: clean(r[i]) for k, i in idx.items()})
    return out


FPO_KEEP = {
    "Organisation name": "name",
    "Short name / brand": "shortName",
    "Legal form": "legalForm",
    "Date of incorporation": "incorporated",
    "Promoting agency / scheme": "promotedUnder",
    "Operational blocks": "blocks",
    "District": "district",
    "State": "state",
    "Agro-climatic zone": "zone",
    "Villages covered": "villages",
    "Total shareholder members": "members",
    "Women members": "womenMembers",
    "Small & marginal farmer members (%)": "smallMarginalPct",
    "Total area under FPO membership (ha)": "areaHa",
    "Paid-up share capital (INR)": "paidUpCapital",
    "Turnover FY 2022-23 (INR)": "turnover2223",
    "Turnover FY 2023-24 (INR)": "turnover2324",
    "Turnover FY 2024-25 (INR)": "turnover2425",
    "Net profit FY 2024-25 (INR)": "netProfit2425",
    "Godown capacity (MT)": "godownMT",
    "Mango pack-house": "packHouse",
    "Cold storage tie-up": "coldStorage",
    "Primary produce lines": "produceLines",
    "Chief Executive Officer": "ceo",
    "Data as on": "dataAsOn",
}


def main(path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)

    fpo = {}
    for k, v in list(wb["FPO Profile"].iter_rows(values_only=True))[1:]:
        k = clean(k)
        if k in FPO_KEEP:
            fpo[FPO_KEEP[k]] = clean(v)

    data = {
        "fpo": fpo,
        "members": sheet(wb, "Member Farmers", {
            "Member ID": "id", "Farmer name": "name", "Gender": "gender", "Age": "age",
            "Social category": "category", "Village": "village", "Block": "block",
            "District": "district", "Latitude": "lat", "Longitude": "lon",
            "Preferred language": "language", "Land holding (ha)": "landHa",
            "Holding class": "holdingClass", "No. of plots": "plots",
            "Predominant soil": "soil", "Irrigation source": "irrigation",
            "Crops grown": "crops", "Kisan Credit Card": "kcc",
            "PM-KISAN beneficiary": "pmKisan", "Soil Health Card": "shc",
            "PMFBY enrolled": "pmfby", "Livestock": "livestock",
            "Date of joining": "joined", "Membership status": "status",
        }),
        "villages": sheet(wb, "Village Summary", {
            "Village": "village", "Block": "block", "Latitude": "lat", "Longitude": "lon",
            "Member farmers": "members", "Women members": "women",
            "Membership area (ha)": "areaHa", "Avg holding (ha)": "avgHoldingHa",
            "Top 3 crops": "topCrops",
        }),
        "parcels": sheet(wb, "Land Parcels", {
            "Plot ID": "id", "Member ID": "memberId", "Area (ha)": "areaHa",
            "Soil type": "soil", "Land situation": "situation",
            "Irrigation source": "irrigationSource", "Irrigation status": "irrigationStatus",
            "Tenure": "tenure",
        }),
        "soilCards": sheet(wb, "Soil Health Cards", {
            "Member ID": "memberId", "Sample date": "sampled", "Testing laboratory": "lab",
            "Soil type": "soil", "Land type": "landType", "pH": "pH", "EC (dS/m)": "ec",
            "Organic Carbon (%)": "oc", "OC rating": "ocRating",
            "Available N (kg/ha)": "n", "N rating": "nRating",
            "Available P (kg/ha)": "p", "P rating": "pRating",
            "Available K (kg/ha)": "k", "K rating": "kRating",
            "Available S (ppm)": "s", "Zn (ppm)": "zn", "Zn rating": "znRating",
            "B (ppm)": "b", "Recommendation": "recommendation",
        }),
        "cultivation": sheet(wb, "Crop Cultivation", {
            "Record ID": "id", "Season": "season", "Season type": "seasonType",
            "Member ID": "memberId", "Crop": "crop", "Variety": "variety",
            "Area (ha)": "areaHa", "Yield (q/ha)": "yieldQha",
            "Production (q)": "productionQ", "Total cost (INR)": "cost",
            "Gross income (INR)": "gross", "Net income (INR)": "net",
            "Marketing channel": "channel", "Major pest / disease observed": "pest",
        }),
        "yieldSummary": sheet(wb, "Yield Summary", {
            "Season": "season", "Crop": "crop", "No. of farmers": "farmers",
            "Total area (ha)": "areaHa", "Avg yield (q/ha)": "yieldQha",
            "District avg yield (q/ha)": "districtYieldQha",
            "Yield gap vs district (%)": "gapPct",
            "Aggregate net income (INR)": "netIncome",
        }),
        "inputs": sheet(wb, "Input Supply", {
            "Invoice ID": "id", "Date": "date", "Member ID": "memberId",
            "Category": "category", "Item": "item", "Invoice value (INR)": "value",
            "Saving to farmer (INR)": "saving", "Payment mode": "paymentMode",
        }),
        "lots": sheet(wb, "Procurement & Sales", {
            "Lot ID": "id", "Procurement date": "date", "Commodity": "commodity",
            "Grade": "grade", "No. of farmers pooled": "farmers", "Quantity (q)": "qtyQ",
            "Procurement rate (INR/q)": "procRate", "Procurement value (INR)": "procValue",
            "Buyer": "buyer", "Buyer type": "buyerType", "Sale date": "saleDate",
            "Sale rate (INR/q)": "saleRate", "Gross sale value (INR)": "saleValue",
            "FPO gross margin (INR)": "margin", "Margin (%)": "marginPct",
            "Storage point": "storage", "Transport mode": "transport",
            "Payment status": "paymentStatus", "Trade mode": "tradeMode",
        }),
        "mandiPrices": sheet(wb, "Mandi Prices", {
            "Date": "date", "Month": "month", "Commodity": "commodity", "Mandi": "mandi",
            "Modal price (INR/q)": "modal", "MSP reference (INR/q)": "msp",
        }),
        "weather": sheet(wb, "Weather & Advisory", {
            "Period": "period", "Actual rainfall (mm)": "rainMm",
            "Normal rainfall (mm)": "normalMm", "Departure (%)": "departurePct",
            "Rainfall category": "category",
            "Agro-advisory issued to members": "advisory",
        }),
        "applications": sheet(wb, "Scheme Applications", {
            "Application ID": "id", "Date applied": "applied", "Member ID": "memberId",
            "Scheme": "scheme", "Benefit description": "benefit", "Route": "route",
            "Status": "status", "Date of approval / disbursal": "decided",
            "Benefit amount (INR)": "amount", "Sanctioning office": "office",
        }),
        "credit": sheet(wb, "KCC & Credit", {
            "Member ID": "memberId", "Financing bank": "bank", "Sanction date": "sanctioned",
            "Sanctioned limit (INR)": "limit", "Outstanding (INR)": "outstanding",
            "Account status": "status", "Purpose": "purpose",
        }),
        "queries": sheet(wb, "Helpline Call Log", {
            "Call ID": "id", "Date": "date", "Member ID": "memberId",
            "Language of call": "language", "Query category": "category",
            "Query summary": "summary",
        }),
        "trainings": sheet(wb, "Training & Extension", {
            "Date": "date", "Topic": "topic", "Conducting agency": "agency",
            "Total participants": "participants", "Female participants": "women",
        }),
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {OUT} ({OUT.stat().st_size // 1024} KB)")
    for k, v in data.items():
        print(f"  {k}: {len(v)}")


if __name__ == "__main__":
    main(sys.argv[1])
