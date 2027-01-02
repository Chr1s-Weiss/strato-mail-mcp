import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { MailClient } from "../imap/types.js";
import type { ToolRegistrar } from "./common.js";
import { registerGetAttachmentTool } from "./get-attachment.js";
import { registerGetMessageTool } from "./get-message.js";
import { registerGetMessagesTool } from "./get-messages.js";
import { registerGetThreadTool } from "./get-thread.js";
import { registerListFoldersTool } from "./list-folders.js";
import { registerListMessagesTool } from "./list-messages.js";
import { registerSearchMessagesTool } from "./search-messages.js";

const READ_ONLY_TOOLS: readonly ToolRegistrar[] = [
  registerListFoldersTool,
  registerListMessagesTool,
  registerGetMessageTool,
  registerSearchMessagesTool,
  registerGetMessagesTool,
  registerGetThreadTool,
  registerGetAttachmentTool,
];

export function registerTools(server: McpServer, mailClient: MailClient): void {
  for (const register of READ_ONLY_TOOLS) {
    register(server, mailClient);
  }
}
