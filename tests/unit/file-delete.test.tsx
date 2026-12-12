import { LeftSidebar } from '@/frontend/src/components/layout/LeftSidebar';
import { api } from '@/frontend/src/services/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/frontend/src/services/api', () => ({
  api: { get: vi.fn(), delete: vi.fn() },
}));

const mockedGet = api.get as unknown as ReturnType<typeof vi.fn>;
const mockedDelete = api.delete as unknown as ReturnType<typeof vi.fn>;

const treeData = [
  {
    id: 'node-1',
    name: 'readme.md',
    path: '/data/notes/readme.md',
    relativePath: 'readme.md',
    isDir: false,
    size: 10,
    mtime: new Date().toISOString(),
  },
  {
    id: 'node-2',
    name: 'projects',
    path: '/data/notes/projects',
    relativePath: 'projects',
    isDir: true,
    size: 0,
    mtime: new Date().toISOString(),
    children: [
      {
        id: 'node-3',
        name: 'notes 2026.md',
        path: '/data/notes/projects/notes 2026.md',
        relativePath: 'projects/notes 2026.md',
        isDir: false,
        size: 10,
        mtime: new Date().toISOString(),
      },
    ],
  },
];

function withProviders(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

/** react-query resolves across several ticks, so poll instead of a single flush. */
async function waitFor(predicate: () => boolean, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('waitFor timed out');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
}

function click(element: Element) {
  act(() => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

describe('file tree delete', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot> | null = null;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    mockedGet.mockReset();
    mockedDelete.mockReset();
    mockedGet.mockResolvedValue({ success: true, data: { tree: treeData } });
    mockedDelete.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    root = null;
    container.remove();
  });

  function renderSidebar() {
    act(() => {
      root = createRoot(container);
      root.render(
        withProviders(
          <LeftSidebar
            libraries={[{ id: 'lib-1', name: 'Notes' }]}
            currentLibrary={{ id: 'lib-1', name: 'Notes' }}
            onLibraryChange={() => undefined}
          />
        )
      );
    });
  }

  it('shows a delete control per file and confirms before calling the API', async () => {
    renderSidebar();
    await waitFor(() => container.textContent?.includes('readme.md') ?? false);

    const deleteButton = container.querySelector(
      'button[aria-label="Delete readme.md"]'
    ) as HTMLButtonElement;
    expect(deleteButton).toBeTruthy();
    // Folders get a delete control too: deleting one removes its subtree.
    expect(container.querySelector('button[aria-label="Delete projects"]')).toBeTruthy();

    const getsBefore = mockedGet.mock.calls.length;
    click(deleteButton);

    await waitFor(() => container.textContent?.includes('Delete file') ?? false);
    expect(mockedDelete).not.toHaveBeenCalled();
    // Clicking delete must not open the note.
    expect(mockedGet.mock.calls.length).toBe(getsBefore);

    const confirmButton = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Delete'
    ) as HTMLButtonElement;
    expect(confirmButton).toBeTruthy();
    click(confirmButton);

    await waitFor(() => mockedDelete.mock.calls.length > 0);
    expect(mockedDelete).toHaveBeenCalledWith('/files/lib-1/readme.md');
    await waitFor(() => !container.textContent?.includes('Delete file'));
    // The tree query is invalidated so the deleted node disappears.
    await waitFor(() => mockedGet.mock.calls.length > getsBefore);
  });

  it('deletes a folder and its subtree after confirmation', async () => {
    renderSidebar();
    await waitFor(() => container.textContent?.includes('projects') ?? false);

    click(container.querySelector('button[aria-label="Delete projects"]') as Element);
    await waitFor(() => container.textContent?.includes('Delete folder') ?? false);
    expect(container.textContent).toContain('Everything inside will be moved to trash');
    expect(mockedDelete).not.toHaveBeenCalled();

    const confirmButton = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Delete'
    ) as HTMLButtonElement;
    click(confirmButton);

    await waitFor(() => mockedDelete.mock.calls.length > 0);
    expect(mockedDelete).toHaveBeenCalledWith('/files/lib-1/projects');
  });

  it('encodes each path segment while keeping slashes', async () => {
    renderSidebar();
    await waitFor(() => container.textContent?.includes('projects') ?? false);

    // Expand the folder first.
    const folder = container.querySelector('[data-path="projects"]') as HTMLElement;
    click(folder);
    await waitFor(
      () => container.querySelector('button[aria-label="Delete notes 2026.md"]') !== null
    );

    click(container.querySelector('button[aria-label="Delete notes 2026.md"]') as Element);
    await waitFor(() => container.textContent?.includes('Delete file') ?? false);
    const confirmButton = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Delete'
    ) as HTMLButtonElement;
    click(confirmButton);

    await waitFor(() => mockedDelete.mock.calls.length > 0);
    expect(mockedDelete).toHaveBeenCalledWith('/files/lib-1/projects/notes%202026.md');
  });

  it('keeps the dialog open and shows the error when the API fails', async () => {
    mockedDelete.mockRejectedValueOnce(new Error('no permission'));
    renderSidebar();
    await waitFor(() => container.textContent?.includes('readme.md') ?? false);

    click(container.querySelector('button[aria-label="Delete readme.md"]') as Element);
    await waitFor(() => container.textContent?.includes('Delete file') ?? false);
    const confirmButton = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Delete'
    ) as HTMLButtonElement;
    click(confirmButton);

    await waitFor(() => container.textContent?.includes('no permission') ?? false);
    expect(container.textContent).toContain('Delete file');
  });
});
