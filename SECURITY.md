# Security policy

## Reporting a vulnerability

Please report it privately through GitHub: on this repository's **Security** tab, choose **Report a vulnerability**. Don't open a public issue for a security problem.

I aim to acknowledge reports within 7 days.

## Supported versions

Only the latest release on `main` receives fixes.

## What's in scope

- Anything in a workflow that could leak a credential, payload data or an instance detail
- Input handling in the Code nodes (validation, prototype keys, model-output parsing)
- The generator, the checker and the sensitive-data scanner

## Design notes

- Workflows contain no credentials. Webhook auth is n8n's Header Auth credential, created on import.
- Nodes that write to outside accounts ship disabled.
- Successful executions aren't saved (`saveDataSuccessExecution: none`); error alerts carry no payload data.
- `scripts/check-workflows.mjs` runs Code nodes in `node:vm`, which isn't a security boundary. Run it only on workflows you trust.
- All data in `examples/` is synthetic.
