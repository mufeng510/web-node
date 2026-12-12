import { LeftSidebar } from '@/frontend/src/components/layout/LeftSidebar';
import { api } from '@/frontend/src/services/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/frontend/src/services/api', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}));

const mockedGet = api.get as unknown as ReturnType<typeof vi.fn>;
const mockedPost = api.post as unknown as ReturnType<typeof vi.fn>;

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
    children: [],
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

/** React controlled inputs ignore a plain value assignment; go through the native setter. */
function typeInto(input: HTMLInputElement, next: string) {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(input, next);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('file tree create', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot> | null = null;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    mockedGet.mockReset();
    mockedPost.mockReset();
    mockedGet.mockResolvedValue({ success: true, data: { tree: treeData } });
    mockedPost.mockResolvedValue({ success: true, data: { id: 'new', path: 'x' } });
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

  function clickNewButton() {
    const button = [...container.querySelectorAll('button')].find(
      (item) => item.textContent === 'New'
    ) as HTMLButtonElement;
    expect(button).toBeTruthy();
    click(button);
  }

  it('creates a note at the root from the header +', async () => {
    renderSidebar();
    await waitFor(() => container.textContent?.includes('readme.md') ?? false);

    click(container.querySelector('button[aria-label="New note or folder"]') as Element);
    await waitFor(() => container.textContent?.includes('New at root') ?? false);
    expect(container.textContent).toContain('Note');

    typeInto(container.querySelector('input') as HTMLInputElement, 'idea');
    clickNewButton();

    await waitFor(() => mockedPost.mock.calls.length > 0);
    expect(mockedPost).toHaveBeenCalledWith('/files/lib-1/', {
      path: 'idea.md',
      content: '',
      isDir: false,
    });
  });

  it('creates a folder when the type toggle says folder', async () => {
    renderSidebar();
    await waitFor(() => container.textContent?.includes('readme.md') ?? false);

    click(container.querySelector('button[aria-label="New note or folder"]') as Element);
    await waitFor(() => container.textContent?.includes('New at root') ?? false);

    const folderToggle = [...container.querySelectorAll('button')].find(
      (item) => item.textContent === 'Folder'
    ) as HTMLButtonElement;
    click(folderToggle);
    typeInto(container.querySelector('input') as HTMLInputElement, 'archive');
    clickNewButton();

    await waitFor(() => mockedPost.mock.calls.length > 0);
    expect(mockedPost).toHaveBeenCalledWith('/files/lib-1/', {
      path: 'archive',
      content: '',
      isDir: true,
    });
  });

  it('creates inside a folder from its + button', async () => {
    renderSidebar();
    await waitFor(() => container.textContent?.includes('projects') ?? false);

    click(container.querySelector('button[aria-label="Create inside projects"]') as Element);
    await waitFor(() => container.textContent?.includes('New in “projects”') ?? false);

    typeInto(container.querySelector('input') as HTMLInputElement, 'todo');
    clickNewButton();

    await waitFor(() => mockedPost.mock.calls.length > 0);
    expect(mockedPost).toHaveBeenCalledWith('/files/lib-1/', {
      path: 'projects/todo.md',
      content: '',
      isDir: false,
    });
  });

  it('rejects a name that already exists without calling the API', async () => {
    renderSidebar();
    await waitFor(() => container.textContent?.includes('readme.md') ?? false);

    click(container.querySelector('button[aria-label="New note or folder"]') as Element);
    await waitFor(() => container.textContent?.includes('New at root') ?? false);

    typeInto(container.querySelector('input') as HTMLInputElement, 'readme');
    clickNewButton();

    await waitFor(() => container.textContent?.includes('already exists') ?? false);
    expect(mockedPost).not.toHaveBeenCalled();
  });
});
