import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { noteTitle, phrases } from "./note-title";

describe("phrases", () => {
  it("never cuts inside a word", () => {
    expect(phrases("三个并行代理按同一份契约重做博客前端")).toEqual([
      "三个",
      "并行",
      "代理按同一份",
      "契约",
      "重做博客前端",
    ]);
    expect(phrases("按看板状态拆分代理阶段规则")).toContain("阶段");
  });

  it("cuts after a particle or a measure word", () => {
    expect(phrases("私有笔记库的同步")).toEqual(["私有", "笔记库的", "同步"]);
    expect(phrases("关卡在有负载时卡在两个前端")).toContain("卡在两个");
    expect(phrases("用户代跑命令时的完整配置")).toContain("完整");
    for (const title of ["用户代跑命令时的完整配置", "收紧 guard 时，回查规则"])
      for (const phrase of phrases(title))
        expect(phrase).not.toMatch(/^[的，]/);
  });
});

describe("phrases in a narrow heading", () => {
  it("keeps a number with its unit", () => {
    expect(phrases("请求卡住后每 30 s 成批返回 500").join("")).toBe(
      "请求卡住后每 30\u00a0s 成批返回 500",
    );
    expect(phrases("改版：4 个并行 agent").join("")).toContain("4\u00a0个");
    expect(phrases("退出码为 0 的 hook 与 GPT-5 模型").join("")).toContain(
      "GPT-5 模型",
    );
  });

  it("ends a long phrase before a known word", () => {
    expect(phrases("useLoader 会永久缓存加载失败")).toContain("失败");
    expect(phrases("文件字节一变就悄悄失效的 digest 规则")[1]).toBe("悄悄");
    expect(phrases("验收委托的界面改动要打开截图")).toContain("打开截图");
  });
});

describe("noteTitle", () => {
  it("keeps the text and one bar per redacted run", () => {
    const { container } = render(
      <h1>{noteTitle("译文 ▒▒▒ 的配置", "zh-Hans")}</h1>,
    );
    expect(container).toHaveTextContent("译文 ▒▒▒ 的配置");
    expect(container.querySelectorAll(".redacted")).toHaveLength(1);
  });

  it("leaves an English title alone", () => {
    expect(noteTitle("Plain title")).toBe("Plain title");
  });
});
