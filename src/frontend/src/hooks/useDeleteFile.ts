import { unwrap } from '@shared/envelope';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { notifyFileDeleted } from '../lib/fileEvents';
import { encodePath } from '../lib/path';
import { api } from '../services/api';

export interface UseDeleteFileOptions {
  /** Called to restore keyboard focus when a delete dialog closes (a11y). */
  restoreFocus?: () => void;
  /** Called after a successful delete (e.g. leave a deleted note); sync order preserved. */
  onDeleted?: (relativePath: string) => void;
}

export interface UseDeleteFileResult {
  /** Delete a file (to trash): DELETE /files/:libraryId/<encoded path>, then invalidate + notify. */
  deleteFile: (relativePath: string) => Promise<void>;
  /** True while the delete request is in flight. */
  isDeleting: boolean;
  /** `!isDeleting`: 删除中禁止关闭. */
  canClose: boolean;
  error: Error | null;
  /** Reset state; no-op while `isDeleting`. Restores focus. */
  reset: () => void;
}

/**
 * 文件删除收敛到一个 hook：mutation + invalidation，复用 `encodePath`
 * （URL 段编码）与 `notifyFileDeleted`（同步通知 editor，避免 POST 兜底复活文件）。
 * `isDeletedCurrentNote` 仍由监听 `onFileDeleted` 的调用方复用。
 */
export function useDeleteFile(
  libraryId: string | undefined,
  options: UseDeleteFileOptions = {}
): UseDeleteFileResult {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (relativePath: string) => {
      if (!libraryId) throw new Error('useDeleteFile: libraryId is required');
      unwrap(await api.delete<void>(`/files/${libraryId}/${encodePath(relativePath)}`));
      return relativePath;
    },
    onSuccess: async (relativePath) => {
      if (!libraryId) return;
      await queryClient.invalidateQueries({ queryKey: ['file-tree', libraryId] });
      // Notify the editor BEFORE navigating: otherwise its cleanup would flush
      // unsaved content to the old path and recreate the file via POST fallback.
      notifyFileDeleted(libraryId, relativePath);
      options.onDeleted?.(relativePath);
    },
  });

  const isDeleting = mutation.isPending;
  const canClose = !isDeleting;

  const deleteFile = useCallback(
    async (relativePath: string) => {
      await mutation.mutateAsync(relativePath);
    },
    [mutation]
  );

  const reset = useCallback(() => {
    if (isDeleting) return; // 删除中禁止关闭
    mutation.reset();
    options.restoreFocus?.();
  }, [isDeleting, mutation, options]);

  return {
    deleteFile,
    isDeleting,
    canClose,
    error: mutation.error ?? null,
    reset,
  };
}
