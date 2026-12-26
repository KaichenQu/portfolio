---
type: agent-lesson
date: 2026-12-03
tags: [ci, github-actions, design, multi-agent, review]
aliases: [self built retry keeps finding races, stuck in progress CI job, do not reinvent rerun logic]
---
# Look up prior art before designing a recovery mechanism

**Mistake**: a self-hosted CI service had one known gap: a job whose clone died stayed "in progress" on GitHub for about 14 minutes. The lead had the service cancel and re-run such workflow runs itself (cancel, force-cancel after 60 s, `rerun-failed-jobs`, a rescue file, job scans), from several threads. Three review rounds each found new race bugs in it (a normally finished job "rescued", a re-run already on the hosted runner cancelled after a restart, a lost job marked handled after a failed scan), and a fourth audit listed 17 blocking interleavings. About four hours went into it, and the owner asked why it was taking so long.

**Root cause**: the design was invented without checking how established projects handle a lost runner. actions-runner-controller, github-aws-runners, GARM, Actuated, Cirrus/Orchard and myshoes all replace runner capacity and leave the job's outcome to GitHub, which fails a job whose runner vanished after about ten minutes. A daemon that writes to workflow runs has to reason about GitHub state that lags by seconds to minutes, and it races with that state.

**Rule going forward**:
- Before adding any mechanism that cancels, retries or re-runs work in a system you do not own (workflow runs, queued jobs, someone else's tasks), look up what the mature projects in that space do. Read their docs, repositories and issue threads, and decide from that.
- Do it at the first sign of trouble: a second fix round on the same mechanism, or a review that finds a new class of race. Do not wait for round three. Run the lookups in parallel with the ongoing work, across several sessions.
- Prefer the boring split: the daemon provisions, cleans up and reports capacity; the platform decides job outcomes; a person clicks re-run in the rare case. Enforce it with a test that fails if run-level endpoints appear in the source.

**Source**: [[2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]]
