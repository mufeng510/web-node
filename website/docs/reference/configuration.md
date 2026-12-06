# Configuration

Web Note has four configuration layers.

## 1. Environment

Process-level settings such as `MASTER_ENCRYPTION_KEY`, `DATA_ROOT`, `PORT`. See [Environment Variables](/docs/reference/environment-variables).

## 2. Library configuration

Each library stores its own settings in `.webnote/config.json` inside the library directory: name, owner, visibility (`showHiddenFiles`, `showObsidianDir`, `showGitDir`), attachment settings, AI index settings, `readOnly`, and git options. Editing a library from Settings writes them back to this file.

## 3. User settings

Per-user preferences (theme, language, font size) are stored through `/api/v1/settings` and applied in the browser; theme and locale are also cached in `localStorage` so they apply before first paint.

## 4. Secrets

Git credentials and AI provider API keys are encrypted at rest using `MASTER_ENCRYPTION_KEY`. Changing that key without re-encrypting stored secrets makes them unreadable.

## Current library

The library you are working on is a UI selection persisted as `currentLibraryId` in `localStorage`; editor URLs carry the library id, and the selection follows the route.
