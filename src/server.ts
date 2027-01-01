import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { MailClient } from "./imap/types.js";

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

const folderSchema = z
  .string()
  .trim()
  .min(1, "Folder name cannot be empty")
  .max(256, "Folder name is too long")
  .refine((value) => !hasControlCharacters(value), "Folder name contains invalid characters")
  .default("INBOX");

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

function jsonResult(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorResult(error: unknown) {
  const message = error instanceof Error ? error.message : "Unexpected error";
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: message,
      },
    ],
  };
}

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

  server.registerTool(
    "list_folders",
    {
      title: "List Mail Folders",
      description: "List available Strato IMAP folders along with total and unread message counts.",
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () => {
      try {
        const folders = await mailClient.listFolders();
        return jsonResult({ folders });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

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

  server.registerTool(
    "get_message",
    {
      title: "Get Message Details",
      description:
        "Fetch a single email by UID from a Strato IMAP folder without marking it as read.",
      inputSchema: {
        folder: folderSchema.describe("IMAP folder path (default: INBOX)"),
        uid: z.number().int().positive().describe("IMAP message UID"),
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

  return server;
}
