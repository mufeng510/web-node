import { createId } from '../../utils/id.js';

/**
 * Flatten a library-relative path into a single trash entry name.
 * `.webnote/trash` keeps every deleted entry flat, so separators become `_`.
 */
export function buildTrashName(filePath: string, timestamp: number, id: string): string {
  return `${timestamp}_${filePath.replace(/[\\/]/g, '_')}_${id}`;
}

/**
 * Trash path relative to the library root, in the same shape stored in the
 * files table (`.webnote/trash/<timestamp>_<flattened path>_<id>`).
 */
export function getTrashRelativePath(
  filePath: string,
  timestamp: number = Date.now(),
  id: string = createId()
): string {
  return `.webnote/trash/${buildTrashName(filePath, timestamp, id)}`;
}

/** Rewrite a descendant path from oldPrefix to newPrefix, keeping the suffix. */
export function rewriteChildPath(childPath: string, oldPrefix: string, newPrefix: string): string {
  return `${newPrefix}${childPath.slice(oldPrefix.length)}`;
}
