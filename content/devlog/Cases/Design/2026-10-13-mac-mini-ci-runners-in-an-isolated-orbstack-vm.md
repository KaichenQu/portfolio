---
type: case-design
date: 2026-10-13
tags: [design, infra, ci, github-actions, orbstack, docker, macos]
aliases: [self hosted runner on mac mini, move CI off Ubicloud, heartbeat fallback to cloud runner, run untrusted CI in a VM, save CI cost with own machine]
status: solved
publish: true
---
# Mac mini CI runners in an isolated OrbStack VM

I moved the four heavy [[CI-CD|CI]] jobs of one application repository off Ubicloud, a company that hosts build machines, and onto a Mac mini. GitHub lets you install its runner program on a machine you own, and jobs that ask for that machine's label then run there. The awkward part is that CI runs other people's code, and that the database containers these jobs start only work on Linux.

So the runners live in a Linux virtual machine on the Mac, cut off from the Mac's files and network. The virtual machine sends a heartbeat every minute, a sign that it's still up, and when the heartbeat stops, new CI runs go back to Ubicloud without anyone switching them. On the first run, on 2026-10-13, three of the four jobs passed at the first attempt. The fourth failed because the test browser's system libraries were missing, and the setup script now installs them.

## Setup

1. OrbStack, a macOS app that runs lightweight Linux machines and Docker, holds the virtual machine. It may use at most 12 of the Mac's 18 cores and 24 of its 48 GB of memory, and idle memory goes back to macOS.
2. Six runners work inside it, each as its own service. Two pull requests bring eight jobs for those six slots, so they run nearly in parallel, and a third waits for a free one.
3. Each runner is capped at 4 cores so that one job's test workers can't starve the others. In one measured CI run, the web and server unit tests peaked at 7.
4. Four scripts do the work from the Mac: set up, start the heartbeat, check health, and take everything down. Each skips what already exists, so it's safe to run again.

Two kinds of job stayed where they were. Deploy builds need an x86 machine and the Mac is arm64, and the light jobs take only seconds on GitHub's own runners.

## Result

| Job | First run |
| --- | --- |
| Web and server tests | passed, 66 s |
| API tests with a database | passed, 109 s |
| Deploy script tests | passed, 92 s |
| Full-stack browser test | failed, browser libraries missing |

The browser's install command downloads the browser only, and not the 15 system packages it needs on Ubuntu.

Disk use was well above the README's estimate, with the virtual machine at 14.2 GB instead of 2 to 3 GB. Each CI job had also left an unnamed database volume behind, and a probe found 8 of them holding 640.6 MB. A cleanup now runs every 3 days. It never touches a runner that is working, and it clears those volumes and the shared caches only when no job is running at all.

## Options

| Decision | Picked | Passed over | Why |
| --- | --- | --- | --- |
| Where jobs go | A heartbeat every minute, and the Mac gets jobs only while the last one is under 5 minutes old | Switching a repository setting by hand | Someone would have to switch back before the Mac goes down, and jobs already queued would keep waiting |
| Dependency caches | The six runners share the package tools' own caches | Each job unpacks a cache archive | Unpacking into a shared folder while other jobs read it corrupts files |
| Token for the heartbeat | One limited to a single repository's variables | A classic token with the `repo` scope | The classic one is only a fallback, if the organisation doesn't allow the narrow kind |

The picks have costs too. The heartbeat needs a token that can write the repository's variables, and that token has to live inside the virtual machine. Routing can lag the Mac's real state by up to 5 minutes. And if a shared cache ever breaks, it has to be cleared by hand.

## Isolation

Before closing the virtual machine off, a probe inside it showed what a job could have seen. It could list and read the Mac's home folder, and the Mac's system folders were mounted with write access. It could also see the storage of other virtual machines, including databases and a bot's keys.

Two OrbStack settings then removed the Mac's files, its helper commands and the host network, and left internet access, which the runners need to reach GitHub.

![The runners, the heartbeat and the database containers sit inside the closed-off virtual machine, which can reach GitHub but not the Mac's files or network.](../../Diagrams/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm.topology.svg)

The documented check afterwards is this:

```bash
orb config get machine.ci-runner.isolated      # true
orb -m ci-runner -u runner ls /mnt/mac         # must be empty or missing
mount | grep -ci virtiofs                      # inside the VM: must print 0
```

It counts only the kind of mount the Mac's folders use. The storage of the other virtual machines was mounted a different way, so this check wouldn't show it, and whether the isolation removes it isn't recorded. There's no recorded probe from after the change either.

Inside the virtual machine a job can become root, so the boundary is the edge of the machine and not the user account. A job could therefore read the heartbeat token. The exposure is limited, because the token only covers the variables of one repository.

## Fallback

Every minute the virtual machine writes the current time into a variable on the repository, and the workflow compares it with the clock at the start of each run. If no runner is active it writes nothing, so stopping the runners is enough to send new runs elsewhere.

![Heavy jobs go to the Mac only while the last heartbeat is under 5 minutes old and the labels are set, and otherwise to Ubicloud.](../../Diagrams/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm.routing.svg)

The heartbeat stops when the Mac or the virtual machine is down, and when the runners are stopped. The scripts imply a third case. The token expires in about a year and nothing renews it, and when it lapses the routing falls back the same way.

Falling back doesn't rescue work already under way. A job queued for the Mac stays queued until someone cancels or re-runs it, and a running job fails about 10 minutes after its runner stops answering, though a re-run then goes to Ubicloud.

![Setting up the machine makes the runners available, setting the labels sends heavy jobs to them, and stopping the machine lets new runs go back to Ubicloud.](../../Diagrams/2026-10-13-mac-mini-ci-runners-in-an-isolated-orbstack-vm.lifecycle.svg)

The teardown script puts CI back on Ubicloud first and removes the runners afterwards. It also removes any leftover runner whose name starts with this machine's prefix, which catches those whose virtual machine is already gone.

## Lessons

Make the setting that sends work to a fragile machine one that has to be kept fresh. Whether it's the power, the virtual machine, the runners or the token that goes, the heartbeat stops and CI falls back by itself.

Probe what untrusted code can see before isolating it, and check every kind of access the probe found afterwards. This time the check covered only the kind that had prompted it.

Runners sharing one home folder can share caches that the tools write atomically. They can't share caches restored by unpacking an archive.

Some OrbStack settings only take effect after OrbStack itself restarts, so the setup script reads each value and restarts only when it changed. The general form is in [[config-on-disk-is-not-config-in-effect]].

A scheduled script whose output is thrown away has to write its own failures to a file. Here that log is the only record of a failed heartbeat. See [[cron-script-silent-death-under-set-e]].

## References

- Scripts: `setup.sh`, `heartbeat.sh`, `status.sh`, `teardown.sh`
- Repository variables: `CI_RUNNER_SMALL` and `CI_RUNNER_LARGE` hold the labels, `CI_RUNNER_HEARTBEAT` the time of the last heartbeat
- Forcing Ubicloud by hand: `gh variable delete` on the two label variables
- Isolation settings: `isolated` and `isolate_network`
- CPU cap per runner: `CPUQuota=400%` in a systemd drop-in
- Database containers: `services: postgres`, supported by the runner only on Linux
- Browser install that leaves out system libraries: `playwright-core install chromium`
- Failed heartbeats: `/var/log/ci-heartbeat.log`

## Related

- [[2026-06-19-teardown-by-prefix-instead-of-exact-name]]
- [[config-on-disk-is-not-config-in-effect]]
- [[cron-script-silent-death-under-set-e]]
- [[2026-07-07-cron-job-appears-untriggered-script-died-silently]]
- [[2026-11-04-structure-assistant-submit-recovery-and-abandon]]
- [[2026-10-26-self-hosted-ci-on-shared-mac-mini]]
- [[2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]] (what replaced this setup: one-job clones instead of persistent runners)
- [[CI-CD]] · [[PR]] · [[Playwright]] · [[pipefail]]
