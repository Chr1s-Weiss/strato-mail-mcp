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

export function registerGetMessageTool(server: McpServer, mailClient: MailClient): void {
  server.registerTool(
    "get_message",
    {
      title: "Get Message Details",
      description:
        "Fetch a single email by UID from a Strato IMAP folder without marking it as read.",
      inputSchema: {
        folder: folderSchema.describe("IMAP folder path (default: INBOX)"),
        uid: uidSchema,
        maxBodyChars: z
          .number()
          .int()
          .min(200)
          .max(100_000)
          .default(20_000)
          .describe("Maximum characters to return for text/HTML body (default: 20000)"),
        includeHtml: z
          .boolean()
          .default(false)
          .describe("Include raw HTML body if available (default: false)"),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ folder, uid, maxBodyChars, includeHtml }) => {
      try {
        const message = await mailClient.getMessage({
          folder,
          uid,
          maxBodyChars,
          includeHtml,
        });
        if (!message) {
          return errorResult(new Error(`Message UID ${uid} was not found in folder "${folder}".`));
        }
        return jsonResult(message);
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
