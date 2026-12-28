# RE | Deal Finder & Scorer

**File:** [`workflows/re-deal-finder.json`](../../workflows/re-deal-finder.json) · **Trigger:** `POST /webhook/deal-finder` · **Logic:** `shared.mjs`, `deal-scoring.mjs`, `offer-calculator.mjs`

Scores one listing for seller motivation (0–15), works out the maximum allowable offer for PRIORITY deals, and drafts a first message to the seller for a human to review.

```mermaid
flowchart LR
  W[Deal Intake<br/>webhook + Header Auth] --> V[Validate & Score<br/>Code]
  V --> Q{Valid Payload?}
  Q -- no --> R4[Reject 400]
  Q -- yes --> P{Priority Deal?}
  P -- yes --> D[Draft Seller Outreach<br/>LLM chain]
  M[OpenAI Chat Model] -.-> D
  D --> A[Attach Outreach Draft<br/>Code, template fallback]
  A --> OK[Respond Scored]
  A --> N[(Save to Deal Pipeline<br/>Notion, disabled)]
  P -- no --> OK
  P -- no --> N
```

## Request

The body is one deal, as in [`examples/sample-data/deals.sample.json`](../../examples/sample-data/deals.sample.json). Numbers may be formatted strings (`"$449,900"`).

## Response (first sample deal)

```json
{ "ok": true, "status": 200, "score": 14, "max_score": 15, "tier": "PRIORITY", "priority": true,
  "breakdown": [ { "signal": "days_on_market", "points": 3, "detail": "…" }, "… 9 lines in all" ],
  "offer": { "mao": 374500, "suggested_offer": 355500, "recommendation": "NEGOTIATE — list price is within 15% of MAO", "…": "…" },
  "outreach_draft": "…", "outreach_source": "llm | template_fallback", "outreach_status": "draft: review before sending" }
```

An invalid deal gets `400` with `{ "ok": false, "errors": [...] }`.

## Design notes

- **The score is code.** The model only writes the draft. If the model is unavailable, the chain node continues on error and a template takes its place, so the webhook still answers.
- **The draft is honest about assignment:** the writer is an investor who may close with a partner or assign the contract. Drafts are never sent.
- **Offer math runs inline** for PRIORITY deals, so a deal costs one execution instead of two.
- **Successful executions aren't saved** (`saveDataSuccessExecution: none`), because they hold seller details.

## Setup

1. **Deal Intake → Authentication:** create a Header Auth credential, for example header `x-api-key` with a value from `openssl rand -hex 32`.
2. **OpenAI Chat Model:** pick your credential and a current small model, or swap in another chat model node.
3. **Save to Deal Pipeline** ships disabled. Connect Notion, paste a database ID (columns in [`examples/data-model/schemas.json`](../../examples/data-model/schemas.json), `deal_pipeline`), then enable it.
