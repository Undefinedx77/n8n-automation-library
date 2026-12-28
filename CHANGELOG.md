# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-27

### Added

- Six n8n workflows generated from `logic/`: Deal Finder & Scorer, Offer Calculator, Buyer Matcher, Lead Scorer, Caption Writer, Error Notifier.
- `build-workflows.mjs --check` and a CI step that fails when `workflows/` is stale.
- Workflow checker (322 checks): structure, sanitization, and every Code node run in a `node:vm` sandbox against the samples and golden results.
- JSDoc types on `logic/` and `scripts/`, checked with `tsc --checkJs --strict`.
- One doc per workflow and an import checklist.
- gitleaks and sensitive-data scanning in a pre-commit hook and in CI.

### Fixed (relative to the reference pack)

- A lead request with `"rubric": "constructor"` (or another prototype key) crashed the Lead Scorer; it now falls back to the default rubric.
- A brief listing `"constructor"` or `"__proto__"` as a platform was accepted with undefined limits; it's now rejected as unsupported.

### Requirements

- Node 22.13 or newer. CI tests Node 22 and 24.
