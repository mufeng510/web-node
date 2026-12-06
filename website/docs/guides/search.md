# Search

Search finds notes by content across a library.

## Use

- Press `Ctrl/Cmd + K` for the command palette, or open the Search page.
- Results are scoped to the current library (or searchable globally where the page offers it).
- Open a result to jump straight to the note.

## Behavior

The database keeps a full-text index of file contents, updated by the file watcher as files change (debounced by `SEARCH_INDEX_DEBOUNCE_MS`). Large libraries are indexed in batches (`SEARCH_INDEX_BATCH_SIZE`).

## Tips

- Search is plain text matching; use distinctive phrases.
- If a recent edit does not appear yet, wait for the watcher to index it or re-scan the library.
- AI semantic search additionally needs an embedding provider and a built index.
