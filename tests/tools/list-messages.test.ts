import { afterEach, describe, expect, it } from "vitest";
import type { MessageSummary } from "../../src/imap/types.js";
import {
  createFakeMailClient,
  createTestMcpClient,
  getTextContent,
} from "../helpers/mcp-test-harness.js";

describe("list_messages tool", () => {
  let close: (() => Promise<void>) | null = null;

  afterEach(async () => {
    if (close) {
      await close();
      close = null;
    }
  });

  it("uses defaults when called without optional arguments", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "list_messages",
      arguments: {},
    });

    expect(result.isError).toBeFalsy();
    expect(fake.listMessages).toHaveBeenCalledWith({
      folder: "INBOX",
      limit: 20,
      unseenOnly: false,
    });
  });

  it("passes explicit arguments and returns message summaries", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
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

  it("rejects folder names containing control characters", async () => {
    const fake = createFakeMailClient();
    const harness = await createTestMcpClient(fake.client);
    close = harness.close;

    const result = await harness.mcpClient.callTool({
      name: "list_messages",
      arguments: { folder: "INBOX\r\nLOGOUT" },
    });

    expect(result.isError).toBe(true);
    expect(fake.listMessages).not.toHaveBeenCalled();
  });
});
