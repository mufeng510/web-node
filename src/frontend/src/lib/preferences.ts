/**
 * 单一持久化模块（状态管理规则 C）：所有对 `localStorage` 的读写只经此文件。
 * key 名保持不变，`try/catch` 防隐私模式/配额错误。组件不直接 `localStorage.setItem`。
 */

const CURRENT_LIBRARY_ID_KEY = 'currentLibraryId';

export function readCurrentLibraryId(): string | null {
  try {
    return localStorage.getItem(CURRENT_LIBRARY_ID_KEY);
  } catch {
    return null;
  }
}

export function writeCurrentLibraryId(id: string | null): void {
  try {
    if (id) localStorage.setItem(CURRENT_LIBRARY_ID_KEY, id);
    else localStorage.removeItem(CURRENT_LIBRARY_ID_KEY);
  } catch {
    // ignore (private mode / quota)
  }
}
