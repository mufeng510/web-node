import { unwrap } from '@shared/envelope';
import { useQueryClient } from '@tanstack/react-query';
import { FileText, Folder } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import { cn } from '../../lib/utils';
import { api } from '../../services/api';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Input } from '../ui/Input';

export type CreateEntryKind = 'note' | 'folder';

export interface CreateEntryDialogProps {
  libraryId: string;
  /** Folder to create in; '' is the library root, `null` keeps the dialog closed. */
  basePath: string | null;
  /** Every existing relative path, so a duplicate name is rejected before the request. */
  existingPaths: Set<string>;
  onClose: () => void;
  /** Called after the server created the entry (the tree has been invalidated). */
  onCreated?: (entry: { path: string; isDir: boolean }) => void;
}

type NameError = 'empty' | 'invalid' | null;

/** A single entry name: no separators, and not the two names that resolve elsewhere. */
function validateName(name: string): NameError {
  if (!name) return 'empty';
  if (name === '.' || name === '..' || /[\\/]/.test(name)) return 'invalid';
  return null;
}

/** Notes are markdown unless the name already carries an extension. */
function noteFileName(name: string): string {
  return /\.[^./]+$/.test(name) ? name : `${name}.md`;
}

/**
 * Create a note or folder inside `basePath`.
 *
 * Both the tree rows (folder + button) and the sidebar header (+) share this
 * dialog: the caller only decides where the entry is created. A note is
 * created empty and opened by the caller; a folder just appears in the tree.
 */
export function CreateEntryDialog({
  libraryId,
  basePath,
  existingPaths,
  onClose,
  onCreated,
}: CreateEntryDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<CreateEntryKind>('note');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const open = basePath !== null;

  // Every open starts from a clean form, focused on the name field.
  useEffect(() => {
    if (!open) return;
    setKind('note');
    setName('');
    setError(null);
    setIsCreating(false);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open, basePath]);

  const submit = async () => {
    if (!open || isCreating) return;
    const trimmed = name.trim();
    const nameError = validateName(trimmed);
    if (nameError) {
      setError(
        nameError === 'empty'
          ? t('components.fileTree.errorNameRequired')
          : t('components.fileTree.errorNameInvalid')
      );
      return;
    }

    const fileName = kind === 'note' ? noteFileName(trimmed) : trimmed;
    const path = basePath ? `${basePath}/${fileName}` : fileName;
    if (existingPaths.has(path)) {
      setError(t('components.fileTree.errorNameExists'));
      return;
    }

    setError(null);
    setIsCreating(true);
    try {
      unwrap(
        await api.post(`/files/${libraryId}/`, {
          path,
          content: '',
          isDir: kind === 'folder',
        })
      );
      await queryClient.invalidateQueries({ queryKey: ['file-tree', libraryId] });
      onCreated?.({ path, isDir: kind === 'folder' });
      onClose();
    } catch (createError) {
      setError(
        createError instanceof Error && createError.message
          ? createError.message
          : t('components.fileTree.errorCreateFailed')
      );
    } finally {
      setIsCreating(false);
    }
  };

  const typeButton = (value: CreateEntryKind, Icon: typeof FileText, label: string) => (
    <button
      type="button"
      aria-pressed={kind === value}
      onClick={() => setKind(value)}
      className={cn(
        'flex flex-1 items-center justify-center gap-1.5 rounded px-3 py-1.5 text-sm transition-colors duration-150',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        kind === value
          ? 'bg-bg-elevated text-fg shadow-sm font-medium'
          : 'text-fg-muted hover:text-fg'
      )}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {label}
    </button>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !isCreating) onClose();
      }}
    >
      <Dialog.Content size="sm" data-create-dialog="true">
        <Dialog.Header>
          <Dialog.Title>
            {basePath
              ? t('components.fileTree.newEntryInFolder', { name: basePath })
              : t('components.fileTree.newEntryInRoot')}
          </Dialog.Title>
          <Dialog.Description>{t('components.fileTree.newEntryDescription')}</Dialog.Description>
        </Dialog.Header>
        <div className="px-6 py-2 space-y-3">
          {/* biome-ignore lint/a11y/useSemanticElements: a segmented type toggle, not a form fieldset; biome only knows group→fieldset */}
          <div
            role="group"
            aria-label={t('components.fileTree.entryType')}
            className="flex gap-1 rounded-md bg-bg-hover p-1"
          >
            {typeButton('note', FileText, t('components.fileTree.typeNote'))}
            {typeButton('folder', Folder, t('components.fileTree.typeFolder'))}
          </div>
          <Input
            ref={inputRef}
            label={t('components.fileTree.nameLabel')}
            placeholder={
              kind === 'note'
                ? t('components.fileTree.namePlaceholderNote')
                : t('components.fileTree.namePlaceholderFolder')
            }
            value={name}
            maxLength={255}
            error={error ?? undefined}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void submit();
              }
            }}
          />
        </div>
        <Dialog.Footer>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={isCreating}>
            {t('common.cancel')}
          </Button>
          <Button
            size="sm"
            onClick={() => void submit()}
            loading={isCreating}
            disabled={!name.trim()}
          >
            {isCreating ? t('common.creating') : t('common.new')}
          </Button>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  );
}
