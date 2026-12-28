# Ops | Error Notifier

**File:** [`workflows/ops-error-notifier.json`](../../workflows/ops-error-notifier.json) · **Trigger:** n8n Error Trigger

Sends a one-line alert when any workflow that uses it as its Error Workflow fails.

```mermaid
flowchart LR
  T[On Workflow Error] --> F[Format Alert<br/>Code]
  F --> S[Send Alert<br/>HTTP, disabled]
```

## Alert text (sample)

```text
n8n error in "RE | Deal Finder & Scorer (reference)" at "Validate & Score": Cannot read properties of undefined
https://n8n.example.com/execution/42
```

## Design notes

- The alert carries the workflow name, the failing node, the error message cut to 300 characters, and the execution link. **No payload data goes out**, so lead and seller details stay in n8n.
- Every field is optional: a missing one prints "unknown workflow" or "unknown node", never "undefined".

## Setup

1. **Send Alert** ships disabled. Point it at your Slack, Discord or email-relay webhook, then enable it.
2. In each other workflow: Settings → Error Workflow → **Ops | Error Notifier**.
