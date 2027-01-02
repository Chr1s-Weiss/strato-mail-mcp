import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { DEFAULT_MAX_ATTACHMENT_BYTES, MAX_ALLOWED_ATTACHMENT_BYTES } from "../imap/attachment.js";
import type { MailClient } from "../imap/types.js";
import {
  errorResult,
  folderSchema,
  hasControlCharacters,
  jsonResult,
  READ_ONLY_ANNOTATIONS,
  uidSchema,
} from "./common.js";

export function registerGetAttachmentTool(server: McpServer, mailClient: MailClient): void {
  server.registerTool(
    "get_attachment",
    {
      title: "Get Attachment",
      description:
        "Read a single email attachment in memory from a Strato IMAP message without marking it as read or writing to disk. Enforces a strict size limit and returns UTF-8 for text types or base64 for binary types.",
      inputSchema: {
        folder: folderSchema.describe("IMAP folder path (default: INBOX)"),
        uid: uidSchema,
        index: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("0-based attachment index from get_message metadata"),
        filename: z
          .string()
          .trim()
          .min(1, "Filename cannot be empty")
          .max(256, "Filename is too long")
          .refine((value) => !hasControlCharacters(value), "Filename contains invalid characters")
          .optional()
          .describe("Exact attachment filename (case-insensitive) from get_message metadata"),
        maxBytes: z
          .number()
          .int()
          .min(1_024)
          .max(MAX_ALLOWED_ATTACHMENT_BYTES)
          .default(DEFAULT_MAX_ATTACHMENT_BYTES)
          .describe(
            `Maximum attachment size in bytes to return in memory (default: ${DEFAULT_MAX_ATTACHMENT_BYTES}, max: ${MAX_ALLOWED_ATTACHMENT_BYTES})`,
          ),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ folder, uid, index, filename, maxBytes }) => {
      if (index === undefined && filename === undefined) {
        return errorResult(
          new Error("Provide either 'index' or 'filename' to select an attachment."),
        );
      }

      try {
        const attachment = await mailClient.getAttachment({
          folder,
          uid,
          index,
          filename,
          maxBytes,
        });
        if (!attachment) {
          const selector = index !== undefined ? `index ${index}` : `filename "${filename}"`;
          return errorResult(
            new Error(
              `Attachment (${selector}) was not found on message UID ${uid} in folder "${folder}".`,
            ),
          );
        }
        return jsonResult(attachment);
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
