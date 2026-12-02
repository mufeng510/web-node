import { type UseDeleteFileResult, useDeleteFile } from '@/frontend/src/hooks/useDeleteFile';
import { notifyFileDeleted } from '@/frontend/src/lib/fileEvents';
import { api } from '@/frontend/src/services/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/frontend/src/services/api', () => ({ api: { delete: vi.fn() } }));
vi.mock('@/frontend/src/lib/fileEvents', async (orig) => {
  const actual = (await orig()) as Record<string, unknown>;
  return { ...actual, notifyFileDeleted: vi.fn() };
});

const mockedDelete = api.delete as unknown as ReturnType<typeof vi.fn>;
const mockedNotify = notifyFileDeleted as unknown as ReturnType<typeof vi.fn>;

let latest: UseDeleteFileResult | null = null;
let restoreFocus: ReturnType<typeof vi.fn>;
let onDeleted: ReturnType<typeof vi.fn>;

function Harness({ libraryId }: { libraryId: string | undefined }) {
  latest = useDeleteFile(libraryId, { restoreFocus, onDeleted });
  return null;
}

let queryClient: QueryClient;
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot> | null = null;

function render(libraryId: string | undefined) {
  act(() => {
    root = createRoot(container);
    root.render(
      <QueryClientProvider client={queryClient}>
        <Harness libraryId={libraryId} />
      </QueryClientProvider>
    );
  });
}

describe('useDeleteFile', () => {
  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    mockedDelete.mockReset();
    mockedDelete.mockResolvedValue({ success: true });
    mockedNotify.mockClear();
    restoreFocus = vi.fn();
    onDeleted = vi.fn();
    latest = null;
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    container.remove();
  });

  it('deleteFile: DELETE encoded path, invalidate file-tree, notifyFileDeleted, onDeleted', async () => {
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    render('lib-1');
    const relativePath = 'projects/notes 2026.md';

    await act(async () => {
      await latest!.deleteFile(relativePath);
    });

    // mutation: encoded each segment, slashes kept
    expect(mockedDelete).toHaveBeenCalledWith('/files/lib-1/projects/notes%202026.md');
    // invalidation: file-tree for this library
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['file-tree', 'lib-1'] });
    // sync notifyFileDeleted BEFORE navigating (editor skips flush)
    expect(mockedNotify).toHaveBeenCalledWith('lib-1', relativePath);
    expect(onDeleted).toHaveBeenCalledWith(relativePath);
    // notify happens before onDeleted
    expect(mockedNotify.mock.invocationCallOrder[0]!).toBeLessThan(
      onDeleted.mock.invocationCallOrder[0]!
    );
    // not deleting afterwards
    expect(latest!.isDeleting).toBe(false);
    expect(latest!.canClose).toBe(true);
  });

  it('删除中禁止关闭: isDeleting=true, canClose=false, reset no-op + no restoreFocus while pending', async () => {
    let resolveDelete!: () => void;
    mockedDelete.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveDelete = () => resolve({ success: true } as never);
      })
    );
    render('lib-1');

    let pending!: Promise<void>;
    await act(async () => {
      pending = latest!.deleteFile('readme.md');
    });
    // let React Query flush `isPending` (robust in full-suite timing)
    const deadline = Date.now() + 2000;
    while (!(latest?.isDeleting ?? false)) {
      if (Date.now() > deadline) throw new Error('isDeleting never became true');
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10));
      });
    }

    // in flight
    expect(latest!.isDeleting).toBe(true);
    expect(latest!.canClose).toBe(false);

    // reset while deleting is a no-op and does NOT restore focus
    await act(async () => {
      latest!.reset();
    });
    expect(restoreFocus).not.toHaveBeenCalled();

    // resolve
    await act(async () => {
      resolveDelete();
      await pending;
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(latest!.isDeleting).toBe(false);
    expect(latest!.canClose).toBe(true);
  });

  it('焦点归位: reset (not deleting) calls restoreFocus', async () => {
    render('lib-1');
    await act(async () => {
      latest!.reset();
    });
    expect(restoreFocus).toHaveBeenCalledTimes(1);
    expect(latest!.isDeleting).toBe(false);
  });

  it('libraryId required: throws without libraryId', async () => {
    render(undefined);
    await expect(async () => {
      await act(async () => {
        await latest!.deleteFile('x.md');
      });
    }).rejects.toThrow(/libraryId/);
    expect(mockedDelete).not.toHaveBeenCalled();
  });

  it('propagates error (unwrap/axios reject) and stays canClose', async () => {
    mockedDelete.mockRejectedValueOnce(new Error('no permission'));
    render('lib-1');
    await act(async () => {
      await expect(latest!.deleteFile('x.md')).rejects.toThrow('no permission');
    });
    expect(latest!.isDeleting).toBe(false);
    expect(latest!.canClose).toBe(true);
  });
});
