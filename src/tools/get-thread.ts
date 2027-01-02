import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { MailClient } from "../imap/types.js";
import {
  errorResult,
  folderSchema,
  jsonResult,
  READ_ONLY_ANNOTATIONS,
  uidSchema,
} from "./common.js";

export function registerGetThreadTool(server: McpServer, mailClient: MailClient): void {
  server.registerTool(
    "get_thread",
    {
      title: "Get Conversation Thread",
      description:
        "Fetch an email conversation thread chronologically by anchor message UID without marking messages as read.",
      inputSchema: {
        folder: folderSchema.describe("IMAP folder path (default: INBOX)"),
        uid: uidSchema,
        maxMessages: z
          .number()
          .int()
          .min(1)
          .max(30)
          .default(15)
          .describe("Maximum number of messages to return in the thread (default: 15)"),
        maxBodyChars: z
          .number()
          .int()
          .min(200)
          .max(50_000)
          .default(4_000)
          .describe("Maximum characters to return for text/HTML body per message (default: 4000)"),
        includeHtml: z
          .boolean()
          .default(false)
          .describe("Include raw HTML body if available (default: false)"),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ folder, uid, maxMessages, maxBodyChars, includeHtml }) => {
      try {
        const thread = await mailClient.getThread({
          folder,
          uid,
          maxMessages,
          maxBodyChars,
          includeHtml,
        });
        if (!thread) {
          return errorResult(new Error(`Message UID ${uid} was not found in folder "${folder}".`));
        }
        return jsonResult(thread);
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
