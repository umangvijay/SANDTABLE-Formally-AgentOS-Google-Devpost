# SANDTABLE security and reporting

For a suspected issue, use **Report a vulnerability** in GitHub Security if available. Otherwise contact the [maintainer](https://github.com/umangvijay) privately to arrange a secure channel. Include the commit, affected component, expected result and a minimal synthetic reproduction. Keep real data, tokens and private endpoints out of public issues and logs.

## Credential boundaries

- API startup skips the remote credential probe. A skipped status means no validity check was made. Explicitly setting `AGENTOS_PROBE_ON_STARTUP=true` permits catalog requests for the chosen provider. Leave it unset for local use. This switch does not disable other integrations or prevent requests initiated by workflows.
- The browser registry supplies a candidate worker origin. The client checks it against the configured list before attaching a worker token. It rejects paths, query strings, fragments and user information. Redirects and ambient HTTP proxies are disabled on that call. Use HTTPS between hosts. HTTP is supported for isolated local networks and offers no transport encryption.
- A trusted origin is an operator decision. It does not establish the identity of every DNS answer, tenant or tool. Keep the registry, worker network and credentials isolated. Do not send one user's data through another user's worker.

## What the demo does

The golden stdio example serves two simulated, read-only tools. It has no hiring backend, network client, vault, persistence or production authentication. Process access is the trust boundary. Use synthetic data only. Inputs are limited to 64 KiB per line. The example expects initialization and the initialized notification before discovery. EOF stops it.

The calculator, catalog test helper and generated connectors have separate execution paths. Treat websites, schema descriptions and tool output as untrusted. Review each destination, operation and permission. Keep generated programs isolated from credentials and host files. Require a person to approve consequential writes. Demo tests cannot establish those guarantees for generated code.

## Offline checks

Run `python3 -m unittest discover -s backend/tests -p test_mcp_boundary.py -v` from the repository root. This exercises the local stdio process, malformed inputs, startup opt-in and worker origin policy. No real provider, live worker or production tenant is tested.

The [external assessment](https://m8ven.ai/mcp/umangvijay/agenticos-google-devpost) is a snapshot. Compare its inspected commit with the code you plan to use. A credential-flow warning alone does not demonstrate a leak.
