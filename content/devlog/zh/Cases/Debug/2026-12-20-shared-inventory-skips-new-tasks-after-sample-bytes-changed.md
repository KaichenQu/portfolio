---
type: case-debug
date: 2026-12-20
tags: [debug, backend, cache, python, pytest, review]
aliases: [缓存没命中, 哈希写死过期了, 每个任务都重新解析, 示例文件改了没同步, 缓存失效不报错]
status: solved
publish: true
---
# 示例文件字节变了，新任务用不上共享零件清单

[[zh/Glossary/PR|PR]] #1465 想让所有任务复用内置短刀示例的同一份零件清单（解析好的 part inventory），这样新任务就不用等自己那一遍解析。可每个新任务拿到的那份文件，规则都回答「这个任务私有」，而且一点错都不报，因为缓存没命中看起来跟第一次读一模一样。

原因是规则按文件的 SHA-256 digest 认文件，列的是短刀模板登记的 digest，可三天前另一个 PR 改了这个示例的字节，新任务绑定的文件 digest 早就不一样了。合并前的 pre-push 审查抓到了它，修法是让规则认每个内置示例当前和历史的字节。修完之后，我本地没跑到的两个测试文件又红了。

## 现象

当时没有任何报错，对不上的只是这几组数字：

| 项目 | Digest（SHA-256） | 大小（字节） |
| --- | --- | --- |
| 短刀模板登记的 STEP | `a84118b98c21...` | 1,543,742 |
| 发给新任务的示例 `short-blade-90d8070x98` | `4721be0c6cbd...` | 1,543,158 |
| 同一示例的 `earlier` 条目 | `a84118b98c21...` | 1,543,742 |

影响有多大，可以看 12/14-12/19 的 dev 日志，工作台读取了 128 次，其中 65 次是冷读，而这 65 次里有 18 次是短刀模板每个任务各解析一遍（每次中位数 9.82 s）。

## 复现

审查者做的检查照审查日志原样抄在下面，集合推导式那一段在日志里也是省略的。

```
_PRIVATE_SAMPLES['short-blade-90d8070x98'].digest in {t.step_sha256 …}   ->   False
```

那个 head（`4298095fb`，`structure_samples.py:58`）上的规则：

```python
def inventory_scope(task_id: str, digest: str, size_bytes: int) -> str | None:
    shipped = any(
        (sample.digest, sample.size_bytes) == (digest, size_bytes)
        for sample in SHIPPED_SAMPLES.values()
    )
    is_template = any(template.step_sha256 == digest for template in STRUCTURE_TEMPLATES.values())
    return None if shipped or is_template else task_id
```

返回 `None` 就表示共享。短刀示例其实放在第三张表里，也就是 `api/structure_assets.py` 的 `_PRIVATE_SAMPLES`，可这条规则从来不读它。

## 排查过程

1. 共享规则上线的时候，注释里就说它已经生效了。提交 `6bb389df0` 加了这条规则，并在 `_PRIVATE_SAMPLES` 旁边写了 "shared across tasks for a shipped sample or template digest (the short-blade template is one)"。第 2 步的审查要的是对新任务所绑 digest 的断言，而那次提交的测试里没有这样的断言。

2. pre-push 审查第 11 轮审的是 `4298095fb`，给了 `BLOCKERS=0` 和一条建议，说现在发出去的示例是按任务各缓存一份的，跟注释和提交信息说的不一样。审查者把示例绑定给新任务的两个入口（`bind-sample` 路由和 web 客户端的 `SHORT_BLADE_SAMPLE`）都追到了 `4721...`，还跑了上面那条成员检查。

3. 接着查字节是哪次变的：

   ```bash
   git log -S"4721be0c"
   ```

   关键输出是 `5cedcf186 2026-12-16 ... (#1398)`，那是一次清理内置示例里装配名称的改动。它更新了示例条目，把旧 digest 挪进 `earlier`，模板却还是 `a84118b9...`，因为两张表之间没有任何关联。

4. 修复是提交 `97d8ee72e`，示例表挪进了 `structure_samples.py`，规则现在认每个内置示例当前和历史的字节。push 之前我在本地跑了自己判断相关的五个文件：

   ```bash
   pytest -n auto tests/test_inventory_scope.py tests/test_structure_assets.py tests/test_structure_codecad_http.py tests/test_codecad_inventory_cache.py tests/test_codecad_inventory_store.py
   ```

   跑出来是 `170 passed in 15.74s`，第 12 轮审查也是 `BLOCKERS=0`，于是 push 了。

5. 可这个 head 上 [[zh/Glossary/CI-CD|CI]] 红了，run 50554688574 的 "▒▒▒▒▒▒▒▒▒▒▒▒ PostgreSQL (3)" 报 `2 failed, 3299 passed in 948.93s`。

   ```
   FAILED tests/test_codecad_chat_inventory.py::test_chat_joins_the_workbench_read_without_its_own_upload
   FAILED tests/test_formal_structured_edits.py::test_new_tasks_share_only_the_exact_shipped_sample_inventory
   ```

   可在本地跑这两个文件，失败的是五个测试，`test_codecad_chat_inventory.py` 四个，`test_formal_structured_edits.py` 一个。为什么分片报两个、本地报五个，没查出来。

6. 这两个文件都依赖旧规则：

   | 文件 | 依赖 |
   | --- | --- |
   | `test_codecad_chat_inventory.py` | fixture 里的 STEP 就是内置示例自己的字节，当作私有上传来读；`stack` fixture 早就为此清空了 `STRUCTURE_TEMPLATES`，现在 `PRIVATE_SAMPLES` 又让这个文件变回共享 |
   | `test_formal_structured_edits.py` | 直接断言旧规则：只由任务 API 发出的示例，每个任务解析一遍（`assert seen == [private.digest, private.digest]`） |

7. 修测试的时候走了段弯路。给 fixture 字节末尾加个换行（`_STEP + b"\n"`），本来可以让文件重新变成私有，结果报 `StructuredCodeCadUnavailable`，这个改动就撤回了。

8. 测试的修复是提交 `8ecce3680`，这次 push 之前跑了整个后端测试集：

   ```bash
   .venv/bin/python -m pytest -n auto -p no:cacheprovider -q
   ```

   这次是 `9974 passed, 269 skipped, 1 warning in 843.25s (0:14:03)`，这个 head 上 CI 也过了。

## 根因

规则认示例靠的是抄进另一张表（模板登记表）的 digest，没有走真正发文件的那张表，而 PR #1398 改了文件以后只更新了发文件的表。按 digest 查的规则除了「查不到」就没有别的失败方式，所以这次两边不一致，后果只有每个任务多一次冷读。

## 修复

| `main` 上的位置 | 改动 |
| --- | --- |
| `structure_samples.py:59` | `PRIVATE_SAMPLES` 从 `api/structure_assets.py` 挪到这里 |
| `structure_samples.py:76-84` | `inventory_scope` 先拿 `(digest, size_bytes)` 比对所有内置示例的当前条目和每个 `earlier` 条目，再比对模板 digest |
| `tests/test_inventory_scope.py:22` | `test_the_short_blade_sample_new_tasks_bind_is_shared_in_its_current_and_earlier_bytes` |
| `tests/test_codecad_chat_inventory.py:105-106` | `stack` fixture 除了 `STRUCTURE_TEMPLATES`，也清空 `PRIVATE_SAMPLES` |
| `tests/test_formal_structured_edits.py:233`、`:328-329` | 改名为 `test_new_tasks_share_built_in_sample_inventories_and_uploads_stay_private`；现在是 `assert seen == [private.digest]` |

```python
built_in = any(
    (digest, size_bytes) in ((sample.digest, sample.size_bytes), *sample.earlier)
    for sample in (*SHIPPED_SAMPLES.values(), *PRIVATE_SAMPLES.values())
)
```

表格最后一行改掉的是一条测试特意钉住的规则。这样改是安全的，因为共享读取仍然从任务自己那份文件开始，手里没有这个文件的任务拿不到零件清单。PR 正文写明了这一点，接受还是否决由我决定。

合并后在 dev 上，同一个短刀示例的第二、第三个任务 0.04-0.15 s 就返回了，没有再发 `POST /v1/inventory`。

## 经验与技巧

按 digest 认文件的规则，下次我会用入口实际发出的身份来测，这里就是 `bind-sample` 发给新任务的那份文件，不能用从规则所读的登记表里抄来的值。给 agent 的教训写在 [[zh/Agents/digest-keyed-rules-go-stale-when-the-file-bytes-change|digest-keyed-rules-go-stale-when-the-file-bytes-change]]。

注释里写明的行为，别人一行就能验证。审查者验了，那一行就是全部发现。

我按文件名挑测试，两个要紧的文件都漏了，一个是换了个名字把示例字节当 fixture 用，另一个钉住了旧规则。其实在 `tests/` 里搜示例表和示例 id，就能把它们都列出来。给 agent 的教训是 [[zh/Agents/pick-pre-push-tests-by-what-reads-the-changed-rule|pick-pre-push-tests-by-what-reads-the-changed-rule]]。

建议级别的审查意见也可能是最要紧的那条，这次新任务各读一遍短刀模板的那些冷读能不能消失，就看它了，那是实测 65 次冷读里的 18 次。

## 相关

- [[zh/Agents/digest-keyed-rules-go-stale-when-the-file-bytes-change|digest-keyed-rules-go-stale-when-the-file-bytes-change]]
- [[zh/Agents/pick-pre-push-tests-by-what-reads-the-changed-rule|pick-pre-push-tests-by-what-reads-the-changed-rule]]
- [[zh/Agents/test-fixture-must-not-suppress-the-path-under-test|test-fixture-must-not-suppress-the-path-under-test]]
- [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]]
- [[zh/Cases/Debug/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci|2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
