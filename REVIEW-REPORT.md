# Review Report: n8n-automation-library

Phase 5 (verification gate), 2026-12-27, Node v22.24.0.

**Automated gate: PASSED.** Independent review done; owner review not yet recorded; and the workflows are **not import-tested** on a live n8n instance (see below).

## Checks

| Check | Result |
|---|---|
| Canary first (a random fake token planted in a scratch copy) | Caught by gitleaks, the scanner and `/usr/bin/grep`. The copy was then deleted. |
| gitleaks, full history | No leaks |
| Sensitive-data scanner with the private denylist | 0 findings in 65 files |
| Hostname (three forms) and local username in tracked files | 0 |
| Commit identity | Every author and committer address is `users.noreply.github.com` |
| Fresh clone (session scratchpad), `npm ci`, no `.env` or denylist | `npm audit` clean, typecheck clean, lint clean, tests green, `npm run demo` green, also with an empty environment |
| Generated workflows match `logic/` | `build-workflows.mjs --check` passes in the clone |
| Workflow checker | 322 of 322 checks pass in the clone |
| Tests | 95 passed in 8 files, on three consecutive runs |
| Golden parity | 12 deals and 10 leads in the logic tests; deals, leads and 3 briefs through the generated Code nodes. The expected-results file is pinned by SHA-256. |
| Coverage of `logic/` | 99.2% lines (96.7% statements), 87.1% branches (gate: 80%) |

## Not done

| Item | Status |
|---|---|
| Import test on a live n8n instance (`npx n8n`) | Skipped by owner decision. The README says "Not import-tested" at the top; [docs/IMPORT-CHECKLIST.md](docs/IMPORT-CHECKLIST.md) lists what to confirm. |

## Reviews

| Review | Status |
|---|---|
| Self-review during the build (Claude Code) | Done, below |
| Independent review | Separate Claude session on commit `81f6a1d`, 2026-12-27. Findings: 0. |
| Owner review (Joey Al) | Not yet recorded |
| Gemini review | Not done: the CLI's free sign-in no longer supports this client. Not claimed anywhere |

The README's "How this was built" line is: "Built with Claude Code. Independently reviewed in a separate Claude session. Details in REVIEW-REPORT.md." The owner review is added to it, and to this table, once Joey Al confirms he has read the README on GitHub.

## Builder self-review (not independent)

| ID | Finding | Fix |
|---|---|---|
| R-01 | Prototype-key lookups: `"rubric": "constructor"` crashed the Lead Scorer, and `"constructor"` was accepted as a caption platform. | Own-key checks, 7 new checker checks and a logic test (SECURITY-AUDIT F-02, F-03) |
| R-02 | The checker crashed with a stack trace when a Code node threw. | Errors become a failed check with the message |
| R-03 | The README first said golden parity covered briefs in the logic tests. It doesn't: only the checker compares briefs. | README corrected |

## Open items

1. The owner review (Joey Al), not yet recorded. The separate Claude-session review is done.
2. An import test on a live n8n instance, recorded in `docs/IMPORT-TEST.md`.
3. After the reviews: tag `v0.1.0` (and, once going public, the release, branch protection and private vulnerability reporting).

## Fix pass (2026-12-27)

One pass of fixes before the owner's review, pushed as one push.

- Coverage label corrected: the figure reported as lines (96.7%) was statements. Lines are 99.2%.
- Dependabot: the `actions/checkout` and `actions/setup-node` updates were merged after CI passed on each; the TypeScript 7 group PR was closed, and TypeScript major updates are now ignored in `.github/dependabot.yml` (see `docs/DECISIONS.md`).
- Gate re-run in a fresh clone at `5f33611`: canary caught by all three tools, gitleaks on full history clean, scanner with the private denylist 0 findings, 95 tests passed, two repeat runs green, demo green with a normal and an empty environment.

## Independent review findings

None for this repository in the separate Claude session's review of commit `81f6a1d` (2026-12-27).
