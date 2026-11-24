import { EventEmitter } from 'node:events';
import { join } from 'node:path';
import { type FSWatcher, watch } from 'chokidar';
import { and, eq, sql } from 'drizzle-orm';
import { getEnv } from '../../config/env.js';
import { getDb } from '../../db/index.js';
import { files } from '../../db/schema/files.js';
import { libraries } from '../../db/schema/libraries.js';
import { createId } from '../../utils/id.js';
import { getLibraryRoot } from '../../utils/path.js';

interface FileEvent {
  type: 'add' | 'change' | 'unlink' | 'addDir' | 'unlinkDir';
  path: string;
  libraryId: string;
}

const watchers = new Map<string, FSWatcher>();
const libraryRoots = new Map<string, string>();
const eventQueue: FileEvent[] = [];
let flushInterval: ReturnType<typeof setInterval> | null = null;
let flushing = false;
const emitter = new EventEmitter();

export function startLibraryWatcher(libraryId: string, libraryPath: string) {
  if (watchers.has(libraryId)) return;

  const root = getLibraryRoot(libraryPath);
  const env = getEnv();

  const watcher = watch(root, {
    ignored: ['**/.webnote/**', '**/.git/**', '**/node_modules/**', '**/.DS_Store'],
    persistent: true,
    ignoreInitial: true,
    followSymlinks: false,
    depth: 10,
    awaitWriteFinish: {
      stabilityThreshold: env.FILE_WATCHER_DEBOUNCE_MS,
      pollInterval: 100,
    },
  });

  watcher.on('add', (path) => queueEvent('add', path, libraryId));
  watcher.on('change', (path) => queueEvent('change', path, libraryId));
  watcher.on('unlink', (path) => queueEvent('unlink', path, libraryId));
  watcher.on('addDir', (path) => queueEvent('addDir', path, libraryId));
  watcher.on('unlinkDir', (path) => queueEvent('unlinkDir', path, libraryId));
  watcher.on('error', (error) => console.error(`Watcher error for ${libraryId}:`, error));

  watchers.set(libraryId, watcher);
  libraryRoots.set(libraryId, root);

  if (!flushInterval) {
    flushInterval = setInterval(flushEvents, 1000);
  }

  console.log(`[Watcher] Started for library ${libraryId}`);
}

/** Restore watchers for every existing library after a restart. */
export async function startAllWatchers() {
  const db = getDb();
  const all = await db.select({ id: libraries.id, path: libraries.path }).from(libraries).all();
  for (const library of all) {
    startLibraryWatcher(library.id, library.path);
  }
}

export function stopLibraryWatcher(libraryId: string) {
  const watcher = watchers.get(libraryId);
  if (watcher) {
    watcher.close();
    watchers.delete(libraryId);
    libraryRoots.delete(libraryId);
    console.log(`[Watcher] Stopped for library ${libraryId}`);
  }
}

export function stopAllWatchers() {
  for (const [_id, watcher] of watchers) {
    watcher.close();
  }
  watchers.clear();
  if (flushInterval) {
    clearInterval(flushInterval);
    flushInterval = null;
  }
}

function queueEvent(type: FileEvent['type'], path: string, libraryId: string) {
  const root = libraryRoots.get(libraryId);
  if (!root) return;
  const relativePath = path.replace(root, '').replace(/^\//, '');
  if (relativePath.startsWith('.webnote/') || relativePath.startsWith('.git/')) return;

  eventQueue.push({ type, path: relativePath, libraryId });
  const maxEvents = getEnv().FILE_WATCHER_MAX_EVENTS;
  if (eventQueue.length > maxEvents) {
    eventQueue.splice(0, eventQueue.length - maxEvents);
  }
}

async function flushEvents() {
  if (flushing || eventQueue.length === 0) return;
  flushing = true;

  const events = eventQueue.splice(0, eventQueue.length);
  const byLibrary = new Map<string, FileEvent[]>();

  for (const event of events) {
    if (!byLibrary.has(event.libraryId)) {
      byLibrary.set(event.libraryId, []);
    }
    byLibrary.get(event.libraryId)?.push(event);
  }

  try {
    for (const [libraryId, libEvents] of byLibrary) {
      try {
        await processLibraryEvents(libraryId, libEvents);
        emitter.emit('library:events', libraryId, libEvents);
      } catch (error) {
        console.error(`[Watcher] Failed to process events for ${libraryId}:`, error);
      }
    }
  } finally {
    flushing = false;
  }
}

async function processLibraryEvents(libraryId: string, events: FileEvent[]) {
  const _db = getDb();

  for (const event of events) {
    switch (event.type) {
      case 'add':
      case 'change':
        await handleFileChange(libraryId, event.path);
        break;
      case 'unlink':
        await handleFileDelete(libraryId, event.path);
        break;
      case 'addDir':
        await handleDirAdd(libraryId, event.path);
        break;
      case 'unlinkDir':
        await handleDirDelete(libraryId, event.path);
        break;
    }
  }
}

async function handleFileChange(libraryId: string, relativePath: string) {
  const db = getDb();
  const library = await db.query.libraries.findFirst({ where: eq(libraries.id, libraryId) });
  if (!library) return;

  const { stat } = await import('node:fs/promises');
  const fullPath = join(getLibraryRoot(library.path), relativePath);

  try {
    const stats = await stat(fullPath);
    const existing = await db.query.files.findFirst({
      where: and(eq(files.libraryId, libraryId), eq(files.path, relativePath)),
    });

    const fileId = createId();
    await db
      .insert(files)
      .values({
        id: fileId,
        libraryId,
        path: relativePath,
        name: relativePath.split('/').pop() || '',
        isDir: false,
        size: stats.size,
        mimeType: getMimeType(relativePath),
        mtime: stats.mtime,
        version: (existing?.version || 0) + 1,
      })
      .onConflictDoUpdate({
        target: [files.libraryId, files.path],
        set: { size: stats.size, mtime: stats.mtime, version: sql`${files.version} + 1` },
      });
  } catch (error) {
    console.error(`[Watcher] Failed to update file ${relativePath}:`, error);
  }
}

async function handleFileDelete(libraryId: string, relativePath: string) {
  const db = getDb();
  await db.delete(files).where(and(eq(files.libraryId, libraryId), eq(files.path, relativePath)));
}

async function handleDirAdd(libraryId: string, relativePath: string) {
  const db = getDb();
  const fileId = createId();
  await db
    .insert(files)
    .values({
      id: fileId,
      libraryId,
      path: relativePath,
      name: relativePath.split('/').pop() || '',
      isDir: true,
      size: 0,
      mtime: new Date(),
    })
    .onConflictDoNothing();
}

async function handleDirDelete(libraryId: string, relativePath: string) {
  const db = getDb();
  await db.delete(files).where(and(eq(files.libraryId, libraryId), eq(files.path, relativePath)));
}

function getMimeType(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase();
  const mimeTypes: Record<string, string> = {
    md: 'text/markdown',
    markdown: 'text/markdown',
    txt: 'text/plain',
    json: 'application/json',
    yaml: 'application/yaml',
    yml: 'application/yaml',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    pdf: 'application/pdf',
    zip: 'application/zip',
  };
  return mimeTypes[ext || ''] || 'application/octet-stream';
}

export function onLibraryEvents(callback: (libraryId: string, events: FileEvent[]) => void) {
  emitter.on('library:events', callback);
}

export function offLibraryEvents(callback: (libraryId: string, events: FileEvent[]) => void) {
  emitter.off('library:events', callback);
}
