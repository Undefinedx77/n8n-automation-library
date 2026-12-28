# RE | Offer Calculator

**File:** [`workflows/re-offer-calculator.json`](../../workflows/re-offer-calculator.json) · **Trigger:** `POST /webhook/offer-calc` · **Logic:** `shared.mjs`, `deal-scoring.mjs`, `offer-calculator.mjs`

Works out ARV, repairs, the maximum allowable offer and a suggested offer for one deal.

```mermaid
flowchart LR
  W[Offer Request<br/>webhook + Header Auth] --> C[Calculate Offer<br/>Code]
  C --> Q{Valid Payload?}
  Q -- yes --> OK[Respond Offer]
  Q -- no --> R4[Reject 400]
```

```text
ARV             = provided arv → else comp_price_per_sqft × sqft → else neighborhood median (low confidence)
Repairs         = repair_estimate → else $15 / $30 / $55 per sqft for light / medium / heavy, from listing language
MAO             = ARV × 0.70 − repairs − assignment fee ($10,000 default), rounded down to $100
Suggested offer = MAO × 0.95, rounded down to $500, never above MAO
```

## Request

One deal, as in [`examples/sample-data/deals.sample.json`](../../examples/sample-data/deals.sample.json).

## Response (first sample deal)

```json
{ "ok": true, "status": 200, "address": "1200 Example Ave, Sampleton, CA 00101",
  "arv": 620000, "arv_source": "neighborhood_median", "arv_confidence": "low",
  "repairs": 49500, "mao": 374500, "suggested_offer": 355500,
  "recommendation": "NEGOTIATE — list price is within 15% of MAO",
  "warnings": ["ARV is a neighborhood-median proxy — pull real comps before making any offer", "…"] }
```

Every estimated input is labeled, so a median proxy is never mistaken for a comp.

## Setup

Add a Header Auth credential to **Offer Request**. Nothing else to connect.
