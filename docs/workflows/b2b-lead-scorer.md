# B2B | Lead Scorer

**File:** [`workflows/b2b-lead-scorer.json`](../../workflows/b2b-lead-scorer.json) · **Trigger:** `POST /webhook/score-lead` · **Logic:** `shared.mjs`, `lead-scoring.mjs`

Scores one B2B lead against an industry rubric (the sample is physical security services: 0–20, HOT at 16+, WARM at 10–15), saves it and alerts on HOT leads.

```mermaid
flowchart LR
  W[Lead Intake<br/>webhook + Header Auth] --> C[Validate & Score Lead<br/>Code]
  C --> Q{Valid Payload?}
  Q -- yes --> OK[Respond Scored]
  Q -- yes --> N[(Save to Lead Pipeline<br/>Notion, disabled)]
  Q -- yes --> H{HOT Lead?}
  H -- yes --> A[Alert: HOT Lead<br/>HTTP, disabled]
  Q -- no --> R4[Reject 400]
```

## Request

One lead, as in [`examples/sample-data/leads.sample.json`](../../examples/sample-data/leads.sample.json). An optional `"rubric"` picks a rubric by id; an unknown id (including `constructor` or `__proto__`) falls back to `security-services`.

## Response (first sample lead)

```json
{ "ok": true, "status": 200, "score": 16, "max_score": 20, "tier": "HOT", "hot": true,
  "next_action": "Call within 24 hours",
  "breakdown": [ { "signal": "regulatory_mandate", "points": 4, "detail": "…" }, "recent_incident +3", "contract_expiring +3",
                 "decision_maker_reachable +2", "active_expansion +2", "compliance_requirement +2" ],
  "warnings": [] }
```

## Design notes

- The rubric is data inside the Code node (`LEAD_RUBRICS`). A standalone engine with rubrics as validated JSON files is in the `b2b-lead-scoring-engine` repo.
- The alert text carries the company name, score and next action only. No contact details leave n8n.
- Outreach after this must follow CAN-SPAM: real sender identity, a postal address and a working opt-out.

## Setup

1. Add a Header Auth credential to **Lead Intake**.
2. **Save to Lead Pipeline** and **Alert: HOT Lead** ship disabled. Connect your Notion database (`lead_pipeline` in [`schemas.json`](../../examples/data-model/schemas.json)) and an alert webhook (Slack, Discord, an email relay), then enable them.
