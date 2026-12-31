---
type: moc
tags: [moc, infra, chezmoi, config, shell, cron, macos, security]
---
# Dotfiles and infrastructure

36 notes, the largest cluster. Cross-cuts `Cases/`, `Agents/`, `Glossary/`.

![A generated config, the process’s exit or network evidence, and the delivery path need separate checks to explain infrastructure failures.](../Diagrams/dotfiles-and-infra.mechanism-groups.svg)

## chezmoi and templated dotfiles

- [[config-template-overwrites-handwritten-config]] — `chezmoi init` rewrites the whole config from the new template
- [[chezmoi]] · [[age]] · [[whitespace-trimming]]

## Silent shell failures

- [[cron-script-silent-death-under-set-e]] — the rule that prevents it
- [[grep-anchor-vs-ls-trailing-slash]] — an end-anchored regex silently drops decorated entries
- [[pipefail]]

## Guards that reach further than intended

- [[env-file-protection-patterns-fire-on-non-secret-operations]] — matching a filename is not detecting secret access
- [[widening-a-hook-matcher-revisits-every-rule]]

## Config in effect

- [[mcp-server-config-location]]
- [[verify-hooks-fire-before-trusting-them]]

## File transfer and signed URLs

- [[check-signed-url-lifetime-before-designing-resume]] — read the link's validity window before building resume or a longer deadline
- [[SAS]] · [[ICP]] · [[OIDC]]

## Public SSH endpoints under background scanning

Port 22 on a public address gets dictionary attempts around the clock. The security question is
closed by the accepted-login list; the capacity question is `MaxStartups` against the attempt rate.

- [[hand-over-full-state-config-not-deltas]] — the lesson from sending a `sed` delta to a file the user had not yet created
- [[SSH]] · [[VPS]]

## Self-hosted CI and fail-safe routing

- [[2026-10-26-self-hosted-ci-on-shared-mac-mini]] — a billing lock moved tests to a dedicated VM on the shared Mac mini; deploys and their credentials stayed on GitHub-hosted runners
- [[2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]] — the persistent runners replaced by three one-job OrbStack clones advertised through a repository variable; a self-made cancel-and-re-run rescue removed in favour of GitHub failing lost jobs; launchd kills the agent 60 s after SIGTERM
- [[JIT]] · [[CI-CD]] · [[GC]]

## Release packaging and delivery

- [[2026-12-01-four-parallel-codex-workers-on-site-speed-and-audits]] — 368 ms TCP + TLS floor out of 555 ms live TTFB, precompressed Brotli/gzip assets, proxy re-encoding 206 Range responses despite `no-transform`, and SQLite migration hardening
- [[sqlite-migrations-must-survive-rollback-and-index-drift]] — idempotent rollback-safe flag refreshes and `sqlite_schema` index reconciliation for `INDEXED BY`

## Timeout budgets and readiness checks

- [[probe-every-routed-model-after-deploy]] — send one real request per routed model in deploy and health checks, and verify the account plan claim before rolling back

## Container memory limits

- [[2026-12-25-long-screenshot-pdf-takes-ocr-past-container-memory]] — 25:1 and 73:1 screenshot PDFs pushed OCR to 2 to 5 GB past a 1200 MB cron container until they were sliced before rendering

## Keeping credentials off public hosts

- [[decide-credential-scope-before-writing-to-a-host]] — state scope and leak impact and wait for a decision before writing a credential to a host, and look for a pull-queue design first

