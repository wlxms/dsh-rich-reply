# dsh-rich-reply

DSH 输出精简与富形态引导插件，取代旧版 `@local/dsh-answer-presenter`。

## 解决的问题

旧版 `dsh-answer-presenter` 在每回合结束时无条件注入 `agent.steer` 二次改写，导致结论稳定输出 2 遍，且没有针对「大白话表达」和「交互滑杆 / 结构图」的明确选型约束。

`dsh-rich-reply` 改为两层机制（搭配 `@changfenhuang/dsh-genui` 的 `fenceSection: 'strict'`）：

1. **首稿前置约束（0 额外轮次）**：动态注册单一 `systemPrompt` 节 `rich-reply:policy`，约束：
   - 开头 1–2 句结论 + 关键数字，砍冗余证据墙（细节折进 `accordion`）。
   - 大众化词汇（当句翻译术语，避免黑话堆砌）。
   - 动笔前先选唯一主形态：参数/形状变化优先 `visual` 自包含交互滑杆或 `slider + computed`；流程/架构用 `diagram` / `mermaid` / `steps`；对比用 `compare` / `table` / `chart`；多离散确认用 `choices` + `submit`。
2. **确定性违规门禁（默认 `selective`）**：纯本地规则检测，零裁判 LLM 调用。
   - 短答、纯代码块、已带 `dsh-ui` / `mermaid` / `svg` 围栏、或用户明确要求纯文字时**直接放行（1 遍输出）**。
   - 仅当回复又长又缺图/交互，或明显堆砌套话/冗长列表时，最多触发 1 次定向纠偏 `steer`。
   - 设置里可一键切到 `off`，保证绝对只输出 1 遍。

## 验证

```sh
node --test tests/*.test.mjs
```
