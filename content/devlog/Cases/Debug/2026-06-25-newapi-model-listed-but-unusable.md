---
type: case-debug
date: 2026-06-25
tags: [debug, infra, llm, newapi]
aliases: [API relay calls fail, 503 no channel, fake model behind reseller, invalid character error, proxy model calls time out]
status: solved
publish: true
---
# Models listed but not usable on a newapi proxy

I was testing a handful of keys on an API gateway that puts many vendors' models behind one address (it runs [[newapi]]), to find out whether GPT-5.5, Gemini 3, Claude and Grok actually work there. The gateway's model list had all of them, but most couldn't be called, and they failed in different ways. Even an answer didn't prove much, because the Grok 4 that did reply turned out to be a rebadged Llama.

The cause is that the list is only a catalogue the gateway declares, and it has nothing to do with whether a working model sits behind each name. There was no code to fix, so what changed was the way of checking. I call the chat endpoint for real, sort the failures by status code and response time, and then test whether a model that answers is the one it claims to be.

![A real chat request shows three kinds of failure that the model list hides: no channel, a silent upstream, and a web page sent back instead of data.](../../Diagrams/2026-06-25-newapi-model-listed-but-unusable.response-paths.svg)

## Symptom

Asking for the model list returns a long catalogue that seems to have everything:

```json
{"id":"gpt-5.5",...},{"id":"gemini-3-pro-preview",...},{"id":"claude-opus-4-8",...}
```

But a real request fails for nearly every model on it. Some return 503 at once, some hang until the timeout, and some return 500 at once with a parsing error. This is the minimal request I sent, once per model:

```bash
curl -s -m 40 https://xinghuapi.com/v1/chat/completions \
  -H "Authorization: Bearer $K" -H "Content-Type: application/json" \
  -d '{"model":"<id>","messages":[{"role":"user","content":"reply one word: OK"}]}'
```

## Failure types

What made this manageable was sending a model name that certainly doesn't exist. The gateway answered in 0.46 s with a 503 and the message "no available channel", meaning no upstream provider is configured for that model. That gave me a known failure to compare the others with.

GPT-5.5 failed differently. The request hung for the full 90 s and not one byte came back, with streaming or without. If it had no channel it would have got the same instant 503, so it does have one, and the request hangs because the upstream behind that channel is unreachable.

The Gemini models failed in a third way, with a 500 after 0.6 s:

```text
invalid character '<' looking for beginning of value
```

A leading `<` is the start of HTML, so the upstream had sent back a web page and the gateway couldn't parse it as JSON. The gateway's own home page is that kind of page, so the upstream address for these models is very likely set to the site root by mistake. With streaming on there was no error at all, only an empty reply with every token count at 0.

Partway through, the key's group kept getting switched and the error codes moved with it, which happened to give me the full set:

| Response | Meaning |
| --- | --- |
| `503 无可用渠道` | no upstream configured for this model in this group |
| `403 无权访问 X 分组` | the key's group has no permission for this model |
| `402 Insufficient USD balance` | permission and channel are both fine, out of credit |
| `500 bad_response_body` | upstream returned HTML rather than JSON |
| `HTTP 000` timeout | upstream hangs and never responds |

## Identity check

With the first key only Grok 4 answered. With a different key all the Claude models did. I put both through the same probes, and the results pointed opposite ways.

| Probe | Grok 4 | Claude |
| --- | --- | --- |
| Explain a paper that doesn't exist | invented a whole methodology | all six models saw through it and pointed to the real Constitutional AI work |
| Format of the response id | `chatcmpl-<uuid>`, typical of vLLM or a proxy in front of an open-weights model | `msg_...`, Anthropic's own format |
| Conclusion | a rebadged Llama | really served by Anthropic |

Grok 4 also gave itself away when pressed in Chinese about where it came from, answering "Groq, the Llama family". At temperature 0 it said "Yes" when asked whether Meta/Llama built the underlying weights.

Claude was real, but it wasn't clean. I asked whether a system prompt had been given to it before my message, and to quote the first sentence. It quoted this:

```text
You are Kiro, an AI-powered development environment.
```

Kiro is AWS's AI IDE. The seller is reselling quota from Kiro and Claude Code programming subscriptions, and the upstream forces Kiro's system prompt into every request.

## Cause

Being on the list only means the gateway recognises the name. The model behind it may have no channel, a dead upstream or a channel that points at a web page. The key may lack permission or credit. Or the name may be a famous one on a cheap open-weights model. So whether a model works and whether it's genuine have to be checked separately.

## Fix

1. Test with a real chat request every time, and never trust the model list.
2. Send a nonexistent model name first, to learn how this gateway says "no channel".
3. Sort the other failures against it with the table above.
4. For a model that answers, check that it's genuine. Look at the format of the response id, ask about a fake paper, press it in Chinese at temperature 0 about its origins, and ask for the first sentence of its system prompt.

## Lessons

When many things fail in different ways, start with an input that's bound to fail and measure the rest against it. Here the fake model's instant 503 showed right away that the GPT-5.5 timeout and the Gemini 500 were separate problems.

The time an error takes says where it happened. A reply at 0.5 s meant the gateway had rejected the request itself, and a run to the full timeout meant the request had reached an upstream that then hung. The response time gets you there faster than the message does.

An API reply that starts with `<` has almost certainly come from a web page, such as an error page, a login page or a site's home page. The usual reason is a wrong upstream address or an upstream that's down.

To tell which model is really answering, look at the response id before asking the model. What a model says about itself is bent by fine-tuning and injected prompts, while the id format is left by the backend framework.

## References

- The gateway: `https://xinghuapi.com`
- Endpoints: `/v1/models` for the list, `/v1/chat/completions` for the real test
- Response time in curl: `-w "HTTP:%{http_code} time:%{time_total}\n"`
- The Grok 4 replies also had no `system_fingerprint`
- The injected prompt appeared in the gateway group `Claude code专属2`

## Related

- [[newapi]]
- [[verifying-an-llm-proxy-serves-the-real-model]]
- [[process-network]]
- [[MCP]]
