import { StatusDot } from '@/frontend/src/components/ui/StatusDot';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('StatusDot', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot> | null = null;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    root = null;
    container.remove();
  });

  it('keeps the label on one line and stops the badge from being squeezed', () => {
    act(() => {
      root = createRoot(container);
      root.render(<StatusDot tone="success" label="已保存" />);
    });

    const badge = container.querySelector('span') as HTMLSpanElement;
    const label = badge.querySelector('span:last-child') as HTMLSpanElement;

    expect(badge.className).toContain('flex-shrink-0');
    expect(label.className).toContain('whitespace-nowrap');
    expect(label.textContent).toBe('已保存');
  });
});
