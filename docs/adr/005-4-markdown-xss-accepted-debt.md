# ADR-005-4：Markdown 渲染不消毒（Accepted Debt）→ **Resolved（2026-12-02）**

- 状态：**Resolved**（2026-12-02：原先的 Accepted Debt 已通过消毒 + CSP 关闭；下文背景/核实保留作历史，见 §Resolution）
  - 最初状态：Accepted Debt（2026-12-02 核实现状；**非新引入，显式记账**）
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


---

## Resolution（2026-12-02 已实施并验证）

**债务已关闭。** 原“不消毒 + dangerouslySetInnerHTML + 无 CSP”不再成立；以下为已落地与仍诚实的残留。

### 已落地
1. **HTML sanitization**：新增 `src/frontend/src/lib/renderMarkdown.ts`，`Editor.tsx` 改用 `renderMarkdown(content)`。
   - **依赖 `isomorphic-dompurify@4.9.0`**。
   - **管线顺序（mXSS）**：`marked.parse(content)` → **`DOMPurify.sanitize`** → `applyHeadingIds(sanitized, outlineOf(content))`（注入 slug 化 `id`；`slugify` 去引号/尖括号；`setAttribute` 由 DOM 转义）→ **`DOMPurify.sanitize` 再过一次**。`dangerouslySetInnerHTML` **只收消毒输出**。
   - **安全配置**：`FORBID_TAGS`（`script,style,iframe,frame,frameset,object,embed,applet,form,input,button,select,textarea,option,link,meta,base,noscript,template,svg,math`）+ `FORBID_ATTR`（`style` + 全 `on*`）；DOMPurify 默认 `ALLOWED_URI_REGEXP`/scheme 过滤去 `javascript:`/`data:text/html` 等；保留 `id`。保留正常 Markdown（粗体/斜体/`https` 链接/代码/列表/表格/标题）。
   - `applyHeadingIds`（`lib/markdownOutline.ts`）**不改动**，在消毒输入上做 `innerHTML` round-trip + 安全 `id`。
   - **`biome-ignore noDangerouslySetInnerHtml` 仍保留**，但 sink 现在喂**消毒输出**（非裸 `marked`）。
2. **CSP + companion headers**（`src/backend/app.ts`，全路由）：`Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:` + `X-Content-Type-Options: nosniff` + `X-Frame-Options: DENY` + `Referrer-Policy: strict-origin-when-cross-origin`.
   - **去掉 `<script>` 内联**：`index.html` 主题脚本搬 `src/frontend/public/theme-init.js`（外部 `<script src="/theme-init.js">`，classic 非 module + `var`，保持 pre-paint）；**`script-src 'self'` 无 `unsafe-inline`/`unsafe-eval`**。
   - **`vite.config.ts` copy-manifest** 显式 `copyFileSync` `theme-init.js`→`dist/public`（Vite 实测不复制 public；`manifest.json` 已是如此），+ `biome.json` ignore `src/frontend/public`.
   - **`X-Content-Type-Options: nosniff` 要求 `/theme-init.js` 真正 `content-type: text/javascript`.**
3. **XSS 验证**：`tests/unit/markdown-sanitize.test.ts`（9 测：`<script>`/`on*`/`javascript:`/`iframe`/`object`/`embed`/`style`/`<form>`/`<meta>`/`<base>`/`<link>`/`style` attr/`<svg onload>`/`<math>` mXSS/`details ontoggle`/`video onerror`/`style` 恶意/`data:`/标题注入；保留 id + 正常 markdown）。**真实 Chromium**：注入 `<script>window.__xss=true` + `<img onerror>` + `javascript:` → **`window.__xss` 未置真、无 CSP `securitypolicyviolation`、无 raw XSS 入 DOM、无 MIME/脚本错误、app 渲染**。**E2E 6/6**。
4. **门禁**：typecheck / 165 vitest / biome / build / openapi no drift / E2E。

### 仍诚实的残留（非"已完全安全"，但债务已关闭）
- `style-src 'unsafe-inline'`（app 内联 style + tiptap/tailwind 需要；**非** `script-src` unsafe-inline）。
- `img-src`/`media-src` `https:`（Markdown 外部图片/媒体）。
- **不加 `require-trusted-types-for 'script'`**（`applyHeadingIds` 用 `innerHTML` + React；与指南“勿建 pass-through”一致，不强行 TT）。
- `script-src 'self'`（无 nonce/`strict-dynamic`；SPA 已去内联脚本）。
- `applyHeadingIds` 仍 `container.innerHTML`，但**输入已先消毒** + 输出再消毒 + 安全 slug `id`.
- 仍只**客户端**消毒（笔记仅在 SPA 渲染）；若未来做 SSR/邮件/其他客户端，指南建议**服务端也消毒**（defence in depth）。
- `default-src`/`connect-src 'self'`。**CSP reporting 已加（2026-12-06）**：`report-uri /api/v1/csp-report` + `report-to csp-endpoint` + `Reporting-Endpoints: csp-endpoint="/api/v1/csp-report"`；接收端点在 CSRF/审计中间件**之前**注册（浏览器上报不带 CSRF、不得写审计表），带**每 IP 限流（20/分钟）+ 8KB 体积上限 + 截断日志**（不落库），见 `src/backend/modules/security/csp-report.ts`。未做 report-only 分阶段收敛。

### Modern Web Guidance
- 查 `sanitize-untrusted-html` + `security`. 
- 应用 `sanitize-untrusted-html`: sanitize untrusted HTML before DOM sinks; native Sanitizer `setHTML` limited-availability → **DOMPurify fallback**; sanitize `marked` output + re-sanitize after id injection to avoid mXSS; disallow `javascript:`.
- 应用 `security`: `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors`, **externalize inline scripts** (vs nonce/hash for SPA), `X-Content-Type-Options`, `Referrer-Policy`; not `require-trusted-types-for` here.
