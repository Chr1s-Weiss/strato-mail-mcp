import { afterEach, describe, expect, it } from "vitest";
import { registerSearchMessagesTool } from "../../src/tools/search-messages.js";
import {
  createFakeMailClient,
  createTestMcpClient,
  getTextContent,
} from "../helpers/mcp-test-harness.js";

describe("search_messages tool", () => {
  let close: (() => Promise<void>) | null = null;

  afterEach(async () => {
    if (close) {
      await close();
      close = null;
    }
  });

  it("registers search_messages with read-only annotations and forwards arguments", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client, registerSearchMessagesTool);
    close = harness.close;

    const { tools } = await harness.mcpClient.listTools();
    expect(tools).toHaveLength(1);
    expect(tools[0]?.name).toBe("search_messages");
    expect(tools[0]?.annotations?.readOnlyHint).toBe(true);
    expect(tools[0]?.annotations?.destructiveHint).toBe(false);

    const result = await harness.mcpClient.callTool({
      name: "search_messages",
      arguments: {
        folder: "Archive",
        startDate: "2026-12-20",
        endDate: "2026-12-27",
        from: "billing@example.de",
        to: "me@example.de",
        subject: "Invoice",
        query: "December",
        unseenOnly: true,
        flaggedOnly: true,
        limit: 10,
        offset: 5,
      },
    });

    expect(fake.searchMessages).toHaveBeenCalledWith({
      folder: "Archive",
      startDate: "2026-12-20",
      endDate: "2026-12-27",
      from: "billing@example.de",
      to: "me@example.de",
      subject: "Invoice",
      query: "December",
      unseenOnly: true,
      flaggedOnly: true,
      limit: 10,
      offset: 5,
    });

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(getTextContent(result)) as { totalMatched: number };
    expect(parsed.totalMatched).toBe(1);
  });

  it("rejects startDate after endDate without calling mailClient", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client, registerSearchMessagesTool);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "search_messages",
      arguments: {
        startDate: "2026-12-28",
        endDate: "2026-12-27",
      },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toContain("startDate must be on or before endDate");
    expect(fake.searchMessages).not.toHaveBeenCalled();
  });

  it("rejects invalid calendar dates and control characters", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client, registerSearchMessagesTool);
    close = harness.close;

    const badDate = await harness.mcpClient.callTool({
      name: "search_messages",
      arguments: { startDate: "2026-02-30" },
    });
    expect(badDate.isError).toBe(true);

    const badControl = await harness.mcpClient.callTool({
      name: "search_messages",
      arguments: { subject: "hello\nworld" },
    });
    expect(badControl.isError).toBe(true);

    expect(fake.searchMessages).not.toHaveBeenCalled();
  });

  it("returns an error result when mailClient.searchMessages throws", async () => {
    const fake = createFakeMailClient();
    fake.searchMessages.mockRejectedValueOnce(new Error("IMAP search failed"));
    const harness = await createTestMcpClient(fake.client, registerSearchMessagesTool);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "search_messages",
      arguments: { from: "alice@example.de" },
    });

    expect(result.isError).toBe(true);
    expect(getTextContent(result)).toBe("IMAP search failed");
  });
});
