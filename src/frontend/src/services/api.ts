import type { ApiResult } from '@shared/envelope';
import axios, {
  type AxiosError,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';

// 保持 useAuth / useLibraries 等现有 import 路径不破（契约已移到 @shared/envelope）。
export type { ApiResult };

const http = axios.create({
  baseURL: '/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});

let csrfToken: string | null = null;
let suppressAuthRedirect = true;

export function setSuppressAuthRedirect(value: boolean) {
  suppressAuthRedirect = value;
}

export function withSuppressedAuthRedirect<T>(fn: () => Promise<T>): Promise<T> {
  const prev = suppressAuthRedirect;
  suppressAuthRedirect = true;
  return fn().finally(() => {
    suppressAuthRedirect = prev;
  });
}

type RetryableConfig = InternalAxiosRequestConfig & { _csrfRetried?: boolean };

http.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (csrfToken && ['post', 'put', 'patch', 'delete'].includes(config.method || '')) {
    config.headers['x-csrf-token'] = csrfToken;
  }
  return config;
});

http.interceptors.response.use(
  (response) => {
    const newCsrf = response.headers['x-csrf-token'];
    if (newCsrf) {
      csrfToken = newCsrf;
    }
    if (response.data && typeof response.data === 'object' && 'success' in response.data) {
      return response.data;
    }
    return response;
  },
  async (error: AxiosError) => {
    // 后端在 CSRF 令牌缺失/失配时会删除旧 cookie、下发新令牌并返回 403
    // `CSRF_TOKEN_REFRESHED`。这里收下新令牌并静默重试一次，用户无感；
    // 只重试一次，避免异常情况下打成死循环。
    const refreshedToken = error.response?.headers?.['x-csrf-token'] as string | undefined;
    if (refreshedToken) {
      csrfToken = refreshedToken;
    }
    const original = error.config as RetryableConfig | undefined;
    const code = (error.response?.data as { error?: { code?: string } } | undefined)?.error?.code;
    if (refreshedToken && code === 'CSRF_TOKEN_REFRESHED' && original && !original._csrfRetried) {
      original._csrfRetried = true;
      // 走原始 axios 实例，而不是下面的门面，避免把 AxiosResponse 语义和包络语义混在一起。
      return http.request(original);
    }

    if (error.response?.status === 401 && !suppressAuthRedirect) {
      window.location.href = '/login';
    }
    // axios 默认抛出的 message 是 "Request failed with status code 401"，
    // 后端那句真正有用的说明（密码错误、账号被锁……）就丢了。这里把它接到
    // 错误对象上，界面上才能显示给人看。
    const payload = error.response?.data as { error?: { message?: string } } | undefined;
    const serverMessage = payload?.error?.message;
    if (serverMessage) {
      error.message = serverMessage;
    }
    return Promise.reject(error);
  }
);

/** 全项目唯一一处类型断言：拦截器已在运行时解出包络，这里把静态类型纠正回来。 */
async function typed<T>(promise: Promise<unknown>): Promise<ApiResult<T>> {
  return (await promise) as ApiResult<T>;
}

type Cfg<D = unknown> = AxiosRequestConfig<D>;

/**
 * 类型化门面。方法签名与 axios 逐字对齐（url / config、url / data / config），
 * 因此现有 69 处调用点无需改动；泛型默认值让忽略返回值的调用也能编译。
 */
export const api = {
  get: <T = unknown>(url: string, config?: Cfg) => typed<T>(http.get(url, config)),
  delete: <T = unknown>(url: string, config?: Cfg) => typed<T>(http.delete(url, config)),
  post: <T = unknown, D = unknown>(url: string, data?: D, config?: Cfg<D>) =>
    typed<T>(http.post(url, data, config)),
  put: <T = unknown, D = unknown>(url: string, data?: D, config?: Cfg<D>) =>
    typed<T>(http.put(url, data, config)),
  patch: <T = unknown, D = unknown>(url: string, data?: D, config?: Cfg<D>) =>
    typed<T>(http.patch(url, data, config)),
  request: <T = unknown, D = unknown>(config: Cfg<D>) => typed<T>(http.request(config)),
  // 透传 axios 表面，防止将来有人直接用这些属性。
  defaults: http.defaults,
  interceptors: http.interceptors,
  getUri: http.getUri.bind(http),
};

/** 非 /api/v1 包络端点（如 /health）的逃生舱：返回原始 AxiosResponse。 */
export { http as apiRaw };

/**
 * 清掉当前内存里的 CSRF token。
 *
 * 需要“重置为未认证状态”时使用（例如 `/auth/me` 返回 401）：此时浏览器里
 * 可能仍残留 CSRF cookie，若继续用旧 token，之后的写请求会被中间件判为无效。
 * 清空后要等下一次登录/初始化重新下发 token。
 */
export function resetCsrfToken() {
  csrfToken = null;
}

export function setCsrfToken(token: string) {
  csrfToken = token;
}
