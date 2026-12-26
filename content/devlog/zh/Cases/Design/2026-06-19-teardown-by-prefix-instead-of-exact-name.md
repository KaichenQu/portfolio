---
type: case-design
date: 2026-06-19
tags: [design, aws, infra]
aliases: [AWS 资源删不干净, 角色名带随机后缀, 清理脚本按前缀删, 批量删除别误删, role 找不到]
status: solved
---
# Teardown 按前缀清理资源

CS6620 这次作业会在 AWS 上建一批资源，有函数、权限角色、layer 和 REST API，用完靠清理脚本删掉。最初脚本按配置文件里写死的全名逐个删，有一次清理时函数删掉了，角色却报错：

```
Role not found: cs6620-a2-size-tracking-role
```

后来发现是 AWS 给角色名加了随机后缀，提前写死的全名永远匹配不上。我就把脚本改成按前缀删，名字以这次作业的前缀开头就删，AWS 自己的角色一律跳过。

![部署和清理用同一个名字前缀，角色名带上随机后缀也能匹配，AWS 自己的角色永远不删。](../../Diagrams/2026-06-19-teardown-by-prefix-instead-of-exact-name.deletion-boundary.svg)

## 原因

把账号里的角色列出来，就看到了它实际的名字：

```bash
aws iam list-roles --profile admin --query "Roles[].RoleName" --output text
```

```
cs6620-a2-size-tracking-role-l9kbz5d9
```

末尾那截就是 AWS 加的。

## 选型

改的时候有三条约束。改名以后照样能清干净，随我起什么名字都行；不能碰服务关联角色，那是 AWS 自带的；脚本结构不变，配置文件和 AWS 会话都沿用原来的。

| | A：全名加模糊匹配 | B：按前缀匹配（选定） |
| --- | --- | --- |
| 做法 | 清理前列出所有角色，名字包含作业名就删 | 定好前缀，名字以它开头的函数、角色、layer 和 API 全删 |
| 好处 | 改动小 | AWS 在后面加什么都不影响，判断集中在一处 |
| 代价 | 「包含」匹配太宽，容易误删，逻辑也会散到各处 | 前缀太短可能扫到无关资源，得加白名单保护默认资源 |

我选了 B，因为问题就出在随机后缀上，前缀匹配正好对症，「我起什么名字都能清干净」这个要求也一起满足了。

可配置的规则引擎我没做，正则也没用。前缀加白名单已经够用，再多一层只会让代码更难读。

## 做法

1. 前缀写在配置文件里，部署和清理都从这里读，改名只改一处。
2. 清理脚本列出 4 类资源，名字以前缀开头的才删。后来要清作业 1 的遗留资源，把它的前缀加进去就行，逻辑没动。
3. 服务关联角色一律跳过，不碰 AWS 内置的角色。
4. 删角色之前先解绑附加策略、移除内联策略，不然 AWS 会拒绝删除。
5. 列资源时把每一页都翻完，免得漏掉第一页之后的。

## 经验

平台生成的名字，只认稳定的前缀。这类名字可能带随机后缀，这次就栽在拿全名去匹配上。

批量删除的脚本，要把绝对不能删的明确写出来。这次写的是服务关联角色，让人一眼看懂，不指望它碰巧匹配不上前缀。

部署和清理要从同一处读名字，这样创建的和删掉的就不会对不上，也就是 [[zh/Techniques/drawing-module-boundaries|drawing-module-boundaries]] 说的按变化原因归组。

列云资源用 SDK 自带的分页器，别假定一页装得下。

## 参考

- 前缀：`config.py` 里的 `RESOURCE_PREFIX = 'cs6620-a2'`
- 清理脚本：`teardown_lambdas.py`
- 同时匹配几个前缀：`str.startswith` 支持传元组，作业 1 的前缀是 `size-tracking-lambda-`
- 服务关联角色：路径是 `/aws-service-role/`，这个账号里有 5 个 `AWSServiceRoleFor*`

## 相关

- [[zh/Techniques/drawing-module-boundaries|drawing-module-boundaries]]
- [[zh/Techniques/yagni-and-designing-for-present-requirements|yagni-and-designing-for-present-requirements]]
- [[zh/Cases/Debug/2026-06-19-lambda-succeeds-but-writes-no-data|2026-06-19-lambda-succeeds-but-writes-no-data]]
