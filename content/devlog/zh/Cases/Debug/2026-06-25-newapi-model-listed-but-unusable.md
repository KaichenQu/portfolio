---
type: case-debug
date: 2026-06-25
tags: [debug, infra, llm, newapi]
aliases: [中转站模型用不了, 模型列表是假的, 套壳模型, 第三方 API 调用报 503, 怎么测中转站]
status: solved
---
# newapi 网关列出了模型，却调不通

我手上有几个 key，都是同一家聚合网关的。聚合网关用同一个地址转接很多家的模型，这家跑的是 [[zh/Glossary/newapi|newapi]]。我想确认 GPT-5.5、Gemini 3、Claude 和 Grok 在上面到底能不能用。模型列表里这些全都有，可大部分调不通，报的错还各不一样。能回话的也不一定是真的，比如回了话的那个 Grok 4，其实是套壳的 Llama。

原因是模型列表只是网关自己写的目录，名字后面有没有能用的模型，跟列表没有关系。这件事没有代码可改，我改的是验证的办法，每次都真发一条对话请求，按状态码和耗时给失败分类，能回话的再验它是不是真的。

![真发一条对话请求，能看出模型列表里看不到的三种失败：没渠道、上游不响应、返回的是网页。](../../Diagrams/2026-06-25-newapi-model-listed-but-unusable.response-paths.svg)

## 现象

查模型列表，返回的目录很长，看着什么都有：

```json
{"id":"gpt-5.5",...},{"id":"gemini-3-pro-preview",...},{"id":"claude-opus-4-8",...}
```

可是真发请求，几乎每个都失败。有的立刻回 503，有的挂到超时，还有的立刻回 500，报解析错误。每个模型我都只发一次这样的最小请求：

```bash
curl -s -m 40 https://xinghuapi.com/v1/chat/completions \
  -H "Authorization: Bearer $K" -H "Content-Type: application/json" \
  -d '{"model":"<id>","messages":[{"role":"user","content":"reply one word: OK"}]}'
```

## 失败分类

我先拿肯定不存在的模型名发了一次请求，这堆报错才理得清。网关 0.46 s 就回了 503，说「无可用渠道」，也就是这个模型没有配上游。知道了没配上游会报成什么样，其他失败就可以拿来跟它比。

GPT-5.5 不是这样。请求挂满了 90 s，1 字节都没回来，换成流式也一样。它要是没配渠道，也会马上回 503，所以渠道是有的，只是渠道后面的上游连不上，请求才一直挂着。

Gemini 系列是第三种，0.6 s 就回了 500：

```text
invalid character '<' looking for beginning of value
```

报错里开头的那个 `<` 是 HTML 的起始符，说明上游回的是网页，网关按 JSON 解析就报错了。网关自己的首页正好就是这样的网页，所以这几个模型的上游地址很可能错配成了站点根路径。换成流式以后连错误都不报，只回来空的响应，token 计数全是 0。

测到一半，key 所在的分组换了好几次，错误码也跟着变，几种错误正好都见到了：

| 响应 | 含义 |
| --- | --- |
| `503 无可用渠道` | 当前分组没给该模型配上游 |
| `403 无权访问 X 分组` | key 所在分组无权调这个模型 |
| `402 Insufficient USD balance` | 权限和渠道都正常，余额用完了 |
| `500 bad_response_body` | 上游回了 HTML，没返回 JSON |
| `HTTP 000` 超时 | 上游一直挂着，没响应 |

## 真伪验证

第一个 key 只有 Grok 4 回话，换个 key 以后 Claude 全都能用。我拿同一套问题去测，两边的结论正好相反。

| 测法 | Grok 4 | Claude |
| --- | --- | --- |
| 解释一篇不存在的论文 | 张口编出整套方法 | 6 个模型都识破了，还能指出真实的 Constitutional AI 研究 |
| 响应 id 的格式 | `chatcmpl-<uuid>`，像 vLLM 或者开放权重模型前面的代理 | `msg_...`，Anthropic 原生格式 |
| 结论 | 套壳的 Llama | 后端确实是 Anthropic |

Grok 4 自己也说漏了嘴。用中文追问来历，它回答「Groq, the Llama family」。把 temperature 设成 0，再问底层权重是不是 Meta/Llama 做的，它回答「Yes」。

Claude 是真的，不过请求里多塞了东西。我问它在我的消息之前有没有收到系统提示词，再让它引用第一句，它引出了这一句：

```text
You are Kiro, an AI-powered development environment.
```

Kiro 是 AWS 的 AI IDE。原来卖家在转卖 Kiro 和 Claude Code 的编程订阅额度，上游给每次请求都强行塞进了 Kiro 的系统提示词。

## 根因

模型名出现在列表里，只说明网关认识这个名字。后面可能没配渠道，可能上游挂了，可能渠道指到了网页，也可能是 key 没权限或者没余额，还可能是廉价的开放权重模型顶着知名模型的名字。所以能不能用、是不是真的，要分开验。

## 验证流程

1. 每次都真发对话请求，别信模型列表。
2. 先发不存在的模型名，看这个网关在没配渠道的时候报什么错。
3. 其他失败都跟它比，按上面那张表分类。
4. 能回话的再验真伪：看响应 id 的格式，拿假论文问它，temperature 设 0 用中文追问来历，再问系统提示词的第一句。

## 经验

碰到一堆各不相同的失败，先发个肯定会失败的请求，其他结果都拿来跟它比。这次假模型立刻回 503，马上就分清了 GPT-5.5 超时和 Gemini 报 500 是两回事。

看报错花了多久，就能知道错在哪一段。0.5 s 就返回，是网关自己拒了；拖到超时，是请求到了上游，上游一直不回。看耗时比读报错内容定位得更快。

该收 JSON 的地方收到 `<` 开头的内容，几乎肯定是打到了网页，比如错误页、登录页或者站点首页。常见原因是上游地址配错了，或者上游挂了。

想知道回话的到底是哪个模型，先看响应 id，别先问它自己。模型怎么说自己，会受微调和注入的提示词影响，而 id 的格式是后端框架定的。

## 参考

- 这家网关：`https://xinghuapi.com`
- 接口：`/v1/models` 查列表，`/v1/chat/completions` 实测
- 用 curl 看耗时：`-w "HTTP:%{http_code} time:%{time_total}\n"`
- Grok 4 的响应里也没有 `system_fingerprint`
- 注入的提示词出现在网关的 `Claude code专属2` 分组

## 相关

- [[zh/Glossary/newapi|newapi]]
- [[zh/Techniques/verifying-an-llm-proxy-serves-the-real-model|verifying-an-llm-proxy-serves-the-real-model]]
- [[zh/Cheatsheets/process-network|process-network]]
- [[zh/Glossary/MCP|MCP]]
