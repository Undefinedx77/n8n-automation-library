# Data model (replaces the Notion workspace)

| Database | Schema key | CSV | Used by |
|---|---|---|---|
| Deal Pipeline | `deal_pipeline` | `csv/deal-pipeline.csv` | Deal Finder, Offer Calculator |
| Buyers List | `buyers_list` | `csv/buyers-list.csv` | Buyer Matcher |
| Active Contracts | `active_contracts` | `csv/active-contracts.csv` (headers only) | contract deadline tracking |
| Lead Pipeline | `lead_pipeline` | `csv/lead-pipeline.csv` | Lead Scorer |
| Outreach Log | `outreach_log` | `csv/outreach-log.csv` | outreach tracking |
| Content Calendar | `content_calendar` | `csv/content-calendar.csv` | Caption Writer |

The rows are the synthetic sample data, already scored. `schemas.json` lists every column with its Notion property type and select options.

## Importing

- **Notion:** use Import → CSV. Notion creates a database and makes every column text. Then change the types to match `schemas.json`, for example `Score` to Number, `Tier` to Select and `Email` to Email.
- **Google Sheets / Excel:** use File → Import. Set the `ZIP` column to plain text **before** importing, or values like `00101` lose their leading zeros.
- **Airtable:** import the CSV and set field types from `schemas.json`.

## Where these come from

The schemas, the CSVs and `../sample-data/expected-results.json` were generated from the logic and the sample data in the reference pack this repo was built from. They're committed as data here; nothing in this repo regenerates them. `expected-results.json` is pinned by SHA-256 in `tests/workflows/generator.test.ts`, so a change to it has to be deliberate.
