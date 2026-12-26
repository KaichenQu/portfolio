---
type: case-debug
date: 2026-06-19
tags: [debug, aws, lambda, infra]
aliases: [Lambda 没被触发, S3 事件通知没配, 跑成功但没数据, 画出来是空图, 数据库一条记录都没有]
status: solved
---
# Driver 跑完了，DynamoDB 和图表却是空的

CS6620 assignment 2 要在 AWS 上做个应用，跟踪存储桶有多大。应用里有三个 Lambda 函数，这种函数平时不运行，有东西调用它才会跑。driver 负责往 S3 存储桶里增删文件，统计函数本该在每次增删之后自动跑起来，把桶的总大小写进 DynamoDB 表，画图函数再读这张表出图。结果 driver 报了成功，图却每次都是空的。

原因是部署的时候，存储桶和统计函数之间的触发关系根本没建起来，统计函数从来没跑过，表里自然一直是空的。driver 报的成功，只说明它自己往桶里增删文件这一步没问题。后来手动补上缺的权限和存储桶的事件通知，图上就有数据了。

下图标红的地方就是断开的那一环。

```mermaid
flowchart LR
    D[driver lambda] -->|添加或删除对象| S3[(S3 bucket)]
    S3 -. 未配置触发器 .-x ST[size-tracking lambda]
    ST -->|应当写入| DB[(DynamoDB)]
    DB --> P[plotting lambda] --> IMG([空图表])

    classDef broken fill:#fdecea,stroke:#dc4c5a,stroke-width:2px,color:#b3261e;
    class ST,IMG broken;
```

## 现象

driver 返回成功，没有报错，图是空的。问题不一定出在画图上，所以先查表里到底有没有数据，数了一下行数：

```bash
aws dynamodb scan --table-name S3-object-size-history --select COUNT
```

一行都没有。所以画图没问题，是数据压根没写进去，统计函数要么从没跑过，要么一跑就失败。

## 原因

先猜它从没跑过。S3 要能调用函数，得有两样东西：存储桶上要有事件通知，写明通知哪个函数；函数上要有权限策略，允许 S3 来调。两样都查了一下：

```bash
aws s3api get-bucket-notification-configuration --bucket cs6620-assignment2-$ACC
aws lambda get-policy --function-name cs6620-a2-size-tracking
```

事件通知是空的，查权限策略返回 ResourceNotFound，两样都没有。部署脚本里其实写了配触发器的步骤，可存储桶上查不到这些配置，说明部署时这一步没跑成。

## 修复

手动补了两处，一处是允许 S3 调用统计函数，另一处是让存储桶的事件通知指向它。清掉测试数据再重跑 driver，图上画出了 5 个点，都是真实数据。

顺带还查清了总大小为什么那么大。画图函数每跑一次，就把 22-33 KB 的图存回同一个桶，而统计函数量的是整个桶，所以总大小几乎全是这张图，文本文件每个只有几字节。也就是说，这个应用把自己画的图也统计了进去，设计就是这样，不算 bug。

## 假证据

从找到原因到最后出图，中间有两件事把人带偏了。

头一件是接触发器的时候，命令还没执行就给改写了。函数地址是在 shell 里拼的，中间有一层把 `:fu` 三个字符吞掉了。后来改用 boto3、JSON 文件，或者绕开那一层直接调用，才没再出这个问题。

第二件是触发器接好以后重跑 driver，表里还是 0 行。可统计函数的日志说它跑了，大小和数量都对，写入也成功了。日志说写成功、表里却没有，比最初的现象还奇怪。我有过两个猜测，都不对：

- 表把数据立刻过期删掉了。可过期功能没开，手动写一行进去，马上就能查到。
- 线上的代码跟我本地的不一样。可下载下来一比，两边一模一样，而且按代码逻辑，写入成功以后才会打那行日志。

最后是撇开 driver 单独测才弄清楚的。手动往桶里放 1 个文件，等几秒，再用一致性读取（保证读到最新数据）查表。那一行查得到，过后也没有消失，说明整条链路是通的。回头看，日志和表对不上，是接好触发器到重跑这段时间里的时序和缓存造成的，再加上命令给改写以后读到了错误的结果，我的判断就更乱了。

## 经验

程序报了成功却没有产出，就先弄清楚成功的是哪一步。这次 driver 报的成功只代表它自己那一步，后面的步骤跑没跑，从这里看不出来。下次我会先从这里查起，再沿着数据流一段一段验，也就是把[[zh/Techniques/binary-search-fault-localization|二分定位]]用在流水线上。

看到的结果要是根本不可能发生，就先怀疑用来查看的工具。像这次的函数地址那样，命令还没执行就给改写了，查出来的结果就不能信，所以要绕开那一层，先确认工具本身没有问题。

验证整条流水线，用最小的真实输入就够了。这次手动放 1 个文件，比重跑整套 driver 快，结论也更可靠。

证据互相矛盾，就一次只排除一个猜测。这次先排除过期，再排除代码不一致，下次我还会这样做，不会碰到头一个听着合理的解释就停下来。

## 参考

- 部署时没跑成的步骤：`setup_s3_trigger`
- 缺的权限：用 `add-permission` 授给 `s3.amazonaws.com`
- 绕开改写那一层的调用方式：`rtk proxy`
- 最后的结果：`plotted_points: 5`

## 相关

- [[zh/Techniques/systematic-troubleshooting|systematic-troubleshooting]]
- [[zh/Techniques/binary-search-fault-localization|binary-search-fault-localization]]
- [[zh/Techniques/log-placement|log-placement]]
- [[zh/Techniques/reproduce-before-fixing-verify-after|reproduce-before-fixing-verify-after]]
- [[zh/Glossary/RCA|RCA]]
