import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  FolderSummary,
  GetMessageInput,
  ListMessagesInput,
  MailClient,
  MessageDetail,
  MessageSummary,
} from "../src/imap/types.js";
import { createStratoMailServer } from "../src/server.js";

function createFakeMailClient(): {
  client: MailClient;
  listFolders: ReturnType<typeof vi.fn<() => Promise<FolderSummary[]>>>;
  listMessages: ReturnType<typeof vi.fn<(input: ListMessagesInput) => Promise<MessageSummary[]>>>;
  getMessage: ReturnType<typeof vi.fn<(input: GetMessageInput) => Promise<MessageDetail | null>>>;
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

  return {
    client: { listFolders, listMessages, getMessage },
    listFolders,
    listMessages,
    getMessage,
  };
}

function getTextContent(result: Record<string, unknown>): string {
  const content = result["content"] as Array<{ type: string; text?: string }> | undefined;
  const first = content?.[0];
  if (!first || first.type !== "text" || typeof first.text !== "string") {
    throw new Error("Expected text content");
  }
  return first.text;
}

describe("strato-mail-mcp server", () => {
  let cleanup: (() => Promise<void>) | null = null;

  afterEach(async () => {
    if (cleanup) {
      await cleanup();
      cleanup = null;
    }
  });

  async function setup(mailClient: MailClient): Promise<Client> {
    const server = createStratoMailServer(mailClient);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const mcpClient = new Client({ name: "test-client", version: "0.0.1" });

    await Promise.all([server.connect(serverTransport), mcpClient.connect(clientTransport)]);

    cleanup = async () => {
      await mcpClient.close();
      await server.close();
    };

    return mcpClient;
  }

  it("registers the three read-only v0.1 tools", async () => {
    const fake = createFakeMailClient();
    const mcpClient = await setup(fake.client);

    const { tools } = await mcpClient.listTools();
    const names = tools.map((tool) => tool.name).toSorted();

    expect(names).toEqual(["get_message", "list_folders", "list_messages"]);
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      expect(tool.annotations?.destructiveHint).toBe(false);
    }
  });

  it("executes list_folders", async () => {
    const fake = createFakeMailClient();
    const mcpClient = await setup(fake.client);

    const result = await mcpClient.callTool({ name: "list_folders", arguments: {} });
    expect(result.isError).toBeFalsy();

    const payload = JSON.parse(getTextContent(result)) as { folders: FolderSummary[] };
    expect(payload.folders).toHaveLength(1);
    expect(payload.folders[0]?.path).toBe("INBOX");
  });

  it("executes list_messages with defaults and explicit arguments", async () => {
    const fake = createFakeMailClient();
    const mcpClient = await setup(fake.client);

    const result = await mcpClient.callTool({
      name: "list_messages",
      arguments: { folder: "Sent", limit: 5, unseenOnly: true },
    });

    expect(result.isError).toBeFalsy();
    expect(fake.listMessages).toHaveBeenCalledWith({
      folder: "Sent",
      limit: 5,
      unseenOnly: true,
    });

    const payload = JSON.parse(getTextContent(result)) as {
      folder: string;
      count: number;
      messages: MessageSummary[];
    };
    expect(payload.folder).toBe("Sent");
    expect(payload.count).toBe(1);
  });

  it("executes get_message and handles missing messages cleanly", async () => {
    const fake = createFakeMailClient();
    const mcpClient = await setup(fake.client);

    const found = await mcpClient.callTool({
      name: "get_message",
      arguments: { uid: 101 },
    });
    expect(found.isError).toBeFalsy();
    const detail = JSON.parse(getTextContent(found)) as MessageDetail;
    expect(detail.subject).toBe("Welcome to Strato");

    fake.getMessage.mockResolvedValueOnce(null);
    const missing = await mcpClient.callTool({
      name: "get_message",
      arguments: { uid: 999 },
    });
    expect(missing.isError).toBe(true);
    expect(getTextContent(missing)).toContain("999");
  });

  it("rejects folder names containing control characters", async () => {
    const fake = createFakeMailClient();
    const mcpClient = await setup(fake.client);

    const result = await mcpClient.callTool({
      name: "list_messages",
      arguments: { folder: "INBOX\r\nLOGOUT" },
    });

    expect(result.isError).toBe(true);
    expect(fake.listMessages).not.toHaveBeenCalled();
  });
});
