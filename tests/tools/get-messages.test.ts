import { describe, expect, it } from "vitest";
import { registerGetMessagesTool } from "../../src/tools/get-messages.js";
import {
  createFakeMailClient,
  createTestMcpClient,
  getTextContent,
} from "../helpers/mcp-test-harness.js";

describe("get_messages tool", () => {
  it("registers with read-only annotations and applies defaults", async () => {
    const fake = createFakeMailClient();
    const { mcpClient, close } = await createTestMcpClient(fake.client, registerGetMessagesTool);
    try {
      const { tools } = await mcpClient.listTools();
      const tool = tools.find((entry) => entry.name === "get_messages");
      expect(tool).toBeDefined();
      expect(tool?.annotations?.readOnlyHint).toBe(true);
      expect(tool?.annotations?.destructiveHint).toBe(false);
      expect(tool?.annotations?.idempotentHint).toBe(true);
      expect(tool?.annotations?.openWorldHint).toBe(false);

      const response = await mcpClient.callTool({
        name: "get_messages",
        arguments: { uids: [101, 102] },
      });

      expect(response.isError).toBeUndefined();
      expect(fake.getMessages).toHaveBeenCalledWith({
        folder: "INBOX",
        uids: [101, 102],
        maxBodyChars: 4_000,
        includeHtml: false,
      });

      const parsed = JSON.parse(getTextContent(response as Record<string, unknown>));
      expect(parsed.folder).toBe("INBOX");
      expect(parsed.returnedCount).toBe(1);
    } finally {
      await close();
    }
  });

  it("forwards explicit folder, maxBodyChars, and includeHtml options", async () => {
    const fake = createFakeMailClient();
    const { mcpClient, close } = await createTestMcpClient(fake.client, registerGetMessagesTool);
    try {
      const response = await mcpClient.callTool({
        name: "get_messages",
        arguments: {
          folder: "Sent",
          uids: [7, 8],
          maxBodyChars: 12_000,
          includeHtml: true,
        },
      });

      expect(response.isError).toBeUndefined();
      expect(fake.getMessages).toHaveBeenCalledWith({
        folder: "Sent",
        uids: [7, 8],
        maxBodyChars: 12_000,
        includeHtml: true,
      });
    } finally {
      await close();
    }
  });

  it("rejects empty uids array", async () => {
    const fake = createFakeMailClient();
    const { mcpClient, close } = await createTestMcpClient(fake.client, registerGetMessagesTool);
    try {
      const response = await mcpClient.callTool({
        name: "get_messages",
        arguments: { uids: [] },
      });
      expect(response.isError).toBe(true);
      expect(fake.getMessages).not.toHaveBeenCalled();
    } finally {
      await close();
    }
  });

  it("rejects more than 20 uids", async () => {
    const fake = createFakeMailClient();
    const { mcpClient, close } = await createTestMcpClient(fake.client, registerGetMessagesTool);
    try {
      const uids = Array.from({ length: 21 }, (_, index) => index + 1);
      const response = await mcpClient.callTool({
        name: "get_messages",
        arguments: { uids },
      });
      expect(response.isError).toBe(true);
      expect(fake.getMessages).not.toHaveBeenCalled();
    } finally {
      await close();
    }
  });

  it("rejects invalid UID values", async () => {
    const fake = createFakeMailClient();
    const { mcpClient, close } = await createTestMcpClient(fake.client, registerGetMessagesTool);
    try {
      const responses = await Promise.all(
        [[0], [-1], [1.5]].map((uids) =>
          mcpClient.callTool({
            name: "get_messages",
            arguments: { uids },
          }),
        ),
      );
      for (const response of responses) {
        expect(response.isError).toBe(true);
      }
      expect(fake.getMessages).not.toHaveBeenCalled();
    } finally {
      await close();
    }
  });

  it("returns error result when mailClient.getMessages throws", async () => {
    const fake = createFakeMailClient();
    fake.getMessages.mockRejectedValueOnce(new Error("IMAP connection failed"));
    const { mcpClient, close } = await createTestMcpClient(fake.client, registerGetMessagesTool);
    try {
      const response = await mcpClient.callTool({
        name: "get_messages",
        arguments: { uids: [101] },
      });
      expect(response.isError).toBe(true);
      expect(getTextContent(response as Record<string, unknown>)).toContain(
        "IMAP connection failed",
      );
    } finally {
      await close();
    }
  });
});
