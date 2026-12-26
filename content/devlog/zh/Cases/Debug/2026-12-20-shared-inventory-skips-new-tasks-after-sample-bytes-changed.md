---
type: case-debug
date: 2026-12-20
tags: [debug, backend, cache, python, pytest, review]
aliases: [缓存没命中, 哈希写死过期了, 每个任务都重新解析, 示例文件改了没同步, 缓存失效不报错]
status: solved
publish: true
---
# 示例文件字节变了，新任务用不上共享零件清单

新任务只要从内置的短刀示例开始，就得把同一个 CAD 文件重新解析一遍，才能列出里面的零件。有次改动想让所有任务共用一份解析好的清单，这样新任务就不用等自己再解析一遍。可是判断能不能共用的那条规则，碰到新任务实际拿到的文件，每次都说它是「这个任务私有」的。这种情况一点错都不报，因为缓存没命中看起来跟第一次读一模一样。

规则靠 SHA-256 digest 认这个示例，digest 相当于文件内容的指纹，可规则里记的那个指纹已经过时了。三天前另一次改动换了文件内容，但更新的是另一张表。push 之前的审查发现了这件事，修的办法是让规则把每个内置示例现在和以前的内容都认下来。不过修完以后，又有两个测试文件变红了，都是我在本地没跑的。

## 现象

没有任何报错，唯一的迹象是这几个数对不上：

| 项目 | Digest（SHA-256） | 大小（字节） |
| --- | --- | --- |
| 规则认识的示例 | `a84118b98c21...` | 1,543,742 |
| 新任务拿到的示例 | `4721be0c6cbd...` | 1,543,158 |

影响有多大，可以看 12/14-12/19 的开发日志。工作台一共读了 128 次，其中 65 次是冷读，也就是当时还没有缓存可用。这些冷读里有 18 次都是这个示例，每个任务各解析一遍，耗时的中位数是 9.82 s。

## 根因

规则是这样写的，返回 `None` 表示共享：

```python
def inventory_scope(task_id: str, digest: str, size_bytes: int) -> str | None:
    shipped = any(
        (sample.digest, sample.size_bytes) == (digest, size_bytes)
        for sample in SHIPPED_SAMPLES.values()
    )
    is_template = any(template.step_sha256 == digest for template in STRUCTURE_TEMPLATES.values())
    return None if shipped or is_template else task_id
```

规则查两张表，而新任务拿到的文件来自第三张表，规则从来不读那张。它认短刀示例，靠的是模板那张表，里面抄了一份示例的 digest。

可抄来的这份已经过时了。三天前有次改动清理了示例里的装配名称，文件内容就变了。那次改动更新了给新任务发文件的那张表，没动模板表，因为两张表之间没有任何关联。规则是按 digest 去查的，出了问题也只会表现成「查不到」，所以两边对不上，后果只是每个任务多一次冷读。

代码注释里写着短刀示例是共享的，可是跟规则一起提交的测试，没有检查新任务真正拿到的 digest。审查者去查了。新任务有两条途径拿到示例，审查者都追了一遍，再拿 digest 跟规则的列表比，结果是 `False`。

## 修复

给新任务发示例的那张表挪到了规则旁边，每个内置示例当前和以前的内容，规则现在都认：

```python
built_in = any(
    (digest, size_bytes) in ((sample.digest, sample.size_bytes), *sample.earlier)
    for sample in (*SHIPPED_SAMPLES.values(), *PRIVATE_SAMPLES.values())
)
```

合并以后在开发环境上看，用这个示例的第二、第三个任务 0.04-0.15 s 就返回了，没有再解析文件。

## 变红的测试

push 之前，我挑了五个觉得相关的测试文件来跑，170 条通过。结果 CI 上另外两个文件里各有一条测试失败，这两条都依赖旧规则：

- 一条直接拿示例的内容当测试文件，还把它当成私有的上传文件。按新规则，这个文件算共享。
- 另一条写明了旧规则，也就是这个示例每个任务都要解析一遍。

第一条改成在测试期间把示例表清空。中间还试过在文件末尾加个换行，想让它重新算成私有的，结果报错，就撤回了。第二条改成检查新的行为，这等于改掉了一条有测试专门守着的规则。这样改是安全的，因为读共享清单还是要从任务自己那份文件开始，任务手里没有这个文件，就拿不到清单。改动说明里写了这一点，接不接受由我决定。

这次 push 之前跑了全部后端测试，9974 条通过，CI 也过了。还有一处没弄明白，之前 CI 只报了两条失败，同样两个文件在本地跑却失败了五条。

## 经验

要测按 digest 认文件的规则，得用系统真正发出去的文件。这次该用的就是新任务拿到的那份，不能从规则自己读的表里抄 digest。

注释里写了代码会怎么做，别人就可以去验证是不是真的。审查者只用一行就验了这句注释，问题也是这么发现的。

push 前跑哪些测试，要看哪些测试会读到改动的数据，不能按文件名挑。我这次按文件名挑，两个要紧的文件都漏了，其实在测试目录里搜一下示例表和示例 id，就都能列出来。

标成「建议」的审查意见，也可能是最要紧的那条。那轮审查没有提必须先修的问题，只有这条建议，可 65 次冷读里有 18 次是在重复解析这个示例，新任务能不能省掉这一步，就看这条建议。

## 参考

- 共享清单的改动：PR #1465；换了示例内容的改动：PR #1398
- 规则：`structure_samples.py` 里的 `inventory_scope`，示例表 `PRIVATE_SAMPLES` 也挪到了这里
- 新加的测试：`test_the_short_blade_sample_new_tasks_bind_is_shared_in_its_current_and_earlier_bytes`
- 本地漏跑的两个测试文件：`tests/test_codecad_chat_inventory.py` 和 `tests/test_formal_structured_edits.py`
- 查某个 digest 是哪次改动带进来的：`git log -S"4721be0c"`

## 相关

- [[zh/Agents/digest-keyed-rules-go-stale-when-the-file-bytes-change|digest-keyed-rules-go-stale-when-the-file-bytes-change]]
- [[zh/Agents/pick-pre-push-tests-by-what-reads-the-changed-rule|pick-pre-push-tests-by-what-reads-the-changed-rule]]
- [[zh/Agents/test-fixture-must-not-suppress-the-path-under-test|test-fixture-must-not-suppress-the-path-under-test]]
- [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]]
- [[zh/Cases/Debug/2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci|2026-12-20-migration-round-trip-test-deadlocks-only-on-slow-ci]]
- [[zh/Glossary/PR|PR]] · [[zh/Glossary/CI-CD|CI]]
