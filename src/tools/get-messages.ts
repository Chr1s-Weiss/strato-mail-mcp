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

export function registerGetMessagesTool(server: McpServer, mailClient: MailClient): void {
  server.registerTool(
    "get_messages",
    {
      title: "Get Multiple Messages",
      description:
        "Fetch multiple emails by UID in a single read-only IMAP connection without marking them as read.",
      inputSchema: {
        folder: folderSchema.describe("IMAP folder path (default: INBOX)"),
        uids: z
          .array(uidSchema)
          .min(1)
          .max(20)
          .describe("Array of IMAP message UIDs to fetch (1-20)"),
        maxBodyChars: z
          .number()
          .int()
          .min(200)
          .max(50_000)
          .default(4_000)
          .describe("Maximum characters to return per message for text/HTML body (default: 4000)"),
        includeHtml: z
          .boolean()
          .default(false)
          .describe("Include raw HTML body if available (default: false)"),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ folder, uids, maxBodyChars, includeHtml }) => {
      try {
        const result = await mailClient.getMessages({
          folder,
          uids,
          maxBodyChars,
          includeHtml,
        });
        return jsonResult(result);
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
