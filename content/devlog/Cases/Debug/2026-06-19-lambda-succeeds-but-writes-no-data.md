---
type: case-debug
date: 2026-06-19
tags: [debug, aws, lambda, infra]
aliases: [S3 event trigger missing, function never invoked, chart came out blank, success but nothing written, size tracker not firing]
status: solved
publish: true
---
# Successful driver run, empty DynamoDB, blank plot

CS6620 assignment 2 was an application on AWS that tracks how big a storage bucket is. It has three Lambda functions, which only run when something calls them. The driver adds and removes objects in an S3 bucket, the size tracker is supposed to run on each of those changes and write the bucket's total size into a DynamoDB table, and the plotter reads the table and draws a chart. The driver reported success, but the chart came out empty every time.

The connection between the bucket and the size tracker had never been created when the application was deployed, so the size tracker was never called and the table stayed empty. The driver's success only covered its own work on the bucket. Once the missing permission and the bucket's event notification were added by hand, the chart had data.

The broken link is in red here:

```mermaid
flowchart LR
    D[driver lambda] -->|add/remove objects| S3[(S3 bucket)]
    S3 -. trigger never wired .-x ST[size-tracking lambda]
    ST -->|should write| DB[(DynamoDB)]
    DB --> P[plotting lambda] --> IMG([empty chart])

    classDef broken fill:#fdecea,stroke:#dc4c5a,stroke-width:2px,color:#b3261e;
    class ST,IMG broken;
```

## Symptom

The driver returned success with no errors, and the chart was blank. Before blaming the chart, the question was whether there was any data at all, so the rows in the table were counted:

```bash
aws dynamodb scan --table-name S3-object-size-history --select COUNT
```

There were zero. So this wasn't a plotting problem. Nothing was being written, which meant the size tracker either never ran or failed outright.

## Cause

The first guess was that it never ran. Two things have to exist for S3 to call a function: the bucket needs a notification that names the function, and the function needs a policy that lets S3 call it. Both were looked up:

```bash
aws s3api get-bucket-notification-configuration --bucket cs6620-assignment2-$ACC
aws lambda get-policy --function-name cs6620-a2-size-tracking
```

The notification came back empty and the policy lookup returned ResourceNotFound, so neither existed. The deploy script does contain the step that sets up the trigger, but the bucket carried none of it, so that step didn't succeed at deploy time.

## Fix

The two missing pieces were added by hand: permission for S3 to call the size tracker, and a notification on the bucket that points at it. After the test data was cleared and the driver rerun, the chart plotted 5 points with real data behind them.

A side question got answered too, which was why the total size was so large. The plotter saves its chart, a 22-33 KB image, back into the same bucket on every run, and the size tracker measures the whole bucket. So nearly all of the total is that one image, and the text files are a few bytes each. The design measures itself there, and it isn't a bug.

## False evidence

Two things confused the work between finding the cause and that final result.

First, some layer around the shell was rewriting commands. It swallowed the three characters `:fu` out of the function's address while the trigger was being added. Sending the commands through boto3, a JSON file or a direct call that skipped that layer avoided it.

Second, the driver was rerun with the trigger in place, and the table still counted zero rows. The size tracker's log said it had run, with the right size and count, and that its write had succeeded. A log claiming a successful write against an empty table was even stranger than the original symptom. I had two theories, and both were wrong:

- The table was expiring rows right away. But expiry was turned off, and a row written by hand showed up immediately.
- The deployed code differed from my local copy. But the downloaded package was identical, and in that code the log line only prints after the write has succeeded.

What settled it was a test that left the driver out. One object went into the bucket by hand, and a few seconds later the table was read with a consistent read, which returns the latest data. The row was there and it stayed, so the chain worked. Looking back, the contradiction came from timing and caching between adding the trigger and rerunning, made worse by the wrong readings from the rewritten commands.

## Lessons

When something succeeds but produces nothing, work out which layer succeeded. The driver's success covered only its own step and implied nothing about what came after it. Next time I'll start there and then walk the data flow one segment at a time, which is [[binary-search-fault-localization]] applied along a pipeline.

When output is too illogical to be possible, suspect the tools that produced it. A command rewritten on the way, like the address here, manufactures false evidence, so I'd go around that layer and rule out the observation tools themselves.

Test a pipeline with the smallest live input there is. Dropping in one object by hand was faster and more trustworthy than rerunning the whole driver.

When the evidence contradicts itself, knock down one theory at a time. I did that with row expiry and then with the deployed code, and I'd do it again before settling on the first plausible explanation.

## References

- The deploy step that didn't succeed: `setup_s3_trigger`
- The permission that was missing: `add-permission` for `s3.amazonaws.com`
- The call that skipped the rewriting layer: `rtk proxy`
- The final result: `plotted_points: 5`

## Related

- [[systematic-troubleshooting]]
- [[binary-search-fault-localization]]
- [[log-placement]]
- [[reproduce-before-fixing-verify-after]]
- [[RCA]]
