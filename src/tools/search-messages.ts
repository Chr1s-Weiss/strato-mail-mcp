import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { parseDateBound } from "../imap/search.js";
import type { MailClient } from "../imap/types.js";
import {
  errorResult,
  folderSchema,
  hasControlCharacters,
  jsonResult,
  READ_ONLY_ANNOTATIONS,
} from "./common.js";

function createFilterStringSchema(label: string) {
  return z
    .string()
    .trim()
    .min(1, `${label} cannot be empty`)
    .max(256, `${label} is too long`)
    .refine((value) => !hasControlCharacters(value), `${label} contains invalid characters`)
    .optional();
}

function createDateBoundSchema(bound: "start" | "end") {
  const label = bound === "start" ? "startDate" : "endDate";
  return z
    .string()
    .trim()
    .min(1, `${label} cannot be empty`)
    .refine((value) => {
      try {
        parseDateBound(value, bound);
        return true;
      } catch {
        return false;
      }
    }, `${label} must be a valid YYYY-MM-DD date or ISO-8601 timestamp with timezone`)
    .optional();
}

export function registerSearchMessagesTool(server: McpServer, mailClient: MailClient): void {
  server.registerTool(
    "search_messages",
    {
      title: "Search Messages",
      description:
        'Search emails in a Strato IMAP folder using date-range queries (for example "last week" with inclusive startDate and endDate in YYYY-MM-DD or ISO-8601 format) as well as sender, recipient, subject, body text, and flag filters (read-only).',
      inputSchema: {
        folder: folderSchema.describe("IMAP folder path (default: INBOX)"),
        startDate: createDateBoundSchema("start").describe(
          "Inclusive start date (YYYY-MM-DD as UTC start-of-day, or ISO-8601 timestamp with timezone)",
        ),
        endDate: createDateBoundSchema("end").describe(
          "Inclusive end date (YYYY-MM-DD as UTC end-of-day, or ISO-8601 timestamp with timezone)",
        ),
        from: createFilterStringSchema("from").describe("Filter by sender address or name"),
        to: createFilterStringSchema("to").describe("Filter by recipient address or name"),
        subject: createFilterStringSchema("subject").describe("Filter by subject substring"),
        query: createFilterStringSchema("query").describe("Filter by message body text"),
        unseenOnly: z
          .boolean()
          .default(false)
          .describe("If true, only match unread messages (default: false)"),
        flaggedOnly: z
          .boolean()
          .default(false)
          .describe("If true, only match flagged/starred messages (default: false)"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(20)
          .describe("Maximum number of messages to return (1-100, default: 20)"),
        offset: z
          .number()
          .int()
          .min(0)
          .max(10_000)
          .default(0)
          .describe("Number of matched messages to skip for pagination (0-10000, default: 0)"),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({
      folder,
      startDate,
      endDate,
      from,
      to,
      subject,
      query,
      unseenOnly,
      flaggedOnly,
      limit,
      offset,
    }) => {
      try {
        if (
          startDate !== undefined &&
          endDate !== undefined &&
          parseDateBound(startDate, "start") > parseDateBound(endDate, "end")
        ) {
          return errorResult(new Error("startDate must be on or before endDate."));
        }

        const result = await mailClient.searchMessages({
          folder,
          startDate,
          endDate,
          from,
          to,
          subject,
          query,
          unseenOnly,
          flaggedOnly,
          limit,
          offset,
        });
        return jsonResult(result);
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
