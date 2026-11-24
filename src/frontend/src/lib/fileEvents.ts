/**
 * Cross-component signal that a file has just been deleted.
 *
 * The editor flushes unsaved content both when switching notes and on unmount.
 * If the delete came from the file tree, that flush would recreate the file via
 * the POST fallback in `saveNote`, so the editor needs to know to skip it.
 * A DOM event keeps the file tree and the editor decoupled; the handler runs
 * synchronously, before the caller navigates away.
 */

const FILE_DELETED_EVENT = 'webnote:file-deleted';

export interface FileDeletedDetail {
  libraryId: string;
  path: string;
}

export function notifyFileDeleted(libraryId: string, path: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<FileDeletedDetail>(FILE_DELETED_EVENT, { detail: { libraryId, path } })
  );
}

export function onFileDeleted(handler: (detail: FileDeletedDetail) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<FileDeletedDetail>).detail;
    if (detail) handler(detail);
  };
  window.addEventListener(FILE_DELETED_EVENT, listener);
  return () => window.removeEventListener(FILE_DELETED_EVENT, listener);
}

/** Shared by the desktop sidebar and the mobile drawer so both views agree on
 *  when deleting a file means the editor is now showing a stale note. */
export function isDeletedCurrentNote(
  notePath: string | null | undefined,
  deletedPath: string
): boolean {
  if (!notePath) return false;
  return notePath === deletedPath || notePath.startsWith(`${deletedPath}/`);
}
