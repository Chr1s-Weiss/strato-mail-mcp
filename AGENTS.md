# Agent Guidelines

## Git & Commit Conventions

- **User-owned commits:** Leave `git commit` and `git push` to the user unless explicitly asked.
- **Conventional Commits format:** Whenever drafting or writing commit messages, always follow this exact format:

```text
<type>(<context>): <message>

<optional concise body / bullet list — only add if really needed>

refs: <#issue-number | None>
```

Example:

```text
feat(server): initial read-only Strato Mail MCP server

- pnpm config setup
- add dependencies
- add file structure and server
- add test setup
- add README

refs: None
```

Rules:

- Always include a scope/context: `feat(<context>): ...`, `fix(<context>): ...`, `chore(<context>): ...`, `docs(<context>): ...`, `refactor(<context>): ...`, `test(<context>): ...`.
- Only add a body/bullet list when genuinely needed to summarize important changes.
- Always end with `refs: #<issue-number>` (e.g. `refs: #12`) or `refs: None`.

## Security & Supply-Chain Rules

- **No secrets in repo:** Never store or commit real `.env` files inside this repository. Keep `.env` outside the workspace (e.g. `~/.config/strato-mail-mcp/.env`) and read configuration from process environment variables.
- **Dependency security (`pnpm-workspace.yaml`):** Keep `minimumReleaseAge: 10080` (7-day strict cooldown), `trustPolicy: no-downgrade`, `blockExoticSubdeps: true`, and `strictDepBuilds: true`. Do not weaken or bypass these without explicit user approval.
- **Transport & TLS:** Always enforce `TLSv1.2+` with certificate verification enabled and redact secrets from logs and error messages.

## Development & Verification

- Stack: TypeScript (ESM), Node.js >= 22, `pnpm`, `oxlint`, `oxfmt`, `tsdown`, `vitest`.
- Before finishing code changes, ensure linting, formatting, typechecking, unit tests, and build all pass (`pnpm run check`).
