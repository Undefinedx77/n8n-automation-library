# n8n-automation-library

[![ci](https://github.com/Undefinedx77/n8n-automation-library/actions/workflows/ci.yml/badge.svg)](https://github.com/Undefinedx77/n8n-automation-library/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Six importable n8n workflows whose Code nodes are generated from tested JavaScript modules.** A checker runs every Code node against sample data in CI, so a template can't drift from the logic it claims to run.

> **Not import-tested.** The workflows haven't been imported into a live n8n instance yet. The checker proves their structure and runs their code, but not that every node parameter is accepted by a given n8n version. Before relying on them, follow [docs/IMPORT-CHECKLIST.md](docs/IMPORT-CHECKLIST.md).

## The problem and who it's for

n8n Code nodes are where workflow logic hides: a scoring rubric or an offer formula pasted into a text box, edited in place, never tested. When the logic is wrong, nobody notices until a deal or a lead is mishandled.

This library keeps the logic in ordinary JavaScript modules with unit tests, and **generates** the workflows from them. It's for people who build n8n automations for a business and want them reviewable like code.

| Workflow | Trigger | What it does | Doc |
|---|---|---|---|
| RE \| Deal Finder & Scorer | `POST /webhook/deal-finder` | Distress score 0–15, offer math for PRIORITY deals, a seller message draft (never sent) | [re-deal-finder](docs/workflows/re-deal-finder.md) |
| RE \| Offer Calculator | `POST /webhook/offer-calc` | ARV → repairs → MAO → suggested offer, every estimate labeled | [re-offer-calculator](docs/workflows/re-offer-calculator.md) |
| RE \| Buyer Matcher | `POST /webhook/match-buyers` | Buy-box filters, a 0–100 fit score, reasons for every rejection | [re-buyer-matcher](docs/workflows/re-buyer-matcher.md) |
| B2B \| Lead Scorer | `POST /webhook/score-lead` | Industry rubric 0–20, HOT / WARM / COLD, HOT alert | [b2b-lead-scorer](docs/workflows/b2b-lead-scorer.md) |
| Content \| Caption Writer | `POST /webhook/content-captions` | Model-written captions, with limits, hashtags and disclosures enforced in code | [content-caption-writer](docs/workflows/content-caption-writer.md) |
| Ops \| Error Notifier | Error Trigger | One-line alerts with no payload data | [ops-error-notifier](docs/workflows/ops-error-notifier.md) |

## Demo

> _Demo GIF goes here._

```text
$ npm run demo
Deal Finder     POST /webhook/deal-finder    1200 Example Ave, Sampleton, CA 00101: 14/15 PRIORITY, MAO $374,500
Offer Calc      POST /webhook/offer-calc     suggested offer $355,500 (NEGOTIATE)
Buyer Matcher   POST /webhook/match-buyers   2 eligible, top: buyer-001 (99), buyer-003 (83)
Lead Scorer     POST /webhook/score-lead     Greenleaf Wellness Dispensary: 16/20 HOT, "Call within 24 hours"
Caption Writer  POST /webhook/content-captions  prompt built for youtube + tiktok (6-line system prompt)
Invalid lead    → 400: vertical must be one of: Cannabis, Logistics/Warehouse, Industrial, Construction, Multifamily/HOA, Healthcare; company is required

Synthetic sample data. Each line is a Code node run in a sandbox, not a live n8n instance.
```

## Architecture

```mermaid
flowchart LR
  subgraph src ["logic/ (tested JavaScript, no Node APIs)"]
    S[shared.mjs]
    D[deal-scoring.mjs]
    O[offer-calculator.mjs]
    B[buyer-matching.mjs]
    L[lead-scoring.mjs]
    C[content-captions.mjs]
  end
  src --> T[vitest<br/>hand-computed + golden]
  src --> G[build-workflows.mjs<br/>embeds module source]
  G --> W[workflows/*.json]
  W --> K[check-workflows.mjs<br/>structure · sanitization · runs every Code node]
  K --> E[expected-results.json<br/>golden, SHA-256 pinned]
```

The generator strips `import` lines and `export` keywords and pastes each module's source into the Code node, so the code n8n runs is the code the tests cover. CI fails if `workflows/` doesn't match what `logic/` generates. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quickstart

Node 22.13 or newer (Node 22 or 24 LTS). No API keys and no n8n instance needed to verify.

```bash
git clone https://github.com/Undefinedx77/n8n-automation-library.git
cd n8n-automation-library
npm install
npm run demo
npm run verify   # build check, workflow checker, typecheck, lint, tests with coverage, scan
```

To use a workflow: in n8n, **Workflows → Import from File**, pick a file from [`workflows/`](workflows/), then follow its doc and [docs/IMPORT-CHECKLIST.md](docs/IMPORT-CHECKLIST.md). Every workflow imports inactive, with no credentials, and with every node that talks to an outside account disabled.

To change logic: edit `logic/`, add a test, run `npm run build`, and commit the module and the regenerated workflows together.

## What the checker checks

`npm run check` runs 322 checks without an n8n instance:

- **Structure:** unique node names, every connection points at a real node, every node is reachable from the one trigger, webhooks use Header Auth and answer through a Respond node.
- **Sanitization:** no workflow id, `webhookId`, credentials, instance metadata or pinned data; URLs only on `hooks.example.com`; workflows import inactive; Notion and HTTP nodes ship disabled.
- **Execution:** every Code node runs in a fresh `node:vm` context with only `$json` and `$`, like n8n's sandbox, so `require` or `process` fails here as it would there. The output for every sample deal, lead and brief is compared with the golden results, and invalid payloads, prototype keys and an unusable model reply are checked too.

Tests break each rule in a scratch copy and confirm the checker fails with a message naming it.

## Verification results (synthetic sample data)

These numbers come from this repo's own test run on the synthetic samples, not from production use.

- **95 tests** in 8 files (vitest), all passing on Node 22. 56 are logic tests: the reference pack's 55 (only the test runner changed) and one for the prototype-key fix.
- **Workflow checker: 322 checks** across the 6 workflows, all passing.
- **Golden parity:** all 12 sample deals and 10 sample leads match the reference results in the logic tests. Run through the generated Code nodes, the deals, the leads and the 3 sample briefs all match too. The reference file is pinned by SHA-256.
- **Coverage of `logic/`: 99.2% of lines, 87.1% of branches** (CI fails under 80%).
- `logic/` and `scripts/` typecheck under `tsc --checkJs --strict` (JSDoc types).

## Security and privacy

- Workflows carry **no credentials, IDs or real URLs**. Webhooks use n8n's encrypted Header Auth credential, which you create on import with a fresh `openssl rand -hex 32`.
- **Successful executions aren't saved**, since they hold lead and seller details. Error executions are, for debugging.
- **Error alerts carry no payload data.** HOT-lead alerts carry company, score and next action only.
- Model output is **parsed strictly**; drafts are **never sent automatically**.
- gitleaks and a sensitive-data scanner run in a pre-commit hook and in CI. See [SECURITY.md](SECURITY.md) and [SECURITY-AUDIT.md](SECURITY-AUDIT.md).

## Roadmap

- Import-test each workflow on a current n8n release and record the result in `docs/IMPORT-TEST.md`.
- HMAC-signed webhook variants for callers that can sign requests (the design is in `re-deal-intelligence`).
- A Google Sheets variant of the Notion nodes.
- Generate the workflow docs' sample responses from the checker run, so they can't go stale.

## How this was built

Built with Claude Code. Independently reviewed in a separate Claude session, and reviewed by Joey Al. Details in REVIEW-REPORT.md.

## License and contact

MIT. See [LICENSE](LICENSE).

Questions or project inquiries: see my GitHub profile.
