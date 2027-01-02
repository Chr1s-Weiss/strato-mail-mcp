import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { vi } from "vitest";
import type {
  AttachmentContent,
  FolderSummary,
  GetAttachmentInput,
  GetMessageInput,
  GetMessagesInput,
  GetMessagesResult,
  GetThreadInput,
  GetThreadResult,
  ListMessagesInput,
  MailClient,
  MessageDetail,
  MessageSummary,
  SearchMessagesInput,
  SearchMessagesResult,
} from "../../src/imap/types.js";
import { createStratoMailServer } from "../../src/server.js";
import type { ToolRegistrar } from "../../src/tools/common.js";

export function createFakeMailClient(): {
  client: MailClient;
  listFolders: ReturnType<typeof vi.fn<() => Promise<FolderSummary[]>>>;
  listMessages: ReturnType<typeof vi.fn<(input: ListMessagesInput) => Promise<MessageSummary[]>>>;
  getMessage: ReturnType<typeof vi.fn<(input: GetMessageInput) => Promise<MessageDetail | null>>>;
  searchMessages: ReturnType<
    typeof vi.fn<(input: SearchMessagesInput) => Promise<SearchMessagesResult>>
  >;
  getMessages: ReturnType<typeof vi.fn<(input: GetMessagesInput) => Promise<GetMessagesResult>>>;
  getThread: ReturnType<typeof vi.fn<(input: GetThreadInput) => Promise<GetThreadResult | null>>>;
  getAttachment: ReturnType<
    typeof vi.fn<(input: GetAttachmentInput) => Promise<AttachmentContent | null>>
  >;
} {
  const listFolders = vi.fn<() => Promise<FolderSummary[]>>().mockResolvedValue([
    {
      path: "INBOX",
      name: "INBOX",
      specialUse: "\\Inbox",
      messages: 42,
      unseen: 3,
    },
  ]);

  const listMessages = vi
    .fn<(input: ListMessagesInput) => Promise<MessageSummary[]>>()
    .mockResolvedValue([
      {
        uid: 101,
        subject: "Welcome to Strato",
        from: [{ name: "Strato", address: "info@strato.de" }],
        to: [{ name: null, address: "user@example.de" }],
        date: "2027-01-01T10:00:00.000Z",
        flags: ["\\Seen"],
        size: 1024,
      },
    ]);

  const getMessage = vi
    .fn<(input: GetMessageInput) => Promise<MessageDetail | null>>()
    .mockResolvedValue({
      uid: 101,
      folder: "INBOX",
      messageId: "<msg-101@strato.de>",
      subject: "Welcome to Strato",
      from: [{ name: "Strato", address: "info@strato.de" }],
      to: [{ name: null, address: "user@example.de" }],
      cc: [],
      date: "2027-01-01T10:00:00.000Z",
      flags: ["\\Seen"],
      text: "Hello from Strato.",
      textTruncated: false,
      html: null,
      htmlTruncated: false,
      attachments: [],
    });

  const searchMessages = vi
    .fn<(input: SearchMessagesInput) => Promise<SearchMessagesResult>>()
    .mockResolvedValue({
      folder: "INBOX",
      startDate: null,
      endDate: null,
      totalMatched: 1,
      returnedCount: 1,
      hasMore: false,
      messages: [
        {
          uid: 101,
          subject: "Welcome to Strato",
          from: [{ name: "Strato", address: "info@strato.de" }],
          to: [{ name: null, address: "user@example.de" }],
          date: "2027-01-01T10:00:00.000Z",
          flags: ["\\Seen"],
          size: 1024,
        },
      ],
    });

  const getMessages = vi
    .fn<(input: GetMessagesInput) => Promise<GetMessagesResult>>()
    .mockResolvedValue({
      folder: "INBOX",
      requestedCount: 1,
      returnedCount: 1,
      missingUids: [],
      messages: [
        {
          uid: 101,
          folder: "INBOX",
          messageId: "<msg-101@strato.de>",
          subject: "Welcome to Strato",
          from: [{ name: "Strato", address: "info@strato.de" }],
          to: [{ name: null, address: "user@example.de" }],
          cc: [],
          date: "2027-01-01T10:00:00.000Z",
          flags: ["\\Seen"],
          text: "Hello from Strato.",
          textTruncated: false,
          html: null,
          htmlTruncated: false,
          attachments: [],
        },
      ],
    });

  const getThread = vi
    .fn<(input: GetThreadInput) => Promise<GetThreadResult | null>>()
    .mockResolvedValue({
      folder: "INBOX",
      anchorUid: 101,
      subject: "Welcome to Strato",
      totalFound: 1,
      returnedCount: 1,
      truncated: false,
      messages: [
        {
          uid: 101,
          folder: "INBOX",
          messageId: "<msg-101@strato.de>",
          subject: "Welcome to Strato",
          from: [{ name: "Strato", address: "info@strato.de" }],
          to: [{ name: null, address: "user@example.de" }],
          cc: [],
          date: "2027-01-01T10:00:00.000Z",
          flags: ["\\Seen"],
          text: "Hello from Strato.",
          textTruncated: false,
          html: null,
          htmlTruncated: false,
          attachments: [],
        },
      ],
    });

  const getAttachment = vi
    .fn<(input: GetAttachmentInput) => Promise<AttachmentContent | null>>()
    .mockResolvedValue({
      uid: 101,
      folder: "INBOX",
      index: 0,
      filename: "notes.txt",
      contentType: "text/plain",
      size: 11,
      contentDisposition: "attachment",
      encoding: "utf-8",
      content: "hello world",
    });

  return {
    client: {
      listFolders,
      listMessages,
      getMessage,
      searchMessages,
      getMessages,
      getThread,
      getAttachment,
    },
    listFolders,
    listMessages,
    getMessage,
    searchMessages,
    getMessages,
    getThread,
    getAttachment,
  };
}

export async function createTestMcpClient(
  mailClient: MailClient,
  registerSingleTool?: ToolRegistrar,
): Promise<{
  mcpClient: Client;
  close: () => Promise<void>;
}> {
  let server: McpServer;
  if (registerSingleTool) {
    server = new McpServer(
      { name: "strato-mail-mcp-test", version: "0.1.0" },
      { maxToolInputElements: 100 },
    );
    registerSingleTool(server, mailClient);
  } else {
    server = createStratoMailServer(mailClient);
  }

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const mcpClient = new Client({ name: "test-client", version: "0.0.1" });

  await Promise.all([server.connect(serverTransport), mcpClient.connect(clientTransport)]);

  return {
    mcpClient,
    close: async () => {
      await mcpClient.close();
      await server.close();
    },
  };
}

export function getTextContent(result: Record<string, unknown>): string {
  const content = result["content"] as Array<{ type: string; text?: string }> | undefined;
  const first = content?.[0];
  if (!first || first.type !== "text" || typeof first.text !== "string") {
    throw new Error("Expected text content");
  }
  return first.text;
}
