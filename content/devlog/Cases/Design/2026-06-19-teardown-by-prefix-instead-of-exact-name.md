---
type: case-design
date: 2026-06-19
tags: [design, aws, infra]
aliases: [delete aws resources by name prefix, random suffix on IAM role, role not found during cleanup, lambda cleanup script, protect service-linked roles]
status: solved
publish: true
---
# Teardown: deleting by prefix instead of by exact name

My CS6620 assignment creates Lambda functions, IAM roles, layers and a REST API in AWS, and a teardown script cleans them up. At first it deleted them one at a time by the full names hardcoded in `config.py`. Then a cleanup run failed with `Role not found: cs6620-a2-size-tracking-role`, although the function itself deleted fine.

It turned out that AWS had added a random suffix to the role name, so a hardcoded full name could never match it, and I changed the script to delete by prefix.

## Background and constraints

The next step was to check what the account actually had:

```bash
aws iam list-roles --profile admin --query "Roles[].RoleName" --output text
```

The role is really called `cs6620-a2-size-tracking-role-l9kbz5d9`, and that last part is what AWS appended.

I had a few constraints for the change:

- Cleanup must still work after a rename ("whatever I name it, it gets deleted").
- Never touch AWS's own service-linked roles (the five `AWSServiceRoleFor*`).
- Keep the existing structure: still read `config.py`, still use the same boto3 session.

## Candidate options

### Option A: keep exact names, but list and fuzzy-match before teardown

One way was to keep the full names, list every role in the account before teardown, and delete anything whose name contains the assignment name. It's a small change, but "contains" matches far too much, so it's easy to over-delete, and the logic ends up scattered.

### Option B: prefix matching (chosen)

The other way was to define `RESOURCE_PREFIX = 'cs6620-a2'` and delete every function, role, layer and API whose name starts with it, whatever AWS tacked on at the end. As long as every resource is created with that prefix, deploy and teardown line up, and the decision lives in one place. The catch is that a prefix that's too short can sweep up unrelated resources, so it needs an allowlist to protect the default ones.

## Decision

I picked Option B, because the trouble came from AWS's random suffix and prefix matching deals with exactly that. What I wanted was to "delete cleanly under any name I choose", and relaxing the match down to the prefix is enough for it.

![Deploy and teardown share a resource prefix so a generated role suffix survives name matching, with service-linked roles excluded from deletion.](../../Diagrams/2026-06-19-teardown-by-prefix-instead-of-exact-name.deletion-boundary.svg)

I limited what it can delete in two ways:

1. It only deletes resources that start with the given prefix. `str.startswith` accepts a tuple, so when assignment1's leftovers (prefix `size-tracking-lambda-`) later needed cleaning too, adding one more prefix to the tuple was enough and the logic didn't change.
2. It always skips service-linked roles, the ones whose path is `/aws-service-role/`, so AWS's built-in roles are never touched.

## Module split

- `config.py` is the only source of names, and it now has `RESOURCE_PREFIX`. Deploy and teardown both read from it, so a rename is a one-place edit.
- `teardown_lambdas.py` lists the four resource kinds and deletes by prefix. Before deleting a role it detaches the attached policies and removes the inline ones, because AWS refuses the delete otherwise. The listing goes through a paginator so nothing past the first page is missed.

## Data flow

`config.RESOURCE_PREFIX` → teardown lists each resource kind with a paginator → the name `startswith(prefix)` and is not service-linked → delete.

## Not done (YAGNI)

I didn't build a configurable "matching rule engine" and didn't use regexes. A prefix plus an allowlist for service-linked roles covers what I need, and another layer of abstraction would only make the code harder to read.

## Lessons and tricks

What caught me was matching a full name against a name the platform generates. Such names may carry a random suffix, so next time I'll match on the stable prefix.

In a bulk delete script I'll write down explicitly what must never be deleted (here, service-linked roles), so a reader sees it at once and I'm not relying on the prefix happening not to match.

Deploy and teardown both take their names from `config.py`, so what gets created and what gets deleted can't drift apart. This is what [[drawing-module-boundaries]] calls grouping by reason to change.

When listing cloud resources I'll use the SDK's paginator and not assume one page holds everything.

## Related

- [[drawing-module-boundaries]]
- [[yagni-and-designing-for-present-requirements]]
- [[2026-06-19-lambda-succeeds-but-writes-no-data]]
