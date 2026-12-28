# RE | Buyer Matcher

**File:** [`workflows/re-buyer-matcher.json`](../../workflows/re-buyer-matcher.json) · **Trigger:** `POST /webhook/match-buyers` · **Logic:** `shared.mjs`, `deal-scoring.mjs`, `offer-calculator.mjs`, `buyer-matching.mjs`

Ranks cash buyers for one deal. Hard filters decide who's eligible; a 0–100 fit score ranks the rest; every rejected buyer comes back with its reasons.

```mermaid
flowchart LR
  W[Match Request<br/>webhook + Header Auth] --> C[Match Buyers<br/>Code]
  C --> Q{Valid Payload?}
  Q -- yes --> OK[Respond Matches]
  Q -- no --> R4[Reject 400]
```

## Request

```json
{ "deal": { "…": "one deal" }, "buyers": [ { "…": "buyer records" } ], "top": 3 }
```

Buyers as in [`examples/sample-data/buyers.sample.json`](../../examples/sample-data/buyers.sample.json). `top` is capped at 25. A missing or empty `buyers` list gets `400`.

## Response (first sample deal, the six sample buyers)

```json
{ "ok": true, "buyer_price": 365500, "total_eligible": 2,
  "matches": [
    { "buyer_id": "buyer-001", "fit_score": 99, "fit": ["price headroom +19", "6 closed deals +15", "flip buyer for medium rehab +10", "targets 00101 +5"] },
    { "buyer_id": "buyer-003", "fit_score": 83, "fit": ["price headroom +20", "1 closed deals +3", "flip buyer for medium rehab +10"] } ],
  "rejected": [
    { "buyer_id": "buyer-002", "reasons": ["does not buy in 00101", "price 365500 above max 350000"] },
    { "buyer_id": "buyer-005", "reasons": ["inactive", "medium rehab exceeds light tolerance"] }, "…" ] }
```

`matches` include each buyer's name and email so you can contact them. Keep this response inside n8n or your CRM.

## Setup

Add a Header Auth credential to **Match Request**. To load buyers from a database instead of the request, add a "get many" node (Notion, Sheets) before **Match Buyers** and pass its rows in as `buyers`.
