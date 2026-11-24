/** Encode each path segment while keeping `/` separators intact. Shared by the
 *  editor and the file tree so their API URLs cannot drift apart. */
export function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}
