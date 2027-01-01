import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { MailClient } from "./imap/types.js";
import { registerTools } from "./tools/index.js";

export function createStratoMailServer(mailClient: MailClient): McpServer {
  const server = new McpServer(
    {
      name: "strato-mail-mcp",
      version: "0.1.0",
    },
    {
      maxToolInputElements: 100,
    },
  );

  registerTools(server, mailClient);

  return server;
}
