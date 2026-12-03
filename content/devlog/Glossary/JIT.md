---
type: glossary
tags: [glossary, ci]
---
# JIT

**Full name**: Just-in-time (here: a just-in-time runner configuration)

In GitHub Actions, a JIT runner config is a single-use registration created through the REST API (`generate-jitconfig`) and passed to the runner as `run.sh --jitconfig <config>`. The runner takes exactly one job and is then removed from the repository, which makes it the usual building block for ephemeral self-hosted runners.

Example usage:
> Each slot registers a JIT runner, clones the template, runs one job and is deleted.

## Related
- [[CI-CD]]
- [[2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]]
