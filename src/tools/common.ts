import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { MailClient } from "../imap/types.js";

export type ToolRegistrar = (server: McpServer, mailClient: MailClient) => void;

export function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export const folderSchema = z
  .string()
  .trim()
  .min(1, "Folder name cannot be empty")
  .max(256, "Folder name is too long")
  .refine((value) => !hasControlCharacters(value), "Folder name contains invalid characters")
  .default("INBOX");

export const uidSchema = z.number().int().positive().describe("IMAP message UID");

export const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

export function jsonResult(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

export function errorResult(error: unknown) {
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
