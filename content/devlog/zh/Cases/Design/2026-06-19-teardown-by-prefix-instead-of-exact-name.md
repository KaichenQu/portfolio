---
type: case-design
date: 2026-06-19
tags: [design, aws, infra]
aliases: [AWS 资源删不干净, 角色名带随机后缀, 清理脚本按前缀删, 批量删除别误删, role 找不到]
status: solved
---
# Teardown 按前缀清理资源

CS6620 这次作业创建的 AWS 资源，也就是 Lambda 函数、IAM role、layer 和 REST API，都靠一个 teardown 脚本清理，最初它按 `config.py` 里写死的全名逐个删。有一次清理失败了，teardown 报 `Role not found: cs6620-a2-size-tracking-role`，可函数本身删掉了。

后来发现是 AWS 给 role 的名字加了随机后缀，写死的全名永远匹配不上，我就把脚本改成按前缀删。

## 背景与约束

去实际账号里查一下：

```bash
aws iam list-roles --profile admin --query "Roles[].RoleName" --output text
```

role 实际叫 `cs6620-a2-size-tracking-role-l9kbz5d9`，末尾那截就是 AWS 加的。

改的时候有几条约束：

- 改名后照样能清干净，「随我起什么名字都能删」。
- 不能碰 AWS 自带的服务关联角色，也就是 5 个 `AWSServiceRoleFor*`。
- 沿用原有结构，继续读 `config.py`，用同一个 boto3 session。

## 候选方案

### 方案 A：保留全名，清理前列举并模糊匹配

第一个办法是保留全名，清理前把账号下所有 role 列出来，名字包含作业名就删。这样改动小，但「包含」匹配太宽，容易误删，逻辑也会散到各处。

### 方案 B：按前缀匹配（采用）

第二个办法是定义 `RESOURCE_PREFIX = 'cs6620-a2'`，名字以它开头的函数、role、layer 和 API 全删，不管 AWS 在后面加了什么。只要建资源都用同一个前缀，部署和清理自然对得上，判断也集中在一处。代价是前缀太短可能扫到无关资源，所以得加白名单保护默认资源。

## 决定

我选了方案 B，因为问题出在 AWS 的随机后缀上，前缀匹配正好对症。「我起什么名字都能清干净」这个要求，只要把匹配条件放宽到前缀就做到了。

![部署和清理共用资源前缀，角色名加上随机后缀也能匹配，服务关联角色始终排除在删除范围外。](../../Diagrams/2026-06-19-teardown-by-prefix-instead-of-exact-name.deletion-boundary.svg)

删除的范围我卡了两道：

1. 只删指定前缀开头的资源。`str.startswith` 支持传元组，所以后来要清 assignment1 的遗留资源（前缀 `size-tracking-lambda-`）时，往元组里加个前缀就行，逻辑不用动。
2. 路径为 `/aws-service-role/` 的服务关联角色一律跳过，不碰 AWS 内置角色。

## 模块划分

- `config.py` 是命名的唯一来源，这次加了 `RESOURCE_PREFIX`。部署和清理都只从这里读，改名改一处就够。
- `teardown_lambdas.py` 枚举 4 类资源，按前缀删。删 role 之前要先解绑附加策略、移除内联策略，不然 AWS 会拒绝删除。枚举走 paginator，免得漏掉第一页之后的资源。

## 数据流

`config.RESOURCE_PREFIX` → teardown 用 paginator 列出各类资源 → 名字符合 `startswith(prefix)` 且不属于服务关联角色 → 删除。

## 未做事项（YAGNI）

可配置的「匹配规则引擎」我没做，正则也没上，因为前缀加服务关联角色白名单已经够用，多一层抽象只会让代码更难读。

## 经验

这次栽在拿全名去匹配平台生成的名字上。这类名字可能带随机后缀，下次我会只认稳定的前缀。

批量删除的脚本，我会把绝对不能删的范围明确写出来（这里是服务关联角色），让人一眼看懂，不指望它碰巧匹配不上前缀。

部署和清理都从 `config.py` 读名字，创建的和删掉的就不会对不上了，这正是 [[zh/Techniques/drawing-module-boundaries|drawing-module-boundaries]] 说的按变化原因归组。

枚举云资源的时候用 SDK 的 paginator，别假定一页装得下。

## 相关

- [[zh/Techniques/drawing-module-boundaries|drawing-module-boundaries]]
- [[zh/Techniques/yagni-and-designing-for-present-requirements|yagni-and-designing-for-present-requirements]]
- [[zh/Cases/Debug/2026-06-19-lambda-succeeds-but-writes-no-data|2026-06-19-lambda-succeeds-but-writes-no-data]]
