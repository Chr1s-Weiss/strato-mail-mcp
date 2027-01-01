# Agent Guidelines

## Git & Commit Conventions

- **PR titles:**
  - For a **single-commit PR**, use the exact first line of the commit message as the PR title.
  - For a **multi-commit PR**, write a PR title that summarizes all commits in the PR while still following the scoped Conventional Commits format (`<type>(<context>): <message>`).
- **No verification sections:** Never include `## Verification`, test results, or check summaries in commit messages or PR descriptions; keep bodies concise and focused on what changed.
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

- **No secrets in repo:** Never store or commit real `.env` files or secrets inside this repository. Keep `.env` and secrets outside the workspace (e.g. `~/.config/strato-mail-mcp/.env`) and read configuration from process environment variables.
- **Redact secrets:** Always redact secrets, tokens, and credentials from logs and error messages.
- **Dependency security (`pnpm-workspace.yaml`):** Keep `minimumReleaseAge: 10080` (7-day strict cooldown), `trustPolicy: no-downgrade`, `blockExoticSubdeps: true`, and `strictDepBuilds: true`. Do not weaken or bypass these without explicit user approval.
- **Transport & TLS:** Always enforce `TLSv1.2+` with certificate verification enabled.

## Development & Verification

- Stack: TypeScript (ESM), Node.js >= 22, `pnpm`, `oxlint`, `oxfmt`, `tsdown`, `vitest`.
- Before finishing code changes, ensure linting, formatting, typechecking, unit tests, and build all pass (`pnpm run check`).
