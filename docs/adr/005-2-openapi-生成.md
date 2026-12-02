# ADR-005-2：OpenAPI 生成修复与漂移校验

- 状态：Accepted（2026-12-02 实施并在本机验证）
- 关联：第五阶段第 2 步「修复 OpenAPI 生成」；承接 ADR-005-1（不修改其内容）

## 背景

ADR-005-1 建立了 `src/shared` 唯一契约层。第 2 步要让 OpenAPI 产物**从这层派生**。实施前核实的问题：

- `scripts/generate:openapi.ts`（435 行）的 `openApiSpec` **纯硬编码**，与运行时 Zod schema 漂移。
- **8 个悬空 `$ref`**（被引用未定义）：`SetupRequest, LoginRequest, CreateLibraryRequest, UpdateLibraryRequest, CreateProviderRequest, CreateConversationRequest, CreateAgentTaskRequest, CreateMcpTokenRequest`。
- **真实挂载不符**：
  - `/health` 在**根路径**（非 `/api/v1`），但继承了 `servers.../api/v1`；
  - **`/ai/conversations`（conversationRoutes，挂 `/api/v1/ai/conversations`）真实存在**（GET `/`, `/:id`, PATCH `/:id`, DELETE `/:id`，**无 POST**），但 OpenAPI 只生成了 `/ai/chat/conversations`；
  - `/ai/chat` 也有 `/conversations`(GET+POST) + `/conversations/:id`；
  - `/ai/agent/tasks` 实际是 `/api/v1/ai/agent/tasks`（`/ai/agent`+`/tasks`），挂载本身正确，**形状**不符（POST 返回 `{id,status}`，GET 返回 `{items,nextCursor,hasMore}`，非 `Task[]`）。
- `User` 组件与 `/auth/me` 不符（`/me` 返回**扁平** `{id,email,role,createdAt}`，**无 `isActive`**；多处 `format:uuid`）。
- **真实 wire** 是 `ApiResult` 包络 `{success,data,...}`，但 ack-only 路由 `c.json({success:true})` **无 `data`**；`ok(undefined)` 经 JSON 丢 `data`；`/mcp/:tokenId/manifest` **裸返回**且错误 `{error}`；`app.all('/api/*')` 404 `{success:false,error}`；**ids 是 base36 `createId()`，非 UUID**。
- **`@hono/zod-validator@0.4` 校验失败**：返回 **400**（非 422），body `{success:false,error:{issues:[...],name:'ZodError'}}`，**不是 `{code,message}`，不满足 `ApiError`，也不走 app `errorHandler`**（实测）。
- `@asteasolutions/zod-to-openapi@9.1.0` 要求 `zod^4`，与本项目 `zod@3.25.76` 不兼容（实测 `incorrect peer dependency` + `zodSchema.openapi is not a function`）。
- `openapi.json` 当时 untracked、未 gitignore、未入库；**committed 锁文件是 `bun.lock`**（CI `bun install --frozen-lockfile`），`package-lock.json` 在 `.gitignore`。
- `biome check .` 会检查入库的 `openapi.json`，需忽略。
- `/auth/setup` 当前返回 **200**（`c.json(ok(...))` 默认），而旧生成的是 201（实测 + 代码）。
- `/ai/agent/tasks` `permissions` 当前被 handler 接受但**丢弃**（`_permissions`）；不顺手改行为。

## 决策

选 **(b) `@asteasolutions/zod-to-openapi@7.3.4`（适配 zod@3）+ 共享 `src/shared` + 确定性生成 + `/health` 与 servers 修正 + `ApiResult` 包络反映 + 生成物入库 + CI 漂移校验**。

1. **唯一契约层**：OpenAPI `components.schemas` 由 `src/shared/schemas/*`（auth/libraries/agent/conversations/mcp/providers）经 `OpenAPIRegistry` + `OpenApiGeneratorV3` **派生**，不再手写第二份。`extendZodWithOpenApi(z)` 只在**生成脚本**调用；`src/shared/envelope.ts` **保持零运行时依赖、不引入 zod**（不破坏 ADR-005-1）。
2. **不改运行时**：第 1 步已搬 shared 的 schema 现被 `@hono/zod-validator` 与 OpenAPI **同时复用**；新增 4 组 schema + 5 处路由改造是**等价替换**，wire/状态码不变（typecheck+test+实测）。**不改 `/auth/setup` 状态码、不强制 `permissions`、不修 manifest 包络、不顺手改 `errorHandler`/`@hono/zod-validator`。**
3. **悬空 `$ref` 清零**：8 个全部有真实 schema。`SetupRequest/LoginRequest/CreateLibraryRequest/UpdateLibraryRequest` 复用已共享；`CreateProviderRequest/CreateConversationRequest/CreateAgentTaskRequest/CreateMcpTokenRequest` 先搬 shared。生成器内置**悬空 `$ref` 自检**（`#/components/schemas/X` 必须 defined，否则 throw）。
4. **挂载对齐**：`/health` 根 + per-path server 覆盖 + 非包络 + 200/503；新增 `/ai/conversations`（无 POST）；保留 `/ai/chat/conversations`；`/ai/agent/tasks` 挂载不动、修形状；`/auth/me`→`MePayload` 扁平；`/auth/setup`→200；删 `format:uuid`；顶层 `servers.../api/v1`，路径不带前缀。
5. **`ApiResult` 包络反映**（诚实）：`ApiError/ApiMeta/ApiFailure/ApiAck`；`/api/v1` 成功 `{success:true,data}` 或 `ApiAck`；失败 `ApiFailure`；`error` `oneOf(ApiError, ZodError)`；**不是** `/api/v1`：`/health`、manifest；`requestId` string 非 uuid；**ack-only 无 `data`**；**不声称逐字段验证所有响应**（未建模 `data:{}`，已知错误先纠正）。
6. **生成物入库 + CI 漂移**：`openapi.json` 根目录 `git add`；**确定性**（固定 key 顺序、`JSON.stringify(,2)`+`\n`、无 `new Date`/random/env 在产物里、`info.version` 固定、`servers` 固定；实测重跑无 diff）；CI `.github/workflows/ci.yml` 加 `openapi` job：`bun install --frozen-lockfile` → `bun run openapi:generate` → `git diff --exit-code -- openapi.json`（或 `git status --porcelain`），失败提示重新生成并提交；`biome.json` `files.ignore` + `openapi.json`。

**否决**：(a) 纯手写 + 仅 ref 校验（不满足“唯一契约层派生”，schema 仍与运行时漂移）；(c) Hono `@hono/zod-openapi`/RPC 全量改造（重写 20 路由 + `createApp()` 导出 `AppType` + 重造 CSRF；ADR-005-1 已否决，远期）。`@asteasolutions/zod-to-openapi@9` 因 `zod^4` 不兼容而用 v7。不引入 codegen SDK；不生成客户端。

## 关键取舍

- **`.refine/.superRefine` 不进 OpenAPI**（confirmPassword 相等、`password===confirmPassword` 等仅运行时）；`.or(z.literal(''))`→`anyOf`；`.default`→`default`；`z.unknown()`→`{}`；`z.string().datetime()`→`format`；`z.coerce.number`（query `limit`）在 OpenAPI 请求里用 `integer`。
- `@hono/zod-validator` 失败**400 + ZodError** 与 app `ValidationError`→`VALIDATION_ERROR`+`ApiFailure` 是**两条不同错误路径**；OpenAPI `ApiFailure.error` `oneOf` 两者，不强行统一。
- `permissions` 文档化 wire 输入，**不代表已强制**；`/health` 不套包络；`ok(undefined)`/`{success:true}` 不加 `data`。

## 结果

- 提交：`9e1e018` 共享 schema + 路由复用 → `ca5b066` 生成器重写 + 消除悬空 ref + 挂载 + 包络 → `b377198` openapi.json 入库 → `7b43656` CI 漂移校验（+ biome ignore + `@asteasolutions/zod-to-openapi@7.3.4` + bun.lock）。
- `openapi.json`：**28 schemas / 22 paths / no dangling `$ref`**；**确定性**（重生成 `git diff --exit-code` 通过）。
- 验证：typecheck；vitest 22/151；biome；build；**临时后端实测** `@hono/zod-validator` 400+ZodError、`/auth/setup`=200；CI 漂移逻辑本地复现（弄脏→检测→恢复）。
- 不破坏 ADR-005-1（`envelope.ts` 不动、shared 只新增、`getErrorResponse:ApiResult<never>` 不动、wire 不变）。

## 未做 / 待后续（诚实标注）

- **不完整改造所有 20 路由**：仅补齐已存在项 + 修 8 悬空 ref；其余子路由（`/ai/chat/conversations/:id/messages`、`/ai/agent/tasks/:id/{cancel,rerun,approve,reject,steps}`、`/mcp/:tokenId/manifest`、`/users /files /editor /tasks /audit /backup /migration /notifications /webhooks /settings /diagnostics/export`…）留待后续。
- **不为所有响应建 response DTO Zod**：未建模 `data:{}`；`Provider/McpToken/Conversation/Message/Task` 等响应字段**部分未逐字段验证**（`lastTestedAt/lastTestResult` 等已读但不声称全）。
- **不统一 `/ai/conversations`（`gt`）与 `/ai/chat`（`lt`）cursor 语义**；**不修 `/auth/setup` 运行时状态码**（OpenAPI 已如实写 200）；**不修 `permissions` 被丢弃**；**不改 `mcp manifest` 包络**。
- Hono RPC 远期（需重构 `createApp()` `AppType`）。
- 仍标注为运行时未变、文档可能与个别实现细节存在已知未验证点；不臆造。

## 迁移与回滚

每步独立可 `git revert`；无 DB migration、无运行时改动；artifact 与源码同 commit、CI 漂移保证一致；新依赖 `git revert` + `bun remove`；`openapi.json` 与源码一起回退；CI job `git revert` 移除。本机实测 `bun run typecheck && bun run lint && bun run test` + `bun run openapi:generate` + `git diff --exit-code -- openapi.json` + `bun run scripts/build.ts`。
