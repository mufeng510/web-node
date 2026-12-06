# Editor

Open a note from the file tree or create one with **New Note**.

## Modes

- **WYSIWYG** (TipTap rich editing)
- **Source** (raw Markdown)
- **Read** (rendered preview)

## Saving

Use **Save**, or navigate away: unsaved edits are flushed when you switch notes. The status label next to the toolbar shows the current save state.

Concurrent edits are protected: saves can carry an expected hash/version, and a conflicting change returns a conflict instead of silently overwriting.

## Navigating a note

- **Outline**: headings of the note, generated with stable anchors.
- **Backlinks**: notes linking to this one.
- **Wiki links** (`[[Other note]]`) jump between notes.

## AI rail

The right rail can host AI chat for the current library; it keeps a reference to the open note as context.

## Deleting from the tree

Files have a delete action (trash button or the `Delete` key) with a confirmation dialog. Deleted files go to the library trash; if the deleted file is the open note, the editor leaves it instead of re-saving it.
