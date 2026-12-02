# ADR-005-4：Markdown 渲染不消毒（Accepted Debt）

- 状态：Accepted Debt（2026-12-02 核实现状；**非新引入，显式记账**）
- 关联：第五阶段第 6 步；上承 ADR-005-1/2/3

## 背景（已验证事实）

- 笔记 Markdown 在 `src/frontend/src/pages/Editor.tsx` 用 **`marked`（@^15.0.0）** `marked.parse(content)` → 经 `applyHeadingIds(...)`（`lib/markdownOutline.ts`，仅用 regex 注入 heading `id`，**不消毒**）→ **`dangerouslySetInnerHTML={{ __html: renderedHtml }}`**。
- `marked` v15 **已移除 `sanitize` 选项**；项目**无 `marked.use(...)` / `marked.setOptions` 配置**；**无 `DOMPurify` / `sanitize-html` / `xss` / `isomorphic-dompurify` 或任何 HTML sanitizer**；无 `sanitize` 调用。
- 源码带 `biome-ignore lint/security/noDangerouslySetInnerHtml: preview renders author-owned note markdown via marked`。
- 应用**无 Content-Security-Policy**（`app.ts` 未设 CSP header）。
- 部署模型：**自托管 + 认证 + 可分享库**（`libraryMembers` viewer/member/admin；多用户共享同一库的笔记）。

## 决策（Accepted Debt）

**当前不消毒 Markdown 产生的 HTML**。理由：
- 笔记内容视为**作者自有**（owner-owned）；
- 自托管 + 认证；
- 实施 sanitizer 需要权衡**功能回归**（Markdown 内 raw HTML、tiptap 交互、mermaid-less 静态渲染、Obsidian 兼容、HTML in Markdown 用法）；
- 本步（第 5 阶段第 6 步）目标是**记账 + 文档 as-built**，不是扩大范围。

**XSS 风险明确记录**：若一名已登录用户能向**被另一用户查看的笔记/共享库**写入恶意 Markdown，恶意 **raw HTML / `<script>` / `<img onerror>` / `javascript:` URL 等**会在 `dangerouslySetInnerHTML` 下进入 DOM；无 CSP 作第二道防线。**这是已知、被接受的技术债，不是"已安全"。**

## 缓解（已存在 / 当前可做，非本步承诺）

- 已认证、自托管、库级权限；作者=查看者常见。
- 不渲染外部不可信来源；不从远程拉取并直接渲染未知 markdown（需自行先消毒）。

## 未来解除债务（后续，不在本步）

- 引入 **`DOMPurify`**（或 `isomorphic-dompurify`），`dangerouslySetInnerHTML` 前 `sanitize(renderedHtml)`；保留安全 allowlist（标签/属性/URL scheme），禁 `javascript:`/event handler；补 XSS 单测 + 真实浏览器测试。
- 加 **CSP**（如 `script-src 'self'`、`object-src 'none'`、`base-uri 'none'`）。
- 重新评估 raw-HTML-in-Markdown 功能是否需要，并据此定 `marked` 输出处理。
- 单独 ADR + 增量启用，**不静默加固**。

## 范围边界

本 ADR 只**如实记账**，不声称已消毒、不声称安全、不在本步改运行时；Markdown/XSS 改造留后续独立任务。
