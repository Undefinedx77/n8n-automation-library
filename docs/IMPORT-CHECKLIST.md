# Import checklist (n8n)

The checker proves each workflow's structure and runs its code. It can't prove that a particular n8n version accepts every node parameter. **These workflows have not been import-tested on a live instance yet.** When you have one (n8n Cloud, or the self-hosted Community Edition), confirm the following, and please open an issue with what you find.

1. **Import** each file (Workflows → Import from File). All of them import **inactive**.
2. **Open every node** and look for red warnings, especially the LLM chain, the chat model, the Notion and the IF nodes. Re-select any option that shows as invalid. Note the n8n version.
3. **Webhooks:** create one **Header Auth** credential with a fresh value from `openssl rand -hex 32`. Never reuse an old value.
4. **Chat model:** the template names `gpt-4o-mini` as a placeholder. Pick a current small model, or swap in another chat model node.
5. **Notion and alert nodes:** connect your account, paste the database ID or webhook URL, then enable the node.
6. **Test** with the workflow's test URL and a body from `examples/sample-data/`. Compare the response with the doc in `docs/workflows/` and with `examples/sample-data/expected-results.json`.
7. Set **Ops | Error Notifier** as the Error Workflow on the others, then activate.

Record the result (n8n version, warnings, fixes) in `docs/IMPORT-TEST.md`.
