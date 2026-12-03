---
type: glossary
tags: [glossary, ci]
---
# JIT

**全称**：Just-in-time（这里指 just-in-time runner 配置）

在 GitHub Actions 里，JIT runner 配置是一次性的 runner 注册：通过 REST API（`generate-jitconfig`）生成，再以 `run.sh --jitconfig <config>` 交给 runner。runner 只接一个 job，跑完就从仓库里注销，所以它是一次性自建 runner 最常用的基础件。

用例：

> 每个槽位注册一个 JIT runner，克隆模板，跑一个 job，然后整台删掉。

## 相关

- [[zh/Glossary/CI-CD|CI/CD]]
- [[zh/Cases/Design/2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue|2026-12-03-one-job-orbstack-clone-ci-and-the-dropped-rescue]]
