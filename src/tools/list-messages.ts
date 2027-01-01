import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { MailClient } from "../imap/types.js";
import { errorResult, folderSchema, jsonResult, READ_ONLY_ANNOTATIONS } from "./common.js";

export function registerListMessagesTool(server: McpServer, mailClient: MailClient): void {
  server.registerTool(
    "list_messages",
    {
      title: "List Recent Messages",
      description:
        "List recent email summaries from a Strato IMAP folder (newest first, read-only).",
      inputSchema: {
        folder: folderSchema.describe("IMAP folder path (default: INBOX)"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(20)
          .describe("Maximum number of messages to return (1-100, default: 20)"),
        unseenOnly: z
          .boolean()
          .default(false)
          .describe("If true, only return unread messages (default: false)"),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ folder, limit, unseenOnly }) => {
      try {
        const messages = await mailClient.listMessages({ folder, limit, unseenOnly });
        return jsonResult({ folder, count: messages.length, messages });
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
