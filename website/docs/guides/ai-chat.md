# AI Chat

Connect an AI model to converse about your notes.

## Configure a provider

Open **Settings → AI** and add a provider:

- `openai`-compatible, `ollama`, `lm-studio` or a custom endpoint
- base URL, chat model, optional embedding / rerank models
- API key (stored encrypted)

Set one provider as default.

## Chat

Open the AI page or the editor's AI rail:

- conversations are listed per library
- messages stream from the provider
- the open note can be attached as context, so questions can reference what you are reading

## Indexing (optional)

If a provider offers embeddings, you can build a vector index for a library (Settings → AI / diagnostics). Indexing status and progress are visible there; it powers semantic search and better retrieval.

## Practical notes

- Chat history is stored in the database per user and library.
- Without a configured provider, the chat UI shows an empty state.
- Provider keys never leave the server unencrypted; the browser never sees them.
