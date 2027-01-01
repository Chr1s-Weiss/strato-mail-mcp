# strato-mail-mcp

A security-focused Model Context Protocol (MCP) server for **Strato Mail**, built with TypeScript, `imapflow`, `oxlint`, `oxfmt`, and `tsdown`.

## v0.1 Capabilities (Read-Only, `stdio`)

- `list_folders` — List IMAP folders with total and unread message counts.
- `list_messages` — List recent email summaries in a folder (newest first, optional `unseenOnly` filter).
- `search_messages` — Search emails by inclusive date range (`startDate`/`endDate`), sender, recipient, subject, body text, or read/flagged status with pagination.
- `get_message` — Fetch email headers, text (and optional HTML) body, and attachment metadata by UID using a read-only mailbox lock (does not mark emails as read or write attachments to disk).
- `get_messages` — Batch-fetch up to 20 messages by UID over a single read-only IMAP connection.
- `get_thread` — Retrieve an email conversation thread chronologically by `References`/`In-Reply-To` headers (with subject fallback).
- `get_attachment` — Read a single attachment in memory with a strict size limit (UTF-8 for text types, base64 for binary; never writes to disk).

## Security Defaults

- **No open network port:** Uses the MCP `stdio` transport.
- **Strict TLS:** Enforces `TLSv1.2+` with certificate verification (`rejectUnauthorized: true`) on IMAP port `993`.
- **No secrets in repo:** Reads credentials strictly from process environment variables. Keep your `.env` file outside the repository (e.g., `~/.config/strato-mail-mcp/.env` with `chmod 600`).
- **Supply-chain hardening (`pnpm-workspace.yaml`):**
  - `minimumReleaseAge: 10080` (7-day release age cooldown, strict mode)
  - `trustPolicy: no-downgrade`
  - `blockExoticSubdeps: true`
  - `strictDepBuilds: true`

## Setup

Requires **Node.js >= 22** and **pnpm**.

```bash
pnpm install
pnpm run build
```

Create a credentials file **outside** the repository (see `.env.example`):

```bash
mkdir -p ~/.config/strato-mail-mcp
cp .env.example ~/.config/strato-mail-mcp/.env
chmod 600 ~/.config/strato-mail-mcp/.env
# Edit ~/.config/strato-mail-mcp/.env with your Strato credentials
```

## Running Locally

### Direct (`stdio`)

```bash
node --env-file="$HOME/.config/strato-mail-mcp/.env" dist/index.mjs
```

### With MCP Inspector

```bash
npx -y @modelcontextprotocol/inspector node --env-file="$HOME/.config/strato-mail-mcp/.env" dist/index.mjs
```

## Development Scripts

```bash
pnpm run lint       # oxlint
pnpm run fmt        # oxfmt (format)
pnpm run fmt:check  # oxfmt --check
pnpm run typecheck  # tsc --noEmit
pnpm run test       # vitest run
pnpm run build      # tsdown bundle -> dist/index.mjs
pnpm run check      # run all checks + build
```
