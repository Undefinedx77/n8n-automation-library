# Contributing

1. `npm install` (also points git at `.githooks/`, so the pre-commit hook runs gitleaks and the sensitive-data scanner).
   Install [gitleaks](https://github.com/gitleaks/gitleaks) 8.x, or set `GITLEAKS_BIN` to its path.
2. Change logic in `logic/`, never in `workflows/`. Add a test with hand-computed expected values in `tests/logic/`.
3. `npm run build` regenerates `workflows/`. Commit the module and the workflow JSON together.
4. `npm run verify` runs the build check, the workflow checker, typecheck, lint, tests with the coverage gate, and the scan.
5. Use conventional commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`).

**`logic/` must run in n8n:** no `import` of anything but `./shared.mjs` and sibling modules, no Node APIs. Lint and the checker both enforce this.

**Changing a rubric or formula:** the golden comparisons will fail, by design. Explain the change in `docs/DECISIONS.md`, and update `expected-results.json` and its pinned hash in the same commit.

**Sample data must stay synthetic:** fictional names, `example.com` / `.org` / `.net` emails, `555-01xx` phone numbers, ZIP codes `00101`–`00106`.

**Private terms for the scanner** go in `SCAN_DENYLIST` or a gitignored `.scan-denylist` file. Never in a commit.
