# ADR-005-5：socket.io / socket.io-client 去留

- 状态：Accepted（2026-12-02 实施并核实；与 ADR-005-3 一致，**已落地**）
- 关联：第五阶段第 3 步（决策）+ 第 5 步（移除）+ 第 6 步（文档 as-built）；socket.io 去留

## 背景（已验证事实）

- `package.json` 原有 `socket.io@^4.8.0`（后端）+ `socket.io-client@^4.8.0`（前端）。
- **源码 + tests 零引用**：无 `import 'socket.io'`/`'socket.io-client'`；后端**无 websocket upgrade**；前端从不 `connect()`；无事件处理器。
- `WS_PATH='/events'`（`src/backend/config/constants.ts`）原**仅声明未用**；vite proxy `/events`（ws）**空跑**；后端无 `/events` 路由/websocket。
- 当前“实时刷新”由 **TanStack Query `refetchInterval` 轮询**满足（notifications 60s、diagnostics 30s；第 3 步 ADR-005-3）。

## 决策

- **移除 `socket.io` + `socket.io-client`**（第 5 步 `bun remove`，**已落地**；`bun.lock` 同步；`bun install --frozen-lockfile` 通过）。
- **移除 `WS_PATH`** + **移除 vite `/events` proxy**（第 6 步，**已落地**）。
- **不引入**任何 socket.io/websocket；轮询→React Query。
- **不破坏第 1/2/3/4 步**契约/状态。

## 何时重新引入（条件 + 规则，独立 ADR 修订）

真实实时需求（多端 live sync、协作、push、任务进度推送）出现时：
1. 独立 ADR 说明为何轮询 + React Query 不足；
2. 后端 **websocket upgrade** + 客户端 `connect`；
3. **socket event → `queryClient.invalidateQueries(...)` 桥**：**不**把 socket 数据再存第二份；React Query 仍是缓存真相；
4. `refetchInterval` 作为 fallback；
5. `@tiptap/extension-collaboration*`（编辑器协作）属**另一回事**，已于第 5 步作为零引用移除；若做编辑器协作另开 ADR。

## 范围边界

不保留零引用包；不预留 socket 骨架；`@tiptap/extension-collaboration*` 移除与 socket.io 决策正交。
