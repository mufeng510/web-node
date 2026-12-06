# Libraries

A **library** is a directory of Markdown notes that Web Note manages. You can have many, and each has its own members, settings and git configuration.

## Create a library

1. Open the library switcher or the dashboard.
2. Choose **New Library** (or **Create Library** when none exists).
3. Enter a name and a path (relative to `DATA_ROOT`).
4. Optionally configure git, AI indexing, attachments and visibility.

**Discover** lists directories under `DATA_ROOT` so you can register an existing folder instead of typing a path.

## Switch libraries

Pick a library from the switcher. The selection is stored in your browser (`currentLibraryId`) and follows deep links such as `/editor/<libraryId>`.

## Visibility

Per-library settings control whether hidden files, `.obsidian/` and `.git/` appear in the file tree.

## Read-only

Mark a library **read-only** to block writes while still allowing browsing.

## Configuration file

Each library keeps `.webnote/config.json` with its settings; editing it from Settings writes it back.
