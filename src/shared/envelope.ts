/**
 * 前后端共享的 API 包络契约（唯一来源）。
 *
 * 本文件零运行时依赖：不 import zod / hono / axios。前端 bundle 中只保留
 * 被实际调用的纯函数，类型在编译期被擦除。
 *
 * 注意：`services/api.ts` 的门面只适用于 `/api/v1` 的包络端点。
 * 非包络端点（如 `/health`）请用 `apiRaw`，不要套这个契约。
 */

/** 兼容 getErrorResponse() 的真实输出：多出的字段全部可选以容纳路由级早退的简版错误。 */
export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
  retryable?: boolean;
}

export interface ApiMeta {
  requestId?: string;
  timestamp?: string;
  duration?: number;
}

/**
 * 判别联合：`success` 为字面量，成功分支的 `data` 必填、失败分支 `data?: undefined`。
 * 绝不写成 `data?: T` —— 那会让 `if (res.success)` 之后 `res.data` 仍可能是 undefined。
 */
export type ApiResult<T> =
  | { success: true; data: T; error?: undefined; meta?: ApiMeta }
  | { success: false; data?: undefined; error?: ApiError; meta?: ApiMeta };

export function isApiResult(value: unknown): value is ApiResult<unknown> {
  return typeof value === 'object' && value !== null && 'success' in value;
}

export function unwrap<T>(result: ApiResult<T>): T {
  if (result.success) return result.data;
  throw new Error(result.error?.message ?? result.error?.code ?? 'API error');
}

/** 纯函数：不产生 meta / status，交给路由的 c.json(json, status) 决定。 */
export function ok<T>(data: T): ApiResult<T> {
  return { success: true, data };
}

/** ApiResult<never> 可赋给任意 ApiResult<T>，便于路由早退。 */
export function fail(error: ApiError): ApiResult<never> {
  return { success: false, error };
}
