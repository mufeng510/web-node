import { Editor } from '@/frontend/src/pages/Editor';
import { api } from '@/frontend/src/services/api';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/frontend/src/services/api', () => ({
  api: { get: vi.fn(), patch: vi.fn(), post: vi.fn() },
}));

const mockedGet = api.get as unknown as ReturnType<typeof vi.fn>;

/** jsdom 没有 ResizeObserver：记下回调，由测试手动触发宽度变化。 */
const observers: (() => void)[] = [];
class MockResizeObserver {
  private readonly callback: () => void;
  constructor(callback: () => void) {
    this.callback = callback;
    observers.push(callback);
  }
  observe() {}
  unobserve() {}
  disconnect() {
    const index = observers.indexOf(this.callback);
    if (index >= 0) observers.splice(index, 1);
  }
}

function renderAt(path: string) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/editor/:libraryId" element={<Editor />} />
          <Route path="/editor/:libraryId/*" element={<Editor />} />
        </Routes>
      </MemoryRouter>
    );
  });
  return { container, root };
}

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('Editor split view', () => {
  let mounted: { container: HTMLDivElement; root: ReturnType<typeof createRoot> } | null = null;
  let widthSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    observers.length = 0;
    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    // 分栏容器的宽度来自 clientWidth；jsdom 默认恒为 0。
    widthSpy = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1000);
    mockedGet.mockReset();
    mockedGet.mockResolvedValue({ success: true, data: { content: '# hello' } });
  });

  afterEach(() => {
    act(() => {
      mounted?.root.unmount();
    });
    mounted?.container.remove();
    mounted = null;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('默认平分，容器变窄（右栏打开）后仍然平分', async () => {
    mounted = renderAt('/editor/lib-1/notes/a.md');
    await flush();
    await flush();

    const separator = () =>
      mounted!.container.querySelector('[role="separator"]') as HTMLElement | null;

    expect(separator()?.getAttribute('aria-valuenow')).toBe('500');

    // 右侧大纲栏占位：可用宽度从 1000 变成 700，分隔条必须跟着回到中点。
    widthSpy.mockReturnValue(700);
    act(() => {
      for (const callback of [...observers]) callback();
    });
    await flush();

    expect(separator()?.getAttribute('aria-valuenow')).toBe('350');
  });
});
