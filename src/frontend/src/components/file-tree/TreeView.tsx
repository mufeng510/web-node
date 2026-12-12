import { AlertTriangle, FolderX } from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDeleteFile } from '../../hooks/useDeleteFile';
import { useTranslation } from '../../hooks/useTranslation';
import { cn } from '../../lib/utils';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { EmptyState } from '../ui/EmptyState';
import { Spinner } from '../ui/Spinner';
import { CreateEntryDialog } from './CreateEntryDialog';
import { TreeNodeItem } from './TreeNodeItem';
import { type TreeNode, collectPaths } from './useFileTree';

export interface TreeViewProps {
  nodes: TreeNode[];
  selectedPath: string | null;
  onOpenFile: (node: TreeNode) => void;
  expanded: Set<string>;
  onExpandedChange: (next: Set<string>) => void;
  isLoading: boolean;
  error: Error | null;
  onRetry?: () => void;
  /** Needed to call the file-delete API when a delete is confirmed. */
  libraryId?: string;
  /** Called after a successful delete so the owner can leave a deleted note. */
  onDeleted?: (node: TreeNode) => void;
  /** Called after a note was created from a folder row, so the owner can open it. */
  onNoteCreated?: (path: string) => void;
}

function ancestorPaths(relativePath: string): string[] {
  const segments = relativePath.split('/');
  return segments.slice(0, -1).map((_, index) => segments.slice(0, index + 1).join('/'));
}

/** Depth-first list of every node the user can arrow-key to. */
function flattenVisible(nodes: TreeNode[], expanded: Set<string>): TreeNode[] {
  return nodes.flatMap((node) => [
    node,
    ...(node.isDir && expanded.has(node.relativePath)
      ? flattenVisible(node.children ?? [], expanded)
      : []),
  ]);
}

/**
 * The file tree. Selection and expansion state are owned by the caller so they
 * can be derived from the route, which is what keeps the tree in sync when the
 * user arrives via deep link, browser history or a search result.
 *
 * Implements the WAI-ARIA tree pattern: one tab stop for the whole tree, arrow
 * keys move between visible nodes, Left collapses or steps to the parent,
 * Right expands or steps to the first child.
 */
export function TreeView({
  nodes,
  selectedPath,
  onOpenFile,
  expanded,
  onExpandedChange,
  isLoading,
  error,
  onRetry,
  libraryId,
  onDeleted,
  onNoteCreated,
}: TreeViewProps) {
  const { t } = useTranslation();
  const [focusedPath, setFocusedPath] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TreeNode | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  /** Folder to create in; `null` keeps the create dialog closed. */
  const [createBasePath, setCreateBasePath] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const activePathRef = useRef<string | null>(null);

  const visibleNodes = useMemo(() => flattenVisible(nodes, expanded), [nodes, expanded]);
  const allPaths = useMemo(() => collectPaths(nodes), [nodes]);
  const activePath = focusedPath ?? selectedPath ?? visibleNodes[0]?.relativePath ?? null;
  activePathRef.current = activePath;

  const toggle = useCallback(
    (node: TreeNode) => {
      const next = new Set(expanded);
      if (next.has(node.relativePath)) next.delete(node.relativePath);
      else next.add(node.relativePath);
      onExpandedChange(next);
    },
    [expanded, onExpandedChange]
  );

  const focusNode = useCallback((relativePath: string) => {
    setFocusedPath(relativePath);
    requestAnimationFrame(() => {
      containerRef.current
        ?.querySelector<HTMLElement>(`[data-path="${CSS.escape(relativePath)}"]`)
        ?.focus();
    });
  }, []);

  // 焦点归位：把焦点还给删除前的那一行（删除后该行可能已消失，回退到 activePath）。
  const restoreFocus = useCallback(() => {
    requestAnimationFrame(() => {
      const path = activePathRef.current;
      if (!path) return;
      containerRef.current
        ?.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`)
        ?.focus();
    });
  }, []);

  const { deleteFile, isDeleting, canClose, reset } = useDeleteFile(libraryId, { restoreFocus });

  const closeDelete = useCallback(() => {
    if (!canClose) return; // 删除中禁止关闭
    setPendingDelete(null);
    setDeleteError(null);
    reset();
  }, [canClose, reset]);

  const confirmDelete = useCallback(async () => {
    if (!pendingDelete || !libraryId) return;
    setDeleteError(null);
    try {
      // useDeleteFile: DELETE + invalidate + notifyFileDeleted(editor, sync).
      await deleteFile(pendingDelete.relativePath);
      const deleted = pendingDelete;
      closeDelete();
      onDeleted?.(deleted);
    } catch (error) {
      setDeleteError(
        error instanceof Error && error.message
          ? error.message
          : t('components.fileTree.errorDeleteFailed')
      );
    }
  }, [pendingDelete, libraryId, deleteFile, closeDelete, onDeleted, t]);

  // Opening a file from elsewhere (deep link, search result, history) must reveal
  // it: expand every ancestor, then bring it into view.
  useEffect(() => {
    if (!selectedPath) return;
    const ancestors = ancestorPaths(selectedPath);
    if (ancestors.every((path) => expanded.has(path))) return;
    onExpandedChange(new Set([...expanded, ...ancestors]));
  }, [selectedPath, expanded, onExpandedChange]);

  useEffect(() => {
    if (!selectedPath) return;
    containerRef.current
      ?.querySelector<HTMLElement>(`[data-path="${CSS.escape(selectedPath)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [selectedPath, expanded]);

  const moveFocus = useCallback(
    (from: string, delta: number) => {
      const index = visibleNodes.findIndex((node) => node.relativePath === from);
      if (index === -1) return;
      const next = visibleNodes[index + delta];
      if (next) focusNode(next.relativePath);
    },
    [visibleNodes, focusNode]
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const node = visibleNodes.find((item) => item.relativePath === activePath);
    if (!node) return;

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        moveFocus(node.relativePath, 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveFocus(node.relativePath, -1);
        break;
      case 'ArrowRight':
        event.preventDefault();
        if (node.isDir && !expanded.has(node.relativePath)) toggle(node);
        else if (node.isDir) moveFocus(node.relativePath, 1);
        break;
      case 'ArrowLeft': {
        event.preventDefault();
        if (node.isDir && expanded.has(node.relativePath)) {
          toggle(node);
          break;
        }
        const parent = ancestorPaths(node.relativePath).at(-1);
        if (parent) focusNode(parent);
        break;
      }
      case 'Home':
        event.preventDefault();
        if (visibleNodes[0]) focusNode(visibleNodes[0].relativePath);
        break;
      case 'End': {
        event.preventDefault();
        const last = visibleNodes[visibleNodes.length - 1];
        if (last) focusNode(last.relativePath);
        break;
      }
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (node.isDir) toggle(node);
        else onOpenFile(node);
        break;
      case 'Delete':
        if (libraryId) {
          event.preventDefault();
          setDeleteError(null);
          setPendingDelete(node);
        }
        break;
      default:
        break;
    }
  };

  const renderNodes = (list: TreeNode[], depth: number) =>
    list.map((node) => {
      const hasChildren = Boolean(node.children && node.children.length > 0);
      return (
        <Fragment key={node.id}>
          <TreeNodeItem
            node={node}
            depth={depth}
            hasChildren={hasChildren}
            expanded={expanded.has(node.relativePath)}
            selected={selectedPath === node.relativePath}
            tabbable={activePath === node.relativePath}
            onToggle={toggle}
            onOpen={onOpenFile}
            onCreate={(node) => setCreateBasePath(node.relativePath)}
            onDelete={(node) => {
              setDeleteError(null);
              setPendingDelete(node);
            }}
            onFocus={setFocusedPath}
          />
          {node.isDir && expanded.has(node.relativePath) && node.children && (
            // biome-ignore lint/a11y/useSemanticElements: role=group is the WAI-ARIA tree pattern; biome only knows group→fieldset, which is form-only
            <div role="group">{renderNodes(node.children, depth + 1)}</div>
          )}
        </Fragment>
      );
    });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Spinner size="md" label={t('components.layout.spinnerLoadingFiles')} />
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        compact
        icon={AlertTriangle}
        title={t('components.fileTree.couldNotLoadFiles')}
        description={error.message}
        actions={
          onRetry && (
            <Button size="sm" variant="secondary" onClick={onRetry}>
              {t('common.retry')}
            </Button>
          )
        }
      />
    );
  }

  if (nodes.length === 0) {
    return (
      <EmptyState
        compact
        icon={FolderX}
        title={t('components.fileTree.noFilesYet')}
        description={t('components.fileTree.createNote')}
      />
    );
  }

  return (
    <>
      <div
        ref={containerRef}
        role="tree"
        aria-label={t('components.layout.labelFiles')}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className={cn(
          'min-h-0 flex-1 overflow-y-auto p-2 outline-none',
          '[scrollbar-gutter:stable]'
        )}
      >
        {renderNodes(nodes, 0)}
      </div>
      <Dialog
        open={pendingDelete !== null}
        // Don't let Escape or the overlay dismiss an in-flight deletion: the
        // request keeps running and would navigate with no visible feedback.
        onOpenChange={(open) => {
          if (!open && !isDeleting) closeDelete();
        }}
      >
        <Dialog.Content size="sm" data-confirm-dialog="true">
          <Dialog.Header>
            <Dialog.Title>
              {pendingDelete?.isDir
                ? t('components.fileTree.deleteFolder')
                : t('components.fileTree.deleteFile')}
            </Dialog.Title>
            <Dialog.Description>
              {pendingDelete?.isDir
                ? t('components.fileTree.confirmDeleteFolder', {
                    name: pendingDelete?.name ?? '',
                  })
                : t('components.fileTree.confirmDelete', { name: pendingDelete?.name ?? '' })}
            </Dialog.Description>
          </Dialog.Header>
          {deleteError && (
            <p role="alert" className="px-6 py-2 text-sm text-destructive">
              {deleteError}
            </p>
          )}
          <Dialog.Footer>
            <Button variant="secondary" size="sm" onClick={closeDelete} disabled={!canClose}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => void confirmDelete()}
              loading={isDeleting}
            >
              {isDeleting ? t('components.fileTree.deleting') : t('common.delete')}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog>
      {libraryId && (
        <CreateEntryDialog
          libraryId={libraryId}
          basePath={createBasePath}
          existingPaths={allPaths}
          onClose={() => setCreateBasePath(null)}
          onCreated={(entry) => {
            // Reveal the new entry: every ancestor of the path, plus the folder itself.
            const ancestors = ancestorPaths(entry.path);
            onExpandedChange(
              new Set([...expanded, ...ancestors, ...(entry.isDir ? [entry.path] : [])])
            );
            if (!entry.isDir) onNoteCreated?.(entry.path);
          }}
        />
      )}
    </>
  );
}
