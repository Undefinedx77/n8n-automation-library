# Decisions

## ADR-001: The logic stays JavaScript (an exception to TypeScript)

**Decision.** `logic/` is ESM JavaScript with JSDoc types, checked by `tsc --checkJs --strict`. The other repos in this portfolio are TypeScript.
**Why.** n8n Code nodes run JavaScript, and the generator embeds the module source verbatim. A TypeScript source would need a transpile step, and then the tested code and the shipped code would differ.
**Cost.** JSDoc types are wordier than TypeScript, and some casts are written as `/** @type {…} */ (value)`.

## ADR-002: Workflows are generated and committed

**Decision.** `workflows/*.json` are build output, committed to the repo. CI runs the generator with `--check` and fails if they differ.
**Why.** Users import the JSON files directly, so they must be in the repo. Generating them means a fix to the logic can't miss a workflow.
**Cost.** Two files change for every logic change: the module and the workflow JSON.

## ADR-003: The checker runs Code nodes in node:vm

**Decision.** Each Code node runs in a fresh `vm` context with only `$json` and `$`. In the reference pack it ran as an `AsyncFunction` with full Node globals.
**Why.** n8n's Code node sandbox doesn't offer `require`, `process` or Node's fs. Running without them catches code that would fail on import.
**Cost.** `vm` isn't a security boundary, so the checker should only run on workflows you trust. It's for this repo's generated files.

## ADR-004: Auth is n8n Header Auth, not HMAC

**Decision.** Webhooks use n8n's Header Auth credential.
**Why.** The secret is stored encrypted by n8n, not in the workflow, and every n8n caller can send a header. The June version hard-coded the key in an IF node.
**Cost.** A static header can be replayed if it leaks. Callers that can sign requests should use the HMAC design in `re-deal-intelligence` (roadmap).

## ADR-005: Outside accounts ship disabled

**Decision.** Every Notion and HTTP node ships `disabled: true`, and the checker enforces it.
**Why.** An imported template should never write to an account its user hasn't connected and reviewed.
**Cost.** One more setup step per workflow.

## ADR-006: Node 22.13 or newer, Vitest 5

Same tooling floor as the other repos (TypeScript 6 for checking, Vitest 5, ESLint 10). Node 20 reached end of life in April 2026.

## ADR-007: TypeScript major updates wait for typescript-eslint

Dependabot ignores TypeScript major versions (`.github/dependabot.yml`): the TypeScript 7 update failed `npm ci` because typescript-eslint 8.77 doesn't support it yet, so a major moves only by hand, once the linter does.

## ADR-008: @types/node follows the lowest supported Node

Dependabot ignores major `@types/node` updates, so the types match Node 22 (the `engines` floor) and code can't use APIs that Node 22 lacks.
