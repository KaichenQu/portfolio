---
type: case-debug
date: 2026-06-19
tags: [debug, aws, lambda, infra]
aliases: [S3 event trigger missing, function never invoked, chart came out blank, success but nothing written, size tracker not firing]
status: solved
publish: true
---
# Successful driver run, empty DynamoDB, blank plot

CS6620 assignment 2 was an S3 size-tracking application. A driver lambda adds and removes S3 objects, a size-tracking lambda is supposed to fire on the S3 event and write the bucket's total size into DynamoDB, and a plotting lambda reads that table and renders a chart. The driver reported success, but the chart came out empty.

It turned out the trigger from S3 to the size-tracking lambda was never created at deploy time, and the driver's success only covered its own S3 operations. Once the invoke permission and the bucket's event notification were added by hand, the chart had data.

Here's the data flow, with the broken segment in red:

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
The driver invocation returned success with no errors, and the plot was empty. The original report was blunt: "success, but there's nothing there."

## Reproduction
Run the driver lambda, then look at the plot. It's empty every time.

## Investigation timeline

1. Before blaming the plotting step, the question was whether there was any data at all, so DynamoDB got scanned:
   ```bash
   aws dynamodb scan --table-name S3-object-size-history --select COUNT
   ```
   It had zero items, so this wasn't a plotting problem. Nothing was being written, which meant the size-tracking lambda either never fired or failed outright.

2. The first guess was that the lambda is never invoked, so next came the bucket's event notifications and the lambda's policy:
   ```bash
   aws s3api get-bucket-notification-configuration --bucket cs6620-assignment2-$ACC
   aws lambda get-policy --function-name cs6620-a2-size-tracking
   ```
   The notification config was empty and `get-policy` returned ResourceNotFound, so the first read was that the S3 -> lambda trigger had never been created. The lambda had no invoke permission for `s3.amazonaws.com` and the bucket had no event notification. The driver itself was fine, there was just nothing triggering size-tracking.

3. The deploy script does contain the logic that wires the trigger (`grep -n -i "notif\|put-bucket\|add-permission"` finds it), but the bucket carried none of it, so `setup_s3_trigger` didn't succeed at deploy time.

4. Wiring the trigger by hand ran into a tooling trap. While assembling the lambda ARN in the shell, some rewriting layer swallowed the characters `:fu` and turned `...726031:function` into `...726031nction`. Going around the shell with boto3, a JSON file, or a direct call through `rtk proxy` avoided the rewrite.

5. With the trigger in place the driver was rerun, and the scan still came back 0. That didn't add up, so the size-tracking logs were next:
   ```bash
   aws logs get-log-events --log-group-name /aws/lambda/cs6620-a2-size-tracking --log-stream-name '<latest-stream>'
   ```
   They showed the lambda running, with the right size and count, and put_item reaching its success branch. The table scan was still 0. A log claiming a successful write against an empty table was even stranger than the original symptom.

6. My first theory was that TTL was deleting the rows right away.
   ```bash
   rtk proxy aws dynamodb describe-time-to-live --table-name S3-object-size-history
   ```
   TTL was off, and an item written by hand showed up in a scan immediately. The table itself was healthy, so that was out.

7. The second theory was that the deployed code differed from my local copy, say by swallowing an exception or writing to a different table name. The check was to download the zip that was actually deployed and compare:
   ```bash
   URL=$(rtk proxy aws lambda get-function --function-name cs6620-a2-size-tracking --query 'Code.Location' --output text)
   ```
   It was identical, and by the code's own logic that log line only prints once put_item has succeeded. So that was out too.

8. This time the test ran end to end in real time without leaning on the driver. One object went into the bucket by hand, followed a few seconds later by a scan with a consistent read.
   ```bash
   echo probe > /tmp/probe.txt
   rtk proxy aws s3api put-object --bucket "$B" --key probe.txt --body /tmp/probe.txt
   # then wait and run a consistent scan
   ```
   The write landed and stayed. The trigger chain worked.

Looking back, the contradiction in step 5, where the logs reported a successful write and the table stayed empty, came from the timing and caching between wiring the trigger and rerunning, compounded by the corrupted readings from the rewritten commands earlier. Measured with a clean live probe, the chain was intact. The real root cause was the one already found in step 2, that the trigger was never created at deploy time.

## Root cause
The S3 -> size-tracking lambda trigger was never successfully created at deploy time, because the lambda lacked invoke permission for `s3.amazonaws.com` and the bucket's event notification configuration was empty. So every time the driver added or removed an object, size-tracking was never invoked, DynamoDB stayed empty, and the plot had nothing to draw. The driver's success return is misleading, since it covers only its own S3 operations and says nothing about whether anything downstream fired.

## Fix
The two missing pieces were added by hand, granting S3 permission to invoke the lambda with `add-permission` and pointing the bucket's event notification at the lambda ARN. After clearing the test data and rerunning the driver, the result was `plotted_points: 5` with real data behind the chart.

A side question also got answered, which was why the total size was so large. The plotting lambda writes a 22-33 KB PNG (key `plot`) back into the same bucket on every run, and size-tracking measures the whole bucket, so nearly all of the total is that one image and the txt files are a few bytes each. It's self-reference in the design and isn't a bug.

## Lessons
The driver reported success here and there was still no result, because its success covers only its own step and implies nothing about downstream triggering. Next time something succeeds but produces nothing, I'll first work out which layer actually succeeded and then walk the data flow one segment at a time, which is [[binary-search-fault-localization]] applied along a pipeline.

When output is illogical enough to be impossible, I'll suspect the tooling. A command rewritten somewhere in the stack, like the characters eaten out of this ARN, manufactures false evidence, so I'd route around it with `rtk proxy`, boto3, or a file and rule out the observation tools themselves.

To verify a pipeline I'd use the smallest live probe I can, because dropping in one object by hand was faster and more trustworthy than rerunning a complex driver. See [[reproduce-before-fixing-verify-after]].

When the evidence contradicts itself, I'd knock down one hypothesis at a time, as I did with TTL and then code drift, and not stop at the first plausible explanation. See [[systematic-troubleshooting]].

## Related
- [[systematic-troubleshooting]]
- [[binary-search-fault-localization]]
- [[log-placement]]
- [[reproduce-before-fixing-verify-after]]
- [[RCA]]
