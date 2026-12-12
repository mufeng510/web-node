import { MobileDrawer } from '@/frontend/src/components/layout/MobileDrawer';
import { notifyFileDeleted } from '@/frontend/src/lib/fileEvents';
import { Editor } from '@/frontend/src/pages/Editor';
import { api } from '@/frontend/src/services/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/frontend/src/services/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const mockedGet = api.get as unknown as ReturnType<typeof vi.fn>;
const mockedPost = api.post as unknown as ReturnType<typeof vi.fn>;
const mockedPatch = api.patch as unknown as ReturnType<typeof vi.fn>;
const mockedDelete = api.delete as unknown as ReturnType<typeof vi.fn>;

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

function mount(ui: ReactNode) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(ui);
  });
  return { container, root };
}

function withProviders(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

function editToDirty(textarea: HTMLTextAreaElement, next: string) {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    setter.call(textarea, next);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('delete regressions', () => {
  let current: ReturnType<typeof mount> | null = null;

  beforeEach(() => {
    mockedGet.mockReset();
    mockedPost.mockReset();
    mockedPatch.mockReset();
    mockedDelete.mockReset();
    mockedPost.mockResolvedValue({ success: true, data: {} });
    mockedPatch.mockResolvedValue({ success: true, data: {} });
    mockedDelete.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    act(() => {
      current?.root.unmount();
    });
    current?.container.remove();
    current = null;
  });

  it('删除当前笔记后，卸载编辑器不会用旧内容重建文件', async () => {
    mockedGet.mockResolvedValue({ success: true, data: { content: '# hello' } });
    current = mount(
      <MemoryRouter initialEntries={['/editor/lib-1/test.md']}>
        <Routes>
          <Route path="/editor/:libraryId" element={<Editor />} />
          <Route path="/editor/:libraryId/*" element={<Editor />} />
        </Routes>
      </MemoryRouter>
    );
    await flush();
    await flush();

    const textarea = current.container.querySelector('textarea') as HTMLTextAreaElement;
    editToDirty(textarea, '# hello\nunsaved');

    // 文件树删除成功后发出的信号
    act(() => notifyFileDeleted('lib-1', 'test.md'));
    act(() => current?.root.unmount());
    current = null;
    await flush();

    expect(mockedPost).not.toHaveBeenCalled();
    expect(mockedPatch).not.toHaveBeenCalled();
  });

  it('删除笔记所在的文件夹后，卸载编辑器也不会重建文件', async () => {
    mockedGet.mockResolvedValue({ success: true, data: { content: '# hello' } });
    current = mount(
      <MemoryRouter initialEntries={['/editor/lib-1/notes/test.md']}>
        <Routes>
          <Route path="/editor/:libraryId" element={<Editor />} />
          <Route path="/editor/:libraryId/*" element={<Editor />} />
        </Routes>
      </MemoryRouter>
    );
    await flush();
    await flush();

    const textarea = current.container.querySelector('textarea') as HTMLTextAreaElement;
    editToDirty(textarea, '# hello\nunsaved');

    // 文件树删除了父文件夹：信号里是文件夹路径，不是笔记的完整路径
    act(() => notifyFileDeleted('lib-1', 'notes'));
    act(() => current?.root.unmount());
    current = null;
    await flush();

    expect(mockedPost).not.toHaveBeenCalled();
    expect(mockedPatch).not.toHaveBeenCalled();
  });

  it('没有删除信号时，卸载编辑器仍会保存未落盘内容（防止上面的用例假通过）', async () => {
    mockedGet.mockResolvedValue({ success: true, data: { content: '# hello' } });
    current = mount(
      <MemoryRouter initialEntries={['/editor/lib-1/test.md']}>
        <Routes>
          <Route path="/editor/:libraryId" element={<Editor />} />
          <Route path="/editor/:libraryId/*" element={<Editor />} />
        </Routes>
      </MemoryRouter>
    );
    await flush();
    await flush();

    const textarea = current.container.querySelector('textarea') as HTMLTextAreaElement;
    editToDirty(textarea, '# hello\nunsaved');
    act(() => current?.root.unmount());
    current = null;
    await flush();

    expect(mockedPatch).toHaveBeenCalledWith('/files/lib-1/test.md', {
      content: '# hello\nunsaved',
    });
  });

  it('移动端：确认框打开时按 Escape 只关确认框，不关抽屉', async () => {
    mockedGet.mockImplementation((url: string) => {
      if (url.endsWith('/tree')) {
        return Promise.resolve({
          success: true,
          data: {
            tree: [
              {
                id: 'n1',
                name: 'test.md',
                path: '/notes/test.md',
                relativePath: 'test.md',
                isDir: false,
                size: 3,
                mtime: new Date().toISOString(),
              },
            ],
          },
        });
      }
      return Promise.resolve({ success: true, data: {} });
    });

    const onClose = vi.fn();
    current = mount(
      withProviders(
        <MobileDrawer
          isOpen
          onClose={onClose}
          libraries={[{ id: 'lib-1', name: 'Notes' }]}
          currentLibrary={{ id: 'lib-1', name: 'Notes' }}
          onLibraryChange={() => undefined}
        />
      )
    );

    const container = current.container;
    const deadline = Date.now() + 2000;
    while (!container.querySelector('button[aria-label="Delete test.md"]')) {
      if (Date.now() > deadline) throw new Error('tree did not render');
      await flush();
    }

    act(() => {
      container
        .querySelector('button[aria-label="Delete test.md"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(document.querySelector('dialog[data-confirm-dialog][open]')).toBeTruthy();

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(document.querySelector('dialog[data-confirm-dialog][open]')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.querySelector('#mobile-menu-drawer')).toBeTruthy();
  });
});
