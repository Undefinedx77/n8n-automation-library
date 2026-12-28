# Architecture

```
logic/       the tested source: plain ESM JavaScript with JSDoc types, no Node APIs
scripts/
  build-workflows.mjs   logic/ → workflows/*.json (--check: fail if workflows/ is stale)
  check-workflows.mjs   structure, sanitization, and every Code node run against the samples
  demo.mjs              one sample through each workflow's main Code node
  scan-sensitive.ts     secrets and personal-data scanner (pre-commit and CI)
workflows/   generated, committed, imported into n8n
tests/
  logic/       the reference pack's logic tests (hand-computed cases and golden parity)
  workflows/   generator and checker tests, including deliberately broken copies
examples/    synthetic sample data, golden results, data model (schemas + CSVs)
docs/        one page per workflow, import checklist, decisions
```

## How a Code node is built

```mermaid
sequenceDiagram
  participant M as logic/*.mjs
  participant G as build-workflows.mjs
  participant W as workflow JSON
  participant K as check-workflows.mjs
  G->>M: read source
  G->>G: drop import lines and export keywords
  G->>W: jsCode = header + each module + a short n8n adapter
  K->>W: read jsCode
  K->>K: new vm context, wrap as async ($json, $) => { … }
  K->>K: run on each sample payload
  K->>K: compare with expected-results.json
```

The adapter is the only code that exists only in the workflow. It reads `$json.body`, calls the module functions, and returns `{ json }`. Each adapter is a few lines, and the checker runs it with the rest.

## Why the logic stays JavaScript

n8n Code nodes run JavaScript. Keeping the modules in JavaScript means the generator pastes the exact source the tests ran, with no transpile step in between. Type safety comes from JSDoc and `tsc --checkJs --strict`. Lint gives `logic/` no Node globals, so the modules can't come to depend on anything n8n's sandbox doesn't have (ADR-001).

## What depends on what

- `workflows/` depends on `logic/` and `scripts/build-workflows.mjs`. CI rebuilds and fails on any difference.
- The checker depends on `workflows/` and `examples/sample-data/`. It doesn't import `logic/`, so it tests what ships, not what the source says.
- `expected-results.json` comes from the reference pack and is pinned by hash, so neither the logic nor the workflows can quietly redefine "correct".
