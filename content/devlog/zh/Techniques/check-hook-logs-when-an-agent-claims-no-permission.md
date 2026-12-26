---
type: trick
tags: [debug, hooks, agent]
aliases: [agent 说读不了, 是沙箱还是钩子拦的, 权限被拒查日志, 拦截原因瞎编]
---
# Agent 报权限不足时的 hook 日志

agent 有时候会跟我说「我读不到这个文件」或者「运行环境不允许读取」。其实它是收到了某条拦截消息，再用自己的话转述给我，具体怎么说是模型当场编的。它常把「hook 规则拦了」说成「沙箱不让读」或者「容器没挂载」，我要是照着它说的去查，方向很容易就错了。

所以我不去猜它那句话是什么意思，直接看拦住它的那个程序自己记的日志，里面有工具名和完整的输入：

```bash
docker exec <container> sh -c 'tail -5 /data/kimi-guard.log'
```

![拦截日志里写着拦了哪个工具、它的输入是什么、撞上了哪条规则。](../Diagrams/check-hook-logs-when-an-agent-claims-no-permission.denial-evidence.svg)

看到原始记录，拦的是哪个工具、哪条路径，碰上了哪条规则，就都清楚了。不过前提是 guard（也就是负责拦截的 hook 脚本）真的写了日志，所以我写 guard 的时候，会顺手加一行代码，让它往日志里追加记录，几乎不费什么事。要是没有日志，到底是拦得太宽，还是根本没拦，从外面看不出区别。

## 相关

- [[zh/Cases/Debug/2026-08-13-feishu-image-blocked-by-overbroad-guard|2026-08-13-feishu-image-blocked-by-overbroad-guard]]
- [[zh/Agents/verify-hooks-fire-before-trusting-them|verify-hooks-fire-before-trusting-them]]
- [[zh/Techniques/config-on-disk-is-not-config-in-effect|config-on-disk-is-not-config-in-effect]]
