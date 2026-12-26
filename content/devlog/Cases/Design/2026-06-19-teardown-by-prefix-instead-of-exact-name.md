---
type: case-design
date: 2026-06-19
tags: [design, aws, infra]
aliases: [delete aws resources by name prefix, random suffix on IAM role, role not found during cleanup, lambda cleanup script, protect service-linked roles]
status: solved
publish: true
---
# Teardown: deleting by prefix instead of by exact name

My CS6620 assignment creates functions, access roles, layers and a REST API in AWS, and a teardown script cleans them up afterwards. At first the script deleted them one at a time, by full names written into a config file. Then a cleanup run failed on a role, although the function itself deleted fine:

```
Role not found: cs6620-a2-size-tracking-role
```

It turned out that AWS had added a random suffix to the role's name, so a full name written in advance could never match it. I changed the script to delete everything whose name starts with the assignment's prefix, and to always skip the roles that belong to AWS itself.

![Deploy and teardown use the same name prefix, so a role with a random suffix still matches, and AWS's own roles are never deleted.](../../Diagrams/2026-06-19-teardown-by-prefix-instead-of-exact-name.deletion-boundary.svg)

## Cause

Listing the roles in the account showed what the role is really called:

```bash
aws iam list-roles --profile admin --query "Roles[].RoleName" --output text
```

```
cs6620-a2-size-tracking-role-l9kbz5d9
```

The last part is what AWS appended.

## Options

I had three constraints. Cleanup must still work after a rename, whatever I call things. It must never touch the service-linked roles, which are AWS's own. And the script keeps its structure, with the same config file and the same AWS session.

| | A: full names plus a fuzzy match | B: match by prefix (picked) |
| --- | --- | --- |
| How | List every role before teardown and delete any whose name contains the assignment name | Set one prefix and delete every function, role, layer and API whose name starts with it |
| For | A small change | Whatever AWS adds at the end no longer matters, and the decision lives in one place |
| Against | "Contains" matches far too much, so it's easy to over-delete, and the logic ends up scattered | A prefix that's too short can sweep up unrelated resources, so the default ones need an allowlist |

I picked B because the trouble came from the random suffix, and prefix matching deals with exactly that. It also covers what I wanted, which was to delete cleanly under any name I choose.

I didn't build a configurable rule engine and didn't use regexes. A prefix plus an allowlist covers what I need, and another layer would only make the code harder to read.

## Method

1. The prefix sits in the config file that deploy and teardown both read, so a rename is an edit in one place.
2. Teardown lists the four kinds of resource and deletes the ones whose name starts with the prefix. When the leftovers of assignment 1 needed cleaning later, adding their prefix was enough and the logic didn't change.
3. Service-linked roles are always skipped, so AWS's built-in roles are never touched.
4. Before a role is deleted, its attached policies are detached and its inline ones removed, because AWS refuses the delete otherwise.
5. The listing goes through every page of results, so nothing past the first page is missed.

## Lessons

Match names the platform generates by their stable prefix. Such names may carry a random suffix, and what caught me here was comparing them with a full name.

A bulk delete script should say outright what must never be deleted. Here that's the service-linked roles, so a reader sees it at once and I'm not relying on the prefix happening not to match them.

Deploy and teardown should take their names from the same place. Then what gets created and what gets deleted can't drift apart, which is what [[drawing-module-boundaries]] calls grouping by reason to change.

When listing cloud resources, use the SDK's paginator and don't assume one page holds everything.

## References

- The prefix: `RESOURCE_PREFIX = 'cs6620-a2'` in `config.py`
- The teardown script: `teardown_lambdas.py`
- Several prefixes at once: `str.startswith` accepts a tuple; assignment 1's prefix is `size-tracking-lambda-`
- Service-linked roles: path `/aws-service-role/`, five named `AWSServiceRoleFor*` in this account

## Related

- [[drawing-module-boundaries]]
- [[yagni-and-designing-for-present-requirements]]
- [[2026-06-19-lambda-succeeds-but-writes-no-data]]
