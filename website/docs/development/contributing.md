# Contributing

## Workflow

1. Fork the repository and create a branch from `main`.
2. Make a focused change; avoid unrelated refactors.
3. Add or update tests for behavior changes.
4. Run the full gate locally: `bun run typecheck && bun run lint && bun run test && bun run build`.
5. Open a pull request describing the problem, the approach and the verification you ran.

## Style

- TypeScript, formatted and linted by Biome (`bun run lint:fix`).
- **Conventional Commits** for messages: `fix(editor): ...`, `feat(files): ...`, `docs(adr): ...`, `ci(openapi): ...`.
- Keep the shared contract in `src/shared` as the single source for request/response shapes; regenerate `openapi.json` (`bun run openapi:generate`) when it changes.

## Architecture decisions

Non-trivial decisions are recorded as ADRs in `docs/adr/`. Read the existing ones before changing contract, state management or OpenAPI generation.

## Security

Do not include real credentials, tokens or personal data in issues, PRs or tests. Report vulnerabilities privately.
