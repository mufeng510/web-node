import { realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { getEnv } from '../config/env.js';
import { PathTraversalError, SymlinkEscapeError } from './errors.js';

export function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/$/, '') || '/';
}

export function joinPaths(...paths: string[]): string {
  return normalizePath(paths.join('/'));
}

export function getLibraryRoot(libraryPath: string): string {
  const env = getEnv();
  const dataRoot = resolve(env.DATA_ROOT);
  const libPath = resolve(dataRoot, libraryPath);

  if (!libPath.startsWith(dataRoot + sep) && libPath !== dataRoot) {
    throw new PathTraversalError(libraryPath);
  }

  return libPath;
}

export function getLibraryConfigPath(libraryPath: string): string {
  return joinPaths(getLibraryRoot(libraryPath), '.webnote', 'config.json');
}

export function getLibraryTrashPath(libraryPath: string): string {
  return joinPaths(getLibraryRoot(libraryPath), '.webnote', 'trash');
}

export function getLibraryIndexPath(libraryPath: string): string {
  return joinPaths(getLibraryRoot(libraryPath), '.webnote', 'index');
}

export function getLibraryCachePath(libraryPath: string): string {
  return joinPaths(getLibraryRoot(libraryPath), '.webnote', 'cache');
}

export function isPathInLibrary(libraryRoot: string, targetPath: string): boolean {
  const resolvedRoot = resolve(libraryRoot);
  const resolvedTarget = resolve(targetPath);
  return resolvedTarget.startsWith(resolvedRoot + sep) || resolvedTarget === resolvedRoot;
}

export function validateSymlink(libraryRoot: string, linkPath: string, targetPath: string): void {
  const resolvedRoot = resolve(libraryRoot);
  const resolvedTarget = resolve(targetPath);

  if (!resolvedTarget.startsWith(resolvedRoot + sep) && resolvedTarget !== resolvedRoot) {
    throw new SymlinkEscapeError(linkPath, targetPath);
  }
}

export function getRelativePath(libraryRoot: string, absolutePath: string): string {
  const rel = relative(libraryRoot, absolutePath);
  return normalizePath(rel);
}

/**
 * 返回路径的真实位置。目标不存在时从最近的已存在祖先推导，
 * 这样才能拦住“符号链接目录 + 新建文件名”的逃逸。
 */
function resolveRealPath(path: string): string | undefined {
  let current = path;
  const missing: string[] = [];

  while (true) {
    let real: string | undefined;
    try {
      real = realpathSync(current);
    } catch (error) {
      // 路径不存在，或软链指向的目标不存在时都会抛 ENOENT：
      // 继续向上一级找最近的已存在祖先；其他错误（如 ELOOP）则跳过校验。
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return undefined;
    }
    if (real !== undefined) {
      return missing.length === 0 ? real : resolve(real, ...missing.reverse());
    }
    const parent = dirname(current);
    if (parent === current) return undefined;
    missing.push(basename(current));
    current = parent;
  }
}

export function getAbsolutePath(libraryRoot: string, relativePath: string): string {
  const normalized = normalizePath(relativePath);
  if (isAbsolute(normalized)) {
    throw new PathTraversalError(relativePath);
  }

  const absolutePath = resolve(libraryRoot, normalized);
  if (!isPathInLibrary(libraryRoot, absolutePath)) {
    throw new PathTraversalError(relativePath);
  }

  // 已存在（或祖先存在）的路径再按真实路径校验一次，防止符号链接逃逸。
  // 用真实库根作基准，避免库根本身是软链时误报。
  const realRoot = resolveRealPath(resolve(libraryRoot));
  const realTarget = resolveRealPath(absolutePath);
  if (realRoot !== undefined && realTarget !== undefined) {
    validateSymlink(realRoot, relativePath, realTarget);
  }

  return absolutePath;
}

export function isHiddenFile(name: string): boolean {
  return name.startsWith('.') && name !== '.' && name !== '..';
}

export function isSystemDir(name: string): boolean {
  return ['.webnote', '.git', '.obsidian'].includes(name);
}

export function shouldHideFile(name: string, showHidden: boolean): boolean {
  if (!showHidden && isHiddenFile(name)) return true;
  return false;
}

export function shouldHideDir(
  name: string,
  showHidden: boolean,
  showObsidian: boolean,
  showGit: boolean
): boolean {
  if (!showHidden && isHiddenFile(name)) return true;
  if (!showObsidian && name === '.obsidian') return true;
  if (!showGit && name === '.git') return true;
  return false;
}
